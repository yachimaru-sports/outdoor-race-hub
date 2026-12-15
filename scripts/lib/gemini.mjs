/**
 * scripts/lib/gemini.mjs
 * OUTDOOR RACE HUB 共通 Gemini API ヘルパー
 * - x-goog-api-key ヘッダー認証（URLにキーを露出しない）
 * - 無料枠優先（GEMINI_FREE_API_KEY）→ 上限時のみ有料枠（GEMINI_API_KEY）へ自動フォールバック
 * - Gemini 3.8 Flash / 3.5 Flash-Lite 優先 ＋ 404時のモデル自動フォールバック
 * - 2サイト合算安全上限 ¥1,200（絶対上限 ¥1,500）のうち Outdoor 配分 ¥800 でハードストップ
 */
import fs from 'node:fs';
import path from 'node:path';

const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const RAW_FREE_KEY = (process.env.GEMINI_FREE_API_KEY || '').trim();
const GEMINI_FREE_API_KEY = RAW_FREE_KEY && RAW_FREE_KEY !== GEMINI_API_KEY ? RAW_FREE_KEY : '';
const USAGE_PATH = 'src/data/gemini_usage.json';

const DEFAULT_MONTHLY_BUDGET_YEN = 300; // 他プロジェクト合算・請求ラグを考慮した厳格上限 ¥300（絶対上限 ¥1,500）
const HARD_MAX_YEN = 1500;
const DEFAULT_DAILY_LIMIT = 3; // 有料枠は1日最大3回まで
const DEFAULT_DAILY_GROUNDED_LIMIT = 2; // 有料Grounding(検索連動)は1日最大2回まで
const DEFAULT_FREE_TEXT_DAILY_LIMIT = 100; // 無料枠(検索なし)は1日最大100回まで有効活用
const DEFAULT_FREE_GROUNDED_DAILY_LIMIT = 15; // 無料枠(検索連動)は1日最大15回まで
const FREE_MIN_INTERVAL_MS = 4200; // 無料枠RPM制限(15RPM)回避のための最小送信間隔
const MAX_CONSECUTIVE_ERRORS = 2; // 連続エラー2回でプロセス内自動遮断（サーキットブレーカー）
const DEFAULT_USD_TO_JPY = 158.3;
const RETENTION_DAYS = 35;

const SEARCH_MODEL_FALLBACKS = ['gemini-2.5-flash', 'gemini-3.5-flash', 'gemini-3.8-flash'];
const TEXT_MODEL_FALLBACKS = ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-3.5-flash-lite'];

let freeQuotaExhausted = false;
let freeSearchExhausted = false;
let freeCircuitBroken = false;
let freeConsecutiveErrors = 0;
let lastFreeRequestAt = 0;
let paidQuotaExhausted = false;
let paidCircuitBroken = false;
let paidConsecutiveErrors = 0;
let budgetWarned = false;
const unavailableModels = new Set();

const sessionStats = {
  requests: 0,
  freeRequests: 0,
  paidRequests: 0,
  groundedRequests: 0,
  inputTokens: 0,
  outputTokens: 0,
  thinkingTokens: 0,
  costYen: 0,
  worstCaseCostYen: 0,
  byPurpose: {},
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getJstNowParts(now = new Date()) {
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const iso = jst.toISOString();
  const date = iso.slice(0, 10);
  return {
    date,
    isoJst: `${date}T${iso.slice(11, 19)}+09:00`,
  };
}

function parseEnvNumber(name, fallback, min = 0) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const num = Number(raw);
  return Number.isFinite(num) && num >= min ? num : fallback;
}

function getConfig() {
  return {
    budgetLimitYen: parseEnvNumber('GEMINI_MONTHLY_BUDGET_YEN', DEFAULT_MONTHLY_BUDGET_YEN, 0),
    dailyRequestLimit: parseEnvNumber('GEMINI_DAILY_LIMIT', DEFAULT_DAILY_LIMIT, 0),
    dailyGroundedLimit: parseEnvNumber('GEMINI_DAILY_GROUNDED_LIMIT', DEFAULT_DAILY_GROUNDED_LIMIT, 0),
    usdToJpy: parseEnvNumber('GEMINI_USD_TO_JPY', DEFAULT_USD_TO_JPY, 1),
  };
}

function roundYen(value) {
  return Math.round((Number(value) || 0) * 10000) / 10000;
}

function createEmptyUsage(month, config, isoJst) {
  return {
    month,
    budgetLimitYen: config.budgetLimitYen,
    hardMaxYen: HARD_MAX_YEN,
    dailyRequestLimit: config.dailyRequestLimit,
    dailyGroundedLimit: config.dailyGroundedLimit,
    usdToJpy: config.usdToJpy,
    paidBlockedMonth: null,
    paidBlockedDate: null,
    paidBlockedReason: null,
    totalRequests: 0,
    freeRequests: 0,
    paidRequests: 0,
    totalGroundedRequests: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalThinkingTokens: 0,
    estimatedCostYen: 0,
    estimatedWorstCaseYen: 0,
    dailyRequests: {},
    byPurpose: {},
    lastUpdatedAt: isoJst,
  };
}

function pruneDailyRequests(dailyRequests, currentDate) {
  const keys = Object.keys(dailyRequests || {}).sort();
  if (keys.length <= RETENTION_DAYS) return dailyRequests || {};
  const cutoffMs = new Date(`${currentDate}T00:00:00+09:00`).getTime() - RETENTION_DAYS * 86400000;
  const pruned = {};
  for (const key of keys) {
    const ms = new Date(`${key}T00:00:00+09:00`).getTime();
    if (!Number.isNaN(ms) && ms >= cutoffMs) {
      pruned[key] = dailyRequests[key];
    }
  }
  return pruned;
}

function loadUsage(now = new Date()) {
  const { date, isoJst } = getJstNowParts(now);
  const currentMonth = date.slice(0, 7);
  const config = getConfig();

  let data = null;
  try {
    if (fs.existsSync(USAGE_PATH)) {
      data = JSON.parse(fs.readFileSync(USAGE_PATH, 'utf-8'));
    }
  } catch {
    data = null;
  }

  if (!data || data.month !== currentMonth) {
    return createEmptyUsage(currentMonth, config, isoJst);
  }

  return {
    ...createEmptyUsage(currentMonth, config, isoJst),
    ...data,
    month: currentMonth,
    budgetLimitYen: config.budgetLimitYen,
    hardMaxYen: HARD_MAX_YEN,
    dailyRequestLimit: config.dailyRequestLimit,
    dailyGroundedLimit: config.dailyGroundedLimit,
    usdToJpy: config.usdToJpy,
    paidBlockedMonth: data.paidBlockedMonth || null,
    paidBlockedDate: data.paidBlockedDate || null,
    paidBlockedReason: data.paidBlockedReason || null,
    freeRequests: Number(data.freeRequests) || 0,
    paidRequests: Number(data.paidRequests) || 0,
    dailyRequests: data.dailyRequests || {},
    byPurpose: data.byPurpose || {},
  };
}

function saveUsage(usage) {
  fs.mkdirSync(path.dirname(USAGE_PATH), { recursive: true });
  fs.writeFileSync(USAGE_PATH, JSON.stringify(usage, null, 2) + '\n', 'utf-8');
}

/** 日付・モデル別料金表（有料キーはGrounding無料枠0として保守的に実費計上） */
function getPricing(model, dateStr) {
  const is2027OrLater = String(dateStr || '') >= '2027-01-01';
  if (model === 'gemini-3.8-flash') {
    return is2027OrLater
      ? { inputPer1M: 1.50, outputPer1M: 7.50, groundingPer1k: 35.0 }
      : { inputPer1M: 0.75, outputPer1M: 3.75, groundingPer1k: 35.0 };
  }
  if (model === 'gemini-3.5-flash-lite') {
    return { inputPer1M: 0.30, outputPer1M: 2.50, groundingPer1k: 35.0 };
  }
  if (model === 'gemini-3.5-flash') {
    return { inputPer1M: 0.75, outputPer1M: 3.75, groundingPer1k: 35.0 };
  }
  return { inputPer1M: 0.30, outputPer1M: 2.50, groundingPer1k: 35.0 };
}

function extractTokenCounts(usageMetadata) {
  const inputTokens = Number(usageMetadata?.promptTokenCount) || 0;
  const candidatesTokens = Number(usageMetadata?.candidatesTokenCount) || 0;
  const thinkingTokens = Number(usageMetadata?.thoughtsTokenCount) || 0;
  const totalTokens = Number(usageMetadata?.totalTokenCount) || 0;
  const billableOutputTokens = Math.max(
    candidatesTokens + thinkingTokens,
    Math.max(0, totalTokens - inputTokens)
  );
  return { inputTokens, billableOutputTokens, thinkingTokens };
}

function recordUsage({ model, purpose, grounded, tier, usageMetadata, searchQueriesCount = 1 }) {
  const now = new Date();
  const { date, isoJst } = getJstNowParts(now);
  const usage = loadUsage(now);
  const pricing = getPricing(model, date);
  const { inputTokens, billableOutputTokens, thinkingTokens } = extractTokenCounts(usageMetadata);

  const dayEntry = usage.dailyRequests[date] || {
    requests: 0,
    freeRequests: 0,
    freeGrounded: 0,
    freeText: 0,
    paidRequests: 0,
    grounded: 0,
    paidGrounded: 0,
    inputTokens: 0,
    outputTokens: 0,
    costYen: 0,
  };

  let requestCostYen = 0;
  let requestWorstYen = 0;

  if (tier === 'paid') {
    const tokenUsd =
      (inputTokens / 1_000_000) * pricing.inputPer1M +
      (billableOutputTokens / 1_000_000) * pricing.outputPer1M;

    const queryMultiplier = grounded ? Math.max(1, Number(searchQueriesCount) || 1) : 0;
    const groundingUsd = grounded ? (pricing.groundingPer1k / 1000) * queryMultiplier : 0;

    requestCostYen = (tokenUsd + groundingUsd) * usage.usdToJpy;
    requestWorstYen = requestCostYen;
  }

  usage.totalRequests += 1;
  if (tier === 'free') usage.freeRequests += 1;
  else usage.paidRequests += 1;

  if (grounded) usage.totalGroundedRequests += 1;
  usage.totalInputTokens += inputTokens;
  usage.totalOutputTokens += billableOutputTokens;
  usage.totalThinkingTokens += thinkingTokens;
  usage.estimatedCostYen = roundYen(usage.estimatedCostYen + requestCostYen);
  usage.estimatedWorstCaseYen = roundYen(usage.estimatedWorstCaseYen + requestWorstYen);

  dayEntry.requests += 1;
  dayEntry.freeRequests = (dayEntry.freeRequests || 0) + (tier === 'free' ? 1 : 0);
  if (tier === 'free') {
    if (grounded) dayEntry.freeGrounded = (dayEntry.freeGrounded || 0) + 1;
    else dayEntry.freeText = (dayEntry.freeText || 0) + 1;
  }
  dayEntry.paidRequests = (dayEntry.paidRequests || 0) + (tier === 'paid' ? 1 : 0);
  if (grounded) {
    dayEntry.grounded += 1;
    if (tier === 'paid') dayEntry.paidGrounded = (dayEntry.paidGrounded || 0) + 1;
  }
  dayEntry.inputTokens += inputTokens;
  dayEntry.outputTokens += billableOutputTokens;
  dayEntry.costYen = roundYen(dayEntry.costYen + requestCostYen);
  usage.dailyRequests[date] = dayEntry;
  usage.dailyRequests = pruneDailyRequests(usage.dailyRequests, date);

  const pKey = purpose || 'other';
  const pEntry = usage.byPurpose[pKey] || {
    requests: 0,
    freeRequests: 0,
    paidRequests: 0,
    grounded: 0,
    inputTokens: 0,
    outputTokens: 0,
    thinkingTokens: 0,
    costYen: 0,
  };
  pEntry.requests += 1;
  pEntry.freeRequests = (pEntry.freeRequests || 0) + (tier === 'free' ? 1 : 0);
  pEntry.paidRequests = (pEntry.paidRequests || 0) + (tier === 'paid' ? 1 : 0);
  if (grounded) pEntry.grounded += 1;
  pEntry.inputTokens += inputTokens;
  pEntry.outputTokens += billableOutputTokens;
  pEntry.thinkingTokens += thinkingTokens;
  pEntry.costYen = roundYen(pEntry.costYen + requestCostYen);
  usage.byPurpose[pKey] = pEntry;
  usage.lastUpdatedAt = isoJst;

  saveUsage(usage);

  sessionStats.requests += 1;
  if (tier === 'free') sessionStats.freeRequests += 1;
  else sessionStats.paidRequests += 1;
  if (grounded) sessionStats.groundedRequests += 1;
  sessionStats.inputTokens += inputTokens;
  sessionStats.outputTokens += billableOutputTokens;
  sessionStats.thinkingTokens += thinkingTokens;
  sessionStats.costYen = roundYen(sessionStats.costYen + requestCostYen);
  sessionStats.worstCaseCostYen = roundYen(sessionStats.worstCaseCostYen + requestWorstYen);

  const sp = sessionStats.byPurpose[pKey] || {
    requests: 0,
    freeRequests: 0,
    paidRequests: 0,
    grounded: 0,
    inputTokens: 0,
    outputTokens: 0,
    thinkingTokens: 0,
    costYen: 0,
  };
  sp.requests += 1;
  sp.freeRequests = (sp.freeRequests || 0) + (tier === 'free' ? 1 : 0);
  sp.paidRequests = (sp.paidRequests || 0) + (tier === 'paid' ? 1 : 0);
  if (grounded) sp.grounded += 1;
  sp.inputTokens += inputTokens;
  sp.outputTokens += billableOutputTokens;
  sp.thinkingTokens += thinkingTokens;
  sp.costYen = roundYen(sp.costYen + requestCostYen);
  sessionStats.byPurpose[pKey] = sp;
}

export function markPaidBlocked({ reason = 'quota_exhausted', monthly = false } = {}) {
  const now = new Date();
  const { date, isoJst } = getJstNowParts(now);
  const currentMonth = date.slice(0, 7);
  const usage = loadUsage(now);
  usage.paidBlockedDate = date;
  if (monthly) {
    usage.paidBlockedMonth = currentMonth;
  }
  usage.paidBlockedReason = String(reason || '').slice(0, 200);
  usage.lastUpdatedAt = isoJst;
  saveUsage(usage);
  paidQuotaExhausted = true;
}

export function canUseFreeTier({ useSearch = false } = {}) {
  if (!GEMINI_FREE_API_KEY || freeCircuitBroken) return false;
  if (useSearch ? freeSearchExhausted : freeQuotaExhausted) return false;
  const now = new Date();
  const { date } = getJstNowParts(now);
  const usage = loadUsage(now);
  const dayEntry = usage.dailyRequests[date] || {};
  if (useSearch) {
    const todayFreeGrounded = dayEntry.freeGrounded ?? 0;
    return todayFreeGrounded < DEFAULT_FREE_GROUNDED_DAILY_LIMIT;
  }
  const todayFreeText = dayEntry.freeText ?? Math.max(0, (dayEntry.freeRequests || 0) - (dayEntry.freeGrounded || 0));
  return todayFreeText < DEFAULT_FREE_TEXT_DAILY_LIMIT;
}

export function canUsePaidTier({ silent = false, useSearch = false } = {}) {
  if (!GEMINI_API_KEY || paidQuotaExhausted || paidCircuitBroken) return false;

  const now = new Date();
  const { date } = getJstNowParts(now);
  const currentMonth = date.slice(0, 7);
  const usage = loadUsage(now);

  if (usage.paidBlockedMonth && usage.paidBlockedMonth === currentMonth) {
    if (!silent && !budgetWarned) {
      budgetWarned = true;
      console.warn(
        `🛑 当月(${currentMonth})は有料API利用停止中のためスキップしました（理由: ${usage.paidBlockedReason || '月間リミット到達'}）`
      );
    }
    return false;
  }

  if (usage.paidBlockedDate && usage.paidBlockedDate === date) {
    if (!silent && !budgetWarned) {
      budgetWarned = true;
      console.warn(
        `🛑 本日(${date})は有料API停止ロック中のためスキップしました（理由: ${usage.paidBlockedReason || '429クォータ到達'}）`
      );
    }
    return false;
  }

  if (usage.estimatedCostYen >= usage.budgetLimitYen) {
    if (!silent && !budgetWarned) {
      budgetWarned = true;
      console.warn(
        `🛑 月間予算上限到達により有料API呼び出しをスキップしました（累計 ¥${usage.estimatedCostYen.toFixed(
          2
        )} / 安全上限 ¥${usage.budgetLimitYen}・絶対上限 ¥${usage.hardMaxYen}）`
      );
    }
    return false;
  }

  const dayEntry = usage.dailyRequests[date];
  const todayPaidCount = dayEntry?.paidRequests ?? dayEntry?.requests ?? 0;
  if (todayPaidCount >= usage.dailyRequestLimit) {
    if (!silent && !budgetWarned) {
      budgetWarned = true;
      console.warn(
        `🛑 本日の有料リクエスト上限到達によりAPI呼び出しをスキップしました（本日 ${todayPaidCount}回 / 上限 ${usage.dailyRequestLimit}回）`
      );
    }
    return false;
  }

  if (useSearch) {
    const todayPaidGrounded = dayEntry?.paidGrounded ?? (dayEntry?.paidRequests ? dayEntry?.grounded : 0) ?? 0;
    const groundedLimit = usage.dailyGroundedLimit ?? DEFAULT_DAILY_GROUNDED_LIMIT;
    if (todayPaidGrounded >= groundedLimit) {
      if (!silent && !budgetWarned) {
        budgetWarned = true;
        console.warn(
          `🛑 本日の有料Grounding上限到達により検索API呼び出しをスキップしました（本日 ${todayPaidGrounded}回 / 上限 ${groundedLimit}回）`
        );
      }
      return false;
    }
  }

  return true;
}

export function canCallGemini({ silent = false, useSearch = false } = {}) {
  return canUseFreeTier({ useSearch }) || canUsePaidTier({ silent, useSearch });
}

export function hasGeminiKey({ useSearch = false } = {}) {
  return canCallGemini({ silent: false, useSearch });
}

function buildModelQueue(initialModel, useSearch) {
  const base = useSearch ? SEARCH_MODEL_FALLBACKS : TEXT_MODEL_FALLBACKS;
  const list = initialModel ? [initialModel, ...base] : [...base];
  return [...new Set(list)].filter((m) => !unavailableModels.has(m));
}

/** モデル世代に応じた thinkingConfig を構築（3系は thinkingLevel、2.5系は thinkingBudget） */
function buildThinkingConfig(model, thinkingBudget) {
  if (/^gemini-3/i.test(model)) {
    return { thinkingLevel: 'low' };
  }
  return { thinkingBudget };
}

async function sendSingleTierRaw({
  tier,
  apiKey,
  rawBody,
  initialModel,
  timeoutMs,
  tries,
  thinkingBudget,
  useSearch,
  purpose,
}) {
  const models = buildModelQueue(initialModel, useSearch);

  for (let mIdx = 0; mIdx < models.length; mIdx++) {
    const activeModel = models[mIdx];
    let includeThinking = thinkingBudget !== null && thinkingBudget !== undefined;

    for (let i = 0; i < tries; i++) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${activeModel}:generateContent`;

      const payload = {
        ...rawBody,
        generationConfig: { ...(rawBody.generationConfig || {}) },
      };
      if (includeThinking && !payload.generationConfig.thinkingConfig) {
        payload.generationConfig.thinkingConfig = buildThinkingConfig(activeModel, thinkingBudget);
      } else if (!includeThinking && payload.generationConfig.thinkingConfig) {
        delete payload.generationConfig.thinkingConfig;
      }
      if (
        typeof payload.generationConfig.maxOutputTokens === 'number' &&
        payload.generationConfig.maxOutputTokens > 0 &&
        includeThinking &&
        /^gemini-3/i.test(activeModel)
      ) {
        payload.generationConfig.maxOutputTokens += 1024;
      }
      if (useSearch && !payload.tools) {
        payload.tools = [{ google_search: {} }];
      }

      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (res.status === 400) {
          const errBody = await res.text().catch(() => '');
          const authOrInvalid = /API_KEY_INVALID|API key not valid/i.test(errBody);
          if (includeThinking && !authOrInvalid) {
            includeThinking = false;
            console.warn(`⚠️ ${activeModel} の thinkingConfig を外して再試行します`);
            i = Math.max(-1, i - 1);
            continue;
          }
          return {
            ok: false,
            status: res.status,
            authOrInvalid,
            message: errBody.slice(0, 180),
          };
        }

        if (res.status === 404) {
          unavailableModels.add(activeModel);
          if (mIdx + 1 < models.length) {
            console.warn(`⚠️ ${activeModel} が利用不可(404)のため ${models[mIdx + 1]} へ切り替えます`);
            break;
          }
          const errBody = await res.text().catch(() => '');
          return { ok: false, status: 404, message: errBody.slice(0, 180) };
        }

        if (res.status === 401 || res.status === 403) {
          const errBody = await res.text().catch(() => '');
          return { ok: false, status: res.status, authOrInvalid: true, message: errBody.slice(0, 180) };
        }

        if (res.status === 429) {
          const body = await res.text().catch(() => '');
          const dailyExhausted = /per\s*day|PerDay|GenerateRequestsPerDay|limit:\s*0\b|exceeded your current quota|billing|spending/i.test(
            body
          );
          if (!dailyExhausted && i + 1 < tries) {
            // RPM（分間回数制限）の場合は長めに待機して1回だけ再試行
            await sleep(8000);
            continue;
          }
          return { ok: false, status: 429, dailyExhausted, rpmLimited: !dailyExhausted, message: body.slice(0, 180) };
        }

        if (res.status >= 500) {
          if (i + 1 < tries) {
            await sleep(2000 * (i + 1));
            continue;
          }
          return { ok: false, status: res.status, message: `Server Error ${res.status}` };
        }

        if (!res.ok) {
          const errBody = await res.text().catch(() => '');
          return { ok: false, status: res.status, message: errBody.slice(0, 180) };
        }

        const data = await res.json();
        const grounded = Boolean(
          useSearch || (Array.isArray(payload.tools) && payload.tools.some((t) => t.google_search))
        );
        const searchQueries = data.candidates?.[0]?.groundingMetadata?.webSearchQueries;
        const searchQueriesCount = Array.isArray(searchQueries) && searchQueries.length > 0 ? searchQueries.length : 1;
        recordUsage({
          model: activeModel,
          purpose,
          grounded,
          tier,
          usageMetadata: data.usageMetadata,
          searchQueriesCount,
        });

        const parts = data.candidates?.[0]?.content?.parts || [];
        return {
          ok: true,
          text: parts.map((p) => p.text || '').join('\n').trim(),
          status: 200,
          model: activeModel,
        };
      } catch (err) {
        if (i + 1 < tries) {
          if (includeThinking && /timeout|abort/i.test(err?.message || err?.name || '')) {
            includeThinking = false;
          }
          await sleep(1500);
        } else if (mIdx + 1 < models.length) {
          console.warn(`⚠️ ${activeModel} タイムアウトのため ${models[mIdx + 1]} へ切り替えます`);
          break;
        } else {
          return { ok: false, status: 0, message: err?.message || 'タイムアウト' };
        }
      }
    }
  }
  return { ok: false, status: 404, message: '利用可能なモデルが見つかりません' };
}

/** 自由形式リクエスト（マルチモーダル画像判定等にも利用可能） */
export async function askGeminiRaw(
  rawBody,
  {
    model = 'gemini-3.8-flash',
    timeoutMs = 25000,
    tries = 2,
    thinkingBudget = 0,
    useSearch = false,
    purpose = 'custom',
  } = {}
) {
  if (!canCallGemini({ useSearch })) return { ok: false, text: '', status: 0, model };

  if (canUseFreeTier({ useSearch })) {
    const elapsed = Date.now() - lastFreeRequestAt;
    if (elapsed < FREE_MIN_INTERVAL_MS) {
      await sleep(FREE_MIN_INTERVAL_MS - elapsed);
    }
    lastFreeRequestAt = Date.now();

    const freeRes = await sendSingleTierRaw({
      tier: 'free',
      apiKey: GEMINI_FREE_API_KEY,
      rawBody,
      initialModel: model,
      timeoutMs,
      tries,
      thinkingBudget,
      useSearch,
      purpose,
    });
    if (freeRes.ok) {
      freeConsecutiveErrors = 0;
      return freeRes;
    }

    freeConsecutiveErrors += 1;
    if (freeConsecutiveErrors >= MAX_CONSECUTIVE_ERRORS && !freeRes.dailyExhausted && !freeRes.authOrInvalid) {
      freeCircuitBroken = true;
      console.warn(`🛑 無料枠APIで連続エラー(${freeConsecutiveErrors}回)が発生したため、浪費防止のため今回の無料枠呼び出しを自動停止します`);
      return { ok: false, text: '', status: freeRes.status, model };
    }

    if ((freeRes.status === 429 && freeRes.dailyExhausted) || freeRes.authOrInvalid) {
      if (useSearch && !freeRes.authOrInvalid) {
        freeSearchExhausted = true;
      } else {
        freeQuotaExhausted = true;
        if (freeRes.authOrInvalid) freeSearchExhausted = true;
      }
      const reason = freeRes.status === 429 ? '無料枠の日次上限到達' : `無料枠キー利用不可(${freeRes.status})`;
      if (canUsePaidTier({ silent: true, useSearch })) {
        console.warn(`🔄 ${reason}のため、有料クレジット枠へ自動切替して継続します`);
      } else {
        console.warn(`⚠️ ${reason}です。利用可能な有料枠がないためスキップします`);
        return { ok: false, text: '', status: freeRes.status, model };
      }
    } else {
      // RPM制限や一時的通信エラー(5xx等)の場合は有料枠へ逃がさずスキップ（障害時の有料枠浪費を防止）
      console.warn(`⚠️ 無料枠API一時エラー (${freeRes.status}): ${freeRes.message}（有料枠保護のため切替せずスキップ）`);
      return { ok: false, text: '', status: freeRes.status, model };
    }
  }

  if (!canUsePaidTier({ useSearch })) return { ok: false, text: '', status: 0, model };

  const paidRes = await sendSingleTierRaw({
    tier: 'paid',
    apiKey: GEMINI_API_KEY,
    rawBody,
    initialModel: model,
    timeoutMs,
    tries,
    thinkingBudget,
    useSearch,
    purpose,
  });
  if (paidRes.ok) {
    paidConsecutiveErrors = 0;
    return paidRes;
  }

  paidConsecutiveErrors += 1;
  if (paidRes.status === 429 || paidRes.authOrInvalid) {
    const isBillingOrQuota = /billing|spending|budget|exceeded your current quota/i.test(paidRes.message || '');
    markPaidBlocked({
      reason: `HTTP ${paidRes.status}: ${(paidRes.message || 'quota exhausted').slice(0, 120)}`,
      monthly: false,
    });
    console.warn(
      `🛑 有料枠APIが上限(${paidRes.status})に達したため本日ロックを保存しました${isBillingOrQuota ? '（クォータ/請求上限）' : ''}。以降は他ソースのみで継続します`
    );
  } else {
    if (paidConsecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
      paidCircuitBroken = true;
      console.warn(`🛑 有料枠APIで連続エラー(${paidConsecutiveErrors}回)が発生したため、浪費防止のため今回の有料枠呼び出しを自動停止します`);
    } else {
      console.warn(`⚠️ Gemini API エラー (${paidRes.status}): ${paidRes.message}`);
    }
  }
  return { ok: false, text: '', status: paidRes.status, model };
}

/** Google検索連動（Google Search Grounding）付き問い合わせ */
export async function askGeminiSearch(
  prompt,
  {
    model = 'gemini-3.8-flash',
    temperature = 0.1,
    timeoutMs = 55000,
    tries = 2,
    thinkingBudget = 0,
    maxOutputTokens = 1600,
    purpose = 'search',
  } = {}
) {
  const generationConfig = { temperature };
  if (typeof maxOutputTokens === 'number' && maxOutputTokens > 0) {
    generationConfig.maxOutputTokens = maxOutputTokens;
  }
  const res = await askGeminiRaw(
    {
      contents: [{ parts: [{ text: prompt }] }],
      tools: [{ google_search: {} }],
      generationConfig,
    },
    { model, timeoutMs, tries, thinkingBudget, useSearch: true, purpose }
  );
  return res.ok ? res.text : '';
}

/** 検索なしのテキスト・JSON生成（デフォルト: gemini-3.5-flash-lite / 自動フォールバック） */
export async function askGeminiText(
  prompt,
  {
    model = 'gemini-3.5-flash-lite',
    temperature = 0.2,
    timeoutMs = 25000,
    tries = 2,
    thinkingBudget = 0,
    maxOutputTokens = 1400,
    purpose = 'text',
  } = {}
) {
  const generationConfig = { temperature };
  if (typeof maxOutputTokens === 'number' && maxOutputTokens > 0) {
    generationConfig.maxOutputTokens = maxOutputTokens;
  }
  const res = await askGeminiRaw(
    {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig,
    },
    { model, timeoutMs, tries, thinkingBudget, useSearch: false, purpose }
  );
  return res.ok ? res.text : '';
}

/** 応答テキストから JSON（オブジェクトまたは配列）を安全に抽出 */
export function extractJson(text) {
  if (!text) return null;
  const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  const m = cleaned.match(/(\[[\s\S]*\]|\{[\s\S]*\})/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

/** 応答テキストからURLリストを抽出 */
export function extractUrls(text) {
  if (!text) return [];
  const matches = text.match(/https?:\/\/[^\s"'<>)\]]+/g) || [];
  return [...new Set(matches.map((u) => u.replace(/[.,;。、]+$/, '')))];
}

export function getSessionUsageSummary() {
  return { ...sessionStats, byPurpose: { ...sessionStats.byPurpose } };
}

export function getMonthlyUsageSummary() {
  return loadUsage(new Date());
}

export function formatUsageLog() {
  const s = getSessionUsageSummary();
  const m = getMonthlyUsageSummary();
  return [
    `💰 Gemini API 今回コスト: ¥${s.costYen.toFixed(
      4
    )}（計${s.requests}回: 無料${s.freeRequests}回・有料${s.paidRequests}回 / 入力${s.inputTokens.toLocaleString()}tok / 出力${s.outputTokens.toLocaleString()}tok / 思考${s.thinkingTokens.toLocaleString()}tok）`,
    `📊 当月累計 (${m.month}): ¥${m.estimatedCostYen.toFixed(4)} / 安全上限 ¥${
      m.budgetLimitYen
    }（計${m.totalRequests}回: 無料${m.freeRequests}回・有料${m.paidRequests}回 / 最大想定 ¥${m.estimatedWorstCaseYen.toFixed(
      2
    )}）`,
  ].join('\n');
}
