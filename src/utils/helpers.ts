import { EventCategory, EntryStatus } from '../types';

export const CATEGORY_LABELS: Record<
  EventCategory,
  {
    label: string;
    shortLabel: string;
    desc: string;
    color: string;
    badgeBg: string;
    accentBg: string;
  }
> = {
  adventure: {
    label: 'アドベンチャー / 読図・ロゲ',
    shortLabel: 'アドベンチャー・読図',
    desc: 'とれとれバイク・AR関西・OMM・ロゲイニング',
    color: 'text-amber-800 dark:text-amber-300',
    badgeBg:
      'bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700',
    accentBg: 'bg-amber-500',
  },
  trail: {
    label: 'トレイルランニング',
    shortLabel: 'トレイルラン',
    desc: '100マイル・100km・ミドル・ショート・VK',
    color: 'text-teal-800 dark:text-teal-300',
    badgeBg:
      'bg-teal-100 text-teal-950 border-teal-300 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-700',
    accentBg: 'bg-teal-600',
  },
  cycling: {
    label: 'サイクリング / ロングライド',
    shortLabel: 'サイクリング',
    desc: 'ロングライド・ヒルクライム・グラベル・ロード',
    color: 'text-sky-800 dark:text-sky-300',
    badgeBg:
      'bg-sky-100 text-sky-950 border-sky-300 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-700',
    accentBg: 'bg-sky-600',
  },
  marathon: {
    label: 'マラソン / ウルトラ',
    shortLabel: 'マラソン・ウルトラ',
    desc: '100kmウルトラ・フルマラソン・ジャーニーラン',
    color: 'text-indigo-800 dark:text-indigo-300',
    badgeBg:
      'bg-indigo-100 text-indigo-950 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-700',
    accentBg: 'bg-indigo-600',
  },
};

export const ELEMENT_BADGES: Record<string, { icon: string; label: string; style: string; desc?: string }> = {
  '100マイル': {
    icon: '👑',
    label: '100マイル',
    style:
      'bg-rose-100 text-rose-950 border-rose-300 dark:bg-rose-950/70 dark:text-rose-200 dark:border-rose-700',
    desc: '全長100マイル（約160km）超',
  },
  '100km+': {
    icon: '🔥',
    label: '100km+',
    style:
      'bg-orange-100 text-orange-950 border-orange-300 dark:bg-orange-950/70 dark:text-orange-200 dark:border-orange-700',
    desc: '100km超級ウルトラコース',
  },
  '読図': {
    icon: '🧭',
    label: '読図',
    style:
      'bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-700',
    desc: '地形図・コンパスナビゲーション',
  },
  'MTB': {
    icon: '🚵',
    label: 'MTB',
    style:
      'bg-yellow-100 text-yellow-950 border-yellow-300 dark:bg-yellow-950/70 dark:text-yellow-200 dark:border-yellow-700',
    desc: 'マウンテンバイク必須',
  },
  'パドル': {
    icon: '🚣',
    label: 'パドル',
    style:
      'bg-cyan-100 text-cyan-950 border-cyan-300 dark:bg-cyan-950/70 dark:text-cyan-200 dark:border-cyan-700',
    desc: 'カヤック・ラフト・SUP等',
  },
  'ロゲイニング': {
    icon: '🗺️',
    label: 'ロゲ',
    style:
      'bg-emerald-100 text-emerald-950 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-700',
    desc: 'ロゲイニング（時間内得点走）',
  },
  'オリエンテーリング': {
    icon: '🚩',
    label: 'オリエン',
    style:
      'bg-lime-100 text-lime-950 border-lime-300 dark:bg-lime-950/70 dark:text-lime-200 dark:border-lime-700',
    desc: 'オリエンテーリング（ポイント順通過）',
  },
  '夜間': {
    icon: '🔦',
    label: '夜間',
    style:
      'bg-purple-100 text-purple-950 border-purple-300 dark:bg-purple-950/70 dark:text-purple-200 dark:border-purple-700',
    desc: '夜間行動セクションあり',
  },
  'トレック': {
    icon: '⛰️',
    label: '山岳',
    style:
      'bg-teal-100 text-teal-950 border-teal-300 dark:bg-teal-950/70 dark:text-teal-200 dark:border-teal-700',
    desc: '山岳登山道・トレイルラン',
  },
  'ロード': {
    icon: '🛣️',
    label: 'ロード',
    style:
      'bg-slate-200 text-slate-900 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
    desc: 'オンロード舗装路コース',
  },
  '2日': {
    icon: '🏕️',
    label: '2日',
    style:
      'bg-indigo-100 text-indigo-950 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-700',
    desc: '2日間・ステージレース',
  },
};

export const ENTRY_STATUS_CONFIG: Record<
  EntryStatus,
  { label: string; badge: string; dot: string; pulse?: boolean }
> = {
  open: {
    label: '受付中',
    badge:
      'bg-emerald-100 text-emerald-950 border-emerald-400 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-500/50 font-extrabold',
    dot: 'bg-emerald-600 dark:bg-emerald-400',
  },
  closing_soon: {
    label: '締切間近',
    badge:
      'bg-rose-100 text-rose-950 border-rose-400 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-500/60 font-extrabold',
    dot: 'bg-rose-600',
    pulse: true,
  },
  upcoming: {
    label: '受付前',
    badge:
      'bg-sky-100 text-sky-950 border-sky-300 dark:bg-sky-950/50 dark:text-sky-200 dark:border-sky-700/60 font-bold',
    dot: 'bg-sky-600 dark:bg-sky-400',
  },
  closed: {
    label: '受付終了',
    badge:
      'bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-800/60 dark:text-slate-400 dark:border-slate-700 font-bold',
    dot: 'bg-slate-500 dark:bg-slate-500',
  },
};

export const REGIONS = ['中国', '四国', '近畿', '中部', '関東', '甲信越', '九州', '東北', '北海道', '海外'];

export const PREFECTURES = [
  // 中国地方（全5県）
  '広島県',
  '岡山県',
  '山口県',
  '島根県',
  '鳥取県',
  // 四国地方（全4県）
  '愛媛県',
  '香川県',
  '徳島県',
  '高知県',
  // 近畿地方
  '京都府',
  '奈良県',
  '兵庫県',
  '滋賀県',
  '大阪府',
  '和歌山県',
  '三重県',
  // 中部・甲信越・関東・その他主要道県
  '岐阜県',
  '静岡県',
  '長野県',
  '山梨県',
  '新潟県',
  '富山県',
  '石川県',
  '福井県',
  '東京都',
  '神奈川県',
  '埼玉県',
  '群馬県',
  '栃木県',
  '福岡県',
  '熊本県',
  '大分県',
  '宮崎県',
  '鹿児島県',
  '沖縄県',
  '宮城県',
  '岩手県',
  '秋田県',
  '山形県',
  '福島県',
  '北海道',
];

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
const WEEKDAY_CHARS = ['㈰', '㈪', '㈫', '㈬', '㈭', '㈮', '㈯'];

export function getDayOfWeek(dateStr: string): string {
  try {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      return WEEKDAYS[d.getDay()] || '';
    }
  } catch {
    // ignore
  }
  return '';
}

/**
 * 曜日の組文字（㈰ ㈪ ㈫ ㈬ ㈭ ㈮ ㈯）を取得
 */
export function getWeekdayChar(dateStr: string): string {
  try {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      return WEEKDAY_CHARS[d.getDay()] || '';
    }
  } catch {
    // ignore
  }
  return '';
}

export function formatDate(dateStr: string): string {
  try {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      return `${parts[0]}年${parseInt(parts[1], 10)}月${parseInt(parts[2], 10)}日`;
    }
    return dateStr;
  } catch {
    return dateStr;
  }
}

/**
 * 開催日スラッシュ＆曜日表記（ご要望形式: 2026/11/28㈯~29㈰ または 2026/12/5㈯）
 */
export function formatEventDateSlash(startDateStr: string, endDateStr?: string): string {
  if (!startDateStr) return '';
  const sParts = startDateStr.split('-');
  if (sParts.length !== 3) return startDateStr;

  const y = sParts[0];
  const m = parseInt(sParts[1], 10);
  const d = parseInt(sParts[2], 10);
  const sW = getWeekdayChar(startDateStr);

  if (!endDateStr || startDateStr === endDateStr) {
    return `${y}/${m}/${d}${sW}`;
  }

  const eParts = endDateStr.split('-');
  if (eParts.length !== 3) {
    return `${y}/${m}/${d}${sW}~${endDateStr}`;
  }

  const ey = eParts[0];
  const em = parseInt(eParts[1], 10);
  const ed = parseInt(eParts[2], 10);
  const eW = getWeekdayChar(endDateStr);

  // 同年・同月の場合: 2026/11/28㈯~29㈰
  if (y === ey && m === em) {
    return `${y}/${m}/${d}${sW}~${ed}${eW}`;
  }

  // 同年・異月の場合: 2026/5/31㈰~6/1㈪
  if (y === ey) {
    return `${y}/${m}/${d}${sW}~${em}/${ed}${eW}`;
  }

  // 異年の場合: 2026/12/31㈭~2027/1/1㈮
  return `${y}/${m}/${d}${sW}~${ey}/${em}/${ed}${eW}`;
}

/**
 * 締切日スラッシュ＆曜日表記（例: 26/10/9㈮）
 */
export function formatDeadlineSlash(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const y = parts[0].slice(-2);
  const m = parseInt(parts[1], 10);
  const d = parseInt(parts[2], 10);
  const w = getWeekdayChar(dateStr);
  return `${y}/${m}/${d}${w}`;
}

/**
 * 期間（受付開始〜締切）スラッシュ＆曜日表記
 * - 同年・同月: 26/4/1㈬~20㈬
 * - 同年・異月: 26/6/12㈮~9/30㈬
 * - 異年:       26/10/16㈮~27/10/17㈰
 */
export function formatPeriodSlash(startStr?: string, endStr?: string): string {
  if (!startStr && !endStr) return '';
  if (!startStr && endStr) return `~${formatDeadlineSlash(endStr)}`;
  if (startStr && !endStr) return `${formatDeadlineSlash(startStr)}~`;
  if (!startStr || !endStr) return '';

  const sParts = startStr.split('-');
  const eParts = endStr.split('-');
  if (sParts.length !== 3 || eParts.length !== 3) {
    return `${formatDeadlineSlash(startStr)}~${formatDeadlineSlash(endStr)}`;
  }

  const sy = sParts[0].slice(-2);
  const sm = parseInt(sParts[1], 10);
  const sd = parseInt(sParts[2], 10);
  const sw = getWeekdayChar(startStr);

  const ey = eParts[0].slice(-2);
  const em = parseInt(eParts[1], 10);
  const ed = parseInt(eParts[2], 10);
  const ew = getWeekdayChar(endStr);

  // 同年・同月の場合: 26/4/1㈬~20㈬
  if (sm === em && sParts[0] === eParts[0]) {
    return `${sy}/${sm}/${sd}${sw}~${ed}${ew}`;
  }

  // 同年・異月の場合: 26/6/12㈮~9/30㈬
  if (sParts[0] === eParts[0]) {
    return `${sy}/${sm}/${sd}${sw}~${em}/${ed}${ew}`;
  }

  // 異年の場合: 26/10/16㈮~27/10/17㈰
  return `${sy}/${sm}/${sd}${sw}~${ey}/${em}/${ed}${ew}`;
}

/**
 * 開催日レンジをフォーマット（例: "2026年6月6日(土)〜7日(日)" または "2026年12月5日(土)"）
 */
export function formatEventDateRange(startDateStr: string, endDateStr?: string, withWeekday = true): string {
  if (!startDateStr) return '';
  const sDay = withWeekday ? getDayOfWeek(startDateStr) : '';
  const sDayStr = sDay ? `(${sDay})` : '';

  if (!endDateStr || startDateStr === endDateStr) {
    return `${formatDate(startDateStr)}${sDayStr}`;
  }

  const eDay = withWeekday ? getDayOfWeek(endDateStr) : '';
  const eDayStr = eDay ? `(${eDay})` : '';

  try {
    const sParts = startDateStr.split('-');
    const eParts = endDateStr.split('-');
    if (sParts.length === 3 && eParts.length === 3) {
      // 同年・同月の場合: 2026年6月6日(土)〜7日(日)
      if (sParts[0] === eParts[0] && sParts[1] === eParts[1]) {
        return `${sParts[0]}年${parseInt(sParts[1], 10)}月${parseInt(sParts[2], 10)}日${sDayStr}〜${parseInt(eParts[2], 10)}日${eDayStr}`;
      }
      // 同年・異月の場合: 2026年5月31日(日)〜6月1日(月)
      if (sParts[0] === eParts[0]) {
        return `${sParts[0]}年${parseInt(sParts[1], 10)}月${parseInt(sParts[2], 10)}日${sDayStr}〜${parseInt(eParts[1], 10)}月${parseInt(eParts[2], 10)}日${eDayStr}`;
      }
      // 異年の場合
      return `${formatDate(startDateStr)}${sDayStr}〜${formatDate(endDateStr)}${eDayStr}`;
    }
  } catch {
    // fallback
  }
  return `${startDateStr}〜${endDateStr}`;
}

/**
 * テーブル表示用の短縮日付レンジ（例: "2026-06-06〜07" または "2026-12-05"）
 */
export function formatTableDateRange(startDateStr: string, endDateStr?: string): { text: string; isMultiDay: boolean } {
  if (!startDateStr) return { text: '', isMultiDay: false };
  if (!endDateStr || startDateStr === endDateStr) {
    return { text: startDateStr, isMultiDay: false };
  }

  try {
    const sParts = startDateStr.split('-');
    const eParts = endDateStr.split('-');
    if (sParts.length === 3 && eParts.length === 3) {
      if (sParts[0] === eParts[0] && sParts[1] === eParts[1]) {
        return { text: `${startDateStr}〜${eParts[2]}`, isMultiDay: true };
      }
      if (sParts[0] === eParts[0]) {
        return { text: `${startDateStr}〜${eParts[1]}-${eParts[2]}`, isMultiDay: true };
      }
    }
  } catch {
    // fallback
  }
  return { text: `${startDateStr}〜${endDateStr}`, isMultiDay: true };
}

export function formatPrice(num: number): string {
  if (!Number.isFinite(num) || num <= 0) {
    return '-';
  }
  return new Intl.NumberFormat('ja-JP', {
    style: 'currency',
    currency: 'JPY',
    maximumFractionDigits: 0,
  }).format(num);
}

/**
 * 参加費文字列をフォーマット（未定・空文字・ダッシュはハイフンに統一）
 */
export function formatEntryFee(fee?: string): string {
  if (!fee) return '-';
  const trimmed = fee.trim();
  if (!trimmed || trimmed === '未定' || trimmed === '—') {
    return '-';
  }
  return trimmed;
}

/**
 * 獲得標高の表示文字列をフォーマット（未定時はハイフン）
 */
export function formatElevationLabel(elevationM?: number, _distanceKm?: number): string {
  if (typeof elevationM === 'number' && elevationM > 0) {
    return `+${elevationM.toLocaleString()}m`;
  }
  return '-';
}

/**
 * 必携装備名やギア名から、楽天アフィリエイトID付きの楽天市場検索URLを生成
 */
export function buildRakutenSearchAffiliateUrl(gearName: string): string {
  const RAKUTEN_AFFILIATE_ID = '58fb598b.0ed2da59.58fb598c.27018da5';
  // 不要な記号や詳細な補足説明を削除して検索精度を高める
  const cleanKeyword = gearName
    .replace(/[（(][^）)]*[）)]/g, ' ')
    .replace(/[&＆・/／]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const searchUrl = `https://search.rakuten.co.jp/search/mall/${encodeURIComponent(cleanKeyword)}/`;
  return `https://hb.afl.rakuten.co.jp/ichiba/${RAKUTEN_AFFILIATE_ID}/?pc=${encodeURIComponent(searchUrl)}&link_type=picttext`;
}

/**
 * 大会情報からGoogleマップ検索URLを生成
 * 1. event.venue.mapQuery または event.venue.address がある場合はそれを最優先（山奥でも100%狂わない）
 * 2. 次にタイトル内のカッコに含まれる具体的な会場名（例: 「（香川・道の駅ことなみ）」→「道の駅ことなみ」）
 * 3. 都道府県＋大会名＋会場
 */
export function getGoogleMapsUrl(event: {
  title: string;
  prefecture: string;
  subCategory?: string;
  venue?: { name: string; address?: string; mapQuery?: string };
}): string {
  // 1. 正式な集合場所・会場データが保存されている場合は最優先
  if (event.venue) {
    if (event.venue.mapQuery) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.venue.mapQuery.trim())}`;
    }
    if (event.venue.address) {
      const q = `${event.venue.address} ${event.venue.name || ''}`.trim();
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
    }
    if (event.venue.name) {
      const q = `${event.prefecture} ${event.venue.name}`.trim();
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
    }
  }

  // 2. タイトルからカッコ内の場所を抽出
  const match = event.title.match(/[(（]([^)）]+)[)）]/);
  let place = '';
  if (match && match[1]) {
    const parts = match[1]
      .split(/[・,\s]/)
      .filter((p) => !p.includes('県') && !['香川', '広島', '愛媛', '高知', '徳島', '岡山', '鳥取', '島根', '山口', '兵庫', '大阪', '京都', '奈良', '和歌山', '滋賀'].includes(p));
    if (parts.length > 0) {
      place = parts.join(' ');
    } else {
      place = match[1];
    }
  }

  // 大会名から年号を除去
  const cleanTitle = event.title
    .replace(/202[5-9]/g, '')
    .replace(/[(（][^)）]+[)）]/g, '')
    .trim();

  let query = '';
  if (place) {
    query = `${event.prefecture} ${place}`;
  } else if (event.subCategory) {
    query = `${event.prefecture} ${cleanTitle} ${event.subCategory}`;
  } else {
    query = `${event.prefecture} ${cleanTitle} 会場 集合場所`;
  }

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query.trim())}`;
}

/** 大会が「締切まじか（今日〜14日以内にエントリー締切、または closing_soon ステータス）」か判定 */
export function isEventClosingSoon(
  event: { date: string; end_date?: string; entry_status?: string; entry_deadline?: string },
  todayStr?: string
): boolean {
  const today = todayStr || new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  if (event.entry_status === 'closed') return false;
  const endStr = event.end_date || (event.date.includes('~') ? event.date.split('~')[1].trim() : event.date);
  if (endStr < today && event.date < today) return false;

  const dl = event.entry_deadline;
  if (dl && /^\d{4}-\d{2}-\d{2}$/.test(dl)) {
    if (dl < today) return false;
    const limitDate = new Date(Date.now() + 9 * 3600 * 1000 + 14 * 86400 * 1000).toISOString().slice(0, 10);
    return dl <= limitDate || event.entry_status === 'closing_soon';
  }
  return event.entry_status === 'closing_soon';
}

/** 大会の「NEW」（7日以内追加）または「情報更新」（3日以内更新）バッジ判定 */
export function getEventFreshnessBadge(event: { added_at?: string; updated_at?: string }): 'NEW' | '情報更新' | null {
  const now = Date.now();
  const daysDiff = (iso?: string) => {
    if (!iso) return Infinity;
    const t = new Date(`${iso.slice(0, 10)}T00:00:00+09:00`).getTime();
    return Number.isNaN(t) ? Infinity : (now - t) / (24 * 3600 * 1000);
  };
  if (daysDiff(event.added_at) <= 7) return 'NEW';
  if (daysDiff(event.updated_at) <= 3) return '情報更新';
  return null;
}

/**
 * 大会情報からTRAVEL ROUTE HUB（交通・宿泊ルート比較）URLを生成
 * - 目的地（to / toPref / toLat / toLng）
 * - 開催日（date）
 * - 大会名（event）
 * を自動セットして一発で遠征計画画面を開く
 */
export function isOverseasEvent(event: {
  region?: string;
  prefecture?: string;
}): boolean {
  return event.region === '海外' || event.prefecture === '海外';
}

export function getTravelRouteHubUrl(event: {
  title: string;
  date?: string;
  prefecture: string;
  venue?: { name?: string; address?: string; lat?: number; lng?: number; mapQuery?: string };
}): string {
  const baseUrl = 'https://yachimaru-sports.github.io/travel-route-hub/';
  const params = new URLSearchParams();

  // 1. 目的地名（会場名があれば会場名、なければ都道府県名）
  const destName = event.venue?.name?.trim() || event.prefecture;
  params.set('to', destName);
  if (event.prefecture) {
    params.set('toPref', event.prefecture);
  }
  if (event.venue?.lat && event.venue?.lng) {
    params.set('toLat', event.venue.lat.toFixed(4));
    params.set('toLng', event.venue.lng.toFixed(4));
  }

  // 2. 開催日（YYYY-MM-DDに正規化）
  if (event.date) {
    const raw = event.date.split(/[(（~～]/)[0].trim().replace(/\//g, '-');
    const parts = raw.split('-');
    if (parts.length === 3) {
      const y = parts[0];
      const m = parts[1].padStart(2, '0');
      const d = parts[2].padStart(2, '0');
      if (y.length === 4) {
        params.set('date', `${y}-${m}-${d}`);
      }
    }
  }

  // 3. 大会名
  if (event.title) {
    params.set('event', event.title.slice(0, 80));
  }

  return `${baseUrl}?${params.toString()}`;
}

/**
 * TRAVEL ROUTE HUBを開く、または既に開いている場合は既存タブを同期更新してフォーカス
 * - 同一オリジン（yachimaru-sports.github.io）のBroadcastChannelおよびlocalStorageで即時通信
 * - 名前付きウィンドウ（travel_route_hub_window）で開き、既存タブへフォーカスを遷移
 */
export function openOrSyncTravelRouteHub(
  event: {
    title: string;
    date?: string;
    prefecture: string;
    venue?: { name?: string; address?: string; lat?: number; lng?: number; mapQuery?: string };
  },
  e?: React.MouseEvent
): void {
  if (e) {
    e.preventDefault();
    e.stopPropagation();
  }

  const url = getTravelRouteHubUrl(event);
  const destName = event.venue?.name?.trim() || event.prefecture;
  const rawDate = event.date ? event.date.split(/[(（~～]/)[0].trim().replace(/\//g, '-') : '';
  const parts = rawDate.split('-');
  const normDate =
    parts.length === 3 && parts[0].length === 4
      ? `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`
      : '';

  const payload = {
    type: 'TRAVEL_ROUTE_SYNC',
    url,
    to: destName,
    toPref: event.prefecture,
    toLat: event.venue?.lat,
    toLng: event.venue?.lng,
    date: normDate,
    event: event.title,
    timestamp: Date.now(),
  };

  // 1. BroadcastChannel（開いている同一オリジンのタブへ即時通信）
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('travel_route_sync_channel');
      bc.postMessage(payload);
      setTimeout(() => bc.close(), 100);
    }
  } catch (err) {
    console.warn('BroadcastChannel sync failed:', err);
  }

  // 2. localStorage（ストレージイベントによる同一オリジンバックアップ同期）
  try {
    localStorage.setItem('travel_route_sync_payload', JSON.stringify(payload));
  } catch (err) {
    console.warn('localStorage sync failed:', err);
  }

  // 3. window.open で名前付きウィンドウ（travel_route_hub_window）を開く／フォーカス
  try {
    const win = window.open(url, 'travel_route_hub_window');
    if (win) {
      win.focus();
    }
  } catch {
    window.location.href = url;
  }
}

export interface CalendarEventInput {
  id?: string;
  title: string;
  date: string;
  end_date?: string;
  entry_start_date?: string;
  entry_deadline?: string;
  prefecture?: string;
  distance_km?: number;
  elevation_m?: number;
  entry_fee?: string;
  venue?: { name?: string; address?: string };
  links?: { official?: string | null; entry?: string | null };
}

function extractYmd(raw?: string): string | null {
  if (!raw) return null;
  const first = raw.split(/[~〜]/)[0].trim();
  const match = first.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
}

function toCompactYmd(ymd: string): string {
  return ymd.replace(/-/g, '');
}

function addDaysCompact(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10).replace(/-/g, '');
}

function buildEventLocation(event: CalendarEventInput): string {
  const parts = [event.prefecture, event.venue?.name, event.venue?.address].filter(
    (v): v is string => Boolean(v && v.trim())
  );
  // 重複する文字列を除外
  return Array.from(new Set(parts)).join(' ');
}

function buildEventDetails(event: CalendarEventInput): string {
  const specs: string[] = [];
  if (typeof event.distance_km === 'number' && event.distance_km > 0) {
    specs.push(`距離: ${Math.round(event.distance_km)}km`);
  }
  if (typeof event.elevation_m === 'number' && event.elevation_m > 0) {
    specs.push(`獲得標高: +${event.elevation_m.toLocaleString()}m`);
  }
  if (event.entry_fee) {
    specs.push(`参加費: ${event.entry_fee}`);
  }
  const siteUrl =
    typeof window !== 'undefined' && event.id
      ? `${window.location.origin}${window.location.pathname}?event=${encodeURIComponent(event.id)}`
      : '';

  return [
    specs.length > 0 ? specs.join(' / ') : '',
    event.links?.official ? `公式HP: ${event.links.official}` : '',
    event.links?.entry ? `申込ページ: ${event.links.entry}` : '',
    siteUrl ? `大会詳細: ${siteUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function buildGoogleCalendarTemplateUrl(opts: {
  title: string;
  startYmd: string;
  endYmd?: string | null;
  location?: string;
  details?: string;
}): string {
  const start = toCompactYmd(opts.startYmd);
  const end = addDaysCompact(opts.endYmd || opts.startYmd, 1);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: opts.title,
    dates: `${start}/${end}`,
    ...(opts.location ? { location: opts.location } : {}),
    ...(opts.details ? { details: opts.details } : {}),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Googleカレンダー予定追加URLを生成（大会開催日） */
export function getGoogleCalendarUrl(event: CalendarEventInput): string {
  const startYmd = extractYmd(event.date);
  if (!startYmd) return '';
  const endYmd = extractYmd(event.end_date) || startYmd;
  return buildGoogleCalendarTemplateUrl({
    title: event.title,
    startYmd,
    endYmd,
    location: buildEventLocation(event),
    details: buildEventDetails(event),
  });
}

/** Googleカレンダー予定追加URLを生成（エントリー開始日） */
export function getGoogleCalendarEntryStartUrl(event: CalendarEventInput): string {
  const startYmd = extractYmd(event.entry_start_date);
  if (!startYmd) return '';
  return buildGoogleCalendarTemplateUrl({
    title: `【エントリー開始】${event.title}`,
    startYmd,
    location: buildEventLocation(event),
    details: [`開催日: ${event.date}`, buildEventDetails(event)].filter(Boolean).join('\n'),
  });
}

/** Googleカレンダー予定追加URLを生成（エントリー締切日） */
export function getGoogleCalendarDeadlineUrl(event: CalendarEventInput): string {
  const deadlineYmd = extractYmd(event.entry_deadline);
  if (!deadlineYmd) return '';
  return buildGoogleCalendarTemplateUrl({
    title: `【エントリー締切】${event.title}`,
    startYmd: deadlineYmd,
    location: buildEventLocation(event),
    details: [`開催日: ${event.date}`, buildEventDetails(event)].filter(Boolean).join('\n'),
  });
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/** 大会開催日のiCalendar(.ics)ファイルを生成してダウンロード（Appleカレンダー / Outlook対応） */
export function downloadEventIcs(event: CalendarEventInput): void {
  const startYmd = extractYmd(event.date);
  if (!startYmd) return;
  const endYmd = extractYmd(event.end_date) || startYmd;
  const dtStart = toCompactYmd(startYmd);
  const dtEnd = addDaysCompact(endYmd, 1);
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const uid = `${event.id || dtStart}@outdoor-race-hub`;
  const location = buildEventLocation(event);
  const description = buildEventDetails(event);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Outdoor Race Hub//Event Calendar//JA',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART;VALUE=DATE:${dtStart}`,
    `DTEND;VALUE=DATE:${dtEnd}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    ...(location ? [`LOCATION:${escapeIcsText(location)}`] : []),
    ...(description ? [`DESCRIPTION:${escapeIcsText(description)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${event.id || 'race-event'}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}


