import React, { useState, useMemo, useEffect, useRef } from 'react';
import metaData from '../data/meta.json';
import { GearItem, DealItem, GearCategoryGroupId, GearDistanceTier } from '../types';
import { formatPrice } from '../utils/helpers';
import { trackEvent } from '../utils/analytics';
import { handleImageError } from '../utils/imageFallback';
import {
  GEAR_CATEGORY_GROUPS,
  DISTANCE_SPLIT_GEAR_TYPES,
  SPORT_DISPLAY_ORDER,
  SPORT_LABELS,
  SportKey,
  compareGearTypes,
  resolveGearCategoryGroup,
  resolveGearDistanceTier,
  matchesDistanceFilter,
  getRankMeta,
} from '../utils/gearTaxonomy';
import {
  ArrowLeft,
  ShoppingBag,
  Flame,
  Search,
  ExternalLink,
  Mountain,
  Bike,
  Footprints,
  Compass,
  Sparkles,
  TrendingDown,
  RotateCcw,
  Sun,
  Moon,
  Zap,
  Store,
  Globe,
  Clock,
  Crown,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ArrowUp,
  ArrowDown,
  SlidersHorizontal,
  Layers,
  ShieldCheck,
  Backpack,
  Flashlight,
  Droplets,
} from 'lucide-react';

interface GearCatalogPageProps {
  gears: GearItem[];
  deals: DealItem[];
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onBackToEvents: () => void;
  onOpenTeamInfo?: () => void;
  dailyBgUrl?: string;
}

const RAKUTEN_AFFILIATE_ID = '58fb598b.0ed2da59.58fb598c.27018da5';

const buildRakutenAffiliateUrl = (targetUrl: string) =>
  `https://hb.afl.rakuten.co.jp/ichiba/${RAKUTEN_AFFILIATE_ID}/?pc=${encodeURIComponent(targetUrl)}&link_type=picttext`;

const buildRakutenSearchAffiliateUrl = (keyword: string) => {
  const trimmed = keyword.trim();
  const targetUrl = trimmed
    ? `https://search.rakuten.co.jp/search/mall/${encodeURIComponent(trimmed)}/`
    : 'https://www.rakuten.co.jp/';
  return buildRakutenAffiliateUrl(targetUrl);
};

const POPULAR_SEARCH_TAGS = [
  'インナーファクト 靴下',
  'サロモン トレランザック',
  'ペツル ヘッドライト',
  'ウルトラマラソン 補給食 ジェル',
  'ノースフェイス レインウェア',
  'ガーミン GPSウォッチ',
  'CW-X サポートタイツ',
  'トレッキングポール 折りたたみ',
  'トレランシューズ',
];

const SPORT_ORDER_STORAGE_KEY = 'outdoor_race_hub_sport_order_v1';

const SPORT_TABS: Array<{
  id: 'all' | SportKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'all', label: '全スポーツ', icon: Sparkles },
  { id: 'trail', label: 'トレラン', icon: Mountain },
  { id: 'marathon', label: 'マラソン', icon: Footprints },
  { id: 'cycling', label: 'サイクル', icon: Bike },
  { id: 'adventure', label: 'アドベンチャー', icon: Compass },
];

function loadSavedSportOrder(): SportKey[] {
  const fallback = [...SPORT_DISPLAY_ORDER];
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(SPORT_ORDER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return fallback;
    const valid = parsed.filter((x): x is SportKey =>
      (SPORT_DISPLAY_ORDER as readonly string[]).includes(x)
    );
    const unique = Array.from(new Set(valid));
    const missing = SPORT_DISPLAY_ORDER.filter((s) => !unique.includes(s));
    return [...unique, ...missing];
  } catch {
    return fallback;
  }
}

const GROUP_ICONS: Record<GearCategoryGroupId, React.ComponentType<{ className?: string }>> = {
  footwear: Footprints,
  apparel: ShieldCheck,
  carry: Backpack,
  equipment: Flashlight,
  nutrition: Droplets,
};

type SortOption = 'recommended' | 'discount_desc' | 'price_asc' | 'price_desc';

function matchesSportFilter(gearSports: string[] | undefined, selectedSport: string): boolean {
  if (selectedSport === 'all') return true;
  if (!gearSports) return false;
  if (gearSports.includes(selectedSport) || gearSports.includes('all')) return true;
  if (
    selectedSport === 'adventure' &&
    (gearSports.includes('cycling') || gearSports.includes('trail') || gearSports.includes('rogaining'))
  ) {
    return true;
  }
  return false;
}

function makeSectionDomId(sport: string, gearType: string, tier: GearDistanceTier): string {
  return `sec-${sport}-${encodeURIComponent(gearType)}-${tier}`;
}

export const GearCatalogPage: React.FC<GearCatalogPageProps> = ({
  gears,
  deals,
  theme,
  onToggleTheme,
  onBackToEvents,
  onOpenTeamInfo,
  dailyBgUrl,
}) => {
  // 絞り込み・ナビ状態
  const [selectedSport, setSelectedSport] = useState<'all' | SportKey>('all');
  const [selectedGroup, setSelectedGroup] = useState<'all' | GearCategoryGroupId>('all');
  const [selectedGearType, setSelectedGearType] = useState<string>('all');
  const [selectedDistanceTier, setSelectedDistanceTier] = useState<GearDistanceTier>('all');
  const [rakutenKeyword, setRakutenKeyword] = useState<string>('');
  const [onlySuperDeals, setOnlySuperDeals] = useState<boolean>(false);
  const [onlyFreshUpdates, setOnlyFreshUpdates] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<SortOption>('recommended');

  // 特価スライダー制御（トップページと同じ連続マーキー方式）
  const [showDealsSpotlight, setShowDealsSpotlight] = useState<boolean>(true);
  const [isSpotlightPaused, setIsSpotlightPaused] = useState<boolean>(false);
  const spotlightTrackRef = useRef<HTMLDivElement>(null);
  const spotlightBoostTimerRef = useRef<number | null>(null);

  // 左サイドバーのアコーディオン展開中の大分類（初期状態はすべて閉じてコンパクト）
  const [expandedSidebarGroup, setExpandedSidebarGroup] = useState<GearCategoryGroupId | null>(null);

  // 個人別スポーツ表示順（localStorageに保存）
  const [sportOrder, setSportOrder] = useState<SportKey[]>(() => loadSavedSportOrder());
  const [isEditingSportOrder, setIsEditingSportOrder] = useState<boolean>(false);

  const orderedSportTabs = useMemo(() => {
    const allTab = SPORT_TABS.find((t) => t.id === 'all')!;
    const byId = new Map(SPORT_TABS.map((t) => [t.id, t]));
    const sportItems = sportOrder.map((id) => byId.get(id)).filter((t): t is (typeof SPORT_TABS)[number] => Boolean(t));
    return [allTab, ...sportItems];
  }, [sportOrder]);

  const updateSportOrder = (next: SportKey[]) => {
    setSportOrder(next);
    try {
      window.localStorage.setItem(SPORT_ORDER_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const moveSportOrder = (sportId: SportKey, direction: -1 | 1) => {
    const idx = sportOrder.indexOf(sportId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= sportOrder.length) return;
    const next = [...sportOrder];
    [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
    updateSportOrder(next);
  };

  const resetSportOrder = () => {
    updateSportOrder([...SPORT_DISPLAY_ORDER]);
  };

  // セクション単位の「その他定番（4位以降定価）」展開状態
  const [expandedRegularSections, setExpandedRegularSections] = useState<Record<string, boolean>>({});

  // deals マップ
  const dealsMap = useMemo(() => {
    const map = new Map<string, DealItem>();
    deals.forEach((d) => map.set(d.gear_id ?? d.id, d));
    return map;
  }, [deals]);

  // 更新メタ情報
  const updateMetaInfo = useMemo(() => {
    const meta = metaData as {
      last_updated_at?: string;
      run_summary?: {
        updated_date?: string;
        updated_time?: string;
        gears_verified_today?: number;
      };
    };
    const rs = meta.run_summary || {};
    const jstNow = new Date(Date.now() + 9 * 3600 * 1000);
    const todayIso = jstNow.toISOString().slice(0, 10);

    let timeLabel = '毎朝7時 自動実測';
    if (meta.last_updated_at) {
      const dt = new Date(meta.last_updated_at);
      if (!isNaN(dt.getTime())) {
        const jstDt = new Date(dt.getTime() + 9 * 3600 * 1000);
        const dtIso = jstDt.toISOString().slice(0, 10);
        const hhmm = jstDt.toISOString().slice(11, 16);
        timeLabel =
          dtIso === todayIso
            ? `本日 ${hhmm} 更新`
            : `${jstDt.getUTCMonth() + 1}/${jstDt.getUTCDate()} ${hhmm} 更新`;
      }
    } else if (rs.updated_date && rs.updated_time) {
      timeLabel =
        rs.updated_date === todayIso
          ? `本日 ${rs.updated_time} 更新`
          : `${rs.updated_date.slice(5).replace('-', '/')} ${rs.updated_time} 更新`;
    }

    return {
      timeLabel,
      verifiedCount: Math.max(rs.gears_verified_today || 0, gears.length),
    };
  }, [gears.length]);

  // 統合アイテム一覧
  const combinedGears = useMemo(() => {
    const nowMs = Date.now();
    return gears.map((gear) => {
      const deal = dealsMap.get(gear.id);
      const originalPrice = deal?.original_price || gear.originalPrice || 0;
      const price = deal?.price || gear.price || 0;
      const discountRate = deal?.discount_rate ?? gear.discountRate ?? 0;
      const pointRate = deal?.point_rate || 1;
      const affiliateUrl = deal?.affiliate_url || gear.dealUrl || gear.standardUrl;
      const imageUrl = gear.imageUrl || deal?.image_url || '';
      const savedAmount = originalPrice > price ? originalPrice - price : 0;
      const regMs = deal?.registered_at ? new Date(deal.registered_at).getTime() : 0;
      const isNew = Boolean(regMs && nowMs - regMs < 7 * 24 * 60 * 60 * 1000);
      const isRecentNew = Boolean(regMs && nowMs - regMs < 48 * 60 * 60 * 1000);
      const rawDrop = gear.prevPrice && gear.prevPrice > price ? gear.prevPrice - price : 0;
      const isPriceDropped = Boolean(
        gear.prevPrice && rawDrop > 0 && (rawDrop >= 100 || rawDrop / gear.prevPrice >= 0.03)
      );
      const dropAmount = isPriceDropped ? rawDrop : 0;
      const isFreshUpdate = isRecentNew || isPriceDropped;
      const isBestDeal = Boolean(gear.isBestDeal || deal?.isBestDeal);
      const isLowest30d = Boolean(gear.lowest30d && price > 0 && price <= gear.lowest30d);

      const resolvedGroup = resolveGearCategoryGroup(gear);
      const resolvedDistanceTier = resolveGearDistanceTier(gear);

      return {
        ...gear,
        deal,
        originalPrice,
        price,
        discountRate,
        pointRate,
        affiliateUrl,
        imageUrl,
        savedAmount,
        isNew,
        isRecentNew,
        isPriceDropped,
        dropAmount,
        isFreshUpdate,
        isBestDeal,
        isLowest30d,
        resolvedGroup,
        resolvedDistanceTier,
      };
    });
  }, [gears, dealsMap]);

  // 最上部スライダー用：特価商品ピックアップ（最大16件・連続自動スライド）
  const spotlightDeals = useMemo(() => {
    return [...combinedGears]
      .filter((g) => g.isBestDeal || g.discountRate >= 20 || g.isPriceDropped || g.isLowest30d)
      .sort(
        (a, b) =>
          (b.isBestDeal ? 1 : 0) - (a.isBestDeal ? 1 : 0) ||
          (b.isPriceDropped ? 1 : 0) - (a.isPriceDropped ? 1 : 0) ||
          b.discountRate - a.discountRate ||
          b.dropAmount - a.dropAmount
      )
      .slice(0, 16);
  }, [combinedGears]);

  const spotlightDurationSec = Math.max(35, Math.round(spotlightDeals.length * 5.5));

  useEffect(() => {
    return () => {
      if (spotlightBoostTimerRef.current !== null) {
        window.clearTimeout(spotlightBoostTimerRef.current);
      }
    };
  }, []);

  const slideSpotlight = (dir: 'left' | 'right') => {
    const anim = spotlightTrackRef.current?.getAnimations?.()[0];
    if (!anim) return;
    const durMs = spotlightDurationSec * 1000;
    if (dir === 'left') {
      const cur = Number(anim.currentTime || 0);
      if (cur < durMs * 2) {
        anim.currentTime = cur + durMs * 10;
      }
    }
    anim.playbackRate = dir === 'right' ? 10 : -10;
    if (spotlightBoostTimerRef.current !== null) {
      window.clearTimeout(spotlightBoostTimerRef.current);
    }
    spotlightBoostTimerRef.current = window.setTimeout(() => {
      anim.playbackRate = 1;
      spotlightBoostTimerRef.current = null;
    }, 300);
  };

  const superDealsCount = useMemo(
    () => combinedGears.filter((g) => g.discountRate >= 40).length,
    [combinedGears]
  );

  const freshUpdatesCount = useMemo(
    () => combinedGears.filter((g) => g.isFreshUpdate).length,
    [combinedGears]
  );

  // 左サイドバー用：選択中スポーツにおける「大分類 → 小分類」目次構造
  const sidebarTaxonomyTree = useMemo(() => {
    const sportMatched = combinedGears.filter((g) => matchesSportFilter(g.sports, selectedSport));
    return GEAR_CATEGORY_GROUPS.map((grp) => {
      const grpItems = sportMatched.filter((g) => g.resolvedGroup === grp.id);
      const types = Array.from(new Set(grpItems.map((g) => g.gearType))).sort(compareGearTypes);
      return {
        ...grp,
        count: grpItems.length,
        types: types.map((t) => ({
          type: t,
          count: grpItems.filter((g) => g.gearType === t).length,
        })),
      };
    }).filter((grp) => grp.count > 0);
  }, [combinedGears, selectedSport]);

  // 絞り込みモード（特価のみ・新着のみ・価格/割引率ソート時はフラット一覧）
  const isFlatFilterMode =
    sortBy !== 'recommended' || onlySuperDeals || onlyFreshUpdates;

  // フラットモード用フィルタ＆ソート
  const filteredFlatGears = useMemo(() => {
    const list = combinedGears.filter((item) => {
      if (!matchesSportFilter(item.sports, selectedSport)) return false;
      if (selectedGroup !== 'all' && item.resolvedGroup !== selectedGroup) return false;
      if (selectedGearType !== 'all' && item.gearType !== selectedGearType) return false;
      if (!matchesDistanceFilter(item.resolvedDistanceTier, selectedDistanceTier)) return false;
      if (onlySuperDeals && item.discountRate < 40) return false;
      if (onlyFreshUpdates && !item.isFreshUpdate) return false;
      return true;
    });

    switch (sortBy) {
      case 'discount_desc':
        list.sort((a, b) => b.discountRate - a.discountRate || b.savedAmount - a.savedAmount);
        break;
      case 'price_asc':
        list.sort((a, b) => a.price - b.price);
        break;
      case 'price_desc':
        list.sort((a, b) => b.price - a.price);
        break;
      default:
        list.sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
        break;
    }
    return list;
  }, [
    combinedGears,
    selectedSport,
    selectedGroup,
    selectedGearType,
    selectedDistanceTier,
    onlySuperDeals,
    onlyFreshUpdates,
    sortBy,
  ]);

  // セクション型表示用：スポーツ → 小分類 → 距離区分 の階層データ構築
  const sportRankingBlocks = useMemo(() => {
    const sportsToRender: SportKey[] =
      selectedSport === 'all' ? [...sportOrder] : [selectedSport];

    return sportsToRender
      .map((sp) => {
        const spItems = combinedGears.filter((g) => {
          if (!matchesSportFilter(g.sports, sp)) return false;
          if (selectedGroup !== 'all' && g.resolvedGroup !== selectedGroup) return false;
          if (selectedGearType !== 'all' && g.gearType !== selectedGearType) return false;
          return true;
        });

        const gearTypes = Array.from(new Set(spItems.map((g) => g.gearType))).sort(compareGearTypes);
        const sections: Array<{
          key: string;
          domId: string;
          sport: SportKey;
          gearType: string;
          groupId: GearCategoryGroupId;
          distanceTier: GearDistanceTier;
          top3: typeof combinedGears;
          extraDeals: typeof combinedGears;
          extraRegular: typeof combinedGears;
        }> = [];

        for (const gt of gearTypes) {
          const gtItems = spItems.filter((g) => g.gearType === gt);
          const groupId = resolveGearCategoryGroup({ gearType: gt, categoryGroup: gtItems[0]?.categoryGroup });
          const isDistSplit = DISTANCE_SPLIT_GEAR_TYPES.has(gt);

          const tiersToBuild: GearDistanceTier[] = isDistSplit
            ? selectedDistanceTier === 'all'
              ? ['short_mid', 'long_ultra']
              : [selectedDistanceTier]
            : ['all'];

          // 全距離表示で短中/長距離の2区分に分ける場合、汎用('all')商品が両方に重複表示されないよう
          // アイテム数が少ない方の区分へ1回だけ振り分ける。
          // ただし、どちらかの区分が3品未満になる場合は、同カテゴリ内の汎用・他アイテムから最低3品まで補完する。
          const allocatedByTier = new Map<GearDistanceTier, typeof gtItems>();
          if (isDistSplit && selectedDistanceTier === 'all') {
            const shortList = gtItems.filter((g) => g.resolvedDistanceTier === 'short_mid');
            const longList = gtItems.filter((g) => g.resolvedDistanceTier === 'long_ultra');
            const flexibleList = gtItems.filter((g) => g.resolvedDistanceTier === 'all');
            for (const item of flexibleList) {
              if (shortList.length <= longList.length) {
                shortList.push(item);
              } else {
                longList.push(item);
              }
            }
            const fillToMin3 = (targetList: typeof gtItems, fallbackPool: typeof gtItems) => {
              if (targetList.length >= 3) return;
              const existingIds = new Set(targetList.map((x) => x.id));
              for (const cand of fallbackPool) {
                if (targetList.length >= 3) break;
                if (!existingIds.has(cand.id)) {
                  targetList.push(cand);
                  existingIds.add(cand.id);
                }
              }
            };
            // 汎用('all')からのみ補完し、異なる距離区分(short_mid <-> long_ultra)の商品は絶対に混ぜない
            fillToMin3(shortList, flexibleList);
            fillToMin3(longList, flexibleList);

            allocatedByTier.set('short_mid', shortList);
            allocatedByTier.set('long_ultra', longList);
          }

          for (const tier of tiersToBuild) {
            const baseTierItems = allocatedByTier.has(tier)
              ? allocatedByTier.get(tier)!
              : gtItems.filter((g) =>
                  tier === 'all' ? true : matchesDistanceFilter(g.resolvedDistanceTier, tier)
                );
            const rawTierItems = [...baseTierItems];
            const tierItems = rawTierItems.sort(
              (a, b) => (a.rank ?? 999) - (b.rank ?? 999) || a.title.localeCompare(b.title, 'ja')
            );

            if (tierItems.length === 0) continue;

            const top3 = tierItems.slice(0, 3);
            const rest = tierItems.slice(3);
            const extraDeals = rest.filter((g) => g.discountRate > 0 || g.isPriceDropped || g.isBestDeal);
            const extraRegular = rest.filter((g) => g.discountRate <= 0 && !g.isPriceDropped && !g.isBestDeal);

            sections.push({
              key: `${sp}-${gt}-${tier}`,
              domId: makeSectionDomId(sp, gt, tier),
              sport: sp,
              gearType: gt,
              groupId,
              distanceTier: tier,
              top3,
              extraDeals,
              extraRegular,
            });
          }
        }

        return {
          sport: sp,
          label: SPORT_LABELS[sp],
          sections,
        };
      })
      .filter((block) => block.sections.length > 0);
  }, [combinedGears, selectedSport, selectedGroup, selectedGearType, selectedDistanceTier]);

  const handleResetFilters = () => {
    setSelectedSport('all');
    setSelectedGroup('all');
    setSelectedGearType('all');
    setSelectedDistanceTier('all');
    setOnlySuperDeals(false);
    setOnlyFreshUpdates(false);
    setSortBy('recommended');
  };

  const hasActiveFilter =
    selectedSport !== 'all' ||
    selectedGroup !== 'all' ||
    selectedGearType !== 'all' ||
    selectedDistanceTier !== 'all' ||
    onlySuperDeals ||
    onlyFreshUpdates ||
    sortBy !== 'recommended';

  const handleSidebarTypeClick = (groupId: GearCategoryGroupId, gearType: string) => {
    setSelectedGroup(groupId);
    setSelectedGearType(gearType);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleJumpToSport = (sp: 'all' | SportKey) => {
    setSelectedSport(sp);
    setSelectedGroup('all');
    setSelectedGearType('all');
  };

  const handleRakutenSearch = (e?: React.FormEvent, customWord?: string) => {
    if (e) e.preventDefault();
    const query = (customWord ?? rakutenKeyword).trim();
    trackEvent('gear_click', {
      source: 'gear_rakuten_search',
      gear_name: query || '楽天市場検索',
      shop_name: '楽天市場',
    });
    window.open(buildRakutenSearchAffiliateUrl(query), '_blank', 'noopener,noreferrer');
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  /**
   * ハイクオリティ・ランキングカード
   * - スマホ: 大きな商品写真＋大きめ文字＋押しやすい全幅ボタンの縦型レイアウト
   * - PC: 176px大迫力写真＋大きく読みやすいテキスト＋右端CTAの比較しやすい横長ランキング行
   */
  const renderRankingRow = (
    item: (typeof combinedGears)[number],
    rankNumber: number,
    isTopRank: boolean
  ) => {
    const isPartnerItem = item.id.startsWith('gear-runplus-');
    const isInnerFact = item.id.startsWith('gear-innerfact-');
    const rankMeta = getRankMeta(rankNumber);
    const rakutenAltUrl = buildRakutenSearchAffiliateUrl(
      `${item.brand ? item.brand + ' ' : ''}${item.title}`
    );

    return (
      <div
        key={item.id}
        className={`group relative flex flex-col md:flex-row md:items-center gap-2.5 md:gap-5 p-2.5 sm:p-4 md:p-5 rounded-2xl border transition-all duration-150 ${
          isTopRank && rankNumber === 1
            ? 'bg-gradient-to-r from-amber-50/80 via-white to-white dark:from-amber-950/30 dark:via-slate-900 dark:to-slate-900 border-2 border-amber-400 shadow-md'
            : 'bg-white dark:bg-slate-900 border-slate-300/90 dark:border-slate-800 hover:border-amber-400/80 dark:hover:border-amber-500/60 shadow-xs hover:shadow-lg'
        }`}
      >
        {/* 上部エリア（スマホは「左：写真 / 右：商品情報」のコンパクト横並び、PCは3列構成） */}
        <div className="flex flex-row md:items-center gap-2.5 md:gap-5 flex-1 min-w-0">
          {/* 左：順位バッジ（PCのみ独立列） ＋ サムネイル（スマホ: 96px角 / PC: 160〜176px角） */}
          <div className="flex flex-col md:flex-row md:items-center gap-1.5 md:gap-3 shrink-0">
            {/* PC用 順位列 */}
            <div className="hidden md:flex flex-col items-center justify-center w-16 shrink-0">
              {isTopRank && rankNumber <= 3 ? (
                <div className="flex flex-col items-center gap-0.5">
                  <span className="text-3xl leading-none">{rankMeta.medal}</span>
                  <span
                    className={`text-lg font-black tracking-tight ${
                      rankNumber === 1
                        ? 'text-amber-600 dark:text-amber-400'
                        : rankNumber === 2
                        ? 'text-slate-700 dark:text-slate-200'
                        : 'text-orange-700 dark:text-orange-400'
                    }`}
                  >
                    {rankNumber}位
                  </span>
                </div>
              ) : (
                <span className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-black">
                  {item.discountRate > 0 ? '特価' : `${rankNumber}位`}
                </span>
              )}
            </div>

            {/* 商品サムネイル */}
            <a
              href={item.affiliateUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackEvent('gear_click', {
                  source: 'gear_catalog_thumb',
                  gear_name: item.title,
                  shop_name: isInnerFact ? 'INNER FACT' : isPartnerItem ? 'RUNPLUS' : '楽天市場',
                  price: item.price,
                })
              }
              className="relative w-24 h-24 md:w-40 md:h-40 lg:w-44 lg:h-44 rounded-xl bg-white border border-slate-200 dark:border-slate-700 p-1.5 md:p-3 flex items-center justify-center shrink-0 overflow-hidden"
            >
              <img
                src={item.imageUrl}
                alt={item.title}
                onError={(e) => handleImageError(e, item.gearType)}
                className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-200"
                loading="lazy"
              />
              {/* スマホ用 順位バッジ（写真左上） */}
              <span
                className={`md:hidden absolute top-1 left-1 px-1.5 py-0.5 rounded-md text-[10px] font-black shadow-sm ${
                  isTopRank && rankNumber <= 3
                    ? rankNumber === 1
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-900/90 text-white'
                    : 'bg-rose-600 text-white'
                }`}
              >
                {isTopRank && rankNumber <= 3 ? `${rankMeta.medal}${rankNumber}位` : item.discountRate > 0 ? '特価' : `${rankNumber}位`}
              </span>
              {item.discountRate > 0 && (
                <span className="absolute bottom-1 right-1 md:bottom-auto md:right-auto md:top-2 md:left-2 bg-rose-600 text-white font-black text-[10px] md:text-xs px-1.5 md:px-2 py-0.5 rounded-md shadow-md">
                  {item.discountRate}% OFF
                </span>
              )}
            </a>
          </div>

          {/* 中央：役割・ブランド・商品名・選定ポイント */}
          <div className="flex-1 min-w-0 space-y-1 md:space-y-2">
            <div className="flex flex-wrap items-center gap-1 md:gap-1.5">
              {isTopRank && rankNumber <= 3 && (
                <span
                  className={`text-[10px] md:text-xs font-black px-2 md:px-2.5 py-0.5 rounded-full ${
                    rankNumber === 1
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-800 text-white dark:bg-slate-700'
                  }`}
                >
                  {rankMeta.roleLabel}
                </span>
              )}
              <span className="inline-block text-[10px] md:text-xs font-black px-1.5 md:px-2.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                {item.brand || '厳選ギア'}
              </span>
              {(isPartnerItem || isInnerFact) && (
                <span className="text-[10px] md:text-xs font-black px-1.5 md:px-2.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-300 dark:border-teal-800">
                  {isInnerFact ? 'INNER FACT 公式' : '提携店 RUNPLUS'}
                </span>
              )}
              {item.isPriceDropped && (
                <span className="text-[10px] md:text-xs font-black px-1.5 md:px-2 py-0.5 rounded bg-rose-600 text-white">
                  本日値下げ
                </span>
              )}
            </div>

            <a
              href={item.affiliateUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackEvent('gear_click', {
                  source: 'gear_catalog_title',
                  gear_name: item.title,
                  shop_name: isInnerFact ? 'INNER FACT' : isPartnerItem ? 'RUNPLUS' : '楽天市場',
                  price: item.price,
                })
              }
              className="block text-[13px] md:text-lg font-black text-slate-900 dark:text-slate-100 hover:text-amber-600 dark:hover:text-amber-400 leading-snug line-clamp-2 transition-colors"
            >
              {item.title}
            </a>

            <p className="text-[11px] md:text-sm text-slate-700 dark:text-slate-200 font-medium leading-snug md:leading-relaxed line-clamp-2 md:line-clamp-3 flex items-start gap-1 md:gap-1.5 bg-slate-100/80 dark:bg-slate-800/70 px-2 py-1 md:p-2.5 rounded-lg md:rounded-xl border border-slate-200/80 dark:border-slate-700/80">
              <Zap className="w-3.5 h-3.5 md:w-4 md:h-4 text-amber-500 fill-amber-500 shrink-0 mt-0.5" />
              <span>{item.rankReason || item.standardTitle}</span>
            </p>
          </div>
        </div>

        {/* 右（スマホは下部横並びコンパクトバー）：価格 ＋ 購入CTA */}
        <div className="md:w-52 shrink-0 flex flex-row md:flex-col items-center md:items-end justify-between gap-2 pt-2 md:pt-0 border-t md:border-t-0 border-slate-200 dark:border-slate-800">
          <div className="flex flex-col items-start md:items-end">
            <div className="text-lg sm:text-xl md:text-3xl font-black font-mono text-rose-600 dark:text-amber-400 tracking-tight leading-none">
              {formatPrice(item.price)}
            </div>
            {item.originalPrice > item.price ? (
              <div className="flex items-center gap-1 text-[10px] md:text-xs font-mono mt-0.5">
                <span className="text-slate-400 line-through">{formatPrice(item.originalPrice)}</span>
                <span className="text-rose-600 dark:text-rose-400 font-black flex items-center gap-0.5">
                  <TrendingDown className="w-3 h-3 md:w-3.5 md:h-3.5" />
                  ¥{item.savedAmount.toLocaleString()}引
                </span>
              </div>
            ) : (
              <div className="text-[10px] md:text-xs text-slate-500 dark:text-slate-400 font-bold mt-0.5">税込・実測確認済</div>
            )}
          </div>

          <div className="flex flex-row md:flex-col items-center gap-1.5 shrink-0 md:w-full">
            <a
              href={item.affiliateUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackEvent('gear_click', {
                  source: 'gear_catalog_cta',
                  gear_name: item.title,
                  shop_name: isInnerFact ? 'INNER FACT' : isPartnerItem ? 'RUNPLUS' : '楽天市場',
                  price: item.price,
                })
              }
              className={`md:w-full inline-flex items-center justify-center gap-1 px-3 py-2 md:px-4 md:py-2.5 rounded-xl font-black text-xs md:text-sm shadow-sm hover:shadow-md transition-all whitespace-nowrap ${
                isPartnerItem
                  ? 'bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 hover:from-teal-400'
                  : 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 hover:from-amber-400'
              }`}
            >
              <span>{isPartnerItem ? 'RUNPLUSで見る' : '楽天市場で見る'}</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
            {!isPartnerItem && (
              <a
                href={rakutenAltUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  trackEvent('gear_click', {
                    source: 'gear_catalog_alt',
                    gear_name: item.title,
                    shop_name: '楽天市場',
                  })
                }
                className="hidden md:inline-flex w-full items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors"
              >
                <Search className="w-3 h-3" />
                <span>他サイズ・最安検索</span>
              </a>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="relative min-h-screen flex flex-col bg-slate-200 dark:bg-[#0b0f19] text-slate-900 dark:text-slate-100 transition-colors w-full">
      {/* 日替わり背景（視認性を損なわないよう落ち着いたトーンに調整） */}
      {dailyBgUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 h-[500px] sm:h-[620px] z-0 overflow-hidden select-none"
        >
          <img
            src={dailyBgUrl}
            alt=""
            loading="eager"
            className="w-full h-full object-cover object-center opacity-[0.28] dark:opacity-[0.3] saturate-105"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-slate-900/20 via-slate-200/70 to-slate-200 dark:from-transparent dark:via-[#0b0f19]/60 dark:to-[#0b0f19]" />
        </div>
      )}

      {/* 1. 固定ヘッダー ＋ スマホ専用1行アイコンナビ（スクロール中も常に上部固定） */}
      <div className="sticky top-0 z-50 select-none shadow-xl">
        <header className="bg-slate-950/95 backdrop-blur-md border-b border-amber-500/50">
          <div className="max-w-7xl mx-auto px-2 sm:px-4 py-1.5 sm:py-3 flex items-center justify-between gap-1.5 sm:gap-2">
            <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
              <button
                onClick={onBackToEvents}
                className="group flex items-center gap-1 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg sm:rounded-xl bg-slate-900 hover:bg-slate-800 text-white border border-slate-750 hover:border-teal-400 transition-all text-[11px] sm:text-sm font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-400 group-hover:-translate-x-1 transition-transform shrink-0" />
                <span className="hidden sm:inline">大会一覧へ</span>
                <span className="sm:hidden">大会へ</span>
              </button>

              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <div className="hidden sm:flex w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 items-center justify-center shadow-md shrink-0">
                  <Crown className="w-4.5 h-4.5 text-white" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-[13px] sm:text-lg font-black text-white tracking-tight flex items-center gap-1.5 whitespace-nowrap">
                    <Crown className="w-3.5 h-3.5 text-amber-400 sm:hidden shrink-0" />
                    <span>ギアランキング</span>
                    <span className="hidden sm:inline-block text-amber-300 text-[11px] font-black px-1.5 py-0.5 rounded bg-amber-400/15 border border-amber-400/35">
                      競技・距離別TOP3
                    </span>
                  </h1>
                  <p className="text-[10px] text-slate-400 font-bold hidden sm:block">
                    まずは特価をチェック → 各競技の定番人気TOP3を一覧比較
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <div className="flex items-center gap-1 px-2 sm:px-3 py-0.5 sm:py-1 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-[10px] sm:text-xs font-bold text-emerald-200 whitespace-nowrap">
                <Clock className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-emerald-400 shrink-0" />
                <span>{updateMetaInfo.timeLabel}</span>
                <span className="hidden md:inline text-slate-400">・</span>
                <span className="hidden md:inline text-amber-300">{updateMetaInfo.verifiedCount}品実測済</span>
              </div>

              <button
                onClick={onToggleTheme}
                className="p-1 sm:p-2 rounded-lg sm:rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 transition-colors cursor-pointer shrink-0"
                aria-label="テーマ切り替え"
              >
                {theme === 'light' ? <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400" />}
              </button>
            </div>
          </div>
        </header>

        {/* スマホ専用：1行均等アイコンナビ（全スポーツ＆全カテゴリーを一目で表示・スクロール追従） */}
        <div className="lg:hidden bg-slate-900/95 backdrop-blur-md border-b border-slate-700/80 px-2 py-1.5 space-y-1.5 text-white">
          {/* 1行目：スポーツ5種を1行均等に表示 */}
          <div className="grid grid-cols-5 gap-1">
            {orderedSportTabs.map((tab) => {
              const Icon = tab.icon;
              const active = selectedSport === tab.id;
              const shortText =
                tab.id === 'all'
                  ? '全て'
                  : tab.id === 'adventure'
                  ? 'AR'
                  : tab.label;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleJumpToSport(tab.id)}
                  className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-lg border transition-all cursor-pointer ${
                    active
                      ? 'bg-teal-500 text-slate-950 border-teal-400 shadow-xs'
                      : 'bg-slate-800/90 text-slate-200 border-slate-700/80'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-slate-950' : 'text-teal-400'}`} />
                  <span className="text-[10px] font-black leading-tight mt-0.5 truncate max-w-full">
                    {shortText}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 2行目：カテゴリー大分類6種（全て＋5分類）を1行均等に表示 */}
          <div className="grid grid-cols-6 gap-1">
            <button
              type="button"
              onClick={() => {
                setSelectedGroup('all');
                setSelectedGearType('all');
              }}
              className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-lg border transition-all cursor-pointer ${
                selectedGroup === 'all' && selectedGearType === 'all'
                  ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-xs'
                  : 'bg-slate-800/90 text-slate-200 border-slate-700/80'
              }`}
            >
              <Layers
                className={`w-3.5 h-3.5 ${
                  selectedGroup === 'all' && selectedGearType === 'all' ? 'text-slate-950' : 'text-amber-400'
                }`}
              />
              <span className="text-[10px] font-black leading-tight mt-0.5">全て</span>
            </button>
            {GEAR_CATEGORY_GROUPS.map((grp) => {
              const Icon = GROUP_ICONS[grp.id];
              const active = selectedGroup === grp.id;
              const iconLabel =
                grp.id === 'footwear'
                  ? '靴'
                  : grp.id === 'apparel'
                  ? '服'
                  : grp.id === 'carry'
                  ? '袋'
                  : grp.id === 'equipment'
                  ? 'ギア'
                  : '補給';
              return (
                <button
                  key={grp.id}
                  type="button"
                  onClick={() => {
                    if (active && selectedGearType === 'all') {
                      setSelectedGroup('all');
                    } else {
                      setSelectedGroup(grp.id);
                      setSelectedGearType('all');
                    }
                  }}
                  className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-lg border transition-all cursor-pointer ${
                    active
                      ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-xs'
                      : 'bg-slate-800/90 text-slate-200 border-slate-700/80'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-slate-950' : 'text-amber-400'}`} />
                  <span className="text-[10px] font-black leading-tight mt-0.5">{iconLabel}</span>
                </button>
              );
            })}
          </div>

          {/* 3行目：並べ替えセレクト ＋ 距離切替 ＋ 40%OFF特価 */}
          <div className="flex items-center gap-1.5">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="並べ替え"
              className="flex-1 min-w-0 py-1 px-2 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-100 cursor-pointer"
            >
              <option value="recommended">👑 競技・区分別TOP3表示</option>
              <option value="discount_desc">🔥 割引率が高い順（一覧）</option>
              <option value="price_asc">💴 価格が安い順（一覧）</option>
              <option value="price_desc">💎 価格が高い順（一覧）</option>
            </select>

            <button
              type="button"
              onClick={() =>
                setSelectedDistanceTier((prev) =>
                  prev === 'all' ? 'short_mid' : prev === 'short_mid' ? 'long_ultra' : 'all'
                )
              }
              className={`px-2 py-1 rounded-lg text-[11px] font-black shrink-0 border cursor-pointer ${
                selectedDistanceTier !== 'all'
                  ? 'bg-teal-500 text-slate-950 border-teal-400'
                  : 'bg-slate-800 text-slate-200 border-slate-700'
              }`}
            >
              {selectedDistanceTier === 'all'
                ? '全距離'
                : selectedDistanceTier === 'short_mid'
                ? '⚡短中'
                : '🏔️長距離'}
            </button>

            <button
              type="button"
              onClick={() => setOnlySuperDeals((prev) => !prev)}
              className={`px-2 py-1 rounded-lg text-[11px] font-black shrink-0 border cursor-pointer ${
                onlySuperDeals
                  ? 'bg-rose-600 text-white border-rose-500'
                  : 'bg-slate-800 text-rose-300 border-rose-800/70'
              }`}
            >
              🔥特価
            </button>
          </div>
        </div>
      </div>

      {/* メインコンテナ */}
      <div className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-2.5 sm:px-4 py-3 sm:py-4 space-y-3 sm:space-y-4">
        {/* 2. 最上部：楽天市場サイト直接検索バー（PC・スマホ共通コンパクト版） */}
        <section className="bg-gradient-to-r from-slate-900 via-red-950 to-slate-900 rounded-xl sm:rounded-2xl border border-red-500/40 px-3 py-2.5 sm:px-4 sm:py-3 text-white space-y-2 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
              <span className="bg-gradient-to-r from-red-600 to-rose-600 text-white font-black text-[10px] sm:text-[11px] px-1.5 py-0.5 rounded shrink-0">
                楽天市場
              </span>
              <h2 className="text-xs sm:text-sm font-black">
                楽天サイトで欲しい商品を直接検索
              </h2>
              <button
                type="button"
                onClick={onOpenTeamInfo}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 hover:from-amber-300 hover:to-yellow-200 border border-amber-200 text-slate-950 text-[11px] sm:text-xs font-black shadow-md shadow-amber-500/25 shrink-0 cursor-pointer transition-all"
                title="アドベンチャーチーム Bけもの道の活動紹介・応援方法を見る"
              >
                <span>🐾 ここからの検索・お買い物でBけもを応援しよう！</span>
                <span className="text-[10px] font-black underline underline-offset-2">詳細 ›</span>
              </button>
            </div>
            <a
              href={buildRakutenAffiliateUrl('https://www.rakuten.co.jp/')}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackEvent('gear_click', {
                  source: 'gear_rakuten_top',
                  gear_name: '楽天市場トップ',
                  shop_name: '楽天市場',
                })
              }
              className="text-[10px] sm:text-[11px] text-amber-300 hover:text-amber-200 font-bold shrink-0 inline-flex items-center gap-0.5 underline underline-offset-2"
            >
              <span>楽天市場トップへ</span>
              <ExternalLink className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
            </a>
          </div>

          <form onSubmit={handleRakutenSearch} className="flex flex-row gap-1.5 sm:gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={rakutenKeyword}
                onChange={(e) => setRakutenKeyword(e.target.value)}
                placeholder="楽天市場で探したい商品名を入力（空欄でも移動可）"
                className="w-full pl-8 sm:pl-9 pr-7 py-1.5 rounded-lg sm:rounded-xl bg-slate-900/90 border border-slate-700 text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-red-500"
              />
              {rakutenKeyword && (
                <button
                  type="button"
                  onClick={() => setRakutenKeyword('')}
                  aria-label="検索キーワードをクリア"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs font-bold cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
            <button
              type="submit"
              className="px-2.5 sm:px-4 py-1.5 rounded-lg sm:rounded-xl bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 text-white text-xs sm:text-sm font-black shadow-md cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 shrink-0 whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="sm:hidden">楽天で検索</span>
              <span className="hidden sm:inline">楽天市場で検索</span>
              <ExternalLink className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            </button>
          </form>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap">
            <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 shrink-0">🔥 人気：</span>
            {POPULAR_SEARCH_TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => handleRakutenSearch(undefined, tag)}
                className="text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-800/90 hover:bg-red-950/80 hover:text-amber-300 text-slate-200 border border-slate-700 transition-all cursor-pointer inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
              >
                <span>{tag}</span>
                <ExternalLink className="w-2.5 h-2.5 text-slate-400" />
              </button>
            ))}
          </div>
        </section>

        {/* 3. 特価商品（PC専用・スマホでは非表示） */}
        {spotlightDeals.length > 0 && (
          <section
            onMouseEnter={() => setIsSpotlightPaused(true)}
            onMouseLeave={() => setIsSpotlightPaused(false)}
            onTouchStart={() => setIsSpotlightPaused(true)}
            onTouchEnd={() => setIsSpotlightPaused(false)}
            className="hidden lg:block bg-slate-950/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl border border-amber-500/40 p-3 sm:p-4 shadow-xl text-white"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 text-[10px] sm:text-xs font-black shrink-0">
                  <Flame className="w-3.5 h-3.5 fill-slate-950" />
                  <span>まず確認！特価セール</span>
                </span>
                <h2 className="text-xs sm:text-sm font-black text-slate-100 truncate">
                  本日のお買い得・大幅値下げピックアップ（{spotlightDeals.length}品）
                </h2>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {showDealsSpotlight && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => slideSpotlight('left')}
                      className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer"
                      aria-label="前のお買い得商品へ"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => slideSpotlight('right')}
                      className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer"
                      aria-label="次のお買い得商品へ"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setShowDealsSpotlight((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold transition-colors cursor-pointer"
                >
                  <span>{showDealsSpotlight ? '閉じる' : '開く'}</span>
                  {showDealsSpotlight ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {showDealsSpotlight && (
              <div className="deals-marquee-viewport mt-3 overflow-hidden relative">
                <div
                  ref={spotlightTrackRef}
                  className={`deals-marquee-track py-0.5${isSpotlightPaused ? ' is-paused' : ''}`}
                  style={{ '--deals-marquee-duration': `${spotlightDurationSec}s` } as React.CSSProperties}
                >
                  {[false, true].map((isDup) => (
                    <div
                      key={isDup ? 'dup' : 'orig'}
                      aria-hidden={isDup}
                      className="flex shrink-0 gap-2.5 pr-2.5"
                    >
                      {spotlightDeals.map((deal) => (
                        <a
                          key={`${isDup ? 'd-' : ''}${deal.id}`}
                          href={deal.affiliateUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          tabIndex={isDup ? -1 : undefined}
                          onClick={() =>
                            trackEvent('gear_click', {
                              source: 'gear_spotlight',
                              gear_name: deal.title,
                              shop_name: deal.shopName || '楽天市場',
                              price: deal.price,
                            })
                          }
                          className="group shrink-0 w-[230px] sm:w-[250px] bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-amber-400 rounded-xl p-2.5 flex items-center gap-2.5 transition-all shadow-sm"
                        >
                          <div className="w-14 h-14 rounded-lg bg-white p-1 shrink-0 flex items-center justify-center overflow-hidden">
                            <img
                              src={deal.imageUrl}
                              alt={isDup ? '' : deal.title}
                              onError={(e) => handleImageError(e, deal.gearType)}
                              className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                              loading="lazy"
                            />
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1 flex-wrap">
                              {deal.discountRate > 0 && (
                                <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white text-[10px] font-black">
                                  {deal.discountRate}%OFF
                                </span>
                              )}
                              {deal.isPriceDropped && (
                                <span className="px-1.5 py-0.2 rounded bg-amber-400 text-slate-950 text-[10px] font-black">
                                  値下げ
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-bold text-slate-100 line-clamp-2 leading-snug group-hover:text-amber-300">
                              {deal.title}
                            </p>
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-black font-mono text-amber-400">
                                {formatPrice(deal.price)}
                              </span>
                              <ExternalLink className="w-3 h-3 text-slate-400 group-hover:text-amber-300" />
                            </div>
                          </div>
                        </a>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* 3. 左サイドバー（sticky）＋ 右メインランキングエリア 2カラム */}
        <div className="flex flex-col lg:flex-row lg:items-start gap-5">
          {/* 左端ナビゲーション（PC：常時追従 sticky・高視認性1行レイアウト） */}
          <aside className="hidden lg:block w-72 shrink-0 sticky top-[76px] max-h-[calc(100vh-92px)] overflow-y-auto no-scrollbar space-y-3.5">
            {/* 1. スポーツ切替パネル */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-300/90 dark:border-slate-800 overflow-hidden shadow-sm">
              <div className="bg-slate-900 dark:bg-slate-950 text-white px-3.5 py-2.5 text-[13px] font-black tracking-wide flex items-center justify-between gap-2">
                <span className="whitespace-nowrap">1. スポーツで切り替え</span>
                <button
                  type="button"
                  onClick={() => setIsEditingSportOrder((prev) => !prev)}
                  title="スポーツの表示順を個人用にカスタマイズ"
                  className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isEditingSportOrder
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>{isEditingSportOrder ? '完了' : '並び替え'}</span>
                </button>
              </div>
              <div className="p-2.5 space-y-1">
                {isEditingSportOrder ? (
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400 px-1">
                      よく見る競技を上に移動（自動保存）
                    </p>
                    {sportOrder.map((spId, idx) => {
                      const tab = orderedSportTabs.find((t) => t.id === spId);
                      if (!tab) return null;
                      const Icon = tab.icon;
                      return (
                        <div
                          key={spId}
                          className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700"
                        >
                          <span className="flex items-center gap-2 text-sm font-black text-slate-800 dark:text-slate-100 whitespace-nowrap">
                            <Icon className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                            <span>{tab.label}</span>
                          </span>
                          <span className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => moveSportOrder(spId, -1)}
                              disabled={idx === 0}
                              aria-label={`${tab.label}を上に移動`}
                              className="p-1 rounded-lg bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-teal-50 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveSportOrder(spId, 1)}
                              disabled={idx === sportOrder.length - 1}
                              aria-label={`${tab.label}を下に移動`}
                              className="p-1 rounded-lg bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-teal-50 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      onClick={resetSportOrder}
                      className="w-full py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-300 hover:underline cursor-pointer"
                    >
                      初期順（トレラン先頭）に戻す
                    </button>
                  </div>
                ) : (
                  orderedSportTabs.map((tab) => {
                    const Icon = tab.icon;
                    const active = selectedSport === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => handleJumpToSport(tab.id)}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-black transition-all cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-teal-700 text-white shadow-xs'
                            : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-teal-600 dark:text-teal-400'}`} />
                          <span>{tab.label}</span>
                        </span>
                        {active && <ChevronRight className="w-4 h-4 shrink-0 opacity-85" />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* 2. 表示順・距離・特価フィルター */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-300/90 dark:border-slate-800 overflow-hidden shadow-sm">
              <div className="bg-slate-900 dark:bg-slate-950 text-white px-3.5 py-2.5 text-[13px] font-black tracking-wide flex items-center justify-between gap-2">
                <span>2. 表示順・絞り込み</span>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>リセット</span>
                  </button>
                )}
              </div>
              <div className="p-2.5 space-y-2">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  aria-label="並び替え"
                  className="w-full py-2 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-black text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  <option value="recommended">👑 競技・区分別TOP3表示</option>
                  <option value="discount_desc">🔥 割引率が高い順（一覧）</option>
                  <option value="price_asc">💴 価格が安い順（一覧）</option>
                  <option value="price_desc">💎 価格が高い順（一覧）</option>
                </select>

                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'all', label: '全距離' },
                      { id: 'short_mid', label: '⚡短・中' },
                      { id: 'long_ultra', label: '🏔️長距離' },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setSelectedDistanceTier(d.id)}
                      className={`py-2 px-1 rounded-lg text-xs font-black border cursor-pointer transition-colors whitespace-nowrap ${
                        selectedDistanceTier === d.id
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-500'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>

                <label
                  className={`flex items-center justify-between px-3 py-2 rounded-xl border text-[13px] font-black cursor-pointer transition-colors whitespace-nowrap ${
                    onlySuperDeals
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200 border-red-300 dark:border-red-900/50 hover:bg-red-100'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={onlySuperDeals}
                      onChange={(e) => setOnlySuperDeals(e.target.checked)}
                      className="rounded w-4 h-4 shrink-0"
                    />
                    <span>🔥 40%OFF特価</span>
                  </span>
                  <span className="text-xs font-black tabular-nums">{superDealsCount}</span>
                </label>

                {freshUpdatesCount > 0 && (
                  <label
                    className={`flex items-center justify-between px-3 py-2 rounded-xl border text-[13px] font-black cursor-pointer transition-colors whitespace-nowrap ${
                      onlyFreshUpdates
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-800 hover:bg-amber-100'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={onlyFreshUpdates}
                        onChange={(e) => setOnlyFreshUpdates(e.target.checked)}
                        className="rounded w-4 h-4 shrink-0"
                      />
                      <span>🆕 本日新着・値下げ</span>
                    </span>
                    <span className="text-xs font-black tabular-nums">{freshUpdatesCount}</span>
                  </label>
                )}
              </div>
            </div>

            {/* 3. カテゴリーで絞り込み（アコーディオン式：最初は大分類のみ） */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-300/90 dark:border-slate-800 overflow-hidden shadow-sm">
              <div className="bg-slate-900 dark:bg-slate-950 text-white px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-[13px] font-black tracking-wide flex items-center gap-1.5 whitespace-nowrap">
                  <Layers className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>3. カテゴリーで絞り込み</span>
                </span>
                {(selectedGroup !== 'all' || selectedGearType !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGroup('all');
                      setSelectedGearType('all');
                      setExpandedSidebarGroup(null);
                    }}
                    className="text-xs font-bold text-amber-300 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                  >
                    全表示
                  </button>
                )}
              </div>

              <div className="p-2.5 space-y-1">
                {sidebarTaxonomyTree.map((grp) => {
                  const Icon = GROUP_ICONS[grp.id];
                  const isExpanded = expandedSidebarGroup === grp.id || selectedGroup === grp.id;
                  const isGrpActive = selectedGroup === grp.id && selectedGearType === 'all';
                  return (
                    <div key={grp.id} className="space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (isExpanded && selectedGroup === grp.id && selectedGearType === 'all') {
                            setExpandedSidebarGroup(null);
                            setSelectedGroup('all');
                          } else {
                            setExpandedSidebarGroup(grp.id);
                            setSelectedGroup(grp.id);
                            setSelectedGearType('all');
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13.5px] font-black transition-colors cursor-pointer whitespace-nowrap ${
                          isGrpActive
                            ? 'bg-amber-500 text-slate-950 shadow-2xs'
                            : isExpanded
                            ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                            : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Icon className={`w-4 h-4 shrink-0 ${isGrpActive ? 'text-slate-950' : 'text-amber-600 dark:text-amber-400'}`} />
                          <span className="truncate">{grp.label}</span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0 text-xs opacity-80 tabular-nums">
                          <span>{grp.count}</span>
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </span>
                      </button>

                      {isExpanded && (
                        <div className="pl-3 space-y-0.5 border-l-2 border-amber-400/60 ml-3 py-0.5">
                          {grp.types.map((t) => {
                            const isTypeActive = selectedGearType === t.type;
                            return (
                              <button
                                key={t.type}
                                type="button"
                                onClick={() => handleSidebarTypeClick(grp.id, isTypeActive ? 'all' : t.type)}
                                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[13px] font-bold transition-colors cursor-pointer text-left whitespace-nowrap ${
                                  isTypeActive
                                    ? 'bg-teal-700 text-white font-black'
                                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                              >
                                <span className="truncate">{t.type}</span>
                                <span className="text-xs opacity-75 shrink-0 tabular-nums">{t.count}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 提携ショップリンク */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-300/90 dark:border-slate-800 p-2.5 shadow-sm flex flex-col gap-2">
              <a
                href="https://inner-fact.co.jp/"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  trackEvent('gear_click', {
                    source: 'gear_partner_banner',
                    gear_name: 'INNER FACT 公式',
                    shop_name: 'INNER FACT',
                  })
                }
                className="flex items-center justify-between px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-sm font-black text-amber-900 dark:text-amber-200 hover:bg-amber-100 whitespace-nowrap"
              >
                <span className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>INNER FACT 公式</span>
                </span>
                <ExternalLink className="w-3.5 h-3.5 opacity-60 shrink-0" />
              </a>
              <a
                href="https://runplus.shopselect.net/"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  trackEvent('gear_click', {
                    source: 'gear_partner_banner',
                    gear_name: 'RUNPLUS 公式通販',
                    shop_name: 'RUNPLUS',
                  })
                }
                className="flex items-center justify-between px-3 py-2 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-300 dark:border-teal-800 text-sm font-black text-teal-900 dark:text-teal-200 hover:bg-teal-100 whitespace-nowrap"
              >
                <span className="flex items-center gap-2">
                  <Store className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>RUNPLUS 公式通販</span>
                </span>
                <ExternalLink className="w-3.5 h-3.5 opacity-60 shrink-0" />
              </a>
            </div>
          </aside>

          {/* 右メインコンテンツ */}
          <main className="flex-1 min-w-0 space-y-5">
            {/* ランキングセクション群 または フラット一覧（条件変更時ソフトリビール） */}
            <div
              key={`${selectedSport}-${selectedGroup}-${selectedGearType}-${selectedDistanceTier}-${onlySuperDeals}-${onlyFreshUpdates}-${sortBy}`}
              className="animate-list-reveal"
            >
            {isFlatFilterMode ? (
              filteredFlatGears.length === 0 ? (
                <div className="text-center py-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-3">
                  <ShoppingBag className="w-10 h-10 text-slate-400 mx-auto" />
                  <h3 className="text-base font-black">一致するギアが見つかりませんでした</h3>
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="px-4 py-2 rounded-xl bg-teal-600 text-white text-xs font-bold cursor-pointer"
                  >
                    絞り込みをリセット
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="text-xs font-black text-slate-600 dark:text-slate-300 px-1">
                    絞り込み結果：{filteredFlatGears.length}品
                  </div>
                  <div className="space-y-2.5">
                    {filteredFlatGears.map((item, idx) => renderRankingRow(item, idx + 1, false))}
                  </div>
                </div>
              )
            ) : (
              <div className="space-y-8">
                {sportRankingBlocks.map((block) => (
                  <div key={block.sport} className="space-y-4">
                    {/* 全スポーツ表示時のみ、枠なしのシンプルな競技区切り見出しを表示 */}
                    {sportRankingBlocks.length > 1 && (
                      <div className="flex items-center gap-2 px-1 pt-1">
                        <span className="w-1.5 h-4 rounded-full bg-amber-500 shrink-0" />
                        <h2 className="text-sm sm:text-base font-black text-slate-800 dark:text-slate-100 tracking-tight shrink-0">
                          {block.label}
                        </h2>
                        <div className="h-px flex-1 bg-slate-300/80 dark:bg-slate-700/80" />
                      </div>
                    )}

                    {/* 各カテゴリ × 距離区分 のTOP3セクション */}
                    {block.sections.map((sec) => {
                      const isRegExpanded = Boolean(expandedRegularSections[sec.key]);
                      return (
                        <section
                          key={sec.key}
                          id={sec.domId}
                          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-300/90 dark:border-slate-800 overflow-hidden shadow-sm scroll-mt-24"
                        >
                          {/* セクション見出し（ダークスレート帯で視認性・コントラストを強化） */}
                          <div className="bg-slate-800 dark:bg-slate-950 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Crown className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-amber-400 shrink-0" />
                              <span className="text-[11px] font-black px-2 py-0.5 rounded bg-teal-600 text-white">
                                {block.label}
                              </span>
                              <h3 className="text-sm sm:text-base font-black text-white">
                                {sec.gearType}
                              </h3>
                              {sec.distanceTier === 'short_mid' && (
                                <span className="text-[10px] sm:text-[11px] font-black px-2 py-0.5 rounded-full bg-teal-400 text-slate-950">
                                  ⚡ 短・中距離
                                </span>
                              )}
                              {sec.distanceTier === 'long_ultra' && (
                                <span className="text-[10px] sm:text-[11px] font-black px-2 py-0.5 rounded-full bg-amber-400 text-slate-950">
                                  🏔️ 長距離・ウルトラ
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] font-bold text-slate-300">
                              人気TOP{sec.top3.length}
                            </span>
                          </div>

                          <div className="p-3.5 sm:p-4 space-y-3.5 bg-slate-50/70 dark:bg-slate-900">

                          {/* 1位〜3位のランキング行 */}
                          <div className="space-y-2.5">
                            {sec.top3.map((item, idx) => renderRankingRow(item, idx + 1, true))}
                          </div>

                          {/* ランク外の割引・お買い得アイテム（該当区分にあれば表示） */}
                          {sec.extraDeals.length > 0 && (
                            <div className="pt-2.5 border-t border-dashed border-rose-200 dark:border-rose-900/50 space-y-2">
                              <div className="flex items-center gap-1.5 text-xs font-black text-rose-700 dark:text-rose-400">
                                <Flame className="w-3.5 h-3.5 fill-rose-500 text-rose-500" />
                                <span>ランク外のお買い得・割引アイテム（{sec.extraDeals.length}品）</span>
                              </div>
                              <div className="space-y-2">
                                {sec.extraDeals.map((item, idx) =>
                                  renderRankingRow(item, idx + 4, false)
                                )}
                              </div>
                            </div>
                          )}

                          {/* 4位以降の定価商品（折りたたみ） */}
                          {sec.extraRegular.length > 0 && (
                            <div className="pt-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedRegularSections((prev) => ({
                                    ...prev,
                                    [sec.key]: !prev[sec.key],
                                  }))
                                }
                                className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-black text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <span>
                                  {isRegExpanded
                                    ? `その他の定番を閉じる（${sec.extraRegular.length}品）`
                                    : `その他の定番も見る（${sec.extraRegular.length}品）`}
                                </span>
                                {isRegExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                              {isRegExpanded && (
                                <div className="mt-2 space-y-2">
                                  {sec.extraRegular.map((item, idx) =>
                                    renderRankingRow(item, idx + 4 + sec.extraDeals.length, false)
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
            </div>

            {/* 大会スケジュール一覧へのCTA */}
            <section className="bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 rounded-2xl border border-teal-500/40 p-5 sm:p-7 text-center text-white space-y-3 shadow-lg">
              <h3 className="text-base sm:text-xl font-black">
                装備が揃ったら、次のレースへ挑戦しよう！
              </h3>
              <button
                onClick={onBackToEvents}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-black text-xs sm:text-sm shadow-lg transition-all cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>大会スケジュール一覧を見る（OUTDOOR RACE HUB）</span>
              </button>
            </section>
          </main>
        </div>
      </div>

      {/* フッター */}
      <footer className="mt-8 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-6 text-center text-xs text-slate-500 dark:text-slate-400 font-medium">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Mountain className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span className="font-black text-slate-900 dark:text-slate-100">
              アウトドアレースハブ（OUTDOOR RACE HUB）
            </span>
            <span>— 競技・距離別 ギアランキング＆底値比較</span>
          </div>
          <p className="text-[11px]">
            ※価格・在庫は楽天市場および提携公式ストアの最新実測情報に基づきます。
          </p>
        </div>
      </footer>
    </div>
  );
};
