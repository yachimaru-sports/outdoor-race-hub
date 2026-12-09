/**
 * scripts/post_to_x.mjs
 * 毎朝8時の自動更新・GitHub Pagesデプロイ完了後に、
 * 最新の更新内容（大会情報・特価ギア）から X（@yachimaru000）向けの
 * 投稿用テキスト・ワンタップ投稿リンク・画像URLを生成するスクリプト。
 *
 * オプション:
 *   --dry-run             : プレビュー表示のみ
 *   --draft-file=<path>   : メール送信用テキストファイルを指定パスへ出力
 *   --post-api            : X API v2 (OAuth 1.0a) での直接自動投稿も試みる
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { askGeminiText, canCallGemini, formatUsageLog } from './lib/gemini.mjs';

const SITE_URL = 'https://yachimaru-sports.github.io/outdoor-race-hub/';
const X_SHARE_URL = `${SITE_URL}?utm_source=x&utm_medium=social&utm_campaign=daily_update`;
const OGP_IMAGE_URL = 'https://yachimaru-sports.github.io/outdoor-race-hub/og-image.jpg';
const META_PATH = 'src/data/meta.json';
const CHANGELOG_PATH = 'src/data/changelog.json';
const EVENTS_PATH = 'src/data/events.json';
const DEALS_PATH = 'src/data/deals.json';

const isDryRun = process.argv.includes('--dry-run');
const shouldPostApi = process.argv.includes('--post-api');
const noAi = process.argv.includes('--no-ai');
const draftFileArg = process.argv.find((a) => a.startsWith('--draft-file='));
const draftFilePath = draftFileArg ? draftFileArg.slice('--draft-file='.length) : null;
const videoMetaArg = process.argv.find((a) => a.startsWith('--video-meta='));
const videoMetaPath = videoMetaArg ? videoMetaArg.slice('--video-meta='.length) : null;

function loadVideoMeta() {
  if (!videoMetaPath) return null;
  try {
    if (fs.existsSync(videoMetaPath)) {
      return JSON.parse(fs.readFileSync(videoMetaPath, 'utf-8'));
    }
  } catch { /* ignore */ }
  return null;
}

/** 日本時間（JST）の YYYY-MM-DD を取得 */
function getTodayJST() {
  const now = new Date();
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return jst.toISOString().slice(0, 10);
}

/** Xの文字数ウェイトを計算（半角1、全角2、URLは23扱い） */
function calcTweetWeight(text) {
  const withoutUrls = text.replace(/https?:\/\/\S+/g, '');
  const urlMatches = text.match(/https?:\/\/\S+/g) || [];
  let weight = urlMatches.length * 23;
  for (const ch of withoutUrls) {
    weight += ch.charCodeAt(0) <= 0x7f ? 1 : 2;
  }
  return weight;
}

/** 指定ウェイト以内に文字列を省略する */
function truncateByWeight(str, maxWeight) {
  let weight = 0;
  let result = '';
  for (const ch of str) {
    const w = ch.charCodeAt(0) <= 0x7f ? 1 : 2;
    if (weight + w > maxWeight - 2) {
      return result + '…';
    }
    weight += w;
    result += ch;
  }
  return result;
}

/** 当日の更新データから投稿文と注目画像情報を組み立てる */
function buildTweetPayload() {
  const today = getTodayJST();
  let meta = {};
  let changelog = [];
  let events = [];
  let deals = [];

  try { meta = JSON.parse(fs.readFileSync(META_PATH, 'utf-8')); } catch { /* ignore */ }
  try { changelog = JSON.parse(fs.readFileSync(CHANGELOG_PATH, 'utf-8')); } catch { /* ignore */ }
  try { events = JSON.parse(fs.readFileSync(EVENTS_PATH, 'utf-8')); } catch { /* ignore */ }
  try { deals = JSON.parse(fs.readFileSync(DEALS_PATH, 'utf-8')); } catch { /* ignore */ }

  const todayLogs = changelog.filter((c) => c.date === today);
  const priceDrop = todayLogs.find((c) => c.type === 'price_drop');
  const dealAdded = todayLogs.find((c) => c.type === 'deal_added');
  const eventAdded = todayLogs.find((c) => c.type === 'event_added');

  // まもなく締切の大会を1件取得
  const closingSoon = events.find(
    (e) => e.entry_status === 'closing_soon' && e.entry_deadline >= today
  );

  // 本日の注目ギア（値下げ品 or 新着品 or 割引率トップ）の画像を取得
  const targetGearId = priceDrop?.gearId || dealAdded?.gearId;
  let featuredDeal = targetGearId ? deals.find((d) => d.id === targetGearId) : null;
  if (!featuredDeal && deals.length > 0) {
    featuredDeal = [...deals].sort((a, b) => (b.discount_rate || 0) - (a.discount_rate || 0))[0];
  }

  const lines = [];
  lines.push(`⚡【毎朝6時更新】アウトドアレースハブ`);

  const eventsCount = meta.events_count || events.length || 0;
  const dealsCount = meta.deals_count || deals.length || 0;
  lines.push(`大会${eventsCount}件・特価ギア${dealsCount}件を最新化しました！`);

  // 本日のハイライトを優先度順に最大2つピックアップ
  const highlights = [];
  if (eventAdded) {
    highlights.push(`🆕 ${truncateByWeight(eventAdded.title.replace(/^新規大会追加:\s*/, ''), 56)}`);
  }
  if (priceDrop) {
    highlights.push(`🔥 ${truncateByWeight(priceDrop.title.replace(/^値下げ検知:\s*/, ''), 44)} (${priceDrop.detail || '値下げ'})`);
  } else if (dealAdded) {
    highlights.push(`🏷️ ${truncateByWeight(dealAdded.title.replace(/^新着特価ギア発掘:\s*/, ''), 46)} (${dealAdded.detail || '特価'})`);
  }
  if (highlights.length < 2 && closingSoon) {
    highlights.push(`⏳締切間近: ${truncateByWeight(closingSoon.title, 44)}(〜${closingSoon.entry_deadline.slice(5)})`);
  }

  if (highlights.length > 0) {
    lines.push('');
    lines.push(...highlights);
  }

  lines.push('');
  lines.push(X_SHARE_URL);
  lines.push('#トレラン #マラソン #サイクル #アウトドア');

  let text = lines.join('\n');

  if (calcTweetWeight(text) > 280 && highlights.length > 1) {
    const fallbackLines = [
      lines[0],
      lines[1],
      '',
      highlights[0],
      '',
      X_SHARE_URL,
      '#トレラン #マラソン #アウトドア',
    ];
    text = fallbackLines.join('\n');
  }
  if (calcTweetWeight(text) > 280) {
    text = [
      lines[0],
      lines[1],
      '',
      X_SHARE_URL,
      '#トレラン #マラソン #アウトドア',
    ].join('\n');
  }

  return {
    today,
    eventsCount,
    dealsCount,
    tweetText: text,
    intentUrl: `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`,
    featuredDeal,
    priceDrop,
    dealAdded,
    eventAdded,
    closingSoon,
  };
}

/** TikTok用のスライド構成＆キャプションを作成 */
function buildTikTokDraft({ today, eventsCount, dealsCount, featuredDeal, priceDrop, dealAdded, eventAdded, closingSoon }) {
  const slide1 = `⚡【${today}更新】トレラン・マラソン大会＆特価ギア速報`;
  const slide2 = priceDrop
    ? `🔥 今日の値下げギア：${priceDrop.title.replace(/^値下げ検知:\s*/, '')}（${priceDrop.detail || '大幅値下げ'}）`
    : dealAdded
      ? `🏷️ 今日の特価ギア：${dealAdded.title.replace(/^新着特価ギア発掘:\s*/, '')}（${dealAdded.detail || '特価'}）`
      : featuredDeal
        ? `🏷️ 注目特価ギア：${featuredDeal.title}（${featuredDeal.discount_rate || ''}%OFF）`
        : `🏷️ 大会必携ギアの最新特価を毎日更新中！`;

  const slide3 = closingSoon
    ? `⏳ まもなく締切：${closingSoon.title}（〜${closingSoon.entry_deadline}）`
    : eventAdded
      ? `🆕 新規追加大会：${eventAdded.title.replace(/^新規大会追加:\s*/, '')}`
      : `🏔️ 全国${eventsCount}大会の日程・必携装備を一覧比較！`;

  const slide4 = `👇 申込リンク・全${dealsCount}件の特価ギアはプロフィールのリンク「アウトドアレースハブ（OUTDOOR RACE HUB）」から！`;

  const caption = [
    `⚡【毎日朝6時更新】トレラン・マラソン・サイクル大会＆特価ギア速報（${today}）`,
    '',
    closingSoon ? `⏳締切間近：${closingSoon.title}（〜${closingSoon.entry_deadline}）` : '',
    priceDrop ? `🔥値下げ：${priceDrop.title.replace(/^値下げ検知:\s*/, '')}（${priceDrop.detail || ''}）` : '',
    `全国${eventsCount}大会のエントリー情報と必携品・特価ギア${dealsCount}件をまとめています！`,
    '👇 詳細はプロフィールのリンク（アウトドアレースハブ / OUTDOOR RACE HUB）からチェック！',
    '',
    '#トレラン #トレイルランニング #マラソン #ランニング #サイクリング #アウトドアギア #登山 #OUTDOORRACEHUB',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');

  return {
    slidesText: [
      `1枚目（表紙）: ${slide1}`,
      `2枚目（ギア）: ${slide2}`,
      `3枚目（大会）: ${slide3}`,
      `4枚目（誘導）: ${slide4}`,
    ].join('\n'),
    caption,
  };
}

/** メール送信用本文を作成 */
function buildMailBody(payload, videoMeta = null) {
  const { today, tweetText, intentUrl, featuredDeal } = payload;
  const tiktok = buildTikTokDraft(payload);

  const sections = [
    `アウトドアレースハブ（OUTDOOR RACE HUB）の毎朝更新（${today}）が完了しました！`,
    `そのままX（@yachimaru000）やTikTokへ投稿できるテキストと、HP全4ページ（大会・全国マップ・特価ギア・トラベル比較）連動のショート動画をお送りします。`,
    '',
    '========================================',
    '📱 ワンタップでX投稿画面を開く（スマホ・PC対応）',
    '========================================',
    intentUrl,
    '',
    '========================================',
    '📋 コピペ用X投稿テキスト',
    '========================================',
    tweetText,
  ];

  if (videoMeta) {
    sections.push(
      '',
      '========================================',
      `🎬 添付ショート動画（9:16 縦型 / 約15秒 / ${videoMeta.videoSizeMb || ''}MB）`,
      '========================================',
      `※メールに添付の MP4 動画を保存し、上のX投稿画面にそのまま添付して投稿できます！`,
      `・テーマ: ${videoMeta.theme || '日替わり'}`,
      videoMeta.eventTitle ? `・①アウトドア大会: ${videoMeta.eventHook || ''} ${videoMeta.eventTitle}` : '',
      videoMeta.focusPref ? `・②全国マップ: ${videoMeta.focusPref}（${videoMeta.focusPrefCount || 0}大会掲載中）` : '',
      videoMeta.dealTitle ? `・③特価ギア商品: ${videoMeta.dealHook || ''} ${videoMeta.dealTitle}` : '',
      videoMeta.travelSaleTitle ? `・④トラベル比較: 開催中セール${videoMeta.travelLiveCount || 0}件 / ${videoMeta.travelSaleTitle}` : ''
    );
  }

  sections.push(
    '',
    '========================================',
    '🎵 TikTok用 スライド画像テキスト案（フォトモード推奨）',
    '========================================',
    tiktok.slidesText,
    '',
    '========================================',
    '🎵 コピペ用 TikTok 投稿キャプション（説明文）',
    '========================================',
    tiktok.caption,
    '',
    '========================================',
    '🖼️ 画像・アイキャッチについて',
    '========================================',
    '※XではサイトURLを含めて投稿すると、自動で大きなアイキャッチ画像（OGPカード）が表示されます：',
    `サイトOGP画像: ${OGP_IMAGE_URL}`
  );

  if (featuredDeal?.image_url) {
    sections.push('');
    sections.push(`本日の注目ギア画像（${featuredDeal.title}）:`);
    sections.push(featuredDeal.image_url);
  }

  sections.push('');
  sections.push('※添付の動画（または上記画像）を保存して、X・TikTok投稿画面で添付してください。');

  return sections.filter((line) => line !== undefined && line !== null).join('\n');
}

/** RFC 3986 準拠のパーセントエンコード */
function percentEncode(str) {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/** OAuth 1.0a Authorization ヘッダー生成 */
function createOAuthHeader(method, url, { apiKey, apiSecret, accessToken, accessTokenSecret }) {
  const oauthParams = {
    oauth_consumer_key: apiKey,
    oauth_nonce: crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: accessToken,
    oauth_version: '1.0',
  };

  const sortedParams = Object.keys(oauthParams)
    .sort()
    .map((k) => `${percentEncode(k)}=${percentEncode(oauthParams[k])}`)
    .join('&');

  const signatureBase = [
    method.toUpperCase(),
    percentEncode(url),
    percentEncode(sortedParams),
  ].join('&');

  const signingKey = `${percentEncode(apiSecret)}&${percentEncode(accessTokenSecret)}`;
  const signature = crypto
    .createHmac('sha1', signingKey)
    .update(signatureBase)
    .digest('base64');

  const headerParams = { ...oauthParams, oauth_signature: signature };
  const headerString = Object.keys(headerParams)
    .sort()
    .map((k) => `${percentEncode(k)}="${percentEncode(headerParams[k])}"`)
    .join(', ');

  return `OAuth ${headerString}`;
}

/** AIでX投稿文をより自然で反応されやすい文面へブラッシュアップ（失敗時は従来文面へ安全フォールバック） */
async function enhanceTweetWithAi(payload) {
  if (noAi || !canCallGemini()) return payload;

  const { today, eventsCount, dealsCount, featuredDeal, priceDrop, dealAdded, eventAdded, closingSoon } = payload;
  const facts = [
    `日付: ${today}`,
    `掲載大会数: ${eventsCount}件 / 特価ギア数: ${dealsCount}件`,
    eventAdded ? `新着大会: ${eventAdded.title} (${eventAdded.detail || ''})` : '',
    closingSoon ? `締切間近大会: ${closingSoon.title} (締切 ${closingSoon.entry_deadline})` : '',
    priceDrop ? `値下げギア: ${priceDrop.title} (${priceDrop.detail || ''})` : '',
    !priceDrop && dealAdded ? `新着特価ギア: ${dealAdded.title} (${dealAdded.detail || ''})` : '',
    featuredDeal ? `注目ギア: ${featuredDeal.title} (${featuredDeal.discount_rate}%OFF ¥${featuredDeal.price})` : '',
    `必須URL: ${X_SHARE_URL}`,
  ]
    .filter(Boolean)
    .join('\n');

  const prompt = [
    'あなたはアウトドア・トレラン・マラソン情報アカウント（@yachimaru000）の運用担当です。',
    '以下の本日の更新データをもとに、X（Twitter）に投稿する日本語ポスト本文を1つだけ作成してください。',
    '厳守ルール:',
    `1. 本文の中に必ず「${X_SHARE_URL}」をそのまま含めること。`,
    '2. 全角換算で120文字以内（URL除く）に収め、合計280ウェイト未満にすること。',
    '3. 末尾に「#トレラン #マラソン #アウトドア」などのハッシュタグを2〜3個だけ付けること。',
    '4. 誇張やデータにない価格・日付は絶対に書かない。前置きや囲み記号（```）不要で本文のみ出力。',
    `更新データ:\n${facts}`,
  ].join('\n\n');

  const aiRaw = await askGeminiText(prompt, {
    temperature: 0.4,
    timeoutMs: 20000,
    thinkingBudget: 0,
    maxOutputTokens: 350,
    purpose: 'x_post',
  });

  const candidate = aiRaw.replace(/^```[\s\S]*?\n|```$/g, '').trim();
  const weight = calcTweetWeight(candidate);
  if (candidate.length >= 50 && candidate.includes(X_SHARE_URL) && weight <= 280) {
    console.log('✨ AIによるX投稿文ブラッシュアップを適用しました');
    return {
      ...payload,
      tweetText: candidate,
      intentUrl: `https://x.com/intent/tweet?text=${encodeURIComponent(candidate)}`,
    };
  }

  console.warn(`⚠️ AI生成文が規定外のため標準テンプレートを使用します (weight=${weight})`);
  return payload;
}

async function main() {
  const basePayload = buildTweetPayload();
  const payload = await enhanceTweetWithAi(basePayload);
  const weight = calcTweetWeight(payload.tweetText);

  console.log('--- 生成されたX投稿内容 ---');
  console.log(payload.tweetText);
  console.log(`--- 文字数ウェイト: ${weight} / 280 ---`);
  if (!noAi) {
    console.log(formatUsageLog());
  }

  if (draftFilePath) {
    const videoMeta = loadVideoMeta();
    fs.mkdirSync(path.dirname(draftFilePath), { recursive: true });
    fs.writeFileSync(draftFilePath, buildMailBody(payload, videoMeta), 'utf-8');
    console.log(`✉️ メール送信用テキストを出力しました: ${draftFilePath}`);
  }

  if (isDryRun || !shouldPostApi) {
    if (isDryRun) console.log('🧪 --dry-run モードのためAPI投稿はスキップしました。');
    return;
  }

  const apiKey = process.env.X_API_KEY?.trim();
  const apiSecret = process.env.X_API_SECRET?.trim();
  const accessToken = process.env.X_ACCESS_TOKEN?.trim();
  const accessTokenSecret = process.env.X_ACCESS_TOKEN_SECRET?.trim();

  if (!apiKey || !apiSecret || !accessToken || !accessTokenSecret) {
    console.log('⚠️ X APIキー（GitHub Secrets）が未設定のため、API投稿をスキップします。');
    return;
  }

  const endpoint = 'https://api.twitter.com/2/tweets';
  const authHeader = createOAuthHeader('POST', endpoint, {
    apiKey,
    apiSecret,
    accessToken,
    accessTokenSecret,
  });

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text: payload.tweetText }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('❌ X API 投稿エラー:', res.status, JSON.stringify(data));
    process.exitCode = 1;
    return;
  }

  console.log('✅ X（@yachimaru000）への自動投稿に成功しました！ Tweet ID:', data?.data?.id);
}

main().catch((err) => {
  console.error('❌ 予期せぬエラー:', err);
  process.exitCode = 1;
});
