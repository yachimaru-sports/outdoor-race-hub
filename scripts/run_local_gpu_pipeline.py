"""
アウトドアレースハブ：ローカルGPU（RTX 3080 / VRAM 10GB）統合バッチパイプライン

機能:
  1. 47都道府県オリジナル風景背景の生成（SDXL fp16 + CPUオフロード → public/hero-bg/prefectures/）
  2. 大会公式ページのスクショ撮影 ＆ 要項PDF収集（Playwright + PyMuPDF）
  3. VLM（Qwen2.5-VL 4bit量子化）による死活監視・PDF要項抽出 ＆ 装備画像品質採点
  4. 日本語Embedding（BAAI/bge-m3）による類似大会レコメンド計算

特徴:
  - 1枚・1件ごとにチェックポイント（.gpu_cache/）へ原子書き込みするため、途中で中断しても
    再実行時に完了済み分を自動スキップして続きから再開できます。
  - RTX 3080（10GB VRAM）向けに、フェーズごとにVRAM完全解放・CPUオフロード・4bit量子化を適用します。
"""

import argparse
import asyncio
import gc
import hashlib
import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import torch

ROOT_DIR = Path(__file__).resolve().parent.parent
CACHE_DIR = ROOT_DIR / '.gpu_cache'
SCREENSHOT_DIR = CACHE_DIR / 'screenshots'
CKPT_DIR = CACHE_DIR / 'checkpoints'
PREF_BG_OUT_DIR = ROOT_DIR / 'public/hero-bg/prefectures'

EVENTS_PATH = ROOT_DIR / 'src/data/events.json'
GEARS_PATH = ROOT_DIR / 'src/data/gears.json'
AUDIT_CKPT_PATH = CKPT_DIR / 'vlm_event_audit.json'
GEAR_CKPT_PATH = CKPT_DIR / 'gear_image_scores.json'
SIMILAR_CKPT_PATH = CKPT_DIR / 'similar_events.json'
ENRICHMENT_OUT_PATH = ROOT_DIR / 'src/data/colab_gpu_enrichment.json'

for d in [CACHE_DIR, SCREENSHOT_DIR, CKPT_DIR, PREF_BG_OUT_DIR]:
    d.mkdir(parents=True, exist_ok=True)

PREF_PROMPTS = {
    '01': ('北海道', 'Vast Hokkaido alpine trail ridge at golden hour, Daisetsuzan mountains, clear sky, wildflowers, photorealistic outdoor landscape'),
    '02': ('青森県', 'Aomori Hakkoda mountain autumn forest trail, Oirase gorge stream, crisp morning sunlight, photorealistic'),
    '03': ('岩手県', 'Iwate Mount Iwate volcanic highland trail, green meadow, clear blue sky, outdoor running scenery, photorealistic'),
    '04': ('宮城県', 'Miyagi Matsushima coastal cycling road overlooking pine islands, sparkling sea, morning light, photorealistic'),
    '05': ('秋田県', 'Akita Lake Tazawa turquoise shoreline cycling path, beech forest mountains, soft morning sun, photorealistic'),
    '06': ('山形県', 'Yamagata Dewa Sanzan green mountain ridge trail, misty valley below, sunrise glow, photorealistic'),
    '07': ('福島県', 'Fukushima Bandai Azuma Skyline scenic highland road, volcanic plateau, dramatic clouds, photorealistic'),
    '08': ('茨城県', 'Ibaraki Tsukuba mountain ridge trail overlooking Kanto plain at sunrise, photorealistic'),
    '09': ('栃木県', 'Tochigi Nikko Senjogahara highland boardwalk and autumn mountain trail, crisp air, photorealistic'),
    '10': ('群馬県', 'Gunma Joshinetsu highland mountain ridge trail, sea of clouds, morning sunlight, photorealistic'),
    '11': ('埼玉県', 'Saitama Chichibu forested mountain trail, cedar trees, dappled sunlight, trail running path, photorealistic'),
    '12': ('千葉県', 'Chiba Boso peninsula coastal road and rolling green hills, Pacific ocean horizon, sunny morning, photorealistic'),
    '13': ('東京都', 'Tokyo Okutama green mountain ridge trail overlooking misty forested valleys at dawn, photorealistic'),
    '14': ('神奈川県', 'Kanagawa Hakone mountain ridge trail with distant Mount Fuji, crisp morning air, photorealistic'),
    '15': ('新潟県', 'Niigata Echigo Yuzawa alpine ridge trail, lush green slopes, sea of clouds, photorealistic'),
    '16': ('富山県', 'Toyama Tateyama Northern Alps dramatic snow-dusted peaks and high mountain trail, photorealistic'),
    '17': ('石川県', 'Ishikawa Noto peninsula scenic coastal road and terraced fields along deep blue sea, photorealistic'),
    '18': ('福井県', 'Fukui Echizen coastal cliff road overlooking Japan Sea at golden sunset, photorealistic'),
    '19': ('山梨県', 'Yamanashi Fuji Five Lakes mountain trail with iconic Mount Fuji in golden morning light, photorealistic'),
    '20': ('長野県', 'Nagano Japanese Alps high mountain ridgeline trail above clouds, Hakuba peaks, photorealistic'),
    '21': ('岐阜県', 'Gifu Hida Takayama mountain valley trail, crystal clear river, lush cedar forest, photorealistic'),
    '22': ('静岡県', 'Shizuoka Izu peninsula coastal road and mountain ridge with Mount Fuji over Suruga Bay, photorealistic'),
    '23': ('愛知県', 'Aichi Mikawa highland forest trail and scenic mountain road in fresh spring greenery, photorealistic'),
    '24': ('三重県', 'Mie Kumano ancient mountain forest trail, mossy stone path, shafts of morning sunlight, photorealistic'),
    '25': ('滋賀県', 'Shiga Lake Biwa lakeside cycling road with Hira mountains across calm water at sunrise, photorealistic'),
    '26': ('京都府', 'Kyoto northern cedar mountain trail, misty valley, bamboo and maple trees, serene morning, photorealistic'),
    '27': ('大阪府', 'Osaka Kongo mountain ridge forest trail overlooking distant bay in warm evening light, photorealistic'),
    '28': ('兵庫県', 'Hyogo Rokko mountain ridge trail overlooking Seto Inland Sea, fresh morning breeze, photorealistic'),
    '29': ('奈良県', 'Nara Yoshino Omine sacred mountain ridge trail, misty peaks, ancient cedar forest, photorealistic'),
    '30': ('和歌山県', 'Wakayama Kii peninsula coastal cycling road and dramatic ocean cliffs, Pacific Ocean, photorealistic'),
    '31': ('鳥取県', 'Tottori Mount Daisen alpine trail and sweeping coastal sand dunes along Japan Sea, photorealistic'),
    '32': ('島根県', 'Shimane Lake Shinji and Izumo green mountain trail in warm golden hour light, photorealistic'),
    '33': ('岡山県', 'Okayama Hiruzen highland plateau cycling road and gentle green mountains, clear sky, photorealistic'),
    '34': ('広島県', 'Hiroshima Shimanami Kaido suspension bridge and Seto Inland Sea island cycling road, photorealistic'),
    '35': ('山口県', 'Yamaguchi Akiyoshidai karst limestone plateau trail, endless green rolling hills, blue sky, photorealistic'),
    '36': ('徳島県', 'Tokushima Mount Tsurugi high mountain ridge trail above mist in Shikoku, photorealistic'),
    '37': ('香川県', 'Kagawa Seto Inland Sea olive hills and island coastal cycling path at sunrise, photorealistic'),
    '38': ('愛媛県', 'Ehime Mount Ishizuchi dramatic mountain ridge and Shimanami coastal scenery, photorealistic'),
    '39': ('高知県', 'Kochi Shikoku Karst highland ridge road, sweeping green pastures above clouds, photorealistic'),
    '40': ('福岡県', 'Fukuoka Hiraodai karst plateau and Genkai coastal road in bright morning sun, photorealistic'),
    '41': ('佐賀県', 'Saga Karatsu pine coast cycling road and gentle terraced mountain hills, photorealistic'),
    '42': ('長崎県', 'Nagasaki Goto islands emerald coastal road overlooking dramatic archipelago sea, photorealistic'),
    '43': ('熊本県', 'Kumamoto Mount Aso volcanic caldera grassland ridge trail, dramatic morning light, photorealistic'),
    '44': ('大分県', 'Oita Kuju mountain range highland trail, golden autumn pampas grass plateau, photorealistic'),
    '45': ('宮崎県', 'Miyazaki Nichinan Pacific coastal palm road and Kirishima volcanic mountain trail, photorealistic'),
    '46': ('鹿児島県', 'Kagoshima Kinko Bay road with Sakurajima volcano and Yakushima ancient forest trail, photorealistic'),
    '47': ('沖縄県', 'Okinawa emerald turquoise ocean bridge and coastal cycling road, tropical blue sky, photorealistic'),
}


def clear_vram():
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
        torch.cuda.ipc_collect()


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


def is_cache_fresh(entry: dict, cache_days: int) -> bool:
    if not entry or 'audited_at' not in entry:
        return False
    try:
        dt = datetime.fromisoformat(entry['audited_at'])
        return (datetime.now(timezone.utc) - dt).days < cache_days
    except Exception:
        return False


def phase1_generate_prefecture_backgrounds(max_bg: int = 47, force_bg: bool = False):
    print('\n=== [フェーズ1] 47都道府県オリジナル風景背景の生成（RealVisXL_V4.0 フォトリアル版） ===')
    pending = [
        (code, info)
        for code, info in PREF_PROMPTS.items()
        if force_bg
        or not (PREF_BG_OUT_DIR / f'{code}.webp').exists()
        or (PREF_BG_OUT_DIR / f'{code}.webp').stat().st_size < 10_000
    ]
    print(f'生成対象: {len(pending)}枚 (force={force_bg})')
    pending = pending[:max_bg]
    if not pending:
        return

    from diffusers import StableDiffusionXLPipeline, DPMSolverMultistepScheduler

    model_id = 'SG161222/RealVisXL_V4.0'
    print(f'{model_id} (fp16 + Karras + CPUオフロード) をロード中...')
    pipe = StableDiffusionXLPipeline.from_pretrained(
        model_id,
        torch_dtype=torch.float16,
        variant='fp16',
        use_safetensors=True,
    )
    pipe.scheduler = DPMSolverMultistepScheduler.from_config(
        pipe.scheduler.config,
        use_karras_sigmas=True,
    )
    # RTX 3080 (10GB VRAM) 向けメモリ最適化
    pipe.enable_model_cpu_offload()
    if hasattr(pipe, 'enable_vae_slicing'):
        pipe.enable_vae_slicing()
    if hasattr(pipe, 'enable_vae_tiling'):
        pipe.enable_vae_tiling()

    neg_prompt = (
        'haze, washed out, faded, dull colors, foggy, illustration, painting, cgi, 3d render, '
        'sketch, blurry, low quality, deformed, distorted, text, watermark, signature, logo'
    )

    for idx, (code, (pref_name, prompt)) in enumerate(pending, 1):
        out_path = PREF_BG_OUT_DIR / f'{code}.webp'
        full_prompt = (
            f'RAW photo, {prompt}, dramatic golden hour sunlight, dynamic clouds, crisp clear air, '
            'vivid natural colors, deep contrast, shot on Sony A7R V 24mm f/4, ultra detailed, 8k uhd'
        )
        generator = torch.Generator('cpu').manual_seed(202600 + int(code))
        img = pipe(
            prompt=full_prompt,
            negative_prompt=neg_prompt,
            width=1024,
            height=576,
            num_inference_steps=28,
            guidance_scale=5.5,
            generator=generator,
        ).images[0]
        tmp_path = out_path.with_suffix('.tmp.webp')
        img.save(tmp_path, format='WEBP', quality=88, method=6)
        os.replace(tmp_path, out_path)
        print(f'[{idx}/{len(pending)}] 保存完了: {pref_name} ({out_path.name})', flush=True)

    del pipe
    clear_vram()
    print('✅ フェーズ1完了（VRAM解放済み）')


async def capture_targets(events_list):
    import fitz
    from playwright.async_api import async_playwright

    captured = {}
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(viewport={'width': 1280, 'height': 900}, locale='ja-JP')
        sem = asyncio.Semaphore(4)

        async def process_one(ev):
            ev_id = ev['id']
            shot_path = SCREENSHOT_DIR / f'{ev_id}.jpg'
            pdf_pages_dir = SCREENSHOT_DIR / f'{ev_id}_pdf'
            url = (ev.get('links') or {}).get('official') or (ev.get('links') or {}).get('entry')
            if not url:
                return
            async with sem:
                page = await context.new_page()
                try:
                    await page.goto(url, wait_until='domcontentloaded', timeout=18000)
                    await page.wait_for_timeout(1000)
                    await page.screenshot(path=str(shot_path), type='jpeg', quality=80, full_page=False)

                    pdf_links = await page.eval_on_selector_all(
                        'a[href$=".pdf"], a[href*=".pdf?"]',
                        'els => els.map(e => ({href: e.href, text: (e.innerText || "").trim()}))',
                    )
                    pdf_images = []
                    if pdf_links:
                        pdf_url = pdf_links[0]['href']
                        pdf_pages_dir.mkdir(exist_ok=True)
                        pdf_file = pdf_pages_dir / 'guide.pdf'
                        try:
                            req = urllib.request.Request(pdf_url, headers={'User-Agent': 'Mozilla/5.0'})
                            with urllib.request.urlopen(req, timeout=15) as resp:
                                pdf_file.write_bytes(resp.read())
                            doc = fitz.open(pdf_file)
                            for pg_i in range(min(2, len(doc))):
                                pix = doc[pg_i].get_pixmap(dpi=120)
                                img_out = pdf_pages_dir / f'page_{pg_i}.jpg'
                                pix.save(str(img_out))
                                pdf_images.append(str(img_out))
                            doc.close()
                        except Exception:
                            pass
                    captured[ev_id] = {
                        'url': url,
                        'screenshot': str(shot_path),
                        'pdf_images': pdf_images,
                    }
                except Exception as e:
                    captured[ev_id] = {'url': url, 'error': str(e)}
                finally:
                    await page.close()

        await asyncio.gather(*(process_one(ev) for ev in events_list))
        await browser.close()
    return captured


def phase2_and_3_vlm_audit(events_data, max_audit: int, cache_days: int):
    print('\n=== [フェーズ2・3] スクショ/PDF収集 ＆ VLM死活監視・装備画像採点 ===')
    audit_cache = load_json_safe(AUDIT_CKPT_PATH, {})
    gear_scores = load_json_safe(GEAR_CKPT_PATH, {})
    gears_data = load_json_safe(GEARS_PATH, [])
    now_utc = datetime.now(timezone.utc)

    target_events = []
    for ev in events_data:
        if is_cache_fresh(audit_cache.get(ev['id']), cache_days):
            continue
        status = ev.get('entry_status', '')
        if status in ('open', 'upcoming', 'closing_soon') or (ev.get('links') or {}).get('official_stale'):
            target_events.append(ev)
    target_events = target_events[:max_audit]
    print(f'大会VLM監査対象: {len(target_events)}件（キャッシュ済み: {len(audit_cache)}件）')

    captured_map = {}
    if target_events:
        captured_map = asyncio.run(capture_targets(target_events))
        print(f'スクショ・PDF収集完了: {len(captured_map)}件', flush=True)

    new_gears = []
    for g in gears_data:
        img_url = g.get('imageUrl')
        if not img_url:
            continue
        url_hash = hashlib.sha256(img_url.encode()).hexdigest()[:16]
        if url_hash not in gear_scores:
            new_gears.append((g, img_url, url_hash))
    print(f'装備画像品質採点: キャッシュ済み {len(gear_scores)}件 / 新規採点 {len(new_gears)}件')

    if not captured_map and not new_gears:
        print('⏭️ VLM処理対象がないためスキップしました')
        return

    from qwen_vl_utils import process_vision_info
    from transformers import AutoProcessor, BitsAndBytesConfig, Qwen2_5_VLForConditionalGeneration

    def load_vlm(model_id: str):
        print(f'VLMをロード中 (4bit量子化): {model_id} ...', flush=True)
        proc = AutoProcessor.from_pretrained(
            model_id,
            min_pixels=256 * 28 * 28,
            max_pixels=512 * 28 * 28,
        )
        bnb_cfg = BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_compute_dtype=torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16,
            bnb_4bit_quant_type='nf4',
        )
        mdl = Qwen2_5_VLForConditionalGeneration.from_pretrained(
            model_id,
            quantization_config=bnb_cfg,
            device_map='auto',
        )
        return proc, mdl

    vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024**3) if torch.cuda.is_available() else 0
    primary_vlm = 'Qwen/Qwen2.5-VL-3B-Instruct' if vram_gb < 12 else 'Qwen/Qwen2.5-VL-7B-Instruct'
    try:
        processor, vlm_model = load_vlm(primary_vlm)
    except Exception as e:
        print(f'⚠️ {primary_vlm} のロードに失敗したため 3Bモデルへフォールバックします: {e}')
        clear_vram()
        processor, vlm_model = load_vlm('Qwen/Qwen2.5-VL-3B-Instruct')

    def run_vlm(image_paths, prompt_text, max_tokens=384):
        content = [{'type': 'image', 'image': str(p)} for p in image_paths]
        content.append({'type': 'text', 'text': prompt_text})
        messages = [{'role': 'user', 'content': content}]
        text = processor.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
        image_inputs, video_inputs = process_vision_info(messages)
        inputs = processor(
            text=[text],
            images=image_inputs,
            videos=video_inputs,
            padding=True,
            return_tensors='pt',
        ).to('cuda')
        with torch.no_grad():
            generated_ids = vlm_model.generate(**inputs, max_new_tokens=max_tokens, do_sample=False)
        trimmed = [out_ids[len(in_ids):] for in_ids, out_ids in zip(inputs.input_ids, generated_ids)]
        return processor.batch_decode(trimmed, skip_special_tokens=True)[0].strip()

    def parse_json_block(raw: str):
        m = re.search(r'\{[\s\S]*\}', raw)
        if not m:
            return {'raw': raw}
        try:
            return json.loads(m.group(0))
        except Exception:
            return {'raw': raw}

    if captured_map:
        ev_by_id = {e['id']: e for e in target_events}
        for idx, (ev_id, info) in enumerate(captured_map.items(), 1):
            if is_cache_fresh(audit_cache.get(ev_id), cache_days):
                continue
            if 'error' in info:
                audit_cache[ev_id] = {
                    'audited_at': now_utc.isoformat(),
                    'fetch_error': info['error'],
                }
                atomic_save_json(AUDIT_CKPT_PATH, audit_cache)
                continue

            imgs = [info['screenshot']] + info.get('pdf_images', [])[:1]
            ev = ev_by_id[ev_id]
            prompt = (
                f"大会名: {ev['title']} (登録日: {ev.get('date')})\n"
                '添付の公式ページ画面（および要項PDF）から、以下のJSON形式のみを出力してください。\n'
                '{"detected_year": 2026またはnull, "status_signal": "open|closed|canceled|stale|unknown", '
                '"mandatory_gear": ["必携装備名"], "time_limit": "制限時間や関門", "note": "特記事項"}'
            )
            try:
                res_text = run_vlm(imgs, prompt)
                parsed = parse_json_block(res_text)
            except Exception as exc:
                parsed = {'vlm_error': str(exc)}
                clear_vram()

            audit_cache[ev_id] = {
                'audited_at': now_utc.isoformat(),
                'url': info['url'],
                'has_pdf': bool(info.get('pdf_images')),
                'vlm_result': parsed,
            }
            atomic_save_json(AUDIT_CKPT_PATH, audit_cache)
            if idx % 5 == 0 or idx == len(captured_map):
                print(f'大会VLM監査 [{idx}/{len(captured_map)}] 保存済み', flush=True)

    tmp_img = CACHE_DIR / 'gear_check.jpg'
    for idx, (g, img_url, url_hash) in enumerate(new_gears, 1):
        try:
            req = urllib.request.Request(img_url, headers={'User-Agent': 'Mozilla/5.0'})
            with urllib.request.urlopen(req, timeout=10) as resp:
                tmp_img.write_bytes(resp.read())
            prompt = (
                'EC商品サムネイルの視認性を1〜10で採点し、JSONのみで返してください。\n'
                '{"score": 1〜10の整数, "clean_background": true/false, "too_much_text": true/false}'
            )
            res = parse_json_block(run_vlm([tmp_img], prompt, max_tokens=128))
            gear_scores[url_hash] = {
                'gear_id': g.get('id'),
                'image_url': img_url,
                'checked_at': now_utc.isoformat(),
                'quality': res,
            }
        except Exception as e:
            gear_scores[url_hash] = {'gear_id': g.get('id'), 'error': str(e)}
        atomic_save_json(GEAR_CKPT_PATH, gear_scores)
        if idx % 10 == 0 or idx == len(new_gears):
            print(f'装備画像採点 [{idx}/{len(new_gears)}] 保存済み', flush=True)

    del vlm_model, processor
    clear_vram()
    print('✅ フェーズ2・3完了（VRAM解放済み）')


def phase4_similar_embeddings(events_data):
    print('\n=== [フェーズ4] 日本語Embedding（BAAI/bge-m3）による類似大会レコメンド計算 ===')
    if not events_data:
        return
    import numpy as np
    from sentence_transformers import SentenceTransformer

    emb_model = SentenceTransformer('BAAI/bge-m3', device='cuda' if torch.cuda.is_available() else 'cpu')
    texts = []
    for ev in events_data:
        guide = ev.get('ai_guide') or {}
        gears = ', '.join(
            (g.get('name', '') if isinstance(g, dict) else str(g))
            for g in (ev.get('mandatory_gear') or [])
        )
        txt = (
            f"{ev.get('title','')} | 種目:{ev.get('category','')} {ev.get('subCategory','')} | "
            f"地域:{ev.get('prefecture','')} | 距離:{ev.get('distance_km',0)}km 標高:{ev.get('elevation_m',0)}m | "
            f"難易度:{guide.get('difficulty','')} {guide.get('course_tip','')} | 必携:{gears}"
        )
        texts.append(txt)

    embs = emb_model.encode(texts, batch_size=32, normalize_embeddings=True, show_progress_bar=False)
    sim_matrix = np.matmul(embs, embs.T)

    similar_map = {}
    for i, ev in enumerate(events_data):
        scores = sim_matrix[i]
        top_indices = np.argsort(-scores)
        recs = []
        for j in top_indices:
            if i == j:
                continue
            recs.append({'id': events_data[j]['id'], 'score': round(float(scores[j]), 4)})
            if len(recs) >= 5:
                break
        similar_map[ev['id']] = recs

    atomic_save_json(SIMILAR_CKPT_PATH, similar_map)
    del emb_model
    clear_vram()
    print(f'✅ 類似大会レコメンド計算完了: {len(similar_map)}件')


def write_enrichment_report():
    gpu_name = torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'CPU'
    bg_count = len(list(PREF_BG_OUT_DIR.glob('*.webp')))
    report = {
        'generated_at': datetime.now(timezone.utc).isoformat(),
        'gpu': gpu_name,
        'prefecture_backgrounds_count': bg_count,
        'vlm_event_audit': load_json_safe(AUDIT_CKPT_PATH, {}),
        'gear_image_scores': load_json_safe(GEAR_CKPT_PATH, {}),
        'similar_events': load_json_safe(SIMILAR_CKPT_PATH, {}),
    }
    atomic_save_json(ENRICHMENT_OUT_PATH, report)
    print(
        f'\n🎉 統合レポート出力完了: {ENRICHMENT_OUT_PATH}\n'
        f'   背景画像: {bg_count}枚 / VLM監査: {len(report["vlm_event_audit"])}件 / '
        f'装備採点: {len(report["gear_image_scores"])}件 / 類似大会: {len(report["similar_events"])}件'
    )


def main():
    parser = argparse.ArgumentParser(description='ローカルGPU（RTX 3080）統合バッチパイプライン')
    parser.add_argument('--phase', choices=['all', 'bg', 'vlm', 'embed'], default='all')
    parser.add_argument('--max-bg', type=int, default=47, help='1回の背景生成上限枚数')
    parser.add_argument('--force-bg', action='store_true', help='既存の都道府県背景もすべて再生成する')
    parser.add_argument('--max-audit', type=int, default=60, help='1回のVLM監査対象上限')
    parser.add_argument('--cache-days', type=int, default=7, help='VLM監査キャッシュ有効日数')
    args = parser.parse_args()

    if torch.cuda.is_available():
        vram = torch.cuda.get_device_properties(0).total_memory / (1024**3)
        print(f'GPU検出: {torch.cuda.get_device_name(0)} ({vram:.1f} GB VRAM)')
    else:
        print('⚠️ CUDAが利用できません。CPUで実行します。')

    events_data = load_json_safe(EVENTS_PATH, [])

    if args.phase in ('all', 'bg'):
        phase1_generate_prefecture_backgrounds(max_bg=args.max_bg, force_bg=args.force_bg)
    if args.phase in ('all', 'vlm'):
        phase2_and_3_vlm_audit(events_data, max_audit=args.max_audit, cache_days=args.cache_days)
    if args.phase in ('all', 'embed'):
        phase4_similar_embeddings(events_data)

    write_enrichment_report()


if __name__ == '__main__':
    main()
