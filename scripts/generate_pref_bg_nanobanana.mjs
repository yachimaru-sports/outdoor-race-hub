/**
 * scripts/generate_pref_bg_nanobanana.mjs
 * Gemini 画像生成API（Nano Banana: gemini-2.5-flash-image）を用いて
 * 47都道府県オリジナル風景背景（16:9 WebP）を生成するスクリプト。
 *
 * - 既に public/hero-bg/prefectures/<code>.webp が存在する県は自動スキップ（途中再開対応）
 * - x-goog-api-key ヘッダー認証（URLにキーを露出しない）
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { canUsePaidTier } from './lib/gemini.mjs';

const ROOT_DIR = process.cwd();
const OUT_DIR = path.join(ROOT_DIR, 'public', 'hero-bg', 'prefectures');
fs.mkdirSync(OUT_DIR, { recursive: true });

// .env からの補完（環境変数優先）
if (!process.env.GEMINI_API_KEY && fs.existsSync(path.join(ROOT_DIR, '.env'))) {
  const envText = fs.readFileSync(path.join(ROOT_DIR, '.env'), 'utf8');
  const m = envText.match(/^GEMINI_API_KEY=(.+)$/m);
  if (m) process.env.GEMINI_API_KEY = m[1].trim();
}

const API_KEY = (process.env.GEMINI_API_KEY || '').trim();
if (!API_KEY) {
  console.error('❌ GEMINI_API_KEY が設定されていません。');
  process.exit(1);
}

const PREF_PROMPTS = {
  '01': ['北海道', 'Vast Hokkaido alpine trail ridge at golden hour, Daisetsuzan mountains, clear sky, wildflowers, photorealistic wide angle outdoor landscape'],
  '02': ['青森県', 'Aomori Hakkoda mountain autumn forest trail, Oirase gorge stream, crisp morning sunlight, photorealistic wide angle landscape'],
  '03': ['岩手県', 'Iwate Mount Iwate volcanic highland trail, green meadow, clear blue sky, outdoor running scenery, photorealistic wide angle landscape'],
  '04': ['宮城県', 'Miyagi Matsushima coastal cycling road overlooking pine islands, sparkling sea, morning light, photorealistic wide angle landscape'],
  '05': ['秋田県', 'Akita Lake Tazawa turquoise shoreline cycling path, beech forest mountains, soft morning sun, photorealistic wide angle landscape'],
  '06': ['山形県', 'Yamagata Dewa Sanzan green mountain ridge trail, misty valley below, sunrise glow, photorealistic wide angle landscape'],
  '07': ['福島県', 'Fukushima Bandai Azuma Skyline scenic highland road, volcanic plateau, dramatic clouds, photorealistic wide angle landscape'],
  '08': ['茨城県', 'Ibaraki Tsukuba mountain ridge trail overlooking Kanto plain at sunrise, photorealistic wide angle landscape'],
  '09': ['栃木県', 'Tochigi Nikko Senjogahara highland boardwalk and autumn mountain trail, crisp air, photorealistic wide angle landscape'],
  '10': ['群馬県', 'Gunma Joshinetsu highland mountain ridge trail, sea of clouds, morning sunlight, photorealistic wide angle landscape'],
  '11': ['埼玉県', 'Saitama Chichibu forested mountain trail, cedar trees, dappled sunlight, trail running path, photorealistic wide angle landscape'],
  '12': ['千葉県', 'Chiba Boso peninsula coastal road and rolling green hills, Pacific ocean horizon, sunny morning, photorealistic wide angle landscape'],
  '13': ['東京都', 'Tokyo Okutama green mountain ridge trail overlooking misty forested valleys at dawn, photorealistic wide angle landscape'],
  '14': ['神奈川県', 'Kanagawa Hakone mountain ridge trail with distant Mount Fuji, crisp morning air, photorealistic wide angle landscape'],
  '15': ['新潟県', 'Niigata Echigo Yuzawa alpine ridge trail, lush green slopes, sea of clouds, photorealistic wide angle landscape'],
  '16': ['富山県', 'Toyama Tateyama Northern Alps dramatic snow-dusted peaks and high mountain trail, photorealistic wide angle landscape'],
  '17': ['石川県', 'Ishikawa Noto peninsula scenic coastal road and terraced fields along deep blue sea, photorealistic wide angle landscape'],
  '18': ['福井県', 'Fukui Echizen coastal cliff road overlooking Japan Sea at golden sunset, photorealistic wide angle landscape'],
  '19': ['山梨県', 'Yamanashi Fuji Five Lakes mountain trail with iconic Mount Fuji in golden morning light, photorealistic wide angle landscape'],
  '20': ['長野県', 'Nagano Japanese Alps high mountain ridgeline trail above clouds, Hakuba peaks, photorealistic wide angle landscape'],
  '21': ['岐阜県', 'Gifu Hida Takayama mountain valley trail, crystal clear river, lush cedar forest, photorealistic wide angle landscape'],
  '22': ['静岡県', 'Shizuoka Izu peninsula coastal road and mountain ridge with Mount Fuji over Suruga Bay, photorealistic wide angle landscape'],
  '23': ['愛知県', 'Aichi Mikawa highland forest trail and scenic mountain road in fresh spring greenery, photorealistic wide angle landscape'],
  '24': ['三重県', 'Mie Kumano ancient mountain forest trail, mossy stone path, shafts of morning sunlight, photorealistic wide angle landscape'],
  '25': ['滋賀県', 'Shiga Lake Biwa lakeside cycling road with Hira mountains across calm water at sunrise, photorealistic wide angle landscape'],
  '26': ['京都府', 'Kyoto northern cedar mountain trail, misty valley, bamboo and maple trees, serene morning, photorealistic wide angle landscape'],
  '27': ['大阪府', 'Osaka Kongo mountain ridge forest trail overlooking distant bay in warm evening light, photorealistic wide angle landscape'],
  '28': ['兵庫県', 'Hyogo Rokko mountain ridge trail overlooking Seto Inland Sea, fresh morning breeze, photorealistic wide angle landscape'],
  '29': ['奈良県', 'Nara Yoshino Omine sacred mountain ridge trail, misty peaks, ancient cedar forest, photorealistic wide angle landscape'],
  '30': ['和歌山県', 'Wakayama Kii peninsula coastal cycling road and dramatic ocean cliffs, Pacific Ocean, photorealistic wide angle landscape'],
  '31': ['鳥取県', 'Tottori Mount Daisen alpine trail and sweeping coastal sand dunes along Japan Sea, photorealistic wide angle landscape'],
  '32': ['島根県', 'Shimane Lake Shinji and Izumo green mountain trail in warm golden hour light, photorealistic wide angle landscape'],
  '33': ['岡山県', 'Okayama Hiruzen highland plateau cycling road and gentle green mountains, clear sky, photorealistic wide angle landscape'],
  '34': ['広島県', 'Hiroshima Shimanami Kaido suspension bridge and Seto Inland Sea island cycling road, photorealistic wide angle landscape'],
  '35': ['山口県', 'Yamaguchi Akiyoshidai karst limestone plateau trail, endless green rolling hills, blue sky, photorealistic wide angle landscape'],
  '36': ['徳島県', 'Tokushima Mount Tsurugi high mountain ridge trail above mist in Shikoku, photorealistic wide angle landscape'],
  '37': ['香川県', 'Kagawa Seto Inland Sea olive hills and island coastal cycling path at sunrise, photorealistic wide angle landscape'],
  '38': ['愛媛県', 'Ehime Mount Ishizuchi dramatic mountain ridge and Shimanami coastal scenery, photorealistic wide angle landscape'],
  '39': ['高知県', 'Kochi Shikoku Karst highland ridge road, sweeping green pastures above clouds, photorealistic wide angle landscape'],
  '40': ['福岡県', 'Fukuoka Hiraodai karst plateau and Genkai coastal road in bright morning sun, photorealistic wide angle landscape'],
  '41': ['佐賀県', 'Saga Karatsu pine coast cycling road and gentle terraced mountain hills, photorealistic wide angle landscape'],
  '42': ['長崎県', 'Nagasaki Goto islands emerald coastal road overlooking dramatic archipelago sea, photorealistic wide angle landscape'],
  '43': ['熊本県', 'Kumamoto Mount Aso volcanic caldera grassland ridge trail, dramatic morning light, photorealistic wide angle landscape'],
  '44': ['大分県', 'Oita Kuju mountain range highland trail, golden autumn pampas grass plateau, photorealistic wide angle landscape'],
  '45': ['宮崎県', 'Miyazaki Nichinan Pacific coastal palm road and Kirishima volcanic mountain trail, photorealistic wide angle landscape'],
  '46': ['鹿児島県', 'Kagoshima Kinko Bay road with Sakurajima volcano and Yakushima ancient forest trail, photorealistic wide angle landscape'],
  '47': ['沖縄県', 'Okinawa emerald turquoise ocean bridge and coastal cycling road, tropical blue sky, photorealistic wide angle landscape'],
};

const MODEL_CANDIDATES = [
  'gemini-2.5-flash-image',
  'gemini-3.1-flash-image-preview',
  'gemini-2.0-flash-exp-image-generation',
];

async function generateOneImage(promptText) {
  const fullPrompt = `${promptText}, no text, no watermark, no logos, editorial nature photography`;
  for (const model of MODEL_CANDIDATES) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const body = {
      contents: [{ parts: [{ text: fullPrompt }] }],
      generationConfig: {
        responseModalities: ['IMAGE'],
        imageConfig: { aspectRatio: '16:9' },
      },
    };
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': API_KEY,
      },
      body: JSON.stringify(body),
    });

    if (res.status === 404 || res.status === 400) {
      // imageConfig 非対応の場合は外してリトライ
      const errTxt = await res.text();
      if (res.status === 400 && errTxt.includes('imageConfig')) {
        const res2 = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': API_KEY },
          body: JSON.stringify({
            contents: [{ parts: [{ text: fullPrompt }] }],
            generationConfig: { responseModalities: ['IMAGE'] },
          }),
        });
        if (res2.ok) {
          const data2 = await res2.json();
          const b64 = extractBase64Image(data2);
          if (b64) return { b64, model };
        }
      }
      continue;
    }

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`HTTP ${res.status} (${model}): ${errBody.slice(0, 200)}`);
    }

    const data = await res.json();
    const b64 = extractBase64Image(data);
    if (b64) return { b64, model };
  }
  throw new Error('利用可能な Nano Banana 画像生成モデルが見つかりませんでした。');
}

function extractBase64Image(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  for (const p of parts) {
    if (p?.inlineData?.data) return p.inlineData.data;
  }
  return null;
}

function saveAsWebp(base64Data, outPath) {
  const tmpRaw = `${outPath}.raw`;
  const tmpWebp = `${outPath}.tmp.webp`;
  fs.writeFileSync(tmpRaw, Buffer.from(base64Data, 'base64'));
  execFileSync('py', [
    '-c',
    `from PIL import Image; import sys; im=Image.open(sys.argv[1]).convert('RGB').resize((1280,720), Image.Resampling.LANCZOS); im.save(sys.argv[2], format='WEBP', quality=84, method=6)`,
    tmpRaw,
    tmpWebp,
  ]);
  fs.unlinkSync(tmpRaw);
  fs.renameSync(tmpWebp, outPath);
}

async function main() {
  if (!process.argv.includes('--allow-paid')) {
    console.error('🛑 安全ガード: 有料画像生成APIの誤実行防止のため --allow-paid フラグが必要です。');
    process.exit(1);
  }
  if (!canUsePaidTier()) {
    console.error('🛑 Gemini API 有料枠が停止中（月間/日次リミットまたはロック中）のため中止します。');
    process.exit(1);
  }
  const limitArg = process.argv.find((a) => a.startsWith('--limit='));
  const limit = limitArg ? Number(limitArg.split('=')[1]) : 47;

  const entries = Object.entries(PREF_PROMPTS).filter(([code]) => {
    const p = path.join(OUT_DIR, `${code}.webp`);
    return !fs.existsSync(p) || fs.statSync(p).size < 10_000;
  });

  console.log(`47都道府県背景 (Nano Banana): 完了済み ${47 - entries.length}枚 / 未生成 ${entries.length}枚`);
  const targets = entries.slice(0, limit);

  for (let i = 0; i < targets.length; i++) {
    const [code, [prefName, prompt]] = targets[i];
    const outPath = path.join(OUT_DIR, `${code}.webp`);
    const { b64, model } = await generateOneImage(prompt);
    saveAsWebp(b64, outPath);
    const kb = Math.round(fs.statSync(outPath).size / 1024);
    console.log(`[${i + 1}/${targets.length}] 生成完了 (${model}): ${prefName} -> ${code}.webp (${kb} KB)`);
    if (i < targets.length - 1) {
      await new Promise((r) => setTimeout(r, 1200));
    }
  }
  console.log('✅ Nano Banana 47都道府県背景生成 完了');
}

main().catch((err) => {
  console.error('❌ エラー:', err);
  process.exit(1);
});
