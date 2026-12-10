"""
アウトドアレースハブ：不備大会の公式ページ巡回＆自動補正スクリプト（ローカルGPU用）

対象:
  src/data/events.json の中から以下のいずれかに該当する大会のみを抽出して検査・補正します。
  - distance_km <= 0（総距離未設定）
  - entry_fee が空または「未定」
  - entry_deadline が空または「未定」
  - venue.name が空または「未定」を含む
  - mandatory_gear が空、または「未定」を含む

処理フロー:
  1. Playwright で公式URL・エントリーURLを開き、本文テキスト＋関連サブページ（最大3件）＋PDF本文を収集
  2. ローカルGPU（Qwen2.5-VL-3B 4bit）でテキスト（および必要に応じ画面画像）から不足フィールドを構造化抽出
  3. 既存の確定済みフィールドは保護しつつ、未定・0の項目のみ安全に補完して events.json を更新
"""

import argparse
import asyncio
import gc
import json
import os
import re
import sys
import urllib.request

# Windowsタスクスケジューラ等（cp932環境）での絵文字・日本語出力エラーを防止
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
if hasattr(sys.stderr, 'reconfigure'):
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urljoin, urlparse

import torch

ROOT_DIR = Path(__file__).resolve().parent.parent
EVENTS_PATH = ROOT_DIR / 'src/data/events.json'
CACHE_DIR = ROOT_DIR / '.gpu_cache'
HEAL_CACHE_PATH = CACHE_DIR / 'heal_incomplete_cache.json'
TMP_SHOT_DIR = CACHE_DIR / 'heal_shots'

for d in [CACHE_DIR, TMP_SHOT_DIR]:
    d.mkdir(parents=True, exist_ok=True)

SUBPAGE_KEYWORDS = ['参加費', '費用', '料金', 'エントリー', '要項', '概要', '必携', '装備', '持ち物', 'コース', 'アクセス', '会場', 'fee', 'entry', 'gear', 'course', 'info']
VALID_CATEGORIES = {'基本装備', 'ウェア', 'シューズ', 'ライト・安全', '補給・ハイドレーション', 'ギア'}


def atomic_save_json(path: Path, data):
    tmp = path.with_suffix('.tmp')
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def load_json_safe(path: Path, default):
    if not path.exists():
        return default
    try:
        with open(path, 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return default


def is_incomplete_event(ev: dict) -> list[str]:
    reasons = []
    if not ev.get('distance_km') or ev.get('distance_km', 0) <= 0:
        reasons.append('distance_km')
    if not ev.get('entry_fee') or str(ev.get('entry_fee')).strip() in ('未定', '-', ''):
        reasons.append('entry_fee')
    if not ev.get('entry_deadline') or str(ev.get('entry_deadline')).strip() in ('未定', '-', ''):
        reasons.append('entry_deadline')
    venue_name = ((ev.get('venue') or {}).get('name') or '').strip()
    if not venue_name or '未定' in venue_name:
        reasons.append('venue')
    gears = ev.get('mandatory_gear') or []
    if not gears or any('未定' in (g.get('name', '') if isinstance(g, dict) else str(g)) for g in gears):
        reasons.append('mandatory_gear')
    return reasons


async def fetch_event_full_context(events_with_reasons):
    import fitz
    from playwright.async_api import async_playwright

    results = {}
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(viewport={'width': 1280, 'height': 900}, locale='ja-JP')
        sem = asyncio.Semaphore(3)

        async def fetch_one(ev, reasons):
            ev_id = ev['id']
            links = ev.get('links') or {}
            urls = []
            for k in ('official', 'entry'):
                u = links.get(k)
                if u and u not in urls:
                    urls.append(u)
            if not urls:
                return

            async with sem:
                page = await context.new_page()
                collected_texts = []
                shot_path = TMP_SHOT_DIR / f'{ev_id}.jpg'
                has_shot = False
                try:
                    main_url = urls[0]
                    await page.goto(main_url, wait_until='domcontentloaded', timeout=20000)
                    await page.wait_for_timeout(1200)
                    # 遅延読み込み対策として下まで一度スクロール
                    await page.evaluate('window.scrollTo(0, document.body.scrollHeight * 0.5)')
                    await page.wait_for_timeout(400)
                    body_text = await page.evaluate('() => (document.body && document.body.innerText) ? document.body.innerText : ""')
                    if body_text.strip():
                        txt_full = body_text.strip()
                        if len(txt_full) > 6500:
                            # 先頭4000文字＋「必携」「装備」周辺の2500文字を確保
                            head = txt_full[:4000]
                            tail_idx = txt_full.find('必携', 3500)
                            if tail_idx == -1:
                                tail_idx = txt_full.find('装備', 3500)
                            tail = txt_full[max(4000, tail_idx - 200):tail_idx + 2300] if tail_idx != -1 else txt_full[4000:6500]
                            txt_full = head + '\n...(中略)...\n' + tail
                        collected_texts.append(f'【メインページ: {main_url}】\n{txt_full}')

                    await page.evaluate('window.scrollTo(0, 0)')
                    await page.screenshot(path=str(shot_path), type='jpeg', quality=80, full_page=False)
                    has_shot = True

                    # サブページ・PDFリンクを収集
                    raw_links = await page.eval_on_selector_all(
                        'a[href]',
                        'els => els.map(e => ({href: e.href, text: (e.innerText || "").trim()}))',
                    )
                    main_host = urlparse(main_url).netloc
                    sub_urls = []
                    pdf_urls = []
                    for item in raw_links:
                        href = item.get('href', '')
                        txt = item.get('text', '')
                        if not href.startswith('http'):
                            continue
                        low_href = href.lower()
                        if '.pdf' in low_href:
                            if href not in pdf_urls and any(k in (txt + low_href).lower() for k in ['要項', '装備', 'ガイド', 'guide', 'race', 'info', 'pdf']):
                                pdf_urls.append(href)
                        elif urlparse(href).netloc == main_host and href != main_url and '#' not in href.split(main_url)[-1]:
                            if href not in sub_urls and any(k in (txt + low_href).lower() for k in SUBPAGE_KEYWORDS):
                                sub_urls.append(href)

                    # 別エントリーURLも追加
                    for u in urls[1:]:
                        if u not in sub_urls:
                            sub_urls.insert(0, u)

                    # サブページを最大3件取得
                    for su in sub_urls[:3]:
                        try:
                            await page.goto(su, wait_until='domcontentloaded', timeout=15000)
                            await page.wait_for_timeout(800)
                            st = await page.evaluate('() => (document.body && document.body.innerText) ? document.body.innerText : ""')
                            if st.strip():
                                collected_texts.append(f'【関連ページ: {su}】\n{st.strip()[:3000]}')
                        except Exception:
                            pass

                    # 要項PDFを最大1件取得しテキスト抽出
                    for pu in pdf_urls[:1]:
                        try:
                            req = urllib.request.Request(pu, headers={'User-Agent': 'Mozilla/5.0'})
                            with urllib.request.urlopen(req, timeout=15) as resp:
                                pdf_bytes = resp.read()
                            doc = fitz.open(stream=pdf_bytes, filetype='pdf')
                            pdf_txt = '\n'.join(doc[i].get_text() for i in range(min(6, len(doc))))
                            doc.close()
                            if pdf_txt.strip():
                                collected_texts.append(f'【要項PDF: {pu}】\n{pdf_txt.strip()[:3500]}')
                        except Exception:
                            pass

                    results[ev_id] = {
                        'text': '\n\n'.join(collected_texts)[:7000],
                        'screenshot': str(shot_path) if has_shot else None,
                        'reasons': reasons,
                    }
                except Exception as e:
                    results[ev_id] = {'error': str(e), 'reasons': reasons}
                finally:
                    await page.close()

        await asyncio.gather(*(fetch_one(ev, reasons) for ev, reasons in events_with_reasons))
        await browser.close()
    return results


def sanitize_llm_json(s: str) -> str:
    # "distance_km": 60~80km や 60~80 や 80km -> 数値のみへ正規化
    s = re.sub(
        r'("(?:distance_km|elevation_m)"\s*:\s*)(?:\d+(?:\.\d+)?\s*[~〜\-]\s*)?(\d+(?:\.\d+)?)\s*(?:km|㎞|m)?',
        r'\g<1>\g<2>',
        s,
        flags=re.IGNORECASE,
    )
    # 末尾の余分なカンマを除去
    s = re.sub(r',\s*([}\]])', r'\1', s)
    return s


def parse_json_block(raw: str):
    m = re.search(r'\{[\s\S]*\}', raw)
    if m:
        try:
            return json.loads(sanitize_llm_json(m.group(0)))
        except Exception:
            pass
    # 途中で切れたJSONの末尾補完フォールバック
    start = raw.find('{')
    if start != -1:
        frag = raw[start:]
        # mandatory_gear 配列の途中で切れた場合は最後の完全な "}" までで切る
        last_obj = frag.rfind('}')
        if last_obj > 0 and '"mandatory_gear"' in frag:
            cand = sanitize_llm_json(frag[: last_obj + 1] + ']}')
            try:
                return json.loads(cand)
            except Exception:
                pass
        for suffix in ['}', '"}', '"]}', 'null}', '"]}']:
            try:
                return json.loads(sanitize_llm_json(frag + suffix))
            except Exception:
                continue
    return None


def main():
    parser = argparse.ArgumentParser(description='不備大会の公式ページ巡回＆自動補正')
    parser.add_argument('--force', action='store_true', help='7日以内キャッシュを無視して全不備大会を再検査')
    parser.add_argument('--id', type=str, default='', help='特定大会IDのみ対象にする')
    parser.add_argument('--cache-days', type=int, default=7)
    args = parser.parse_args()

    events = load_json_safe(EVENTS_PATH, [])
    heal_cache = load_json_safe(HEAL_CACHE_PATH, {})
    now_utc = datetime.now(timezone.utc)
    today_str = datetime.now(timezone(timedelta(hours=9))).strftime('%Y-%m-%d')

    targets = []
    for ev in events:
        if args.id and ev.get('id') != args.id:
            continue
        reasons = is_incomplete_event(ev)
        if not reasons:
            continue
        if not args.force and not args.id:
            c = heal_cache.get(ev['id'])
            if c and 'checked_at' in c:
                try:
                    dt = datetime.fromisoformat(c['checked_at'])
                    if (now_utc - dt).days < args.cache_days:
                        continue
                except Exception:
                    pass
        targets.append((ev, reasons))

    print(f'全{len(events)}大会中、情報不備あり＆今回の検査対象: {len(targets)}件', flush=True)
    if not targets:
        return

    fetched = asyncio.run(fetch_event_full_context(targets))
    valid_targets = [(ev, reasons, fetched[ev['id']]) for ev, reasons in targets if ev['id'] in fetched and 'text' in fetched[ev['id']]]

    if not valid_targets:
        print('⚠️ 取得可能な公式ページがありませんでした。')
        return

    from qwen_vl_utils import process_vision_info
    from transformers import AutoProcessor, BitsAndBytesConfig, Qwen2_5_VLForConditionalGeneration

    model_id = 'Qwen/Qwen2.5-VL-3B-Instruct'
    print(f'ローカルLLM/VLMをロード中 (4bit): {model_id} ...', flush=True)
    processor = AutoProcessor.from_pretrained(model_id, min_pixels=256 * 28 * 28, max_pixels=512 * 28 * 28)
    bnb_cfg = BitsAndBytesConfig(
        load_in_4bit=True,
        bnb_4bit_compute_dtype=torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16,
        bnb_4bit_quant_type='nf4',
    )
    model = Qwen2_5_VLForConditionalGeneration.from_pretrained(model_id, quantization_config=bnb_cfg, device_map='auto')

    updated_count = 0
    for idx, (ev, reasons, ctx) in enumerate(valid_targets, 1):
        text_body = ctx.get('text', '')
        content = []
        # 本文テキストが十分でない場合のみスクショも併用
        if len(text_body) < 400 and ctx.get('screenshot'):
            content.append({'type': 'image', 'image': ctx['screenshot']})

        prompt = (
            f"以下は大会「{ev['title']}」（開催日: {ev.get('date')}）の公式ページ本文です。\n"
            f"不足している項目（{', '.join(reasons)}）を本文から正確に読み取り、JSONのみを出力してください。\n"
            '本文に書かれていない項目や不明な項目は推測せず必ず null にしてください。\n'
            '{\n'
            '  "distance_km": 単位なしの数値のみまたはnull (例: "60~80km"なら 80, "20km"なら 20),\n'
            '  "elevation_m": 単位なしの整数またはnull,\n'
            '  "entry_fee": "参加費の簡潔な文字列またはnull (例: \'18,000円〜22,000円\')",\n'
            '  "entry_deadline": "申込締切日 YYYY-MM-DD 形式またはnull",\n'
            '  "venue_name": "具体的な会場・受付場所名またはnull",\n'
            '  "mandatory_gear": [{"name": "装備名", "category": "基本装備|ウェア|シューズ|ライト・安全|補給・ハイドレーション|ギア"}] または null\n'
            '}\n\n'
            f'--- 公式テキスト ---\n{text_body}'
        )
        content.append({'type': 'text', 'text': prompt})
        messages = [{'role': 'user', 'content': content}]
        text_input = processor.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
        if len(content) > 1:
            image_inputs, video_inputs = process_vision_info(messages)
            inputs = processor(
                text=[text_input],
                images=image_inputs,
                videos=video_inputs,
                padding=True,
                return_tensors='pt',
            ).to('cuda' if torch.cuda.is_available() else 'cpu')
        else:
            inputs = processor(
                text=[text_input],
                padding=True,
                return_tensors='pt',
            ).to('cuda' if torch.cuda.is_available() else 'cpu')

        with torch.no_grad():
            gen_ids = model.generate(**inputs, max_new_tokens=512, do_sample=False)
        trimmed = [out_ids[len(in_ids):] for in_ids, out_ids in zip(inputs.input_ids, gen_ids)]
        raw_out = processor.batch_decode(trimmed, skip_special_tokens=True)[0].strip()
        parsed = parse_json_block(raw_out)

        changed_fields = []
        if isinstance(parsed, dict):
            # distance_km
            if 'distance_km' in reasons and isinstance(parsed.get('distance_km'), (int, float)) and parsed['distance_km'] > 0:
                ev['distance_km'] = round(float(parsed['distance_km']), 1)
                changed_fields.append('distance_km')
            # elevation_m
            if (not ev.get('elevation_m') or ev.get('elevation_m', 0) <= 0) and isinstance(parsed.get('elevation_m'), (int, float)) and parsed['elevation_m'] > 0:
                ev['elevation_m'] = int(parsed['elevation_m'])
                changed_fields.append('elevation_m')
            # entry_fee
            fee = parsed.get('entry_fee')
            if 'entry_fee' in reasons and isinstance(fee, str) and fee.strip() and '未定' not in fee and '不明' not in fee:
                ev['entry_fee'] = fee.strip()
                changed_fields.append('entry_fee')
            # entry_deadline
            dl = parsed.get('entry_deadline')
            if 'entry_deadline' in reasons and isinstance(dl, str) and re.match(r'^\d{4}-\d{2}-\d{2}$', dl.strip()):
                ev['entry_deadline'] = dl.strip()
                changed_fields.append('entry_deadline')
            # venue
            vn = parsed.get('venue_name')
            if 'venue' in reasons and isinstance(vn, str) and vn.strip() and '未定' not in vn and '不明' not in vn:
                ev.setdefault('venue', {})
                ev['venue']['name'] = vn.strip()
                changed_fields.append('venue')
            # mandatory_gear
            mg = parsed.get('mandatory_gear')
            if 'mandatory_gear' in reasons and isinstance(mg, list) and len(mg) > 0:
                clean_gears = []
                for g in mg:
                    if isinstance(g, dict) and g.get('name') and '未定' not in str(g['name']):
                        cat = g.get('category') if g.get('category') in VALID_CATEGORIES else 'ギア'
                        clean_gears.append({'name': str(g['name']).strip(), 'category': cat})
                if clean_gears:
                    ev['mandatory_gear'] = clean_gears
                    changed_fields.append('mandatory_gear')

        if changed_fields:
            ev['updated_at'] = today_str
            updated_count += 1
            print(f'[{idx}/{len(valid_targets)}] ✨ 補完成功: {ev["title"]} -> {", ".join(changed_fields)}', flush=True)
        else:
            print(f'[{idx}/{len(valid_targets)}] 情報なし/変更なし: {ev["title"]} | raw: {raw_out[:250].replace(chr(10), " ")}', flush=True)

        heal_cache[ev['id']] = {
            'checked_at': now_utc.isoformat(),
            'changed': changed_fields,
        }
        atomic_save_json(HEAL_CACHE_PATH, heal_cache)

    if updated_count > 0:
        atomic_save_json(EVENTS_PATH, events)
        print(f'\n✅ {updated_count}件の大会情報を自動補完し events.json を更新しました！')
    else:
        print('\nℹ️ 今回新たに補完できる項目はありませんでした。')

    del model, processor
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()


if __name__ == '__main__':
    main()
