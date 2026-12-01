/**
 * scripts/enrich_deals_ai.mjs
 * 特価ギア（src/data/deals.json）へ「競技別・目利き1行コメント（ai_comment）」を自動付与
 *
 * - 未付与（!d.ai_comment）のアイテム最大12件を1回の Gemini 呼び出しで一括生成してキャッシュ
 * - 無料枠優先＋有料自動フォールバック（月間予算ハード停止付き）
 */
import fs from 'node:fs';
import {
  askGeminiText,
  canCallGemini,
  extractJson,
  formatUsageLog,
} from './lib/gemini.mjs';

const DEALS_PATH = 'src/data/deals.json';
const DEFAULT_LIMIT = 12;

function parseLimitArg() {
  const arg = process.argv.find((a) => a.startsWith('--limit='));
  if (!arg) return DEFAULT_LIMIT;
  const n = Number(arg.slice('--limit='.length));
  return Number.isFinite(n) && n > 0 ? Math.min(30, Math.floor(n)) : DEFAULT_LIMIT;
}

async function main() {
  const limit = parseLimitArg();

  if (!canCallGemini()) {
    console.log('ℹ️ Gemini API未使用（キー未設定または予算・上限保護中）のためギア目利きコメント生成をスキップします');
    return;
  }

  const deals = JSON.parse(fs.readFileSync(DEALS_PATH, 'utf-8'));
  const targets = deals.filter((d) => !d.ai_comment).slice(0, limit);

  if (targets.length === 0) {
    console.log('ℹ️ 未付与の特価ギアがないため、ギア目利きコメント生成をスキップします（コスト ¥0）');
    return;
  }

  const listText = targets
    .map(
      (d) =>
        `- id:${d.id} | カテゴリ:${d.category} | 割引:${d.discount_rate}%OFF (¥${d.price}) | 商品名:${String(
          d.title
        ).slice(0, 80)}`
    )
    .join('\n');

  const prompt = [
    '以下のアウトドア・トレラン・マラソン・サイクリング向け特価ギアについて、購入を検討する選手向けの「競技別・目利き1行コメント」を日本語40字以内で生成してください。',
    'ルール:',
    '- どんな大会・距離・用途に向くかと、割安感を端的に書く（例: 「長距離トレランの必携防水に最適。半額クラスの狙い目」）。',
    '- 商品名にないスペックを捏造しない。',
    '- 出力は {"ギアid": "40字以内の日本語コメント"} のJSONオブジェクト1つのみ（説明不要）。',
    `対象ギア:\n${listText}`,
  ].join('\n\n');

  const raw = await askGeminiText(prompt, {
    timeoutMs: 25000,
    thinkingBudget: 0,
    maxOutputTokens: 1200,
    purpose: 'deal_comment',
  });

  const parsed = extractJson(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    console.warn('⚠️ ギア目利きコメントのJSON解析に失敗したためスキップします');
    console.log(formatUsageLog());
    return;
  }

  let updatedCount = 0;
  for (const deal of targets) {
    const comment = parsed[deal.id];
    if (typeof comment === 'string' && comment.trim()) {
      deal.ai_comment = comment.trim().slice(0, 60);
      updatedCount += 1;
    }
  }

  if (updatedCount > 0) {
    fs.writeFileSync(DEALS_PATH, JSON.stringify(deals, null, 2) + '\n', 'utf-8');
  }

  console.log(`🏷️ 特価ギア目利きコメント付与完了: ${updatedCount} / ${targets.length}件`);
  console.log(formatUsageLog());
}

main().catch((err) => {
  console.error('❌ enrich_deals_ai.mjs 失敗:', err);
  process.exit(1);
});
