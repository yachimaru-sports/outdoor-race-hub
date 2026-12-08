#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
scripts/generate_x_daily_short.py

実際の公開HP（大会一覧・全国マップ・特価ギア・トラベルルートハブ）の画面を
Playwright（ヘッドレスブラウザ）で自動撮影し、日替わり風景画像・実商品写真・
当日の最新更新データと組み合わせて、PowerPoint/モーショングラフィックス風の
多彩な演出付きX向けショート動画（720x1280 / 30fps / 約18.5秒 / BGM付き）を生成します。

使い方:
  python scripts/generate_x_daily_short.py --out /tmp/x_promo_short.mp4 --meta-out /tmp/x_promo_meta.json
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import io
import json
import math
import os
import random
import re
import shutil
import subprocess
import tempfile
import urllib.request
import wave
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

import imageio_ffmpeg
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageFont
from playwright.sync_api import sync_playwright

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "src" / "data"
HERO_BG_PATH = ROOT_DIR / "public" / "hero-bg" / "daily-featured.jpg"
PREF_BG_DIR = ROOT_DIR / "public" / "hero-bg" / "prefectures"
PREF_PATHS_TS = DATA_DIR / "japanPrefPaths.ts"

PREF_LIST = [
    ("01", "北海道"), ("02", "青森県"), ("03", "岩手県"), ("04", "宮城県"), ("05", "秋田県"),
    ("06", "山形県"), ("07", "福島県"), ("08", "茨城県"), ("09", "栃木県"), ("10", "群馬県"),
    ("11", "埼玉県"), ("12", "千葉県"), ("13", "東京都"), ("14", "神奈川県"), ("15", "新潟県"),
    ("16", "富山県"), ("17", "石川県"), ("18", "福井県"), ("19", "山梨県"), ("20", "長野県"),
    ("21", "岐阜県"), ("22", "静岡県"), ("23", "愛知県"), ("24", "三重県"), ("25", "滋賀県"),
    ("26", "京都府"), ("27", "大阪府"), ("28", "兵庫県"), ("29", "奈良県"), ("30", "和歌山県"),
    ("31", "鳥取県"), ("32", "島根県"), ("33", "岡山県"), ("34", "広島県"), ("35", "山口県"),
    ("36", "徳島県"), ("37", "香川県"), ("38", "愛媛県"), ("39", "高知県"), ("40", "福岡県"),
    ("41", "佐賀県"), ("42", "長崎県"), ("43", "熊本県"), ("44", "大分県"), ("45", "宮崎県"),
    ("46", "鹿児島県"), ("47", "沖縄県"),
]
PREF_NAME_TO_CODE = {name: code for code, name in PREF_LIST}

OUTDOOR_URL = "https://yachimaru-sports.github.io/outdoor-race-hub/"
TRAVEL_URL = "https://yachimaru-sports.github.io/travel-route-hub/"

TRAVEL_LOCAL_SALES = ROOT_DIR.parent / "Travel" / "src" / "data" / "sales.json"
TRAVEL_LOCAL_META = ROOT_DIR.parent / "Travel" / "src" / "data" / "meta.json"
TRAVEL_REMOTE_SALES = "https://raw.githubusercontent.com/yachimaru-sports/travel-route-hub/main/src/data/sales.json"
TRAVEL_REMOTE_META = "https://raw.githubusercontent.com/yachimaru-sports/travel-route-hub/main/src/data/meta.json"

W, H = 720, 1280
FPS = 30

FONT_BOLD_CANDIDATES = [
    r"C:\Windows\Fonts\YuGothB.ttc",
    r"C:\Windows\Fonts\meiryob.ttc",
    r"C:\Windows\Fonts\msgothic.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJKjp-Bold.otf",
]

FONT_MED_CANDIDATES = [
    r"C:\Windows\Fonts\YuGothM.ttc",
    r"C:\Windows\Fonts\meiryo.ttc",
    r"C:\Windows\Fonts\msgothic.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Medium.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJKjp-Regular.otf",
]

THEMES = [
    {
        "name": "emerald_pulse",
        "accent": (16, 185, 129, 255),
        "accent_soft": (110, 231, 183, 255),
        "badge_bg": (5, 150, 105, 245),
        "cta_bg": (13, 148, 136, 255),
        "bg_top": (6, 20, 36),
        "bg_bottom": (10, 40, 50),
    },
    {
        "name": "sunset_blaze",
        "accent": (249, 115, 22, 255),
        "accent_soft": (253, 186, 116, 255),
        "badge_bg": (234, 88, 12, 245),
        "cta_bg": (234, 88, 12, 255),
        "bg_top": (18, 16, 38),
        "bg_bottom": (42, 20, 28),
    },
    {
        "name": "sky_velocity",
        "accent": (14, 165, 233, 255),
        "accent_soft": (125, 211, 252, 255),
        "badge_bg": (2, 132, 199, 245),
        "cta_bg": (2, 132, 199, 255),
        "bg_top": (7, 22, 46),
        "bg_bottom": (12, 36, 72),
    },
    {
        "name": "crimson_rush",
        "accent": (244, 63, 94, 255),
        "accent_soft": (253, 164, 175, 255),
        "badge_bg": (225, 29, 72, 245),
        "cta_bg": (225, 29, 72, 255),
        "bg_top": (20, 14, 34),
        "bg_bottom": (44, 16, 36),
    },
]


# ----------------- イージング関数 -----------------
def clamp01(t: float) -> float:
    return max(0.0, min(1.0, t))


def ease_out_cubic(t: float) -> float:
    t = clamp01(t)
    return 1.0 - (1.0 - t) ** 3


def ease_out_back(t: float) -> float:
    t = clamp01(t)
    c1 = 1.70158
    c3 = c1 + 1.0
    return 1.0 + c3 * ((t - 1.0) ** 3) + c1 * ((t - 1.0) ** 2)


def ease_in_out_sine(t: float) -> float:
    t = clamp01(t)
    return -(math.cos(math.pi * t) - 1.0) / 2.0


# ----------------- 基本ユーティリティ -----------------
def get_today_jst() -> str:
    jst = timezone(timedelta(hours=9))
    return datetime.now(jst).strftime("%Y-%m-%d")


def day_seed(today: str) -> int:
    return int(hashlib.sha256(today.encode("utf-8")).hexdigest()[:8], 16)


def load_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont:
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except OSError:
                continue
    return ImageFont.load_default()


def load_json_safe(path: Path, default):
    try:
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        pass
    return default


def fetch_json_safe(url: str, default):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "OutdoorRaceHub-VideoBot/2.0"})
        with urllib.request.urlopen(req, timeout=12) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return default


def load_travel_data() -> tuple[list[dict], dict]:
    sales = load_json_safe(TRAVEL_LOCAL_SALES, None)
    meta = load_json_safe(TRAVEL_LOCAL_META, None)
    if not sales:
        sales = fetch_json_safe(TRAVEL_REMOTE_SALES, [])
    if not meta:
        meta = fetch_json_safe(TRAVEL_REMOTE_META, {})
    return (sales if isinstance(sales, list) else []), (meta if isinstance(meta, dict) else {})


def wrap_lines(text: str, max_chars: int = 18, max_lines: int = 2) -> list[str]:
    clean = re.sub(r"\s+", " ", str(text or "")).strip()
    lines = []
    cur = ""
    for ch in clean:
        cur += ch
        if len(cur) >= max_chars:
            lines.append(cur)
            cur = ""
            if len(lines) >= max_lines:
                break
    if cur and len(lines) < max_lines:
        lines.append(cur)
    if len(lines) == max_lines and len(clean) > sum(len(l) for l in lines):
        lines[-1] = lines[-1][:-1] + "…"
    return lines


def download_image(url: str) -> Image.Image | None:
    if not url:
        return None
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=12) as resp:
            return Image.open(io.BytesIO(resp.read())).convert("RGBA")
    except Exception:
        return None


def day_index_from_epoch(today: str) -> int:
    """2026-01-01 からの経過日数を返す（毎日必ず1ずつ増えるため連続被りを防げる）"""
    dt = datetime.strptime(today, "%Y-%m-%d").date()
    return max(0, (dt - datetime(2026, 1, 1).date()).days)


def pick_daily_content(today: str) -> dict:
    seed = day_seed(today)
    day_idx = day_index_from_epoch(today)
    # 47と互いに素な11を掛けて、毎日違う地方の県を47日間重複ゼロで巡回する
    pref_pos = (day_idx * 11) % len(PREF_LIST)
    focus_pref_code, focus_pref_name = PREF_LIST[pref_pos]

    # 配色テーマも毎日順番に切り替え
    theme = THEMES[day_idx % len(THEMES)]

    meta = load_json_safe(DATA_DIR / "meta.json", {})
    changelog = load_json_safe(DATA_DIR / "changelog.json", [])
    events = load_json_safe(DATA_DIR / "events.json", [])
    deals = load_json_safe(DATA_DIR / "deals.json", [])
    gears = load_json_safe(DATA_DIR / "gears.json", [])
    travel_sales, travel_meta = load_travel_data()

    today_logs = [c for c in changelog if c.get("date") == today]
    price_drop = next((c for c in today_logs if c.get("type") == "price_drop"), None)
    deal_added = next((c for c in today_logs if c.get("type") == "deal_added"), None)

    upcoming = [e for e in events if (e.get("date") or "") >= today and e.get("entry_status") != "closed"]
    pref_events = [e for e in upcoming if e.get("prefecture") == focus_pref_name]
    focus_pref_count = len(pref_events)

    # 特集県の開催予定大会を最優先で日替わり選出（0件の県のみ全国大会から日替わり選出）
    featured_event = None
    if pref_events:
        # 締切が近い・開催日が近い順をベースに日替わりでずらす
        pref_sorted = sorted(pref_events, key=lambda e: (e.get("entry_deadline") or "9999-99-99", e.get("date") or "9999-99-99"))
        featured_event = pref_sorted[(day_idx // 47) % len(pref_sorted)]
        event_hook = f"📍 {focus_pref_name}のおすすめレース"
    elif upcoming:
        featured_event = upcoming[(day_idx * 7) % len(upcoming)]
        event_hook = "🔥 本日の注目レース"
    else:
        event_hook = "🔥 本日の注目レース"

    # 特集ギアは毎日確実に違う商品・カテゴリになるよう全プールから連番ローテーション
    featured_deal = None
    deal_hook = "🏷️ 本日の特価ギア"
    target_gear_id = (price_drop or {}).get("gearId") or (deal_added or {}).get("gearId")
    if target_gear_id:
        featured_deal = next((d for d in deals if d.get("id") == target_gear_id), None)
        if price_drop:
            deal_hook = "🔥 本日の値下げ検知！"
        elif deal_added:
            deal_hook = "🆕 新着特価ギア発掘！"

    if not featured_deal and deals:
        featured_deal = deals[(day_idx * 5) % len(deals)]
        disc = featured_deal.get("discount_rate") or 0
        deal_hook = f"💥 本日の目玉 {disc}%OFF！" if disc else "🏷️ 本日のおすすめギア"
    elif not featured_deal and gears:
        featured_deal = gears[(day_idx * 5) % len(gears)]
        deal_hook = "🎒 必携おすすめギア"

    live_sales = [s for s in travel_sales if s.get("startDate", "") <= today <= s.get("endDate", "")]
    if not live_sales:
        live_sales = [s for s in travel_sales if (s.get("endDate") or "") >= today] or travel_sales

    featured_sale = live_sales[day_idx % len(live_sales)] if live_sales else None
    live_sales_count = travel_meta.get("liveSalesCount") or len(live_sales)

    hero_hooks = [
        f"🏔️ 本日の特集：{focus_pref_name}",
        f"📍 {focus_pref_name} × レース＆ギア",
        f"⚡ {focus_pref_name}の最新アウトドア情報",
        f"🔥 今日は【{focus_pref_name}】をピックアップ！",
    ]
    hero_hook = hero_hooks[day_idx % len(hero_hooks)]

    return {
        "today": today,
        "day_idx": day_idx,
        "seed": seed,
        "theme": theme,
        "hero_hook": hero_hook,
        "events_count": meta.get("events_count") or len(events),
        "deals_count": meta.get("deals_count") or len(deals),
        "event_hook": event_hook,
        "featured_event": featured_event,
        "focus_pref_code": focus_pref_code,
        "focus_pref_num": int(focus_pref_code),
        "focus_pref_name": focus_pref_name,
        "focus_pref_count": focus_pref_count,
        "deal_hook": deal_hook,
        "featured_deal": featured_deal,
        "travel_live_count": live_sales_count,
        "featured_sale": featured_sale,
    }


# ----------------- 実HP画面のPlaywright自動撮影 -----------------
def launch_browser(p):
    for kwargs in [
        {},
        {"channel": "chrome"},
        {"channel": "msedge"},
    ]:
        try:
            return p.chromium.launch(headless=True, **kwargs)
        except Exception:
            continue
    raise RuntimeError("Chromium / Chrome / Edge の起動に失敗しました。")


def capture_hp_screenshots(today: str, out_dir: Path) -> dict[str, Image.Image]:
    """実際のHP（大会一覧・全国マップ・特価ギア・トラベル比較）を高精細キャプチャ"""
    out_dir.mkdir(parents=True, exist_ok=True)
    results: dict[str, Image.Image] = {}

    with sync_playwright() as p:
        browser = launch_browser(p)

        # 1) アウトドアレースハブ（スマホ縦長ビュー 430x1200 で2x撮影 → 860x2400）
        ctx_mobile = browser.new_context(
            viewport={"width": 430, "height": 1200},
            device_scale_factor=2,
            locale="ja-JP",
        )
        ctx_mobile.add_init_script(f"""
            localStorage.setItem('race_hub_intro_seen_date', '{today}');
            localStorage.setItem('race_hub_guide_dismissed', '1');
            localStorage.setItem('race_hub_theme', 'dark');
            localStorage.setItem('race_hub_display_mode', 'mobile');
        """)
        page = ctx_mobile.new_page()
        page.goto(OUTDOOR_URL, wait_until="networkidle", timeout=45000)
        page.wait_for_timeout(1500)
        p_list = out_dir / "outdoor_list.png"
        page.screenshot(path=str(p_list), full_page=False)
        results["list"] = Image.open(p_list).convert("RGBA")

        # 2) 全国マップ（680x820 の正方形寄りビューで日本地図全体が美しく入るように撮影）
        page.set_viewport_size({"width": 720, "height": 860})
        try:
            btn_map = page.get_by_role("button", name=re.compile("全国マップ")).first
            btn_map.click(timeout=5000)
            page.wait_for_timeout(1800)
        except Exception:
            pass
        p_map = out_dir / "outdoor_map.png"
        page.screenshot(path=str(p_map), full_page=False)
        results["map"] = Image.open(p_map).convert("RGBA")

        # 3) 特価ギア一覧ページ（430x1200）
        page.set_viewport_size({"width": 430, "height": 1200})
        try:
            btn_gear = page.get_by_role("button", name=re.compile("おすすめギア|ギア|特価")).first
            btn_gear.click(timeout=5000)
            page.wait_for_timeout(1800)
        except Exception:
            pass
        p_gears = out_dir / "outdoor_gears.png"
        page.screenshot(path=str(p_gears), full_page=False)
        results["gears"] = Image.open(p_gears).convert("RGBA")
        ctx_mobile.close()

        # 4) トラベルルートハブ（430x1200 スマホビューで撮影）
        ctx_travel = browser.new_context(
            viewport={"width": 430, "height": 1200},
            device_scale_factor=2,
            locale="ja-JP",
        )
        ctx_travel.add_init_script("localStorage.setItem('travel_route_hub_display_mode', 'mobile');")
        tpage = ctx_travel.new_page()
        tpage.goto(TRAVEL_URL, wait_until="networkidle", timeout=45000)
        tpage.wait_for_timeout(1800)
        p_travel = out_dir / "travel_hub.png"
        tpage.screenshot(path=str(p_travel), full_page=False)
        results["travel"] = Image.open(p_travel).convert("RGBA")
        ctx_travel.close()

        browser.close()

    return results


# ----------------- 描画パーツ（モックアップ・シャドウ・テキスト） -----------------
def make_gradient_bg(top_rgb: tuple[int, int, int], bot_rgb: tuple[int, int, int]) -> Image.Image:
    # 縦1px幅で作ってリサイズすると超高速
    strip = Image.new("RGB", (1, H))
    for y in range(H):
        r = int(top_rgb[0] + (bot_rgb[0] - top_rgb[0]) * y / H)
        g = int(top_rgb[1] + (bot_rgb[1] - top_rgb[1]) * y / H)
        b = int(top_rgb[2] + (bot_rgb[2] - top_rgb[2]) * y / H)
        strip.putpixel((0, y), (r, g, b))
    return strip.resize((W, H), Image.Resampling.BILINEAR)


def draw_shadow_text(draw: ImageDraw.ImageDraw, pos, text: str, font, fill=(255, 255, 255, 255), anchor="lt"):
    x, y = pos
    draw.text((x + 2, y + 3), text, font=font, fill=(0, 0, 0, 195), anchor=anchor)
    draw.text((x, y), text, font=font, fill=fill, anchor=anchor)


def create_rounded_mask(size: tuple[int, int], radius: int) -> Image.Image:
    mask = Image.new("L", size, 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle((0, 0, size[0], size[1]), radius=radius, fill=255)
    return mask


def make_phone_mockup(screen_img: Image.Image, box_w: int, box_h: int, scroll_t: float, scroll_range: float = 0.25) -> Image.Image:
    """実HPスクリーンショットをスマホ枠（ベゼル・影・スクロール）にはめ込んだRGBA画像を返す"""
    pad = 24
    canvas = Image.new("RGBA", (box_w + pad * 2, box_h + pad * 2), (0, 0, 0, 0))

    # 柔らかいドロップシャドウ
    shadow = Image.new("RGBA", (box_w + pad * 2, box_h + pad * 2), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle((pad, pad + 10, pad + box_w, pad + box_h + 10), radius=38, fill=(0, 0, 0, 175))
    shadow = shadow.filter(ImageFilter.GaussianBlur(14))
    canvas = Image.alpha_composite(canvas, shadow)

    # ベゼル本体
    cd = ImageDraw.Draw(canvas)
    cd.rounded_rectangle((pad, pad, pad + box_w, pad + box_h), radius=36, fill=(15, 23, 42, 255), outline=(148, 163, 184, 160), width=3)

    # 内側画面エリア
    inset = 10
    inner_w, inner_h = box_w - inset * 2, box_h - inset * 2
    scale = inner_w / screen_img.width
    scaled_h = int(screen_img.height * scale)
    resized = screen_img.resize((inner_w, max(inner_h, scaled_h)), Image.Resampling.BILINEAR)

    max_y = max(0, resized.height - inner_h)
    crop_y = int(max_y * clamp01(scroll_t * scroll_range / 0.25 if scroll_range > 0 else 0))
    crop_y = min(max_y, max(0, crop_y))
    cropped = resized.crop((0, crop_y, inner_w, crop_y + inner_h))

    mask = create_rounded_mask((inner_w, inner_h), radius=28)
    canvas.paste(cropped, (pad + inset, pad + inset), mask)

    # 上部ノッチ風アクセント
    nd = ImageDraw.Draw(canvas)
    nd.rounded_rectangle((pad + box_w // 2 - 44, pad + 16, pad + box_w // 2 + 44, pad + 26), radius=5, fill=(10, 15, 28, 220))
    return canvas


def paste_centered(base: Image.Image, fg: Image.Image, cx: int, cy: int, angle: float = 0.0, scale: float = 1.0):
    img = fg
    if abs(scale - 1.0) > 0.005:
        nw = max(1, int(img.width * scale))
        nh = max(1, int(img.height * scale))
        img = img.resize((nw, nh), Image.Resampling.BILINEAR)
    if abs(angle) > 0.1:
        img = img.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
    x = int(cx - img.width / 2)
    y = int(cy - img.height / 2)
    base.paste(img, (x, y), img)


def load_japan_pref_polygons() -> dict[int, list[list[tuple[float, float]]]]:
    """src/data/japanPrefPaths.ts から47都道府県のポリゴン座標を読み込む"""
    if not PREF_PATHS_TS.exists():
        return {}
    txt = PREF_PATHS_TS.read_text(encoding="utf-8")
    result: dict[int, list[list[tuple[float, float]]]] = {}
    for m in re.finditer(r"(\d+):\s*\{\s*d:\s*'([^']+)'", txt):
        code = int(m.group(1))
        d_str = m.group(2)
        polys: list[list[tuple[float, float]]] = []
        for sub in d_str.split("Z"):
            sub = sub.strip()
            if not sub:
                continue
            pts = [(float(x), float(y)) for x, y in re.findall(r"([-\d.]+),([-\d.]+)", sub)]
            if len(pts) >= 3:
                # 沖縄(47)は日本海/東シナ海のインセット位置へ平行移動して全体図に収める
                if code == 47:
                    pts = [(x * 0.45 + 115, (y - 920) * 0.45 + 110) for x, y in pts]
                polys.append(pts)
        if polys:
            result[code] = polys
    return result


def render_japan_highlight_card(
    polygons: dict[int, list[list[tuple[float, float]]]],
    focus_num: int,
    accent_rgb: tuple[int, int, int, int],
    box_w: int = 640,
    box_h: int = 440,
    zoom_t: float = 0.0,
) -> Image.Image:
    """日本地図全体から特集県がネオン発光しながらズームインするカードを描画"""
    canvas = Image.new("RGBA", (box_w, box_h), (8, 18, 38, 235))
    if not polygons:
        return canvas

    # 日本全土(x: -20..790, y: 0..760)と特集県バウンディングを補間してズームイン
    nat_x0, nat_y0, nat_x1, nat_y1 = -10.0, 5.0, 770.0, 755.0
    focus_polys = polygons.get(focus_num, [])
    if focus_polys:
        fx = [p[0] for poly in focus_polys for p in poly]
        fy = [p[1] for poly in focus_polys for p in poly]
        cx_f = (min(fx) + max(fx)) / 2
        cy_f = (min(fy) + max(fy)) / 2
        span = max(max(fx) - min(fx), max(fy) - min(fy), 95.0) * 2.2
        z_x0, z_y0 = cx_f - span / 2, cy_f - span / 2 * (box_h / box_w)
        z_x1, z_y1 = cx_f + span / 2, cy_f + span / 2 * (box_h / box_w)
    else:
        z_x0, z_y0, z_x1, z_y1 = nat_x0, nat_y0, nat_x1, nat_y1

    p = ease_in_out_sine(zoom_t) * 0.72
    vx0 = nat_x0 + (z_x0 - nat_x0) * p
    vy0 = nat_y0 + (z_y0 - nat_y0) * p
    vx1 = nat_x1 + (z_x1 - nat_x1) * p
    vy1 = nat_y1 + (z_y1 - nat_y1) * p

    scale = min((box_w - 24) / max(1.0, vx1 - vx0), (box_h - 24) / max(1.0, vy1 - vy0))
    ox = (box_w - (vx1 - vx0) * scale) / 2 - vx0 * scale
    oy = (box_h - (vy1 - vy0) * scale) / 2 - vy0 * scale

    draw = ImageDraw.Draw(canvas)
    # 薄いグリッド線（地図らしさ）
    for gx in range(0, box_w, 64):
        draw.line([(gx, 0), (gx, box_h)], fill=(30, 58, 95, 70), width=1)
    for gy in range(0, box_h, 64):
        draw.line([(0, gy), (box_w, gy)], fill=(30, 58, 95, 70), width=1)

    for code, polys in polygons.items():
        if code == focus_num:
            continue
        for poly in polys:
            mapped = [(x * scale + ox, y * scale + oy) for x, y in poly]
            draw.polygon(mapped, fill=(38, 58, 92, 220), outline=(71, 95, 130, 180))

    # 特集県をネオン発光で描画
    glow_layer = Image.new("RGBA", (box_w, box_h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow_layer)
    for poly in focus_polys:
        mapped = [(x * scale + ox, y * scale + oy) for x, y in poly]
        gd.polygon(mapped, fill=(accent_rgb[0], accent_rgb[1], accent_rgb[2], 190), outline=(255, 255, 255, 255))
    glow_blur = glow_layer.filter(ImageFilter.GaussianBlur(8))
    canvas = Image.alpha_composite(canvas, glow_blur)

    draw = ImageDraw.Draw(canvas)
    for poly in focus_polys:
        mapped = [(x * scale + ox, y * scale + oy) for x, y in poly]
        draw.polygon(mapped, fill=(accent_rgb[0], accent_rgb[1], accent_rgb[2], 245), outline=(255, 255, 255, 255))

    # 特集県の中心ピン
    if focus_polys:
        px = cx_f * scale + ox
        py = cy_f * scale + oy
        pulse_r = 12 + 6 * abs(math.sin(zoom_t * math.pi * 3))
        draw.ellipse((px - pulse_r, py - pulse_r, px + pulse_r, py + pulse_r), outline=(253, 224, 71, 230), width=3)
        draw.ellipse((px - 6, py - 6, px + 6, py + 6), fill=(253, 224, 71, 255), outline=(255, 255, 255, 255), width=2)

    draw.rounded_rectangle((1, 1, box_w - 2, box_h - 2), radius=24, outline=(56, 189, 248, 220), width=3)
    return canvas


# ----------------- シーン別フレーム描画 -----------------
def make_ken_burns_frame(hero_wide: Image.Image, t: float, pan_dir: int = 1, darken: int = 115) -> Image.Image:
    """2K横長風景画像(2275x1280等)から横パン＆ズームで縦長フレームを切り出す"""
    zoom = 1.0 + 0.10 * ease_in_out_sine(t)
    nw, nh = int(hero_wide.width * zoom), int(hero_wide.height * zoom)
    bg_z = hero_wide.resize((nw, nh), Image.Resampling.BILINEAR)
    max_x = max(0, nw - W)
    pan_p = ease_in_out_sine(t) if pan_dir >= 0 else (1.0 - ease_in_out_sine(t))
    lx = int(max_x * (0.2 + 0.6 * pan_p))
    ty = max(0, (nh - H) // 2)
    img = bg_z.crop((lx, ty, lx + W, ty + H)).convert("RGBA")
    if darken > 0:
        img = Image.alpha_composite(img, Image.new("RGBA", (W, H), (6, 14, 28, darken)))
    return img


def render_scene_1(t: float, data: dict, hero_wide: Image.Image, polygons: dict, fonts: tuple) -> Image.Image:
    """Scene 1 (0..3.0s): 特集県の2K絶景パン＆ズーム ＋ ミニ日本地図 ＋ ビッグタイトル"""
    f_xl, f_lg, f_md, f_sm = fonts
    theme = data["theme"]

    img = make_ken_burns_frame(hero_wide, t, pan_dir=1, darken=105)
    draw = ImageDraw.Draw(img)

    # 上部ブランドバー（0.0..0.35 でスライドイン）
    p_top = ease_out_cubic(t / 0.35)
    top_y = int(-90 + 135 * p_top)
    draw.rounded_rectangle((36, top_y, W - 36, top_y + 66), radius=33, fill=(10, 18, 34, 220), outline=theme["accent"], width=2)
    draw_shadow_text(draw, (68, top_y + 33), "OUTDOOR RACE HUB", f_md, anchor="lm")
    mmdd = data["today"][5:].replace("-", "/")
    draw.rounded_rectangle((490, top_y + 12, W - 52, top_y + 54), radius=21, fill=theme["badge_bg"])
    draw_shadow_text(draw, (579, top_y + 33), f"{mmdd} 更新", f_sm, anchor="mm")

    # ミニ日本地図バッジ（特集県が光る！）
    p_map = ease_out_back((t - 0.08) / 0.35)
    if p_map > 0.05 and polygons:
        mini_map = render_japan_highlight_card(polygons, data["focus_pref_num"], theme["accent"], box_w=270, box_h=220, zoom_t=0.0)
        paste_centered(img, mini_map, W // 2, 255, scale=max(0.2, p_map))

    # 中央フック（0.15..0.55 でポップイン）
    p_hook = ease_out_back((t - 0.14) / 0.38)
    if p_hook > 0.05:
        hook_card = Image.new("RGBA", (630, 90), (0, 0, 0, 0))
        hd = ImageDraw.Draw(hook_card)
        hd.rounded_rectangle((0, 0, 630, 90), radius=24, fill=theme["badge_bg"], outline=(255, 255, 255, 180), width=2)
        draw_shadow_text(hd, (315, 45), data["hero_hook"], f_lg, anchor="mm")
        paste_centered(img, hook_card, W // 2, 445, scale=max(0.1, p_hook))

    # メインタイトル
    p_title = ease_out_cubic((t - 0.22) / 0.35)
    if p_title > 0.01:
        draw = ImageDraw.Draw(img)
        ty_off = int((1.0 - p_title) * 50)
        draw_shadow_text(draw, (W // 2, 575 + ty_off), f"{data['focus_pref_name']}のレース・地図", f_xl, anchor="mm")
        draw_shadow_text(draw, (W // 2, 650 + ty_off), "おすすめギア × 遠征情報", f_xl, fill=theme["accent_soft"], anchor="mm")

    # 下部リンク・検索バー風カード
    p_url = ease_out_cubic((t - 0.35) / 0.35)
    if p_url > 0.01:
        uy = int(880 + (1.0 - p_url) * 160)
        bar = Image.new("RGBA", (620, 120), (0, 0, 0, 0))
        bd = ImageDraw.Draw(bar)
        bd.rounded_rectangle((0, 0, 620, 120), radius=28, fill=(10, 22, 42, 235), outline=theme["accent_soft"], width=3)
        draw_shadow_text(bd, (310, 40), "🔍 OUTDOOR RACE HUB で検索", f_md, fill=(255, 255, 255, 255), anchor="mm")
        draw_shadow_text(bd, (310, 84), "yachimaru-sports.github.io/outdoor-race-hub", f_sm, fill=theme["accent_soft"], anchor="mm")

        if 0.55 <= t <= 0.95:
            st = (t - 0.55) / 0.40
            sx = int(-100 + st * 820)
            shimmer = Image.new("RGBA", (620, 120), (0, 0, 0, 0))
            sd = ImageDraw.Draw(shimmer)
            sd.polygon([(sx, 0), (sx + 70, 0), (sx + 20, 120), (sx - 50, 120)], fill=(255, 255, 255, 70))
            bar = Image.alpha_composite(bar, shimmer)

        paste_centered(img, bar, W // 2, uy)

    return img.convert("RGB")


def render_scene_2(t: float, data: dict, screens: dict, hero_dark: Image.Image, fonts: tuple) -> Image.Image:
    """Scene 2 (3.0..6.2s): 特集県の2K風景バック ＋ 実HP画面 ＋ その県のおすすめレース"""
    f_xl, f_lg, f_md, f_sm = fonts
    theme = data["theme"]
    img = make_ken_burns_frame(hero_dark, t, pan_dir=-1, darken=155)
    draw = ImageDraw.Draw(img)

    # 上部ヘッダー
    draw.rounded_rectangle((40, 42, 520, 102), radius=20, fill=theme["badge_bg"])
    draw_shadow_text(draw, (280, 72), f"① {data['focus_pref_name']}のおすすめレース", f_md, anchor="mm")

    # スマホモックアップ
    p_in = ease_out_cubic(t / 0.32)
    mock = make_phone_mockup(screens["list"], box_w=460, box_h=780, scroll_t=t, scroll_range=0.28)
    mx = int(W // 2 + (1.0 - p_in) * 280)
    paste_centered(img, mock, mx, 520)

    # 下部ガラスカード（その県の注目レース）
    p_card = ease_out_cubic((t - 0.18) / 0.32)
    cy = int(1080 + (1.0 - p_card) * 220)
    card = Image.new("RGBA", (650, 270), (0, 0, 0, 0))
    cd = ImageDraw.Draw(card)
    cd.rounded_rectangle((0, 0, 650, 270), radius=28, fill=(8, 16, 34, 240), outline=theme["accent"], width=3)
    cd.rounded_rectangle((24, 20, 410, 66), radius=16, fill=(225, 29, 72, 240))
    draw_shadow_text(cd, (217, 43), data["event_hook"], f_sm, anchor="mm")

    ev = data["featured_event"] or {}
    lines = wrap_lines(ev.get("title", f"{data['focus_pref_name']}のアウトドア大会"), max_chars=17, max_lines=2)
    yy = 105
    for ln in lines:
        draw_shadow_text(cd, (32, yy), ln, f_md, anchor="lt")
        yy += 42
    dt = ev.get("date", "")
    pref = ev.get("prefecture", data["focus_pref_name"])
    dl = ev.get("entry_deadline") or "受付中"
    draw_shadow_text(cd, (32, 205), f"📅 {dt} ({pref})  |  ⏰ 締切: {dl}", f_sm, fill=theme["accent_soft"], anchor="lt")

    paste_centered(img, card, W // 2, cy)
    return img.convert("RGB")


def render_scene_3(t: float, data: dict, screens: dict, polygons: dict, bg_grad: Image.Image, fonts: tuple) -> Image.Image:
    """Scene 3 (6.2..9.4s): 日本地図から特集県へのハイライトズーム ＋ 実HPマップ"""
    f_xl, f_lg, f_md, f_sm = fonts
    theme = data["theme"]
    img = bg_grad.copy().convert("RGBA")

    # 上段：日本地図ハイライトズームカード（特集県が発光＆拡大）
    if polygons:
        map_card = render_japan_highlight_card(polygons, data["focus_pref_num"], theme["accent"], box_w=640, box_h=450, zoom_t=t)
        paste_centered(img, map_card, W // 2, 435)

    # 中段：実HP全国マップのミニプレビュー（右下寄り）
    map_src = screens["map"]
    mw, mh = 340, 290
    sc = mw / map_src.width
    rs = map_src.resize((mw, max(mh, int(map_src.height * sc))), Image.Resampling.BILINEAR).crop((0, 0, mw, mh))
    m_wrap = Image.new("RGBA", (mw + 12, mh + 12), (0, 0, 0, 0))
    mask = create_rounded_mask((mw, mh), 20)
    m_wrap.paste(rs, (6, 6), mask)
    md = ImageDraw.Draw(m_wrap)
    md.rounded_rectangle((6, 6, 6 + mw, 6 + mh), radius=20, outline=(56, 189, 248, 220), width=3)
    p_m = ease_out_cubic((t - 0.15) / 0.35)
    paste_centered(img, m_wrap, W // 2, 835, scale=max(0.6, 0.85 + 0.15 * p_m))

    draw = ImageDraw.Draw(img)
    p_top = ease_out_cubic(t / 0.30)
    tx = int(40 - (1.0 - p_top) * 350)
    draw.rounded_rectangle((tx, 42, tx + 440, 102), radius=20, fill=(2, 132, 199, 245))
    draw_shadow_text(draw, (tx + 220, 72), "② 全国マップ（特集エリア）", f_md, anchor="mm")
    draw_shadow_text(draw, (W // 2, 155), f"本日のピックアップ：{data['focus_pref_name']}", f_lg, anchor="mm")

    # 下部注目エリアカード
    p_bot = ease_out_cubic((t - 0.20) / 0.30)
    by = int(1125 + (1.0 - p_bot) * 160)
    bcard = Image.new("RGBA", (640, 145), (0, 0, 0, 0))
    bd = ImageDraw.Draw(bcard)
    bd.rounded_rectangle((0, 0, 640, 145), radius=24, fill=(10, 20, 40, 238), outline=(251, 191, 36, 230), width=3)
    draw_shadow_text(bd, (320, 48), f"📍 {data['focus_pref_name']}の開催情報", f_lg, fill=(253, 224, 71, 255), anchor="mm")
    cnt_txt = f"現在 {data['focus_pref_count']} 大会がエントリー受付・予定中！" if data["focus_pref_count"] > 0 else f"全国 {data['events_count']} 大会から周辺エリアを検索可能！"
    draw_shadow_text(bd, (320, 102), cnt_txt, f_sm, fill=(226, 232, 240, 255), anchor="mm")
    paste_centered(img, bcard, W // 2, by)

    return img.convert("RGB")


def render_scene_4(t: float, data: dict, screens: dict, fonts: tuple) -> Image.Image:
    """Scene 4 (9.4..12.6s): 実HP画面（トラベルルートハブ）回転起き上がり＋セール情報"""
    f_xl, f_lg, f_md, f_sm = fonts
    img = make_gradient_bg((7, 22, 46), (12, 42, 82)).convert("RGBA")
    draw = ImageDraw.Draw(img)

    draw.rounded_rectangle((40, 42, 500, 102), radius=20, fill=(2, 132, 199, 245))
    draw_shadow_text(draw, (270, 72), "③ トラベルルートハブ（実HP画面）", f_md, anchor="mm")

    # スマホモックアップが傾き(-4度)から正面(0度)に起き上がりながらスクロール
    p_rot = ease_out_cubic(t / 0.45)
    angle = -4.5 * (1.0 - p_rot)
    mock = make_phone_mockup(screens["travel"], box_w=470, box_h=780, scroll_t=t, scroll_range=0.25)
    paste_centered(img, mock, W // 2, 520, angle=angle, scale=0.92 + 0.08 * p_rot)

    # 下部セールカード
    p_card = ease_out_cubic((t - 0.18) / 0.30)
    cy = int(1085 + (1.0 - p_card) * 200)
    sale = data["featured_sale"] or {}
    card = Image.new("RGBA", (650, 260), (0, 0, 0, 0))
    cd = ImageDraw.Draw(card)
    cd.rounded_rectangle((0, 0, 650, 260), radius=26, fill=(7, 20, 42, 240), outline=(56, 189, 248, 230), width=3)
    cd.rounded_rectangle((24, 20, 350, 66), radius=16, fill=(225, 29, 72, 245))
    draw_shadow_text(cd, (187, 43), f"🔥 開催中セール {data['travel_live_count']}件！", f_sm, anchor="mm")

    sale_title = sale.get("title") or "航空券・新幹線・高速バス・宿の早期割引"
    provider = sale.get("provider") or "各社公式"
    draw_shadow_text(cd, (32, 84), f"【{provider}】", f_sm, fill=(125, 211, 252, 255), anchor="lt")
    yy = 120
    for ln in wrap_lines(sale_title, max_chars=18, max_lines=2):
        draw_shadow_text(cd, (32, yy), ln, f_md, anchor="lt")
        yy += 42
    draw_shadow_text(cd, (32, 212), "✈️ 飛行機・🚄 JR・🚌 バス・🚗 車を4交通一括比較！", f_sm, fill=(253, 224, 71, 255), anchor="lt")

    paste_centered(img, card, W // 2, cy)
    return img.convert("RGB")


def render_scene_5(t: float, data: dict, screens: dict, prod_img: Image.Image | None, bg_grad: Image.Image, fonts: tuple) -> Image.Image:
    """Scene 5 (12.6..15.8s): 実ギアページ背景 ＋ 目玉商品飛び出し＋取り消し線アニメーション"""
    f_xl, f_lg, f_md, f_sm = fonts
    theme = data["theme"]

    # 背景：実ギアページをゆっくりスクロール＋ぼかし
    gsrc = screens["gears"]
    scale = W / gsrc.width
    resized = gsrc.resize((W, int(gsrc.height * scale)), Image.Resampling.BILINEAR)
    max_y = max(0, resized.height - H)
    cy = int(max_y * clamp01(t * 0.45))
    bg = resized.crop((0, cy, W, cy + H)).filter(ImageFilter.GaussianBlur(5)).convert("RGBA")
    bg = Image.alpha_composite(bg, Image.new("RGBA", (W, H), (8, 14, 28, 155)))

    draw = ImageDraw.Draw(bg)
    draw.rounded_rectangle((40, 42, 460, 102), radius=20, fill=(225, 29, 72, 245))
    draw_shadow_text(draw, (250, 72), "④ 本日の目玉特価ギア", f_md, anchor="mm")

    deal = data["featured_deal"] or {}
    # タイトル
    yy = 148
    for ln in wrap_lines(deal.get("title", "トレラン・マラソン必携ギア"), max_chars=17, max_lines=2):
        draw_shadow_text(draw, (W // 2, yy), ln, f_lg, anchor="mm")
        yy += 48

    # 中央商品白カード（ease_out_back でポンッと拡大）
    p_pop = ease_out_back(t / 0.38)
    card = Image.new("RGBA", (580, 520), (0, 0, 0, 0))
    cd = ImageDraw.Draw(card)
    cd.rounded_rectangle((20, 26, 560, 506), radius=34, fill=(0, 0, 0, 150))
    card = card.filter(ImageFilter.GaussianBlur(10))
    cd = ImageDraw.Draw(card)
    cd.rounded_rectangle((20, 20, 560, 500), radius=32, fill=(255, 255, 255, 255), outline=theme["accent"], width=4)

    if prod_img:
        bw, bh = 480, 420
        sc = min(bw / prod_img.width, bh / prod_img.height)
        pw, ph = int(prod_img.width * sc), int(prod_img.height * sc)
        pr = prod_img.resize((pw, ph), Image.Resampling.LANCZOS)
        card.paste(pr, ((580 - pw) // 2, (520 - ph) // 2), pr)
    else:
        draw_shadow_text(cd, (290, 260), "🎒 OUTDOOR GEAR", f_xl, fill=(30, 41, 59, 255), anchor="mm")

    paste_centered(bg, card, W // 2, 545, scale=max(0.2, p_pop))

    # 価格＆取り消し線アニメーション（0.30..0.70 で線が引かれ、0.50.. で割引ポップ）
    p_price = ease_out_cubic((t - 0.20) / 0.25)
    py = int(970 + (1.0 - p_price) * 140)
    pcard = Image.new("RGBA", (640, 270), (0, 0, 0, 0))
    pd = ImageDraw.Draw(pcard)
    pd.rounded_rectangle((0, 0, 640, 270), radius=28, fill=(10, 18, 36, 240), outline=(244, 63, 94, 230), width=3)

    price = deal.get("price")
    orig = deal.get("original_price")
    disc = deal.get("discount_rate")
    if disc and orig and price:
        orig_txt = f"通常価格 ¥{orig:,}"
        draw_shadow_text(pd, (320, 55), orig_txt, f_lg, fill=(203, 213, 225, 255), anchor="mm")
        # 取り消し線アニメーション
        strike_p = clamp01((t - 0.32) / 0.28)
        if strike_p > 0.01:
            x1 = 155
            x2 = int(155 + 330 * strike_p)
            pd.line([(x1, 55), (x2, 55)], fill=(244, 63, 94, 255), width=6)

        pop_p = ease_out_back((t - 0.42) / 0.30)
        if pop_p > 0.05:
            badge = Image.new("RGBA", (540, 95), (0, 0, 0, 0))
            bd = ImageDraw.Draw(badge)
            bd.rounded_rectangle((0, 0, 540, 95), radius=46, fill=(225, 29, 72, 255))
            draw_shadow_text(bd, (270, 48), f"🔥 {disc}%OFF！ ¥{price:,}", f_lg, anchor="mm")
            paste_centered(pcard, badge, 320, 152, scale=max(0.2, pop_p))
    elif price:
        draw_shadow_text(pd, (320, 115), f"実売価格 ¥{price:,}", f_xl, fill=(253, 224, 71, 255), anchor="mm")

    draw_shadow_text(pd, (320, 232), f"全 {data['deals_count']} 品を毎日価格実測中！", f_sm, fill=(203, 213, 225, 255), anchor="mm")
    paste_centered(bg, pcard, W // 2, py)

    return bg.convert("RGB")


def render_scene_6(t: float, data: dict, screens: dict, hero_dark: Image.Image, fonts: tuple) -> Image.Image:
    """Scene 6 (15.8..18.5s): 特集県の2K風景バック ＋ 4画面コラージュ ＋ CTA"""
    f_xl, f_lg, f_md, f_sm = fonts
    theme = data["theme"]
    img = make_ken_burns_frame(hero_dark, t, pan_dir=1, darken=150)

    p_col = ease_out_cubic(t / 0.40)

    # 4画面サムネイルカード
    items = [
        ("list", "① 大会一覧", 190, 390, -240, -200),
        ("map", "② 全国マップ", 530, 390, 240, -200),
        ("travel", "③ トラベル比較", 190, 740, -240, 200),
        ("gears", "④ 特価ギア", 530, 740, 240, 200),
    ]
    for key, label, tx, ty, ox, oy in items:
        src = screens[key]
        cw, ch = 290, 310
        sc = cw / src.width
        rs = src.resize((cw, max(ch, int(src.height * sc))), Image.Resampling.BILINEAR)
        crop = rs.crop((0, 0, cw, ch))

        tile = Image.new("RGBA", (cw + 16, ch + 16), (0, 0, 0, 0))
        mask = create_rounded_mask((cw, ch), 22)
        tile.paste(crop, (8, 8), mask)
        td = ImageDraw.Draw(tile)
        td.rounded_rectangle((8, 8, 8 + cw, 8 + ch), radius=22, outline=theme["accent_soft"], width=3)
        td.rounded_rectangle((18, ch - 44, cw - 2, ch - 2), radius=14, fill=(10, 18, 36, 225))
        draw_shadow_text(td, (cw // 2 + 8, ch - 23), label, f_sm, anchor="mm")

        cx = int(tx + ox * (1.0 - p_col))
        cy = int(ty + oy * (1.0 - p_col))
        paste_centered(img, tile, cx, cy)

    draw = ImageDraw.Draw(img)
    draw_shadow_text(draw, (W // 2, 105), "全4ページ 毎朝6時自動更新！", f_lg, anchor="mm")
    draw_shadow_text(draw, (W // 2, 160), "大会 × 地図 × ギア × トラベル", f_md, fill=theme["accent_soft"], anchor="mm")

    # 脈打つCTAボタン
    pulse = 1.0 + 0.03 * math.sin(t * math.pi * 4.0)
    cta = Image.new("RGBA", (620, 110), (0, 0, 0, 0))
    cd = ImageDraw.Draw(cta)
    cd.rounded_rectangle((0, 0, 620, 110), radius=52, fill=theme["cta_bg"], outline=(255, 255, 255, 220), width=3)
    draw_shadow_text(cd, (310, 55), "👇 ポストのリンクから今すぐチェック！", f_md, anchor="mm")
    paste_centered(img, cta, W // 2, 1030, scale=pulse)

    draw = ImageDraw.Draw(img)
    draw_shadow_text(draw, (W // 2, 1145), "OUTDOOR RACE HUB × TRAVEL ROUTE HUB", f_sm, fill=(203, 213, 225, 255), anchor="mm")
    return img.convert("RGB")


# ----------------- トランジション合成 -----------------
def transition_frame(prev_img: Image.Image, next_img: Image.Image, p: float, kind: str) -> Image.Image:
    p = ease_in_out_sine(p)
    if kind == "wipe_left":
        split = int(W * (1.0 - p))
        out = next_img.copy()
        if split > 0:
            out.paste(prev_img.crop((0, 0, split, H)), (0, 0))
        return out
    if kind == "slide_up":
        offset = int(H * (1.0 - p))
        out = prev_img.copy()
        out.paste(next_img.crop((0, 0, W, H - offset)), (0, offset))
        return out
    if kind == "circle_open":
        mask = Image.new("L", (W, H), 0)
        r = int(math.hypot(W / 2, H / 2) * p)
        ImageDraw.Draw(mask).ellipse((W // 2 - r, H // 2 - r, W // 2 + r, H // 2 + r), fill=255)
        return Image.composite(next_img, prev_img, mask)
    return Image.blend(prev_img, next_img, p)


# ----------------- Gemini Lyria RealTime 音楽生成（完全無料枠優先） -----------------
SPORTS_ADVENTURE_PROMPTS = [
    {
        "style": "epic_adventure_rock",
        "prompt": "Epic cinematic adventure rock, soaring electric guitar, driving drums, uplifting heroic sports anthem, energetic",
        "bpm": 128,
        "brightness": 0.75,
        "density": 0.75,
    },
    {
        "style": "trail_electronic_pop",
        "prompt": "High energy electronic sports commercial, punchy synth bass, crisp drums, triumphant uplifting melody, outdoor adventure vibe",
        "bpm": 132,
        "brightness": 0.85,
        "density": 0.70,
    },
    {
        "style": "mountain_orchestral_hybrid",
        "prompt": "Uplifting orchestral hybrid adventure, cinematic percussion, dramatic strings, inspiring mountain summit expedition theme",
        "bpm": 120,
        "brightness": 0.70,
        "density": 0.80,
    },
    {
        "style": "sunny_roadtrip_indie",
        "prompt": "Fast paced upbeat indie pop rock, bright electric guitars, energetic live drums, sunny outdoor road trip adventure",
        "bpm": 136,
        "brightness": 0.90,
        "density": 0.72,
    },
    {
        "style": "victory_synthwave",
        "prompt": "Dynamic sports broadcast synthwave, energetic arpeggio, bold brassy synths, victorious finish line excitement",
        "bpm": 126,
        "brightness": 0.80,
        "density": 0.75,
    },
    {
        "style": "extreme_cycling_beat",
        "prompt": "Adrenaline pumping modern sports breakbeat, driving bassline, heroic synth lead, fast cycling and trail race energy",
        "bpm": 138,
        "brightness": 0.78,
        "density": 0.80,
    },
]


async def _stream_lyria_pcm(api_key: str, spec: dict, target_bytes: int, timeout_sec: float = 35.0) -> bytes:
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key, http_options={"api_version": "v1alpha"})
    buf = bytearray()
    done_event = asyncio.Event()

    async def receiver(session):
        try:
            async for message in session.receive():
                sc = getattr(message, "server_content", None)
                chunks = getattr(sc, "audio_chunks", None) if sc else None
                if chunks:
                    for ch in chunks:
                        if getattr(ch, "data", None):
                            buf.extend(ch.data)
                            if len(buf) >= target_bytes:
                                done_event.set()
                                return
        except asyncio.CancelledError:
            pass

    async with client.aio.live.music.connect(model="models/lyria-realtime-exp") as session:
        recv_task = asyncio.create_task(receiver(session))
        try:
            await session.set_weighted_prompts(
                prompts=[types.WeightedPrompt(text=spec["prompt"], weight=1.0)]
            )
            await session.set_music_generation_config(
                config=types.LiveMusicGenerationConfig(
                    bpm=spec["bpm"],
                    temperature=1.1,
                    brightness=spec["brightness"],
                    density=spec["density"],
                )
            )
            await session.play()
            await asyncio.wait_for(done_event.wait(), timeout=timeout_sec)
        finally:
            recv_task.cancel()
            try:
                await recv_task
            except BaseException:
                pass

    return bytes(buf[:target_bytes])


def generate_gemini_sports_bgm(out_wav: Path, duration_sec: float) -> tuple[bool, str]:
    """
    Gemini Lyria RealTime (lyria-realtime-exp) で毎回異なるスポーツ・アドベンチャーBGMを生成。
    有料課金事故防止のため無料枠キー(GEMINI_FREE_API_KEY)のみ使用し、有料 GEMINI_API_KEY へはフォールバックしない。
    """
    sample_rate = 48000
    channels = 2
    sampwidth = 2
    target_bytes = int((duration_sec + 1.0) * sample_rate * channels * sampwidth)

    spec = random.choice(SPORTS_ADVENTURE_PROMPTS)
    free_key = (os.environ.get("GEMINI_FREE_API_KEY") or "").strip()
    paid_key = (os.environ.get("GEMINI_API_KEY") or "").strip()
    keys = [("GEMINI_FREE_API_KEY", free_key)] if (free_key and free_key != paid_key) else []
    if not keys:
        print("ℹ️ 無料枠 GEMINI_FREE_API_KEY が未設定（有料キーフォールバック無効）のため、BGMなしでエンコードします。")
        return False, "none"

    for key_name, api_key in keys:
        try:
            print(f"🎵 Gemini Lyria ({key_name}) でスポーツ・アドベンチャーBGM生成中: {spec['style']} (BPM {spec['bpm']})")
            pcm_bytes = asyncio.run(_stream_lyria_pcm(api_key, spec, target_bytes))
            if len(pcm_bytes) < sample_rate * channels * sampwidth * 3:
                raise RuntimeError(f"受信音声が短すぎます ({len(pcm_bytes)} bytes)")

            with wave.open(str(out_wav), "wb") as wf:
                wf.setnchannels(channels)
                wf.setsampwidth(sampwidth)
                wf.setframerate(sample_rate)
                wf.writeframes(pcm_bytes)

            print(f"✅ Gemini Lyria BGM生成完了 ({len(pcm_bytes) / (1024 * 1024):.2f} MB)")
            return True, spec["style"]
        except Exception as e:
            print(f"⚠️ {key_name} での Lyria BGM生成に失敗: {e}")

    return False, "none"


# ----------------- メインエンコード -----------------
def main():
    parser = argparse.ArgumentParser(description="実HP画面＋PPT風モーションXショート動画生成")
    parser.add_argument("--out", default=str(ROOT_DIR / "promo_videos" / "x_promo_short_latest.mp4"))
    parser.add_argument("--meta-out", default="")
    parser.add_argument("--date", default="", help="日付指定テスト用 (YYYY-MM-DD)")
    args = parser.parse_args()

    today = args.date.strip() or get_today_jst()
    data = pick_daily_content(today)
    theme = data["theme"]
    polygons = load_japan_pref_polygons()
    print(f"🗺️ 本日の特集県: {data['focus_pref_name']} ({data['focus_pref_code']}) / theme={theme['name']}")

    fonts = (
        load_font(FONT_BOLD_CANDIDATES, 50),
        load_font(FONT_BOLD_CANDIDATES, 36),
        load_font(FONT_BOLD_CANDIDATES, 26),
        load_font(FONT_MED_CANDIDATES, 20),
    )

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        print("📸 公開HP（大会・地図・ギア・トラベル）の最新画面を撮影中...")
        screens = capture_hp_screenshots(today, tmp / "screens")

        # 特集県の2K絶景背景画像を読み込み（横パン用に幅広サイズで保持）
        pref_img_path = PREF_BG_DIR / f"{data['focus_pref_code']}.webp"
        bg_src_path = pref_img_path if pref_img_path.exists() else HERO_BG_PATH
        if bg_src_path.exists():
            hb = Image.open(bg_src_path).convert("RGB")
            sc = H / hb.height
            hero_wide = hb.resize((max(W, int(hb.width * sc)), H), Image.Resampling.LANCZOS)
            hero_dark = hero_wide.filter(ImageFilter.GaussianBlur(3))
        else:
            hero_wide = make_gradient_bg(theme["bg_top"], theme["bg_bottom"])
            hero_dark = hero_wide

        bg_grad = make_gradient_bg(theme["bg_top"], theme["bg_bottom"])
        prod_img = download_image((data["featured_deal"] or {}).get("image_url", ""))

        # シーン定義 (フレーム数, 描画関数, 次へのトランジション)
        xfade_f = 10  # 0.33秒トランジション
        scenes_spec = [
            (90, lambda p: render_scene_1(p, data, hero_wide, polygons, fonts), "wipe_left"),
            (96, lambda p: render_scene_2(p, data, screens, hero_dark, fonts), "circle_open"),
            (96, lambda p: render_scene_3(p, data, screens, polygons, bg_grad, fonts), "slide_up"),
            (96, lambda p: render_scene_4(p, data, screens, fonts), "blend"),
            (96, lambda p: render_scene_5(p, data, screens, prod_img, bg_grad, fonts), "blend"),
            (84, lambda p: render_scene_6(p, data, screens, hero_dark, fonts), None),
        ]

        total_frames = sum(s[0] for s in scenes_spec) - xfade_f * (len(scenes_spec) - 1)
        duration_sec = total_frames / FPS
        bgm_wav = tmp / "bgm.wav"
        has_bgm, bgm_style = generate_gemini_sports_bgm(bgm_wav, duration_sec=duration_sec)

        out_mp4 = Path(args.out)
        out_mp4.parent.mkdir(parents=True, exist_ok=True)
        ffmpeg = shutil.which("ffmpeg") or imageio_ffmpeg.get_ffmpeg_exe()

        fade_start = max(1.0, duration_sec - 1.6)
        if has_bgm:
            cmd = [
                ffmpeg, "-y",
                "-f", "rawvideo", "-vcodec", "rawvideo",
                "-s", f"{W}x{H}", "-pix_fmt", "rgb24", "-r", str(FPS),
                "-i", "-",
                "-i", str(bgm_wav),
                "-map", "0:v", "-map", "1:a",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
                "-pix_fmt", "yuv420p",
                "-af", f"afade=t=in:st=0:d=0.4,afade=t=out:st={fade_start:.2f}:d=1.6,volume=0.85",
                "-c:a", "aac", "-b:a", "160k",
                "-shortest", "-movflags", "+faststart",
                str(out_mp4),
            ]
        else:
            cmd = [
                ffmpeg, "-y",
                "-f", "rawvideo", "-vcodec", "rawvideo",
                "-s", f"{W}x{H}", "-pix_fmt", "rgb24", "-r", str(FPS),
                "-i", "-",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
                "-pix_fmt", "yuv420p",
                "-movflags", "+faststart",
                str(out_mp4),
            ]

        print(f"🎬 PPT風モーション動画をエンコード中 ({total_frames}フレーム / {duration_sec:.1f}秒)...")
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        assert proc.stdin is not None

        # シーンごとにフレーム生成＆クロスオーバートランジション
        prev_tail_frames: list[Image.Image] = []
        prev_xfade_kind = "blend"

        for idx, (n_frames, render_fn, next_xfade) in enumerate(scenes_spec):
            start_f = xfade_f if idx > 0 else 0
            end_f = n_frames - (xfade_f if next_xfade else 0)

            # 前シーン末尾とのトランジション区間
            if idx > 0:
                for f in range(xfade_f):
                    nxt = render_fn(f / max(1, n_frames - 1))
                    blended = transition_frame(prev_tail_frames[f], nxt, (f + 1) / xfade_f, prev_xfade_kind)
                    proc.stdin.write(blended.tobytes())

            # メイン区間
            for f in range(start_f, end_f):
                frame_img = render_fn(f / max(1, n_frames - 1))
                proc.stdin.write(frame_img.tobytes())

            # 次シーンとのトランジション用末尾フレームを保持
            if next_xfade:
                prev_tail_frames = [
                    render_fn(f / max(1, n_frames - 1))
                    for f in range(end_f, n_frames)
                ]
                prev_xfade_kind = next_xfade

        proc.stdin.close()
        _, stderr_bytes = proc.communicate()
        if proc.returncode != 0:
            raise RuntimeError(f"ffmpeg エンコードエラー: {stderr_bytes.decode('utf-8', errors='ignore')[-500:]}")

    size_mb = out_mp4.stat().st_size / (1024 * 1024)
    print(f"✅ 実HP連動ショート動画完成: {out_mp4} ({size_mb:.2f} MB / theme={theme['name']})")

    if args.meta_out:
        summary = {
            "today": today,
            "theme": theme["name"],
            "bgmStyle": bgm_style,
            "videoPath": str(out_mp4),
            "videoSizeMb": round(size_mb, 2),
            "eventTitle": (data["featured_event"] or {}).get("title", ""),
            "eventHook": data["event_hook"],
            "focusPref": data["focus_pref_name"],
            "focusPrefCount": data["focus_pref_count"],
            "dealTitle": (data["featured_deal"] or {}).get("title", ""),
            "dealHook": data["deal_hook"],
            "travelSaleTitle": (data["featured_sale"] or {}).get("title", ""),
            "travelLiveCount": data["travel_live_count"],
        }
        meta_path = Path(args.meta_out)
        meta_path.parent.mkdir(parents=True, exist_ok=True)
        meta_path.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
