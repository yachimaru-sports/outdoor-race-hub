#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
scripts/generate_x_daily_short.py

HPの全4領域（アウトドア大会・全国マップ・特価ギア商品・トラベルルートハブ）の
最新データと更新情報をもとに、毎日内容・切り口が変わる X（Twitter）向けの
縦型ショート動画（720x1280 / MP4 / 軽快BGM付き）を自動生成します。

使い方:
  python scripts/generate_x_daily_short.py --out /tmp/x_promo_short.mp4 --meta-out /tmp/x_promo_meta.json
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import wave
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "src" / "data"
HERO_BG_PATH = ROOT_DIR / "public" / "hero-bg" / "daily-featured.jpg"

TRAVEL_LOCAL_SALES = ROOT_DIR.parent / "Travel" / "src" / "data" / "sales.json"
TRAVEL_LOCAL_META = ROOT_DIR.parent / "Travel" / "src" / "data" / "meta.json"
TRAVEL_REMOTE_SALES = "https://raw.githubusercontent.com/yachimaru-sports/travel-route-hub/main/src/data/sales.json"
TRAVEL_REMOTE_META = "https://raw.githubusercontent.com/yachimaru-sports/travel-route-hub/main/src/data/meta.json"

W, H = 720, 1280
FPS = 24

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

# JIS都道府県コード (1..47) -> 名称
PREF_CODE_MAP = {
    "北海道": 1, "青森": 2, "岩手": 3, "宮城": 4, "秋田": 5, "山形": 6, "福島": 7,
    "茨城": 8, "栃木": 9, "群馬": 10, "埼玉": 11, "千葉": 12, "東京": 13, "神奈川": 14,
    "新潟": 15, "富山": 16, "石川": 17, "福井": 18, "山梨": 19, "長野": 20, "岐阜": 21,
    "静岡": 22, "愛知": 23, "三重": 24, "滋賀": 25, "京都": 26, "大阪": 27, "兵庫": 28,
    "奈良": 29, "和歌山": 30, "鳥取": 31, "島根": 32, "岡山": 33, "広島": 34, "山口": 35,
    "徳島": 36, "香川": 37, "愛媛": 38, "高知": 39, "福岡": 40, "佐賀": 41, "長崎": 42,
    "熊本": 43, "大分": 44, "宮崎": 45, "鹿児島": 46, "沖縄": 47,
}

# 日替わりカラーテーマ（毎日同じ見た目にならないようにローテーション）
THEMES = [
    {
        "name": "emerald_pulse",
        "accent": (16, 185, 129, 255),
        "accent_soft": (110, 231, 183, 255),
        "badge_bg": (5, 150, 105, 245),
        "bg_top": (6, 22, 38),
        "bg_bottom": (10, 38, 48),
    },
    {
        "name": "sunset_blaze",
        "accent": (249, 115, 22, 255),
        "accent_soft": (253, 186, 116, 255),
        "badge_bg": (234, 88, 12, 245),
        "bg_top": (18, 16, 36),
        "bg_bottom": (38, 22, 28),
    },
    {
        "name": "sky_velocity",
        "accent": (14, 165, 233, 255),
        "accent_soft": (125, 211, 252, 255),
        "badge_bg": (2, 132, 199, 245),
        "bg_top": (7, 24, 48),
        "bg_bottom": (12, 34, 68),
    },
    {
        "name": "crimson_rush",
        "accent": (244, 63, 94, 255),
        "accent_soft": (253, 164, 175, 255),
        "badge_bg": (225, 29, 72, 245),
        "bg_top": (20, 14, 34),
        "bg_bottom": (42, 16, 36),
    },
]


def get_today_jst() -> str:
    jst = timezone(timedelta(hours=9))
    return datetime.now(jst).strftime("%Y-%m-%d")


def day_seed(today: str) -> int:
    digest = hashlib.sha256(today.encode("utf-8")).hexdigest()
    return int(digest[:8], 16)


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
        req = urllib.request.Request(url, headers={"User-Agent": "OutdoorRaceHub-VideoBot/1.0"})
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


def load_japan_dot_grid() -> list[tuple[int, int, int]]:
    grid_path = DATA_DIR / "japanDotGrid.ts"
    if not grid_path.exists():
        return []
    text = grid_path.read_text(encoding="utf-8")
    return [(int(c), int(r), int(p)) for c, r, p in re.findall(r"\[(\d+),(\d+),(\d+)\]", text)]


def pref_to_code(pref: str) -> int | None:
    if not pref:
        return None
    norm = re.sub(r"[都道府県]$", "", pref.strip())
    return PREF_CODE_MAP.get(norm)


def shorten(text: str, max_len: int = 20) -> str:
    t = re.sub(r"（.*?）|\(.*?\)", "", str(text or "")).strip()
    t = re.sub(r"\s+", " ", t)
    return t if len(t) <= max_len else t[: max_len - 1] + "…"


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


def pick_daily_content(today: str) -> dict:
    seed = day_seed(today)
    theme = THEMES[seed % len(THEMES)]

    meta = load_json_safe(DATA_DIR / "meta.json", {})
    changelog = load_json_safe(DATA_DIR / "changelog.json", [])
    events = load_json_safe(DATA_DIR / "events.json", [])
    deals = load_json_safe(DATA_DIR / "deals.json", [])
    gears = load_json_safe(DATA_DIR / "gears.json", [])
    travel_sales, travel_meta = load_travel_data()

    today_logs = [c for c in changelog if c.get("date") == today]
    event_added = next((c for c in today_logs if c.get("type") == "event_added"), None)
    price_drop = next((c for c in today_logs if c.get("type") == "price_drop"), None)
    deal_added = next((c for c in today_logs if c.get("type") == "deal_added"), None)

    upcoming = [e for e in events if (e.get("date") or "") >= today and e.get("entry_status") != "closed"]
    closing_soon = sorted(
        [e for e in upcoming if (e.get("entry_deadline") or "") >= today],
        key=lambda e: e["entry_deadline"],
    )
    newly_added = sorted(
        [e for e in upcoming if e.get("added_at")],
        key=lambda e: e.get("added_at", ""),
        reverse=True,
    )

    # 1. アウトドア大会ピックアップ（当日更新優先、なければ日付ローテーション）
    featured_event = None
    event_hook = "🔥 本日の注目レース"
    if event_added:
        ev_title = event_added.get("title", "").replace("新規大会追加:", "").strip()
        featured_event = next((e for e in upcoming if ev_title and ev_title in e.get("title", "")), None)
        if featured_event:
            event_hook = "🆕 本日新規追加の大会！"

    if not featured_event and closing_soon and (seed % 2 == 0 or not newly_added):
        idx = seed % min(3, len(closing_soon))
        featured_event = closing_soon[idx]
        event_hook = "⏳ まもなく申込締切！"
    elif not featured_event and newly_added:
        idx = seed % min(4, len(newly_added))
        featured_event = newly_added[idx]
        event_hook = "✨ 新着・注目レース"
    elif not featured_event and upcoming:
        featured_event = upcoming[seed % len(upcoming)]

    # 2. 全国マップ注目エリア（都道府県別開催数トップ5から日替わり）
    pref_counts = Counter(e.get("prefecture", "") for e in upcoming if e.get("prefecture"))
    top_prefs = pref_counts.most_common(6)
    focus_pref_name, focus_pref_count = ("長野県", 0)
    if featured_event and featured_event.get("prefecture") and seed % 2 == 1:
        focus_pref_name = featured_event["prefecture"]
        focus_pref_count = pref_counts.get(focus_pref_name, 1)
    elif top_prefs:
        focus_pref_name, focus_pref_count = top_prefs[seed % len(top_prefs)]

    # 3. 特価ギア・商品ピックアップ（値下げ・新着・高割引から日替わり）
    featured_deal = None
    deal_hook = "🏷️ 本日の特価ギア"
    target_gear_id = (price_drop or {}).get("gearId") or (deal_added or {}).get("gearId")
    if target_gear_id:
        featured_deal = next((d for d in deals if d.get("id") == target_gear_id), None)
        if price_drop:
            deal_hook = "🔥 本日の値下げ検知！"
        elif deal_added:
            deal_hook = "🆕 新着・特価ギア発掘！"

    if not featured_deal and deals:
        sorted_deals = sorted(deals, key=lambda d: (d.get("discount_rate") or 0), reverse=True)
        pool = sorted_deals[: min(6, len(sorted_deals))]
        featured_deal = pool[seed % len(pool)]
        deal_hook = f"💥 最大級 {featured_deal.get('discount_rate', 0)}%OFF！"
    elif not featured_deal and gears:
        featured_deal = gears[seed % len(gears)]
        deal_hook = "🎒 必携おすすめギア"

    # 4. トラベルルートハブ（開催中・間近セールから日替わり）
    live_sales = []
    for s in travel_sales:
        st = s.get("startDate", "")
        en = s.get("endDate", "")
        if st and en and st <= today <= en:
            live_sales.append(s)
    if not live_sales:
        live_sales = [s for s in travel_sales if (s.get("endDate") or "") >= today]
    if not live_sales:
        live_sales = travel_sales

    featured_sale = live_sales[seed % len(live_sales)] if live_sales else None
    live_sales_count = travel_meta.get("liveSalesCount") or len(live_sales)

    return {
        "today": today,
        "seed": seed,
        "theme": theme,
        "events_count": meta.get("events_count") or len(events),
        "deals_count": meta.get("deals_count") or len(deals),
        "event_hook": event_hook,
        "featured_event": featured_event,
        "closing_count": len([e for e in upcoming if e.get("entry_status") == "closing_soon"]),
        "pref_counts": pref_counts,
        "focus_pref_name": focus_pref_name,
        "focus_pref_count": focus_pref_count,
        "deal_hook": deal_hook,
        "featured_deal": featured_deal,
        "travel_live_count": live_sales_count,
        "featured_sale": featured_sale,
    }


def make_gradient_bg(top_rgb: tuple[int, int, int], bot_rgb: tuple[int, int, int]) -> Image.Image:
    img = Image.new("RGB", (W, H))
    draw = ImageDraw.Draw(img)
    for y in range(H):
        r = int(top_rgb[0] + (bot_rgb[0] - top_rgb[0]) * y / H)
        g = int(top_rgb[1] + (bot_rgb[1] - top_rgb[1]) * y / H)
        b = int(top_rgb[2] + (bot_rgb[2] - top_rgb[2]) * y / H)
        draw.line([(0, y), (W, y)], fill=(r, g, b))
    return img


def draw_shadow_text(draw: ImageDraw.ImageDraw, pos, text: str, font, fill=(255, 255, 255, 255), anchor="lt"):
    x, y = pos
    draw.text((x + 2, y + 3), text, font=font, fill=(0, 0, 0, 190), anchor=anchor)
    draw.text((x, y), text, font=font, fill=fill, anchor=anchor)


def draw_top_bar(draw: ImageDraw.ImageDraw, today: str, page_label: str, theme: dict, f_bold, f_med):
    mmdd = today[5:].replace("-", "/")
    draw.rounded_rectangle((36, 44, W - 36, 108), radius=32, fill=(10, 18, 34, 215), outline=theme["accent"], width=2)
    draw_shadow_text(draw, (64, 76), "OUTDOOR RACE HUB", f_bold, fill=(255, 255, 255, 255), anchor="lm")
    draw.rounded_rectangle((465, 56, W - 50, 96), radius=20, fill=theme["badge_bg"])
    draw_shadow_text(draw, (568, 76), f"{mmdd} {page_label}", f_med, fill=(255, 255, 255, 255), anchor="mm")


def download_image(url: str) -> Image.Image | None:
    if not url:
        return None
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = resp.read()
        return Image.open(io.BytesIO(data)).convert("RGBA")
    except Exception:
        return None


def build_scene_1_outdoor(data: dict, f_xl, f_lg, f_md, f_sm) -> Image.Image:
    theme = data["theme"]
    if HERO_BG_PATH.exists():
        bg = Image.open(HERO_BG_PATH).convert("RGB")
        scale = max(W / bg.width, H / bg.height) * 1.06
        nw, nh = int(bg.width * scale), int(bg.height * scale)
        bg = bg.resize((nw, nh), Image.Resampling.LANCZOS)
        left, top = (nw - W) // 2, (nh - H) // 2
        bg = bg.crop((left, top, left + W, top + H)).convert("RGBA")
    else:
        bg = make_gradient_bg(theme["bg_top"], theme["bg_bottom"]).convert("RGBA")

    overlay = Image.new("RGBA", (W, H), (6, 14, 28, 125))
    img = Image.alpha_composite(bg, overlay)
    draw = ImageDraw.Draw(img)

    draw_top_bar(draw, data["today"], "毎朝6時更新", theme, f_md, f_sm)

    # 中央フック
    draw.rounded_rectangle((48, 220, W - 48, 300), radius=20, fill=theme["badge_bg"])
    draw_shadow_text(draw, (W // 2, 260), data["event_hook"], f_lg, anchor="mm")

    draw_shadow_text(draw, (W // 2, 375), f"国内 {data['events_count']} 大会を", f_xl, anchor="mm")
    draw_shadow_text(draw, (W // 2, 445), "毎朝自動で最新化！", f_xl, fill=theme["accent_soft"], anchor="mm")

    # 大会カード
    ev = data["featured_event"]
    draw.rounded_rectangle((40, 560, W - 40, 1070), radius=28, fill=(10, 18, 36, 225), outline=theme["accent"], width=3)
    if ev:
        lines = wrap_lines(ev.get("title", "注目のアウトドア大会"), max_chars=15, max_lines=2)
        y = 635
        for ln in lines:
            draw_shadow_text(draw, (W // 2, y), ln, f_lg, anchor="mm")
            y += 54

        dt = ev.get("date", "日程確認中")
        pref = ev.get("prefecture", "全国")
        dist = ev.get("distance_km")
        dist_str = f" / {dist}km" if dist else ""
        dl = ev.get("entry_deadline") or "エントリー受付中"

        draw.rounded_rectangle((75, 790, W - 75, 865), radius=16, fill=(255, 255, 255, 22))
        draw_shadow_text(draw, (W // 2, 828), f"📅 開催: {dt}  📍 {pref}{dist_str}", f_md, fill=(226, 232, 240, 255), anchor="mm")

        draw.rounded_rectangle((75, 895, W - 75, 975), radius=16, fill=(220, 38, 38, 210))
        draw_shadow_text(draw, (W // 2, 935), f"⏰ 申込締切: {dl}", f_md, fill=(255, 255, 255, 255), anchor="mm")

        draw_shadow_text(draw, (W // 2, 1025), "大会一覧ページで詳細・公式リンク公開中", f_sm, fill=theme["accent_soft"], anchor="mm")

    draw_shadow_text(draw, (W // 2, 1185), "トレラン・マラソン・ロングライド完全網羅", f_sm, fill=(203, 213, 225, 255), anchor="mm")
    return img.convert("RGB")


def build_scene_2_map(data: dict, dot_grid: list[tuple[int, int, int]], f_xl, f_lg, f_md, f_sm) -> Image.Image:
    theme = data["theme"]
    img = make_gradient_bg(theme["bg_top"], theme["bg_bottom"]).convert("RGBA")
    draw = ImageDraw.Draw(img)

    draw_top_bar(draw, data["today"], "全国マップ", theme, f_md, f_sm)

    draw.rounded_rectangle((48, 145, 360, 200), radius=16, fill=theme["badge_bg"])
    draw_shadow_text(draw, (204, 172), "🗺️ 全国大会マップ", f_md, anchor="mm")
    draw_shadow_text(draw, (48, 232), "開催エリアが一目でわかる！", f_lg, anchor="lt")

    # ドット日本地図カード
    draw.rounded_rectangle((40, 305, W - 40, 960), radius=28, fill=(8, 16, 32, 220), outline=(56, 189, 248, 140), width=2)

    focus_code = pref_to_code(data["focus_pref_name"])
    # 開催数がある都道府県コードを集合化
    active_codes = set()
    for p_name, cnt in data["pref_counts"].items():
        if cnt > 0:
            c = pref_to_code(p_name)
            if c:
                active_codes.add(c)

    map_left, map_top = 86, 345
    cell = 9.6
    focus_points = []
    for col, row, pcode in dot_grid:
        cx = map_left + col * cell
        cy = map_top + row * cell
        if pcode == focus_code:
            focus_points.append((cx, cy))
            draw.ellipse((cx - 5, cy - 5, cx + 5, cy + 5), fill=(251, 191, 36, 255))
        elif pcode in active_codes:
            draw.ellipse((cx - 3.6, cy - 3.6, cx + 3.6, cy + 3.6), fill=theme["accent"])
        else:
            draw.ellipse((cx - 2.8, cy - 2.8, cx + 2.8, cy + 2.8), fill=(71, 85, 105, 170))

    # 注目エリアのピン強調
    if focus_points:
        px = sum(p[0] for p in focus_points) / len(focus_points)
        py = sum(p[1] for p in focus_points) / len(focus_points)
        draw.ellipse((px - 28, py - 28, px + 28, py + 28), outline=(251, 191, 36, 200), width=3)
        draw.ellipse((px - 16, py - 16, px + 16, py + 16), fill=(245, 158, 11, 240), outline=(255, 255, 255, 255), width=2)

    # 注目エリア吹き出しカード
    draw.rounded_rectangle((40, 990, W - 40, 1170), radius=24, fill=(15, 23, 42, 235), outline=(251, 191, 36, 220), width=2)
    draw_shadow_text(draw, (W // 2, 1045), f"📍 本日の注目エリア：{data['focus_pref_name']}", f_lg, fill=(253, 224, 71, 255), anchor="mm")
    draw_shadow_text(draw, (W // 2, 1110), f"受付中 {data['focus_pref_count']}大会 掲載中（47都道府県対応）", f_md, fill=(226, 232, 240, 255), anchor="mm")

    return img.convert("RGB")


def build_scene_3_gear(data: dict, f_xl, f_lg, f_md, f_sm) -> Image.Image:
    theme = data["theme"]
    img = make_gradient_bg(theme["bg_top"], theme["bg_bottom"]).convert("RGBA")
    draw = ImageDraw.Draw(img)

    draw_top_bar(draw, data["today"], "特価ギア速報", theme, f_md, f_sm)

    draw.rounded_rectangle((48, 145, 420, 205), radius=16, fill=(225, 29, 72, 245))
    draw_shadow_text(draw, (234, 175), data["deal_hook"], f_md, anchor="mm")

    deal = data["featured_deal"] or {}
    title_lines = wrap_lines(deal.get("title", "トレラン・マラソン必携ギア"), max_chars=16, max_lines=2)
    y = 240
    for ln in title_lines:
        draw_shadow_text(draw, (W // 2, y), ln, f_lg, anchor="mm")
        y += 50

    # 商品画像白カード
    draw.rounded_rectangle((70, 365, W - 70, 845), radius=32, fill=(255, 255, 255, 255), outline=theme["accent"], width=4)
    prod_img = download_image(deal.get("image_url", ""))
    if prod_img:
        box_w, box_h = (W - 180), 430
        scale = min(box_w / prod_img.width, box_h / prod_img.height)
        nw, nh = int(prod_img.width * scale), int(prod_img.height * scale)
        prod_resized = prod_img.resize((nw, nh), Image.Resampling.LANCZOS)
        px = (W - nw) // 2
        py = 365 + (480 - nh) // 2
        img.paste(prod_resized, (px, py), prod_resized)
    else:
        draw_shadow_text(draw, (W // 2, 605), "🎒 OUTDOOR GEAR", f_xl, fill=(30, 41, 59, 255), anchor="mm")

    # 価格＆割引カード
    draw.rounded_rectangle((40, 880, W - 40, 1145), radius=26, fill=(10, 18, 36, 235), outline=(244, 63, 94, 220), width=3)
    price = deal.get("price")
    orig = deal.get("original_price")
    disc = deal.get("discount_rate")
    if disc and orig and price:
        draw_shadow_text(draw, (W // 2, 935), f"通常 ¥{orig:,} → 特価 ¥{price:,}", f_lg, fill=(255, 255, 255, 255), anchor="mm")
        draw.rounded_rectangle((170, 985, W - 170, 1060), radius=36, fill=(225, 29, 72, 255))
        draw_shadow_text(draw, (W // 2, 1022), f"🔥 {disc}% OFF！", f_lg, fill=(255, 255, 255, 255), anchor="mm")
    elif price:
        draw_shadow_text(draw, (W // 2, 975), f"実売価格 ¥{price:,}", f_xl, fill=(253, 224, 71, 255), anchor="mm")

    draw_shadow_text(draw, (W // 2, 1105), f"全 {data['deals_count']} 品を毎日実測チェック中", f_sm, fill=(203, 213, 225, 255), anchor="mm")
    return img.convert("RGB")


def build_scene_4_travel(data: dict, f_xl, f_lg, f_md, f_sm) -> Image.Image:
    theme = data["theme"]
    img = make_gradient_bg((7, 22, 46), (12, 40, 78)).convert("RGBA")
    draw = ImageDraw.Draw(img)

    draw_top_bar(draw, data["today"], "トラベル比較", theme, f_md, f_sm)

    draw.rounded_rectangle((48, 145, 440, 205), radius=16, fill=(2, 132, 199, 245))
    draw_shadow_text(draw, (244, 175), "✈️ TRAVEL ROUTE HUB", f_md, anchor="mm")

    draw_shadow_text(draw, (W // 2, 270), "遠征の移動＆宿を", f_xl, anchor="mm")
    draw_shadow_text(draw, (W // 2, 340), "4交通一括比較！", f_xl, fill=(125, 211, 252, 255), anchor="mm")

    # 4交通ピル
    modes = [("✈️ 飛行機", 55), ("🚄 JR・新幹線", 225), ("🚌 高速バス", 395), ("🚗 自家用車", 565)]
    for label, x0 in modes:
        draw.rounded_rectangle((x0 - 15, 420, x0 + 135, 480), radius=14, fill=(255, 255, 255, 28), outline=(125, 211, 252, 160), width=1)
        draw_shadow_text(draw, (x0 + 60, 450), label, f_sm, anchor="mm")

    # セール速報カード
    draw.rounded_rectangle((40, 540, W - 40, 1080), radius=28, fill=(10, 22, 44, 230), outline=(56, 189, 248, 220), width=3)
    draw.rounded_rectangle((110, 585, W - 110, 650), radius=32, fill=(225, 29, 72, 245))
    draw_shadow_text(draw, (W // 2, 617), f"🔥 開催中セール {data['travel_live_count']}件！", f_lg, anchor="mm")

    sale = data["featured_sale"] or {}
    provider = sale.get("provider") or "各社公式セール"
    sale_title = sale.get("title") or "航空券・新幹線・宿の早期割引をチェック"
    end_dt = sale.get("endDate") or ""
    headline = sale.get("headline") or "最安・最速ルートと予約開始日を自動連動！"

    draw_shadow_text(draw, (W // 2, 710), f"【{provider}】", f_md, fill=(125, 211, 252, 255), anchor="mm")
    for idx, ln in enumerate(wrap_lines(sale_title, max_chars=16, max_lines=2)):
        draw_shadow_text(draw, (W // 2, 775 + idx * 52), ln, f_lg, anchor="mm")

    draw.rounded_rectangle((75, 900, W - 75, 975), radius=16, fill=(255, 255, 255, 20))
    for idx, ln in enumerate(wrap_lines(headline, max_chars=24, max_lines=1)):
        draw_shadow_text(draw, (W // 2, 938), ln, f_sm, fill=(226, 232, 240, 255), anchor="mm")

    if end_dt:
        draw_shadow_text(draw, (W // 2, 1025), f"⏰ 終了予定: {end_dt}（詳細・予約リンク公開中）", f_sm, fill=(253, 224, 71, 255), anchor="mm")

    draw_shadow_text(draw, (W // 2, 1170), "大会ページから会場までの最安ルートへ直結！", f_sm, fill=(186, 230, 253, 255), anchor="mm")
    return img.convert("RGB")


def build_scene_5_cta(data: dict, f_xl, f_lg, f_md, f_sm) -> Image.Image:
    theme = data["theme"]
    img = make_gradient_bg(theme["bg_top"], theme["bg_bottom"]).convert("RGBA")
    draw = ImageDraw.Draw(img)

    draw_top_bar(draw, data["today"], "ALL-IN-ONE", theme, f_md, f_sm)

    draw_shadow_text(draw, (W // 2, 225), "次の遠征と挑戦を", f_xl, anchor="mm")
    draw_shadow_text(draw, (W // 2, 300), "これ1つで完結！", f_xl, fill=theme["accent_soft"], anchor="mm")

    cards = [
        ("🏔️ 大会一覧", f"国内 {data['events_count']} 大会の締切・必携品"),
        ("🗺️ 全国マップ", "47都道府県の開催地を直感検索"),
        ("🎒 特価ギア", f"毎日実測の値下げ品 {data['deals_count']} 件"),
        ("✈️ トラベル比較", f"4交通＆セール {data['travel_live_count']} 件を連動"),
    ]
    y = 400
    for title, desc in cards:
        draw.rounded_rectangle((48, y, W - 48, y + 115), radius=22, fill=(15, 23, 42, 220), outline=theme["accent"], width=2)
        draw_shadow_text(draw, (82, y + 36), title, f_md, fill=theme["accent_soft"], anchor="lm")
        draw_shadow_text(draw, (82, y + 80), desc, f_sm, fill=(241, 245, 249, 255), anchor="lm")
        y += 135

    draw.rounded_rectangle((64, 990, W - 64, 1085), radius=45, fill=theme["badge_bg"])
    draw_shadow_text(draw, (W // 2, 1037), "👇 リンクはポスト本文からチェック！", f_lg, anchor="mm")
    draw_shadow_text(draw, (W // 2, 1145), "毎朝6時自動更新 | OUTDOOR RACE HUB", f_sm, fill=(203, 213, 225, 255), anchor="mm")
    return img.convert("RGB")


def generate_upbeat_bgm(out_wav: Path, duration_sec: float = 15.6, sample_rate: int = 22050):
    """爽やかで軽快な短いシンセビートBGM（約15秒・フェードアウト付き）を無料生成"""
    n_samples = int(duration_sec * sample_rate)
    # 軽快なコード進行 (C - G - Am - F)
    chords = [
        (261.63, 329.63, 392.00),
        (196.00, 246.94, 293.66),
        (220.00, 261.63, 329.63),
        (174.61, 220.00, 261.63),
    ]
    beat_sec = 0.5  # BPM 120

    frames = bytearray()
    for i in range(n_samples):
        t = i / sample_rate
        chord_idx = int(t / 2.0) % len(chords)
        freqs = chords[chord_idx]
        beat_pos = (t % beat_sec) / beat_sec

        # パッド＋アルペジオ風の優しいサイン波
        pad = sum(math.sin(2 * math.pi * f * t) for f in freqs) / 3.0
        arp_freq = freqs[int(t / 0.25) % 3] * 2.0
        arp_env = math.exp(-beat_pos * 5.5)
        arp = math.sin(2 * math.pi * arp_freq * t) * arp_env * 0.45

        # 軽いキック風リズム
        kick_env = math.exp(-beat_pos * 18.0)
        kick = math.sin(2 * math.pi * (95.0 * math.exp(-beat_pos * 8.0) + 45.0) * t) * kick_env * 0.35

        # 全体エンベロープ（最初0.3sフェードイン、最後1.5sフェードアウト）
        env = 1.0
        if t < 0.3:
            env = t / 0.3
        elif t > duration_sec - 1.5:
            env = max(0.0, (duration_sec - t) / 1.5)

        val = (pad * 0.28 + arp + kick) * env * 0.28
        s16 = max(-32767, min(32767, int(val * 32767)))
        frames.extend(s16.to_bytes(2, byteorder="little", signed=True))

    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(bytes(frames))


def encode_video(scenes: list[Image.Image], out_mp4: Path):
    ffmpeg = shutil.which("ffmpeg") or imageio_ffmpeg.get_ffmpeg_exe()
    out_mp4.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        img_paths = []
        for idx, sc in enumerate(scenes, start=1):
            p = tmp / f"scene_{idx}.png"
            sc.save(p, format="PNG")
            img_paths.append(p)

        bgm_wav = tmp / "bgm.wav"
        generate_upbeat_bgm(bgm_wav, duration_sec=15.4)

        # 各シーン3.4秒（0.4秒クロスフェード × 4回 = 合計約15.4秒）
        # 軽いズームアニメーション付きで静止画っぽさをなくす
        cmd = [ffmpeg, "-y"]
        for p in img_paths:
            cmd.extend(["-loop", "1", "-t", "3.4", "-i", str(p)])
        cmd.extend(["-i", str(bgm_wav)])

        fc_parts = []
        for i in range(len(scenes)):
            fc_parts.append(
                f"[{i}:v]scale=792:1408,zoompan=z='min(zoom+0.0012,1.08)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=82:s=720x1280:fps={FPS},setsar=1,format=yuv420p[v{i}]"
            )

        # クロスフェード連結
        fc_parts.append("[v0][v1]xfade=transition=slideleft:duration=0.4:offset=3.0[x01]")
        fc_parts.append("[x01][v2]xfade=transition=fade:duration=0.4:offset=6.0[x02]")
        fc_parts.append("[x02][v3]xfade=transition=slideleft:duration=0.4:offset=9.0[x03]")
        fc_parts.append("[x03][v4]xfade=transition=fade:duration=0.4:offset=12.0[vout]")

        filter_complex = ";".join(fc_parts)

        cmd.extend([
            "-filter_complex", filter_complex,
            "-map", "[vout]",
            "-map", f"{len(scenes)}:a",
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", "26",
            "-pix_fmt", "yuv420p",
            "-c:a", "aac",
            "-b:a", "96k",
            "-shortest",
            "-movflags", "+faststart",
            str(out_mp4),
        ])

        subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)


def main():
    parser = argparse.ArgumentParser(description="HP全4ページ連動の日替わりXショート動画生成")
    parser.add_argument("--out", default=str(ROOT_DIR / "promo_videos" / "x_promo_short_latest.mp4"))
    parser.add_argument("--meta-out", default="")
    args = parser.parse_args()

    today = get_today_jst()
    data = pick_daily_content(today)
    dot_grid = load_japan_dot_grid()

    f_xl = load_font(FONT_BOLD_CANDIDATES, 54)
    f_lg = load_font(FONT_BOLD_CANDIDATES, 38)
    f_md = load_font(FONT_BOLD_CANDIDATES, 28)
    f_sm = load_font(FONT_MED_CANDIDATES, 22)

    scenes = [
        build_scene_1_outdoor(data, f_xl, f_lg, f_md, f_sm),
        build_scene_2_map(data, dot_grid, f_xl, f_lg, f_md, f_sm),
        build_scene_3_gear(data, f_xl, f_lg, f_md, f_sm),
        build_scene_4_travel(data, f_xl, f_lg, f_md, f_sm),
        build_scene_5_cta(data, f_xl, f_lg, f_md, f_sm),
    ]

    out_mp4 = Path(args.out)
    encode_video(scenes, out_mp4)
    size_mb = out_mp4.stat().st_size / (1024 * 1024)
    print(f"🎬 ショート動画を生成しました: {out_mp4} ({size_mb:.2f} MB / theme={data['theme']['name']})")

    if args.meta_out:
        summary = {
            "today": today,
            "theme": data["theme"]["name"],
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
