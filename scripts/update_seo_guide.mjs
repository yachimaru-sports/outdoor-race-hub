/**
 * scripts/update_seo_guide.mjs
 * 週1回だけ Gemini で「締切間近＆季節別おすすめ大会特集」を生成し、
 * src/data/seo_guide.json に保存する（7日未満の場合はAPIを呼ばずスキップ）
 */
import fs from 'node:fs';
import {
  askGeminiText,
  canCallGemini,
  extractJson,
  formatUsageLog,
} from './lib/gemini.mjs';
import { nowJstParts } from './lib/changelog.mjs';

const EVENTS_PATH = 'src/data/events.json';
const GUIDE_PATH = 'src/data/seo_guide.json';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const CAT_KEYS = ['trail', 'marathon', 'cycling', 'adventure'];
const REGION_KEYS = ['北海道', '東北', '関東', '甲信越', '北陸', '東海', '関西', '中国', '四国', '九州'];

function getSeasonLabel(dateStr) {
  const m = Number(dateStr.slice(5, 7));
  if (m === 12 || m <= 2) return '冬〜早春シーズン（来春レースの早期エントリー期）';
  if (m >= 3 && m <= 5) return '春シーズン（新緑トレイル・ロードレース本番）';
  if (m >= 6 && m <= 8) return '夏〜初秋シーズン（山岳レース・秋のビッグレース申込期）';
  return '秋〜冬シーズン（紅葉トレラン・フルマラソン本番期）';
}

function buildFallbackGuide(events, todayDate) {
  const openEvents = events.filter((e) => e.entry_status === 'closing_soon' || e.entry_status === 'open');
  const closing = events
    .filter((e) => e.entry_status === 'closing_soon' && (!e.entry_deadline || e.entry_deadline >= todayDate))
    .slice(0, 3);

  const regionTips = {};
  for (const r of REGION_KEYS) {
    const count = events.filter((e) => (e.region || '').includes(r)).length;
    regionTips[r] = `${r}エリアは現在${count}件の大会を掲載中。エントリー締切日と必携装備を事前確認して計画的に準備しましょう。`;
  }

  return {
    generatedAt: `${todayDate}T06:00:00+09:00`,
    weekLabel: `${todayDate}週`,
    sourceType: 'fallback',
    weeklyHeadline: `今週の受付中＆締切間近レース ${openEvents.length}件まとめ`,
    weeklySummary: `${getSeasonLabel(todayDate)}に入り、人気大会のエントリー枠が埋まりやすい時期です。締切間近の大会と必携装備・遠征ルートの早めの確認がおすすめです。`,
    closingHighlights: closing.map((e) => ({
      title: e.title,
      deadline: e.entry_deadline || e.date,
      tip: `${e.prefecture}開催・${e.distance_km}km。締切前のエントリーと宿泊確保をおすすめします。`,
    })),
    categoryTips: {
      trail: '距離と累積標高に応じたレインウェア・ライト・補給食の必携品確認を早めに行いましょう。',
      marathon: '目標レースの1〜2ヶ月前から試走と補給テストを行い、当日は早めの現地入りが安心です。',
      cycling: 'ブルベやヒルクライムはライト・防寒具・輪行や車移動の事前手配がカギになります。',
      adventure: 'チーム装備と読図・コンパス準備に加え、宿泊・現地移動手段の確保が重要です。',
    },
    regionTips,
  };
}

function shouldSkipRecent(force, nowMs) {
  if (force || !fs.existsSync(GUIDE_PATH)) return false;
  try {
    const existing = JSON.parse(fs.readFileSync(GUIDE_PATH, 'utf-8'));
    if (existing.sourceType === 'fallback' && canCallGemini({ silent: true })) {
      return false;
    }
    const ms = new Date(existing.generatedAt).getTime();
    if (!Number.isNaN(ms) && nowMs - ms < WEEK_MS) {
      const daysAgo = ((nowMs - ms) / 86400000).toFixed(1);
      console.log(
        `ℹ️ 大会週次SEOガイドは前回生成から${daysAgo}日（7日未満）のためスキップします（コスト ¥0）`
      );
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function sanitizeGuide(parsed, events, todayDate) {
  const fb = buildFallbackGuide(events, todayDate);
  if (!parsed || typeof parsed !== 'object') return null;

  const categoryTips = { ...fb.categoryTips };
  if (parsed.categoryTips && typeof parsed.categoryTips === 'object') {
    for (const k of CAT_KEYS) {
      if (typeof parsed.categoryTips[k] === 'string' && parsed.categoryTips[k].trim()) {
        categoryTips[k] = parsed.categoryTips[k].trim().slice(0, 140);
      }
    }
  }

  const regionTips = { ...fb.regionTips };
  if (parsed.regionTips && typeof parsed.regionTips === 'object') {
    for (const r of REGION_KEYS) {
      if (typeof parsed.regionTips[r] === 'string' && parsed.regionTips[r].trim()) {
        regionTips[r] = parsed.regionTips[r].trim().slice(0, 140);
      }
    }
  }

  const closingHighlights = Array.isArray(parsed.closingHighlights)
    ? parsed.closingHighlights
        .filter((h) => h && h.title && h.tip)
        .slice(0, 3)
        .map((h) => ({
          title: String(h.title).slice(0, 80),
          deadline: String(h.deadline || '').slice(0, 20),
          tip: String(h.tip).slice(0, 120),
        }))
    : fb.closingHighlights;

  return {
    generatedAt: new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 19) + '+09:00',
    weekLabel: `${todayDate}週`,
    sourceType: 'gemini',
    weeklyHeadline: String(parsed.weeklyHeadline || fb.weeklyHeadline).slice(0, 80),
    weeklySummary: String(parsed.weeklySummary || fb.weeklySummary).slice(0, 240),
    closingHighlights: closingHighlights.length > 0 ? closingHighlights : fb.closingHighlights,
    categoryTips,
    regionTips,
  };
}

async function main() {
  const force = process.argv.includes('--force');
  const { date: todayDate } = nowJstParts();
  const nowMs = Date.now();

  if (shouldSkipRecent(force, nowMs)) {
    return;
  }

  const events = JSON.parse(fs.readFileSync(EVENTS_PATH, 'utf-8'));

  if (!canCallGemini()) {
    if (!fs.existsSync(GUIDE_PATH)) {
      const fb = buildFallbackGuide(events, todayDate);
      fs.writeFileSync(GUIDE_PATH, JSON.stringify(fb, null, 2) + '\n', 'utf-8');
      console.log('ℹ️ Gemini API未使用のため、初期SEOガイドをルール生成しました');
    } else {
      console.log('ℹ️ Gemini API未使用のため、既存の大会週次SEOガイドを維持します');
    }
    return;
  }

  const spotlight = events
    .filter((e) => e.entry_status === 'closing_soon' || e.entry_status === 'open')
    .slice(0, 18)
    .map(
      (e) =>
        `- [${e.category}/${e.region}/${e.prefecture}] ${e.title} | 開催:${e.date} | 状態:${e.entry_status} | 締切:${e.entry_deadline} | ${e.distance_km}km`
    )
    .join('\n');

  const prompt = [
    `今日:${todayDate}(JST)。季節:${getSeasonLabel(todayDate)}。`,
    '以下のアウトドア大会（トレラン・マラソン・サイクル・アドベンチャー）一覧をもとに、SEO静的ページ用の「今週の締切間近＆季節別おすすめ大会特集」を日本語JSONのみで生成してください。',
    `注目大会抜粋:\n${spotlight}`,
    '制約:',
    '- 事実にない大会名や日付を作らない。',
    '- JSONオブジェクトのみ出力（前置きやコードブロック不要）。',
    '出力形式:{"weeklyHeadline":"50字以内","weeklySummary":"150字以内","closingHighlights":[{"title":"大会名","deadline":"締切日","tip":"70字以内の注目理由"}],"categoryTips":{"trail":"90字以内","marathon":"90字以内","cycling":"90字以内","adventure":"90字以内"},"regionTips":{"北海道":"70字以内","東北":"70字以内","関東":"70字以内","甲信越":"70字以内","北陸":"70字以内","東海":"70字以内","関西":"70字以内","中国":"70字以内","四国":"70字以内","九州":"70字以内"}}',
  ].join('\n\n');

  const raw = await askGeminiText(prompt, {
    timeoutMs: 25000,
    thinkingBudget: 0,
    maxOutputTokens: 1500,
    purpose: 'seo_guide',
  });

  const parsed = extractJson(raw);
  const guide = sanitizeGuide(parsed, events, todayDate);

  if (guide) {
    fs.writeFileSync(GUIDE_PATH, JSON.stringify(guide, null, 2) + '\n', 'utf-8');
    console.log(`✅ 大会週次SEO特集を更新しました (${guide.weekLabel})`);
  } else if (!fs.existsSync(GUIDE_PATH)) {
    const fb = buildFallbackGuide(events, todayDate);
    fs.writeFileSync(GUIDE_PATH, JSON.stringify(fb, null, 2) + '\n', 'utf-8');
    console.warn('⚠️ AI応答のJSON解析に失敗したため、初期SEOガイドを保存しました');
  } else {
    console.warn('⚠️ AI応答のJSON解析に失敗したため、既存のSEOガイドを維持します');
  }

  console.log(formatUsageLog());
}

main().catch((err) => {
  console.error('❌ update_seo_guide.mjs 失敗:', err);
  process.exit(1);
});
