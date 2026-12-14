import { GearCategoryGroupId, GearDistanceTier, GearItem } from '../types';

export interface GearCategoryGroupMeta {
  id: GearCategoryGroupId;
  label: string;
  shortLabel: string;
  description: string;
}

/**
 * ギアの5大分類定義（目的別グループ）
 */
export const GEAR_CATEGORY_GROUPS: GearCategoryGroupMeta[] = [
  {
    id: 'footwear',
    label: 'シューズ・ソックス',
    shortLabel: 'シューズ',
    description: 'ロード/トレランシューズ・ランニングソックス',
  },
  {
    id: 'apparel',
    label: 'ウェア・レイン・タイツ',
    shortLabel: 'ウェア',
    description: 'シャツ・パンツ・タイツ・インナー・レインウェア',
  },
  {
    id: 'carry',
    label: 'ザック・ポーチ・小物',
    shortLabel: '収納・小物',
    description: 'トレランザック・ウエストポーチ・ゼッケン留め・防水バッグ',
  },
  {
    id: 'equipment',
    label: 'ライト・ポール・ギア',
    shortLabel: 'ギア・装備',
    description: 'ヘッドライト・トレッキングポール・読図・救急・サイクル用品',
  },
  {
    id: 'nutrition',
    label: '補給食・ケア',
    shortLabel: '補給食',
    description: 'エナジージェル・補給食・ボディケア',
  },
];

/**
 * gearType から5大分類グループへのマッピングテーブル
 */
const GEAR_TYPE_TO_GROUP: Record<string, GearCategoryGroupId> = {
  // 1. 足元・走る
  'ランニングシューズ': 'footwear',
  'トレランシューズ': 'footwear',
  'ランニングソックス': 'footwear',

  // 2. 着る・守る
  'ランニングウェア': 'apparel',
  'ランニングシャツ': 'apparel',
  'ランニングパンツ': 'apparel',
  'レインウェア': 'apparel',
  'レインパンツ': 'apparel',
  'サポートタイツ': 'apparel',
  'アンダーウェア': 'apparel',

  // 3. 持つ・背負う
  'トレランザック': 'carry',
  'ウエストポーチ': 'carry',
  'ゼッケンボタン・ベルト': 'carry',
  '防水スタッフバッグ': 'carry',

  // 4. 照らす・装備
  'ヘッドライト': 'equipment',
  'トレッキングポール': 'equipment',
  '読図・コンパス・マップ': 'equipment',
  'エマージェンシー・救急': 'equipment',
  'サイクル用品': 'equipment',
  'GPSウォッチ': 'equipment',

  // 5. 補給・ケア
  '補給食・エナジージェル': 'nutrition',
  '電解質・ドリンク': 'nutrition',
  'ボディケア・擦れ対策': 'nutrition',
};

/**
 * 距離区分（短・中距離 vs 長距離・ウルトラ）でランキングを分けるべきギア種別
 */
export const DISTANCE_SPLIT_GEAR_TYPES = new Set<string>([
  'トレランシューズ',
  'ランニングシューズ',
  'トレランザック',
  'ヘッドライト',
  '補給食・エナジージェル',
]);

/**
 * ギアアイテムの5大分類IDを解決する（明示値優先、未設定時はgearTypeから推論）
 */
export function resolveGearCategoryGroup(item: Pick<GearItem, 'categoryGroup' | 'gearType'>): GearCategoryGroupId {
  if (item.categoryGroup) return item.categoryGroup;
  const mapped = GEAR_TYPE_TO_GROUP[item.gearType];
  if (mapped) return mapped;

  const t = item.gearType || '';
  if (t.includes('シューズ') || t.includes('ソックス') || t.includes('靴下')) return 'footwear';
  if (t.includes('ウェア') || t.includes('パンツ') || t.includes('シャツ') || t.includes('タイツ') || t.includes('レイン')) return 'apparel';
  if (t.includes('ザック') || t.includes('ポーチ') || t.includes('バッグ') || t.includes('ゼッケン')) return 'carry';
  if (t.includes('補給') || t.includes('ジェル') || t.includes('ケア') || t.includes('ドリンク')) return 'nutrition';
  return 'equipment';
}

const LONG_ULTRA_REGEX =
  /ウルトラ|100マイル|100k|ロング|長距離|夜間|オーバーナイト|厚底|クッション|大容量|12l|15l|20l|600lm|1000lm|充電池|長時間|固形|リカバリー|持久|耐久|スピードゴート|speedgoat|マファテ|mafate|テクトン|tecton|トラブーコ|trabuco|オリンパス|olympus|ティンプ|timp|モンブラン|mont\s*blanc|ウルトラグライド|ultra\s*glide|ジェネシス|genesis|s\/lab\s*ultra|アカシャ|akasha|ミュータント|mutant|プロディジオ|prodigio|カルデラ|caldera|カスカディア|cascadia|ゼガル|zegama|ワイルドホース|wildhorse|ゲルニンバス|nimbus|ゲルカヤノ|kayano|スーパーブラスト|superblast|ノヴァブラスト|novablast|グライドライド|glideride|クリフトン|clifton|ボンダイ|bondi|インフィニティラン|infinity|インビンシブル|invincible|ボストン|boston/i;

const SHORT_MID_REGEX =
  /短距離|中距離|スピード|軽量|最軽量|レーシング|レース用|ハーフ|ショート|5km|10km|100g|コンパクト|即効|カフェイン|ミニマル|薄底|フジライト|fujilite|ゲルフジ|gel-fuji|センスライド|sense\s*ride|スピードクロス|speedcross|サンダークロス|thundercross|パルサー|pulsar|ローンピーク|lone\s*peak|スペリオール|superior|ブシドー|bushido|ヘリオス|helios|ジナール|zinal|トレント|torrent|テラカイガー|terra\s*kiger|ペレグリン|peregrine|メサトレイル|mesa\s*trail|メタスピード|metaspeed|マジックスピード|magicspeed|ライトレーサー|lyteracer|ターサー|tarther|ソーティ|sortie|タクミセン|takumi\s*sen|アディオス|adios|ペガサス|pegasus|ライバルフライ|rival\s*fly|リンコン|rincon|マッハ|mach/i;

/**
 * ギアアイテムの距離区分を解決する（明示値優先、未設定時は商品名・説明から推論）
 */
export function resolveGearDistanceTier(
  item: Pick<GearItem, 'distanceTier' | 'gearType' | 'title' | 'standardTitle' | 'matchKeywords'>
): GearDistanceTier {
  if (!DISTANCE_SPLIT_GEAR_TYPES.has(item.gearType)) {
    return item.distanceTier || 'all';
  }

  const text = `${item.title} ${item.standardTitle} ${(item.matchKeywords || []).join(' ')}`;
  const isLong = LONG_ULTRA_REGEX.test(text);
  const isShort = SHORT_MID_REGEX.test(text);

  if (isLong && !isShort) return 'long_ultra';
  if (isShort && !isLong) return 'short_mid';
  if (item.distanceTier) return item.distanceTier;
  return 'all';
}

/**
 * 距離区分フィルターに一致するかを判定する
 * （'all' 区分を持つ汎用定番ギアは、短中距離・長距離のどちらでも候補に含める）
 */
export function matchesDistanceFilter(
  itemTier: GearDistanceTier,
  selectedTier: GearDistanceTier
): boolean {
  if (selectedTier === 'all') return true;
  return itemTier === selectedTier || itemTier === 'all';
}

/**
 * ランキング順位に応じた役割ラベルを返す
 */
export function getRankMeta(rank: number, explicitRole?: string): {
  rank: number;
  medal: string;
  roleLabel: string;
} {
  if (rank === 1) {
    return {
      rank,
      medal: '🥇',
      roleLabel: explicitRole || '王道・迷ったらコレ',
    };
  }
  if (rank === 2) {
    return {
      rank,
      medal: '🥈',
      roleLabel: explicitRole || '実戦派・コスパ注目',
    };
  }
  if (rank === 3) {
    return {
      rank,
      medal: '🥉',
      roleLabel: explicitRole || '専門特化・こだわり派',
    };
  }
  return {
    rank,
    medal: '',
    roleLabel: explicitRole || '編集部セレクト',
  };
}

export const SPORT_DISPLAY_ORDER = ['trail', 'marathon', 'cycling', 'adventure'] as const;
export type SportKey = (typeof SPORT_DISPLAY_ORDER)[number];

export const SPORT_LABELS: Record<SportKey, string> = {
  marathon: 'マラソン',
  trail: 'トレラン',
  cycling: 'サイクル',
  adventure: 'アドベンチャー',
};

/**
 * 小分類（gearType）の自然な表示順序（足元 → ウェア → 収納 → 装備 → 補給）
 */
export const GEAR_TYPE_ORDER: string[] = [
  'ランニングシューズ',
  'トレランシューズ',
  'ランニングソックス',
  'ランニングシャツ',
  'ランニングパンツ',
  'ランニングウェア',
  'サポートタイツ',
  'アンダーウェア',
  'レインウェア',
  'レインパンツ',
  'トレランザック',
  'ウエストポーチ',
  'ゼッケンボタン・ベルト',
  '防水スタッフバッグ',
  'ヘッドライト',
  'トレッキングポール',
  'サイクル用品',
  '読図・コンパス・マップ',
  'エマージェンシー・救急',
  '補給食・エナジージェル',
];

export function compareGearTypes(a: string, b: string): number {
  const ia = GEAR_TYPE_ORDER.indexOf(a);
  const ib = GEAR_TYPE_ORDER.indexOf(b);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.localeCompare(b, 'ja');
}
