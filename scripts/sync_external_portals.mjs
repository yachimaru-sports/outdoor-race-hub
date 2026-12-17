/**
 * scripts/sync_external_portals.mjs
 *
 * 人力企画（outdoor-sports.info）および トレイルランナー.JP（trailrunner.jp/taikai.html）から
 * 今後の大会情報を取得し、重複排除のうえ src/data/events.json へ安全にマージするスクリプト。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeRaceTitle, isSameOrOverlappingDate } from './audit-duplicates.mjs';
import { appendChangelog, nowJstParts } from './lib/changelog.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const EVENTS_PATH = path.join(ROOT_DIR, 'src', 'data', 'events.json');
const META_PATH = path.join(ROOT_DIR, 'src', 'data', 'meta.json');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// 日本時間 (JST) の今日の日付 YYYY-MM-DD
function getTodayJst() {
  const now = new Date(Date.now() + 9 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

// 都道府県名 -> 地方名マッピング
const PREF_TO_REGION = {
  '北海道': '北海道',
  '青森県': '東北', '岩手県': '東北', '宮城県': '東北', '秋田県': '東北', '山形県': '東北', '福島県': '東北',
  '茨城県': '関東', '栃木県': '関東', '群馬県': '関東', '埼玉県': '関東', '千葉県': '関東', '東京都': '関東', '神奈川県': '関東',
  '新潟県': '甲信越・北陸', '富山県': '甲信越・北陸', '石川県': '甲信越・北陸', '福井県': '甲信越・北陸', '山梨県': '甲信越・北陸', '長野県': '甲信越・北陸',
  '岐阜県': '東海', '静岡県': '東海', '愛知県': '東海', '三重県': '東海',
  '滋賀県': '関西', '京都府': '関西', '大阪府': '関西', '兵庫県': '関西', '奈良県': '関西', '和歌山県': '関西',
  '鳥取県': '中国', '島根県': '中国', '岡山県': '中国', '広島県': '中国', '山口県': '中国',
  '徳島県': '四国', '香川県': '四国', '愛媛県': '四国', '高知県': '四国',
  '福岡県': '九州', '佐賀県': '九州', '長崎県': '九州', '熊本県': '九州', '大分県': '九州', '宮崎県': '九州', '鹿児島県': '九州', '沖縄県': '九州',
};

function normalizePrefecture(shortName) {
  if (!shortName) return '全国';
  const clean = shortName.split(/[･・/]/)[0].trim();
  if (clean === '北海道') return '北海道';
  if (clean === '東京') return '東京都';
  if (clean === '大阪') return '大阪府';
  if (clean === '京都') return '京都府';
  if (/[都道府県]$/.test(clean)) return clean;
  for (const full of Object.keys(PREF_TO_REGION)) {
    if (full.startsWith(clean)) return full;
  }
  return clean;
}

const DEFAULT_TRAIL_GEAR = [
  { name: 'トレイルランニングシューズ・ザック', category: 'ギア' },
  { name: 'レインジャケット（防風・防水シェル）', category: 'ウェア' },
  { name: '水分・行動食・マイカップ', category: '補給' },
  { name: 'ファーストエイドキット・携帯電話・保険証', category: 'エイド' },
];

const DEFAULT_ROGAINING_GEAR = [
  { name: 'コンパス・デジタルカメラ（またはスマホ）', category: 'ナビゲーション' },
  { name: '防寒着・雨具・行動食・水分', category: 'ウェア' },
  { name: '緊急連絡用携帯電話・ライト・救急セット', category: 'エイド' },
];

/**
 * HTMLテキストの正規化
 */
function stripHtml(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#8217;/g, "'")
    .replace(/&#038;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 既存大会の会場座標（lat/lng/coordPrecision）を保持しつつ新しい会場情報を反映
 */
function mergeVenuePreservingCoords(existingVenue, incomingVenue) {
  const merged = { ...(existingVenue || {}), ...(incomingVenue || {}) };
  if (existingVenue?.lat != null && existingVenue?.lng != null) {
    merged.lat = existingVenue.lat;
    merged.lng = existingVenue.lng;
    if (existingVenue.coordPrecision) {
      merged.coordPrecision = existingVenue.coordPrecision;
    }
  }
  return merged;
}

/**
 * 既存リストとの重複チェック（タイトル正規化 + 日付近接）
 */
function findDuplicateIndex(events, candidate) {
  const normCand = normalizeRaceTitle(candidate.title);
  const candTime = new Date(candidate.date).getTime();
  const candEntry = (candidate.links?.entry || '').replace(/\?.*$/, '').replace(/\/+$/, '');

  for (let i = 0; i < events.length; i++) {
    const ex = events[i];
    if (ex.id === candidate.id) return i;
    if (candidate.links?.official && ex.links?.official === candidate.links.official && !candidate.links.official.includes('trailrunner.jp/taikai')) {
      return i;
    }
    const exEntry = (ex.links?.entry || '').replace(/\?.*$/, '').replace(/\/+$/, '');
    if (candEntry && exEntry && candEntry === exEntry) {
      return i;
    }

    const normEx = normalizeRaceTitle(ex.title);
    if (!normCand || !normEx) continue;

    const titleMatch =
      normCand === normEx ||
      (normCand.length >= 5 && normEx.includes(normCand)) ||
      (normEx.length >= 5 && normCand.includes(normEx));

    if (titleMatch) {
      if (isSameOrOverlappingDate(ex.date, candidate.date)) return i;
      const diffDays = Math.abs(new Date(ex.date).getTime() - candTime) / 86400000;
      if (diffDays <= 14 && ex.prefecture === candidate.prefecture) {
        return i;
      }
    }
  }
  return -1;
}

/**
 * 1. 人力企画（outdoor-sports.info）の今後のレース定義・ステータス同期
 */
async function buildJinrikiEvents(todayStr) {
  let listText = '';
  try {
    const res = await fetch('https://www.outdoor-sports.info/races-events', {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      listText = stripHtml(await res.text());
    }
  } catch (e) {
    console.warn('⚠️ 人力企画一覧ページの取得に失敗（内蔵マスターで続行）:', e.message);
  }

  const races = [
    {
      id: 'jinriki-zensouyama-2026',
      category: 'trail',
      subCategory: '6時間耐久トレイル＆坐禅',
      elements: ['トレック', '耐久'],
      title: '禅僧山 TRAIL RUNNING & MEDITATION 2026（徳島・海陽町 城満寺）',
      date: '2026-11-23',
      month: 11,
      region: '四国',
      prefecture: '徳島県',
      distance_km: 30,
      elevation_m: 1200,
      entry_fee: '5,000円',
      entry_status: listText.includes('禅僧山') && listText.includes('締切') ? 'closed' : 'closing_soon',
      entry_start_date: '2026-09-01',
      entry_deadline: '2026-11-18',
      links: {
        official: 'https://www.outdoor-sports.info/zensouyama',
        entry: 'https://www.outdoor-sports.info/zensouyama',
        review: null,
        sns: null,
        verified: true,
        verified_at: todayStr,
      },
      mandatory_gear: DEFAULT_TRAIL_GEAR,
      venue: {
        name: '曹洞宗 城満寺（徳島県海部郡海陽町吉田）',
        mapQuery: '徳島県海部郡海陽町 城満寺',
      },
      source: {
        portalName: '人力企画',
        portalUrl: 'https://www.outdoor-sports.info/races-events',
      },
      added_at: todayStr,
      updated_at: todayStr,
    },
    {
      id: 'senba-sea-cliff-trail-2027',
      category: 'trail',
      subCategory: '太平洋断崖コースタルトレイル',
      elements: ['トレック'],
      title: '千羽海崖（せんばかいがい）トレイルランニングレース 2027（徳島・美波町）',
      date: '2027-01-24',
      month: 1,
      region: '四国',
      prefecture: '徳島県',
      distance_km: 50,
      elevation_m: 2600,
      entry_fee: '11,000円',
      entry_status: 'open',
      entry_start_date: '2026-10-06',
      entry_deadline: '2026-12-05',
      links: {
        official: 'https://www.outdoor-sports.info/senba-coastal-cliff',
        entry: 'https://www.outdoor-sports.info/senba-coastal-cliff',
        review: null,
        sns: null,
        verified: true,
        verified_at: todayStr,
      },
      mandatory_gear: [
        { name: 'レインジャケットまたは防風シェル', category: 'ウェア' },
        { name: 'エマージェンシーシート・ホイッスル・保険証コピー', category: 'エイド' },
        { name: '水分500ml〜1.0L以上・行動食・マイカップ', category: '補給' },
        { name: 'トレイルランニングシューズ＆トレランザック', category: 'ギア' },
      ],
      venue: {
        name: '美波町立由岐中学校体育館（徳島県海部郡美波町西由岐山際1）',
        mapQuery: '徳島県美波町 由岐中学校',
      },
      source: {
        portalName: '人力企画',
        portalUrl: 'https://www.outdoor-sports.info/races-events',
      },
      updated_at: todayStr,
    },
    {
      id: 'jinriki-tsunomine-vertical-2027',
      category: 'trail',
      subCategory: 'バーティカル（参道登山競走）',
      elements: ['バーティカル', 'スカイランニング'],
      title: '津峯神社参道競走 2027（第4回・四国スカイランニングシリーズ）',
      date: '2027-02-14',
      month: 2,
      region: '四国',
      prefecture: '徳島県',
      distance_km: 6,
      elevation_m: 850,
      entry_fee: '2,200円〜6,300円',
      entry_status: 'open',
      entry_start_date: '2026-11-01',
      entry_deadline: '2027-02-01',
      links: {
        official: 'https://www.outdoor-sports.info/tsunomine-vertical',
        entry: 'https://www.outdoor-sports.info/tsunomine-vertical',
        review: null,
        sns: null,
        verified: true,
        verified_at: todayStr,
      },
      mandatory_gear: DEFAULT_TRAIL_GEAR,
      venue: {
        name: '津峯山・津峯神社（徳島県阿南市）',
        mapQuery: '徳島県阿南市 津峯神社',
      },
      source: {
        portalName: '人力企画',
        portalUrl: 'https://www.outdoor-sports.info/races-events',
      },
      added_at: todayStr,
      updated_at: todayStr,
    },
    {
      id: 'jinriki-takabagamori-skyrace-2027',
      category: 'trail',
      subCategory: 'ショートスカイ（スカイランニング）',
      elements: ['スカイランニング', 'トレック'],
      title: '鷹羽ヶ森スカイレース 2027（第5回・高知 いの町）',
      date: '2027-03-07',
      month: 3,
      region: '四国',
      prefecture: '高知県',
      distance_km: 8.2,
      elevation_m: 890,
      entry_fee: '7,000円',
      entry_status: 'open',
      entry_start_date: '2026-11-01',
      entry_deadline: '2027-02-22',
      links: {
        official: 'https://www.outdoor-sports.info/takabagamori-skyrace',
        entry: 'https://www.outdoor-sports.info/takabagamori-skyrace',
        review: null,
        sns: null,
        verified: true,
        verified_at: todayStr,
      },
      mandatory_gear: DEFAULT_TRAIL_GEAR,
      venue: {
        name: '道の駅 土佐和紙工芸村「くらうど」（高知県吾川郡いの町鹿敷1226）',
        mapQuery: '高知県いの町 土佐和紙工芸村くらうど',
      },
      source: {
        portalName: '人力企画',
        portalUrl: 'https://www.outdoor-sports.info/races-events',
      },
      added_at: todayStr,
      updated_at: todayStr,
    },
    {
      id: 'jinriki-symboltower-stairclimbing-2027',
      category: 'trail',
      subCategory: 'ステアクライミング（792段・150m）',
      elements: ['階段・バーティカル', 'スカイランニング'],
      title: '高松シンボルタワー ステアクライミング 2027（第5回・香川）',
      date: '2027-03-14',
      month: 3,
      region: '四国',
      prefecture: '香川県',
      distance_km: 1,
      elevation_m: 150,
      entry_fee: '4,000円〜5,500円',
      entry_status: 'open',
      entry_start_date: '2026-11-01',
      entry_deadline: '2027-03-01',
      links: {
        official: 'https://www.outdoor-sports.info/symboltower-stairclimbing',
        entry: 'https://www.outdoor-sports.info/symboltower-stairclimbing',
        review: null,
        sns: null,
        verified: true,
        verified_at: todayStr,
      },
      mandatory_gear: [
        { name: 'ランニングシューズ・動きやすいウェア', category: 'ギア' },
        { name: '健康保険証（またはコピー）', category: 'エイド' },
      ],
      venue: {
        name: '高松シンボルタワー デックスガレリア（香川県高松市サンポート2-1）',
        mapQuery: '香川県高松市 高松シンボルタワー',
      },
      source: {
        portalName: '人力企画',
        portalUrl: 'https://www.outdoor-sports.info/races-events',
      },
      added_at: todayStr,
      updated_at: todayStr,
    },
    {
      id: 'jinriki-kinosaki-rogaining-2027',
      category: 'adventure',
      subCategory: 'ロゲイニング（3h/5h/8h）',
      elements: ['読図', 'ロゲイニング', 'トレック'],
      title: '城崎温泉ロゲイニング 2027（第1回・兵庫 豊岡市）',
      date: '2027-05-08',
      month: 5,
      region: '関西',
      prefecture: '兵庫県',
      distance_km: 35,
      elevation_m: 1200,
      entry_fee: '4,000円〜10,000円',
      entry_status: 'open',
      entry_start_date: '2026-11-01',
      entry_deadline: '2027-04-22',
      links: {
        official: 'https://www.outdoor-sports.info/kinosaki-rogaining',
        entry: 'https://www.outdoor-sports.info/kinosaki-rogaining',
        review: null,
        sns: null,
        verified: true,
        verified_at: todayStr,
      },
      mandatory_gear: DEFAULT_ROGAINING_GEAR,
      venue: {
        name: '城崎温泉 末代山 温泉寺（兵庫県豊岡市城崎町湯島985-2）',
        mapQuery: '兵庫県豊岡市 城崎温泉 温泉寺',
      },
      source: {
        portalName: '人力企画',
        portalUrl: 'https://www.outdoor-sports.info/races-events',
      },
      added_at: todayStr,
      updated_at: todayStr,
    },
  ];

  return races.filter((r) => r.date >= todayStr);
}

/**
 * 2. トレイルランナー.JP（trailrunner.jp/taikai.html）から今後の国内大会一覧を取得
 */
async function fetchTrailrunnerList(todayStr) {
  const res = await fetch('https://trailrunner.jp/taikai.html', {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`trailrunner.jp HTTP ${res.status}`);
  const html = await res.text();

  // 年見出しと <tr> を順に走査して開催年を特定
  const tokens = [...html.matchAll(/(<h[23][^>]*>[\s\S]*?<\/h[23]>|<tr[^>]*>[\s\S]*?<\/tr>)/gi)];
  let currentYear = Number(todayStr.slice(0, 4));
  const results = [];

  for (const m of tokens) {
    const chunk = m[1];
    if (/^<h[23]/i.test(chunk)) {
      const txt = stripHtml(chunk);
      const yrMatch = txt.match(/^(202\d)$/);
      if (yrMatch) currentYear = Number(yrMatch[1]);
      continue;
    }

    if (!chunk.includes('詳細')) continue;
    const text = stripHtml(chunk);
    const detailUrl = [...chunk.matchAll(/href="([^"]+)"/gi)]
      .map((x) => x[1])
      .find((u) => u.includes('race-detail-'));
    if (!detailUrl) continue;

    // 日付パース: 例 "11月21日(土) 11月23日(祝) BAMBI 100 (奈良)【100mile】 詳細"
    const dateMatches = [...text.matchAll(/(\d{1,2})月(\d{1,2})日\([^)]+\)/g)];
    if (dateMatches.length === 0) continue;

    const first = dateMatches[0];
    const startMonth = Number(first[1]);
    const startDay = Number(first[2]);
    const dateStr = `${currentYear}-${String(startMonth).padStart(2, '0')}-${String(startDay).padStart(2, '0')}`;

    let endDateStr;
    if (dateMatches.length >= 2) {
      const last = dateMatches[dateMatches.length - 1];
      const em = Number(last[1]);
      const ed = Number(last[2]);
      const endYear = em < startMonth ? currentYear + 1 : currentYear;
      endDateStr = `${endYear}-${String(em).padStart(2, '0')}-${String(ed).padStart(2, '0')}`;
    }

    if (dateStr < todayStr) continue;

    // タイトル・都道府県・距離部分
    const afterDates = text.replace(/^(\d{1,2}月\d{1,2}日\([^)]+\)\s*)+/, '').replace(/\s*詳細\s*$/, '').trim();
    const prefMatch = afterDates.match(/\(([^()]+)\)\s*(?:【([^】]+)】)?\s*$/);
    const prefRaw = prefMatch ? prefMatch[1] : '';
    const distRaw = prefMatch ? (prefMatch[2] || '') : '';
    const titleBase = afterDates.replace(/\s*\([^()]+\)\s*(?:【[^】]+】)?\s*$/, '').trim();

    // 小規模・体験系（キッズ/ドッグ/カニクロス/親子/練習会等）は除外
    if (/キッズ|ジュニア|ドッグ|カニクロス|親子|体験|練習会|試走/i.test(titleBase)) continue;

    const prefecture = normalizePrefecture(prefRaw);
    const region = PREF_TO_REGION[prefecture] || '全国';

    // 距離の暫定パース（10km以下は追加不要のためスキップ）
    let maxKm = 0;
    for (const dm of distRaw.matchAll(/(\d+(?:\.\d+)?)\s*(?:k|km|キロ)/gi)) {
      const v = parseFloat(dm[1]);
      if (v > maxKm) maxKm = v;
    }
    if (maxKm === 0 && /100\s*mile/i.test(distRaw)) maxKm = 160;
    if (maxKm === 0 && /時間/.test(distRaw)) maxKm = 20;
    if (maxKm <= 10) continue;

    // ID生成
    const slug = detailUrl
      .replace(/^https?:\/\/trailrunner\.jp\/race-detail-/, '')
      .replace(/\.html$/, '')
      .replace(/[^a-z0-9-]/gi, '-')
      .toLowerCase();
    const id = `trjp-${slug}-${dateStr.slice(0, 4)}`;

    results.push({
      id,
      titleBase,
      title: `${titleBase} ${dateStr.slice(0, 4)}（${prefecture}）`,
      date: dateStr,
      end_date: endDateStr && endDateStr !== dateStr ? endDateStr : undefined,
      month: startMonth,
      region,
      prefecture,
      distance_km: Math.round(maxKm * 10) / 10,
      distRaw,
      detailUrl,
    });
  }

  return results;
}

/**
 * トレイルランナー.JP 個別詳細ページをパースして詳細補完
 */
async function enrichFromTrailrunnerDetail(item, todayStr) {
  let official = item.detailUrl;
  let entry = item.detailUrl;
  let elevation_m = 0;
  let distance_km = item.distance_km;
  let venueName = item.prefecture;
  let entry_start_date;
  let entry_deadline = item.date;
  let entry_status = 'open';
  let subCategory = 'トレイルランニング';
  const elements = ['トレック'];

  try {
    const res = await fetch(item.detailUrl, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const html = await res.text();
      const bodyMatch = html.match(/<div class="trjp-race-preview">([\s\S]*?)<!-- \.entry-content -->/i)
        || html.match(/<div class="entry-content">([\s\S]*?)<\/article>/i);
      const body = bodyMatch ? bodyMatch[1].replace(/<style[\s\S]*?<\/style>/gi, '') : '';

      // 公式・エントリーリンク抽出
      const anchors = [...body.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
      for (const a of anchors) {
        const href = a[1].replace(/&amp;/g, '&').replace(/&#038;/g, '&').trim();
        const label = stripHtml(a[2]);
        if (!href.startsWith('http')) continue;
        if (label.includes('公式サイト')) official = href;
        if (label.includes('エントリー')) entry = href;
      }
      if (entry === item.detailUrl && official !== item.detailUrl) {
        entry = official;
      }

      // 会場抽出
      const plain = stripHtml(body);
      const venueMatch = plain.match(/会場\s+([^\s].*?)(?:\s+受付|\s+主催|\s+種目)/);
      if (venueMatch && venueMatch[1].length <= 80) {
        venueName = venueMatch[1].trim();
      }

      // 距離・累積標高の最大値抽出
      const rows = [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
      for (const r of rows) {
        const rowTxt = stripHtml(r[1]);
        if (rowTxt.includes('累積標高') && rowTxt.includes('制限時間')) continue;
        for (const kmM of rowTxt.matchAll(/(\d+(?:\.\d+)?)\s*km/gi)) {
          const val = parseFloat(kmM[1]);
          if (val > distance_km && val < 500) distance_km = val;
        }
        for (const elM of rowTxt.matchAll(/(\d{1,2},?\d{3}|\d{3,4})\s*m/gi)) {
          const val = parseInt(elM[1].replace(/,/g, ''), 10);
          if (val > elevation_m && val < 30000) elevation_m = val;
        }
      }

      // 申込期間抽出（例: 2026年2月22日（日）0:00〜3月1日（日）23:59）
      const periodMatch = plain.match(/申込期間\s+(\d{4})年(\d{1,2})月(\d{1,2})日[^〜～]*[〜～](?:(\d{4})年)?(\d{1,2})月(\d{1,2})日/);
      if (periodMatch) {
        const sy = Number(periodMatch[1]);
        const sm = Number(periodMatch[2]);
        const sd = Number(periodMatch[3]);
        const ey = periodMatch[4] ? Number(periodMatch[4]) : (Number(periodMatch[5]) < sm ? sy + 1 : sy);
        const em = Number(periodMatch[5]);
        const ed = Number(periodMatch[6]);
        entry_start_date = `${sy}-${String(sm).padStart(2, '0')}-${String(sd).padStart(2, '0')}`;
        entry_deadline = `${ey}-${String(em).padStart(2, '0')}-${String(ed).padStart(2, '0')}`;
      }
    }
  } catch {
    // タイムアウト等は一覧情報でフォールバック
  }

  if (distance_km >= 100) {
    subCategory = '100km / 100マイルウルトラトレイル';
    elements.push('100マイル');
  } else if (distance_km >= 42) {
    subCategory = 'ロングトレイル（42km以上）';
  } else if (/バーティカル|VK|登山競走|階段/i.test(item.titleBase)) {
    subCategory = 'バーティカル・登山競走';
    elements.push('バーティカル');
  }

  // エントリーステータス判定
  const soonDate = new Date(new Date(todayStr).getTime() + 14 * 86400000).toISOString().slice(0, 10);
  if (entry_deadline < todayStr) {
    entry_status = 'closed';
  } else if (entry_start_date && entry_start_date > todayStr) {
    entry_status = 'upcoming';
  } else if (entry_deadline <= soonDate) {
    entry_status = 'closing_soon';
  } else {
    entry_status = 'open';
  }

  return {
    id: item.id,
    category: 'trail',
    subCategory,
    elements,
    title: item.title,
    date: item.date,
    ...(item.end_date ? { end_date: item.end_date } : {}),
    month: item.month,
    region: item.region,
    prefecture: item.prefecture,
    distance_km: Math.round(distance_km * 10) / 10,
    elevation_m,
    entry_fee: '公式サイト参照',
    entry_status,
    ...(entry_start_date ? { entry_start_date } : {}),
    entry_deadline,
    links: {
      official,
      entry,
      review: null,
      sns: null,
      verified: true,
      verified_at: todayStr,
    },
    mandatory_gear: DEFAULT_TRAIL_GEAR,
    venue: {
      name: venueName,
      mapQuery: `${item.prefecture} ${venueName}`.slice(0, 60),
    },
    source: {
      portalName: 'トレイルランナー.JP',
      portalUrl: item.detailUrl,
    },
    added_at: todayStr,
    updated_at: todayStr,
  };
}

const DEFAULT_CYCLING_GEAR = [
  { name: 'JCF公認ヘルメット＆グローブ', category: 'ギア' },
  { name: '前後ライト（フロント・テール）・リフレクター', category: 'ライト' },
  { name: '携帯工具・パンク修理キット・ボトル', category: 'ギア' },
  { name: '防寒ウインドブレーカー・レインウェア', category: 'ウェア' },
];

/**
 * スポエンCYCLE（cycle.spoen.jp）からロングライド（50km以上）＆ブルベの今後の大会を取得
 */
async function fetchSpoenCycleEvents(todayStr) {
  const targets = [
    { basePath: '/search/longride/opendate', maxPages: 8, kind: 'longride' },
    { basePath: '/search/brevet/attention', maxPages: 4, kind: 'brevet' },
    { basePath: '/search/brevet/accdate', maxPages: 2, kind: 'brevet' },
  ];

  const seenSpoenIds = new Set();
  const collected = [];

  const parseSpoenDateRange = (raw) => {
    const fullDates = [...raw.matchAll(/(\d{4})年(\d{1,2})月(\d{1,2})日/g)].map(
      (m) => `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
    );
    if (fullDates.length >= 2) {
      return { date: fullDates[0], endDate: fullDates[fullDates.length - 1] };
    }
    if (fullDates.length === 1) {
      return { date: fullDates[0], endDate: null };
    }
    const ymDates = [...raw.matchAll(/(\d{4})年(\d{1,2})月/g)].map((m) => ({
      y: Number(m[1]),
      m: Number(m[2]),
    }));
    if (ymDates.length >= 1) {
      const start = ymDates[0];
      const end = ymDates[ymDates.length - 1];
      const startStr = `${start.y}-${String(start.m).padStart(2, '0')}-01`;
      const lastDay = new Date(Date.UTC(end.y, end.m, 0)).getUTCDate();
      const endStr = `${end.y}-${String(end.m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      return { date: startStr, endDate: endStr };
    }
    return null;
  };

  const extractPref = (rawVenue) => {
    // 開催地文字列の先頭（最小インデックス）に登場する都道府県を優先採用する
    // （PREF_TO_REGION のキー順で走査すると複数県記載時に後方の県が先にヒットするのを防ぐ）
    let bestPref = null;
    let bestIdx = Infinity;
    for (const full of Object.keys(PREF_TO_REGION)) {
      const short = full.replace(/[都道府県]$/, '');
      const idxFull = rawVenue.indexOf(full);
      const idxShort = rawVenue.indexOf(short);
      const idx = idxFull !== -1 ? idxFull : idxShort;
      if (idx !== -1 && idx < bestIdx) {
        bestIdx = idx;
        bestPref = full;
      }
    }
    if (bestPref) return bestPref;
    if (/海外|ホノルル|ハワイ/.test(rawVenue)) return '海外';
    return '東京都';
  };

  for (const t of targets) {
    for (let page = 1; page <= t.maxPages; page++) {
      const url = `https://cycle.spoen.jp${t.basePath}/${page}`;
      let html = '';
      try {
        const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
        if (!res.ok) break;
        html = await res.text();
      } catch {
        break;
      }

      const sections = html.split('<section class="search-result-list').slice(1);
      if (!sections.length) break;

      for (const sec of sections) {
        const titleM = sec.match(/<h2 class="result-title"><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a><\/h2>/);
        if (!titleM) continue;

        const rawUrl = titleM[1].split('?')[0].replace(/\/+$/, '');
        const idM = rawUrl.match(/\/event\/t\/(\d+)/);
        if (!idM) continue;
        const spoenId = idM[1];
        if (seenSpoenIds.has(spoenId)) continue;

        const title = stripHtml(titleM[2]);
        if (!title || /キッズ|ジュニア|体験|講習|セミナー/i.test(title)) continue;

        const dateM = sec.match(/<dt>開催日<\/dt>\s*<dd>([\s\S]*?)<\/dd>/);
        const dateRaw = dateM ? stripHtml(dateM[1]) : '';
        const parsedDate = parseSpoenDateRange(dateRaw);
        if (!parsedDate) continue;

        const effectiveEnd = parsedDate.endDate || parsedDate.date;
        if (effectiveEnd < todayStr) continue;

        const venueM = sec.match(/<dt>開催地<\/dt>\s*<dd>([\s\S]*?)<\/dd>/);
        const venueRaw = venueM ? stripHtml(venueM[1]) : '';
        const prefecture = extractPref(venueRaw || title);
        const region = prefecture === '海外' ? '海外' : (PREF_TO_REGION[prefecture] || '関東');

        const entryM = sec.match(/<dt>エントリー<\/dt>\s*<dd>([\s\S]*?)<\/dd>/);
        const entryRaw = entryM ? stripHtml(entryM[1]) : '';
        const entryDates = [...entryRaw.matchAll(/(\d{4})年(\d{1,2})月(\d{1,2})日/g)].map(
          (m) => `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
        );
        const entryStart = entryDates[0] || undefined;
        const entryDeadline = entryDates[1] || undefined;

        let entryStatus = 'open';
        if (/受付終了|締切|中止/.test(entryRaw) || (entryDeadline && entryDeadline < todayStr)) {
          entryStatus = 'closed';
        } else if (/受付開始前|受付前/.test(entryRaw) || (entryStart && entryStart > todayStr)) {
          entryStatus = 'upcoming';
        }

        const displayDate = parsedDate.date < todayStr && parsedDate.endDate && parsedDate.endDate >= todayStr
          ? todayStr
          : parsedDate.date;

        const prM = sec.match(/<div class="result-text-pr">([\s\S]*?)<\/div>/);
        const prText = prM ? stripHtml(prM[1]) : '';
        const distM = `${title} ${prText}`.match(/(\d{2,4})\s*(?:km|ｋｍ|キロ)/i);
        const distanceKm = distM ? Number(distM[1]) : (t.kind === 'brevet' ? 200 : 80);

        seenSpoenIds.add(spoenId);
        collected.push({
          id: `spoen-cycle-${spoenId}`,
          category: 'cycling',
          subCategory: t.kind === 'brevet' ? 'ブルベ (BRM/AJ)' : 'ロングライド (50km以上)',
          elements: t.kind === 'brevet' ? ['ブルベ', 'ロングライド'] : ['ロングライド'],
          title,
          date: displayDate,
          ...(parsedDate.endDate ? { end_date: parsedDate.endDate } : {}),
          month: Number(displayDate.slice(5, 7)) || 1,
          region,
          prefecture,
          distance_km: distanceKm,
          elevation_m: 0,
          entry_status: entryStatus,
          ...(entryStart ? { entry_start_date: entryStart } : {}),
          ...(entryDeadline ? { entry_deadline: entryDeadline } : {}),
          entry_fee: '詳細はエントリーページを確認',
          links: {
            official: rawUrl,
            entry: rawUrl,
            review: null,
            sns: null,
            verified: true,
            verified_at: todayStr,
          },
          mandatory_gear: DEFAULT_CYCLING_GEAR,
          venue: {
            name: venueRaw ? venueRaw.slice(0, 60) : prefecture,
            address: prefecture,
            mapQuery: `${prefecture} ${title}`.slice(0, 80),
          },
          source: {
            portalName: 'スポエンCYCLE',
            portalUrl: 'https://cycle.spoen.jp/',
          },
          added_at: todayStr,
          date_verified_at: todayStr,
        });
      }
    }
  }

  return collected;
}

/**
 * 4. エクストレモ（a-extremo.com）公式HP監視＆2027年詳細自動更新
 *    先行仮登録した「エクストリームシリーズ2027」等の公式詳細ページが公開されたら自動反映する。
 */
async function syncExtremoEvents(events, todayStr) {
  const EXTREME_TOP_URL = 'https://www.a-extremo.com/event/extreme/';
  const TARGETS = [
    { id: 'extremo-nakagawa-2027', keyword: /那珂川/ },
    { id: 'extremo-okutama-2027', keyword: /奥多摩/ },
    { id: 'extremo-naraha-2027', keyword: /ならは|楢葉/ },
    { id: 'extremo-okuoi-2027', keyword: /奥大井/ },
    { id: 'extremo-hinoemata-2027', keyword: /檜枝岐|尾瀬/ },
    { id: 'extremo-higashiizu-2027', keyword: /東伊豆/ },
  ];

  const candidateUrls = new Set([
    'https://www.a-extremo.com/event/extreme/round01/',
    'https://www.a-extremo.com/event/extreme/round02/',
    'https://www.a-extremo.com/event/extreme/round03/',
    'https://www.a-extremo.com/event/extreme/round04/',
    'https://www.a-extremo.com/event/extreme/round05/',
    'https://www.a-extremo.com/event/higashiizu/',
    'https://www.a-extremo.com/event/naraha/',
  ]);

  try {
    const res = await fetch(EXTREME_TOP_URL, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(12000),
    });
    if (res.ok) {
      const html = await res.text();
      const matches = html.match(/https?:\/\/www\.a-extremo\.com\/event\/[^\s"'<>]+/g) || [];
      for (const u of matches) {
        if (/round\d+|higashiizu|naraha|nakagawa|okutama|okuoi|hinoemata/i.test(u)) {
          candidateUrls.add(u.split('#')[0]);
        }
      }
    }
  } catch (e) {
    console.warn(`  ⚠️ エクストレモ公式トップ取得失敗: ${e.message}`);
  }

  // 各候補ページを取得して「2027」が含まれるページのみ解析
  const parsedPages = [];
  for (const url of candidateUrls) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) continue;
      const html = await res.text();
      const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
      const pageTitle = titleMatch ? stripHtml(titleMatch[1]) : '';
      // ナビゲーションを除いたメイン本文（存在すれば）を優先取得
      const mainHtml = html.replace(/<header[\s\S]*?<\/header>/gi, '').replace(/<nav[\s\S]*?<\/nav>/gi, '');
      const text = stripHtml(mainHtml);
      if (!/2027/.test(pageTitle) && !/2027年\d{1,2}月/.test(text)) continue;
      parsedPages.push({ url, pageTitle, text });
    } catch { /* ignore individual fetch error */ }
  }

  let updatedCount = 0;
  const usedExtremoUrls = new Set();
  for (const t of TARGETS) {
    const ev = events.find((e) => e.id === t.id);
    if (!ev) continue;

    // ページタイトル（<title>）のみを厳格照合し、本文中の他会場紹介リンクへの誤爆を防ぐ
    const matched = parsedPages.find(
      (p) => !usedExtremoUrls.has(p.url) && t.keyword.test(p.pageTitle)
    );
    if (!matched) continue;
    usedExtremoUrls.add(matched.url);

    const text = matched.text;
    let changed = false;

    if (ev.links?.official !== matched.url) {
      ev.links = { ...(ev.links || {}), official: matched.url, verified: true, verified_at: todayStr };
      changed = true;
    }

    const dateM = text.match(/開催日[：:\s]*(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/);
    if (dateM) {
      const newDate = `${dateM[1]}-${dateM[2].padStart(2, '0')}-${dateM[3].padStart(2, '0')}`;
      if (newDate.startsWith('2027-') && ev.date !== newDate) {
        ev.date = newDate;
        ev.month = Number(dateM[2]);
        changed = true;
      }
    }

    const deadlineM = text.match(/応募締切日[：:\s]*(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/);
    if (deadlineM) {
      const newDeadline = `${deadlineM[1]}-${deadlineM[2].padStart(2, '0')}-${deadlineM[3].padStart(2, '0')}`;
      if (ev.entry_deadline !== newDeadline) {
        ev.entry_deadline = newDeadline;
        changed = true;
      }
    }

    const startM = text.match(/エントリー開始[：:\s]*(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/);
    if (startM) {
      const newStart = `${startM[1]}-${startM[2].padStart(2, '0')}-${startM[3].padStart(2, '0')}`;
      if (ev.entry_start_date !== newStart) {
        ev.entry_start_date = newStart;
        changed = true;
      }
    }

    const venueM = text.match(/主会場[：:\s]+([^\s]{2,40})/);
    if (venueM && venueM[1] && !/未定/.test(venueM[1])) {
      const venueName = `${venueM[1]}（${ev.prefecture}）`;
      if (ev.venue?.name !== venueName && ev.venue?.name?.includes('詳細未公表')) {
        ev.venue = { name: venueName, mapQuery: `${ev.prefecture} ${venueM[1]}` };
        changed = true;
      }
    }

    const distM = text.match(/距離[：:\s]*(?:約)?\s*(\d+(?:\.\d+)?)(?:\s*[～〜\-]\s*(\d+(?:\.\d+)?))?\s*km/i);
    if (distM) {
      const d = Number(distM[2] || distM[1]);
      if (d > 0 && ev.distance_km !== d) {
        ev.distance_km = d;
        changed = true;
      }
    }

    const feeM = text.match(/参加費\s+([^\n]{3,60}?)(?:\s+主催|\s+協賛|\s+後援|\s+詳細)/);
    if (feeM && feeM[1]) {
      const fee = feeM[1].trim();
      if (fee && ev.entry_fee !== fee && /円/.test(fee)) {
        ev.entry_fee = fee;
        changed = true;
      }
    }

    // ステータス再計算
    let nextStatus = ev.entry_status;
    if (ev.entry_deadline && ev.entry_deadline < todayStr) nextStatus = 'closed';
    else if (ev.entry_start_date && ev.entry_start_date > todayStr) nextStatus = 'upcoming';
    else if (ev.entry_start_date && ev.entry_start_date <= todayStr) nextStatus = 'open';
    if (nextStatus !== ev.entry_status) {
      ev.entry_status = nextStatus;
      changed = true;
    }

    if (ev.schedule_locked) {
      delete ev.schedule_locked;
      changed = true;
    }

    if (changed) {
      ev.source = { portalName: 'エクストレモ公式HP自動更新' };
      ev.updated_at = todayStr;
      ev.date_verified_at = todayStr;
      updatedCount++;
      console.log(`  🔄 エクストレモ公式更新: ${ev.title} -> ${matched.url}`);
    }
  }
  return updatedCount;
}

async function main() {
  const todayStr = getTodayJst();
  console.log(`=== 外部ポータル同期開始 (基準日: ${todayStr}) ===`);

  const rawEvents = JSON.parse(fs.readFileSync(EVENTS_PATH, 'utf8'));
  // 既存のトレイルランナー.JP由来データのうち 10km以下・対象外種目をクリーンアップ
  let pruned = 0;
  const events = rawEvents.filter((e) => {
    const isTrjp = e.id?.startsWith('trjp-') || e.source?.portalName === 'トレイルランナー.JP';
    if (isTrjp && (e.distance_km <= 10 || /キッズ|ジュニア|ドッグ|カニクロス|親子|体験|練習会|試走/i.test(e.title))) {
      pruned++;
      return false;
    }
    return true;
  });
  if (pruned > 0) {
    console.log(`🧹 トレイルランナー.JP の 10km以下・対象外大会を ${pruned} 件整理しました。`);
  }
  let added = 0;
  let updated = 0;
  const addedEvents = [];

  // 1. 人力企画
  console.log('\n[1/2] 人力企画（outdoor-sports.info）のレースを同期中...');
  const jinrikiRaces = await buildJinrikiEvents(todayStr);
  for (const r of jinrikiRaces) {
    const dupIdx = findDuplicateIndex(events, r);
    if (dupIdx >= 0) {
      // 既存更新（ただし added_at・地図座標等は保持しつつ最新化）
      events[dupIdx] = {
        ...events[dupIdx],
        ...r,
        venue: mergeVenuePreservingCoords(events[dupIdx].venue, r.venue),
        added_at: events[dupIdx].added_at || r.added_at,
      };
      updated++;
      console.log(`  🔄 更新: ${r.title}`);
    } else {
      events.push(r);
      added++;
      addedEvents.push(r);
      console.log(`  ★ 追加: ${r.title}`);
    }
  }

  // 2. トレイルランナー.JP
  console.log('\n[2/2] トレイルランナー.JP（trailrunner.jp）の今後の大会を同期中...');
  const trList = await fetchTrailrunnerList(todayStr);
  console.log(`  一覧から ${trList.length} 件の今後の大会を検出。重複を除外して詳細を取得します...`);

  const toFetch = [];
  for (const item of trList) {
    const dupIdx = findDuplicateIndex(events, item);
    if (dupIdx >= 0) {
      continue; // 既存大会（人力企画含む）がある場合は保護してスキップ
    }
    toFetch.push(item);
  }
  console.log(`  新規候補: ${toFetch.length} 件（重複スキップ: ${trList.length - toFetch.length} 件）`);

  let cursor = 0;
  const enriched = [];
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      while (cursor < toFetch.length) {
        const idx = cursor++;
        const item = toFetch[idx];
        const full = await enrichFromTrailrunnerDetail(item, todayStr);
        enriched.push(full);
        if ((enriched.length % 25) === 0) {
          console.log(`  ...詳細取得 ${enriched.length} / ${toFetch.length} 件完了`);
        }
      }
    })
  );

  // 追加直前にもう一度重複チェック＆10km超チェック
  for (const ev of enriched) {
    if (ev.distance_km <= 10) continue;
    if (findDuplicateIndex(events, ev) >= 0) continue;
    events.push(ev);
    added++;
    addedEvents.push(ev);
  }

  // 3. スポエンCYCLE（ロングライド50km以上 ＆ ブルベ）
  console.log('\n[3/3] スポエンCYCLE（cycle.spoen.jp）のロングライド・ブルベを同期中...');
  const spoenList = await fetchSpoenCycleEvents(todayStr);
  let spoenAdded = 0;
  let spoenUpdated = 0;
  for (const ev of spoenList) {
    const dupIdx = findDuplicateIndex(events, ev);
    if (dupIdx >= 0) {
      if (events[dupIdx].id === ev.id) {
        events[dupIdx] = {
          ...events[dupIdx],
          ...ev,
          venue: mergeVenuePreservingCoords(events[dupIdx].venue, ev.venue),
          added_at: events[dupIdx].added_at || ev.added_at,
        };
        spoenUpdated++;
      }
      continue;
    }
    events.push(ev);
    added++;
    spoenAdded++;
    addedEvents.push(ev);
  }
  console.log(`  スポエンCYCLE 検出 ${spoenList.length} 件 → 新規追加 ${spoenAdded} 件 / 更新 ${spoenUpdated} 件`);

  // 4. エクストレモ（a-extremo.com）公式HP監視＆2027年詳細自動更新
  console.log('\n[4/4] エクストレモ（a-extremo.com）公式HPの2027年詳細更新を確認中...');
  const extremoUpdated = await syncExtremoEvents(events, todayStr);
  updated += extremoUpdated;
  console.log(`  エクストレモ公式HP 更新: ${extremoUpdated} 件`);

  // 日付順でソート
  events.sort((a, b) => a.date.localeCompare(b.date));

  fs.writeFileSync(EVENTS_PATH, JSON.stringify(events, null, 2) + '\n', 'utf8');

  // 新着大会を changelog.json と meta.json に記録（UI上で「何が増えたか」を明確に表示するため）
  const { date, time } = nowJstParts();
  if (addedEvents.length > 0) {
    const cLogs = addedEvents.slice(0, 6).map((ev) => ({
      id: `portal-add-${ev.id}-${date}`,
      date,
      time,
      type: 'event_added',
      title: `新着大会追加: ${ev.title}`,
      detail: `${ev.prefecture || '全国'} / ${ev.date}（${ev.source?.portalName || 'ポータル同期'}）`,
      eventId: ev.id,
    }));
    appendChangelog(cLogs);
  }
  try {
    let meta = {};
    try { meta = JSON.parse(fs.readFileSync(META_PATH, 'utf-8')); } catch { meta = {}; }
    const prevSummary = (meta.run_summary && meta.run_summary.updated_date === date) ? meta.run_summary : {};
    const prevEventChanges = Array.isArray(prevSummary.event_changes) ? prevSummary.event_changes : [];
    const newEventChanges = addedEvents.slice(0, 8).map((ev) => `新着: ${ev.title} (${ev.date})`);
    meta.events_count = events.length;
    meta.run_summary = {
      ...prevSummary,
      updated_date: date,
      updated_time: time,
      events_added: (Number(prevSummary.events_added) || 0) + added,
      events_updated: (Number(prevSummary.events_updated) || 0) + updated + spoenUpdated,
      event_changes: [...newEventChanges, ...prevEventChanges].slice(0, 10),
    };
    fs.writeFileSync(META_PATH, JSON.stringify(meta, null, 2) + '\n');
  } catch { /* ignore */ }

  console.log(`\n✅ 同期完了: 新規追加 ${added} 件 / 更新 ${updated} 件 (合計 ${events.length} 件)`);
}

main().catch((err) => {
  console.error('❌ 同期エラー:', err);
  process.exit(1);
});
