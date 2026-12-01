/**
 * scripts/enrich_events_ai.mjs
 * 大会データの「欠損補完 ＋ AI攻略メモ・リアル必携装備・遠征アドバイス」自動拡充
 *
 * - 未補完（!ev.ai_guide）かつ開催日が本日以降の注目大会のみを対象（1度補完した大会は再実行しない）
 * - 無料枠優先＋有料自動フォールバック（月間予算ハード停止付き）
 */
import fs from 'node:fs';
import {
  askGeminiSearch,
  canCallGemini,
  extractJson,
  formatUsageLog,
} from './lib/gemini.mjs';
import { nowJstParts } from './lib/changelog.mjs';

const EVENTS_PATH = 'src/data/events.json';
const DEFAULT_LIMIT = 6;
const ALLOWED_DIFFICULTY = new Set(['初級', '中級', '上級', '超上級']);
const ALLOWED_GEAR_CATEGORIES = new Set(['ウェア', 'ライト', '補給', 'シューズ', 'ギア', '防寒']);

function parseLimitArg() {
  const arg = process.argv.find((a) => a.startsWith('--limit='));
  if (!arg) return DEFAULT_LIMIT;
  const n = Number(arg.slice('--limit='.length));
  return Number.isFinite(n) && n > 0 ? Math.min(20, Math.floor(n)) : DEFAULT_LIMIT;
}

function getPriorityRank(status) {
  if (status === 'closing_soon') return 0;
  if (status === 'open') return 1;
  if (status === 'upcoming') return 2;
  return 3;
}

function sanitizeGearList(rawList) {
  if (!Array.isArray(rawList)) return null;
  const cleaned = [];
  const seen = new Set();
  for (const item of rawList) {
    if (!item || typeof item !== 'object' || !item.name) continue;
    const name = String(item.name).trim().slice(0, 60);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const cat = ALLOWED_GEAR_CATEGORIES.has(item.category) ? item.category : 'ギア';
    cleaned.push({ name, category: cat });
    if (cleaned.length >= 8) break;
  }
  return cleaned.length >= 2 ? cleaned : null;
}

async function enrichSingleEvent(ev, todayDate) {
  const prompt = [
    `次の日本のアウトドア・スポーツ大会について、公式情報や大会ページをGoogle検索で確認し、未補完項目と実用的な攻略・遠征メモをJSONのみで返してください。`,
    `大会名: ${ev.title}`,
    `種別: ${ev.category} / 開催日: ${ev.date} / 地域: ${ev.prefecture} (${ev.venue?.name || ''}) / 距離: ${ev.distance_km}km`,
    `現在の値: 累積標高=${ev.elevation_m || 0}m, 参加費=${ev.entry_fee || '不明'}, 公式URL=${ev.links?.official || ev.links?.entry || ''}`,
    '出力ルール:',
    '- 事実に反する数値や架空の制限時間は書かない（不明なら null）。',
    '- elevation_m は数値(メートル)または null。',
    '- entry_fee は具体的な金額文字列（例: "9,000円〜12,000円"）または null。',
    '- mandatory_gear は大会規定に即した実在の必携装備2〜6件（不明なら null）。category は "ウェア"|"ライト"|"補給"|"シューズ"|"ギア"|"防寒" のいずれか。',
    '- difficulty は "初級"|"中級"|"上級"|"超上級" のいずれか。',
    '- course_tip はコース特徴と攻略のポイント（日本語90字以内）。',
    '- travel_tip は最寄り新幹線駅/空港からのアクセス目安と前泊要否（日本語80字以内）。',
    'JSON形式のみ出力（説明不要）:',
    '{"elevation_m":null,"entry_fee":null,"time_limit":"例: 8時間","difficulty":"中級","course_tip":"90字以内","travel_tip":"80字以内","stay_recommended":true,"mandatory_gear":null}',
  ].join('\n');

  const raw = await askGeminiSearch(prompt, {
    timeoutMs: 30000,
    thinkingBudget: 0,
    maxOutputTokens: 1100,
    purpose: 'event_enrich',
  });
  const parsed = extractJson(raw);
  if (!parsed || typeof parsed !== 'object') return false;

  let modified = false;

  if (
    (!ev.elevation_m || ev.elevation_m === 0) &&
    typeof parsed.elevation_m === 'number' &&
    Number.isFinite(parsed.elevation_m) &&
    parsed.elevation_m >= 10 &&
    parsed.elevation_m <= 20000
  ) {
    ev.elevation_m = Math.round(parsed.elevation_m);
    modified = true;
  }

  if (
    (!ev.entry_fee || /確認/.test(ev.entry_fee)) &&
    typeof parsed.entry_fee === 'string' &&
    parsed.entry_fee.trim() &&
    !/確認/.test(parsed.entry_fee)
  ) {
    ev.entry_fee = parsed.entry_fee.trim().slice(0, 50);
    modified = true;
  }

  const sanitizedGear = sanitizeGearList(parsed.mandatory_gear);
  if (sanitizedGear && (!Array.isArray(ev.mandatory_gear) || ev.mandatory_gear.length <= 4)) {
    ev.mandatory_gear = sanitizedGear;
    modified = true;
  }

  const courseTip = typeof parsed.course_tip === 'string' ? parsed.course_tip.trim().slice(0, 120) : '';
  const travelTip = typeof parsed.travel_tip === 'string' ? parsed.travel_tip.trim().slice(0, 100) : '';
  if (!courseTip && !travelTip) return modified;

  ev.ai_guide = {
    ...(ALLOWED_DIFFICULTY.has(parsed.difficulty) ? { difficulty: parsed.difficulty } : {}),
    ...(typeof parsed.time_limit === 'string' && parsed.time_limit.trim()
      ? { time_limit: parsed.time_limit.trim().slice(0, 40) }
      : {}),
    ...(courseTip ? { course_tip: courseTip } : {}),
    ...(travelTip ? { travel_tip: travelTip } : {}),
    ...(typeof parsed.stay_recommended === 'boolean'
      ? { stay_recommended: parsed.stay_recommended }
      : {}),
    enriched_at: todayDate,
  };
  return true;
}

async function main() {
  const limit = parseLimitArg();
  const { date: todayDate } = nowJstParts();

  if (!canCallGemini()) {
    console.log('ℹ️ Gemini API未使用（キー未設定または予算・上限保護中）のため大会AI補完をスキップします');
    return;
  }

  const events = JSON.parse(fs.readFileSync(EVENTS_PATH, 'utf-8'));

  const targets = events
    .filter((ev) => {
      if (ev.ai_guide) return false;
      const end = ev.end_date || ev.date || '';
      if (end && end < todayDate) return false;
      return ev.entry_status !== 'closed';
    })
    .sort((a, b) => {
      const ra = getPriorityRank(a.entry_status);
      const rb = getPriorityRank(b.entry_status);
      if (ra !== rb) return ra - rb;
      return String(a.date || '').localeCompare(String(b.date || ''));
    })
    .slice(0, limit);

  if (targets.length === 0) {
    console.log('ℹ️ 未補完の開催予定大会がないため、大会AI補完をスキップします（コスト ¥0）');
    return;
  }

  console.log(`🏔️ 大会AI補完・攻略メモ生成開始: 対象 ${targets.length}件`);
  let enrichedCount = 0;

  for (const ev of targets) {
    if (!canCallGemini()) break;
    const ok = await enrichSingleEvent(ev, todayDate);
    if (ok) {
      enrichedCount += 1;
      console.log(`   ✅ 補完完了: ${ev.title} (${ev.ai_guide?.difficulty || '—'})`);
    }
  }

  if (enrichedCount > 0) {
    fs.writeFileSync(EVENTS_PATH, JSON.stringify(events, null, 2) + '\n', 'utf-8');
  }

  console.log(`🎉 大会AI補完完了: ${enrichedCount} / ${targets.length}件を更新`);
  console.log(formatUsageLog());
}

main().catch((err) => {
  console.error('❌ enrich_events_ai.mjs 失敗:', err);
  process.exit(1);
});
