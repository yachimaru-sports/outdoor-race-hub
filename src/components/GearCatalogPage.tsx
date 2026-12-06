import React, { useState, useMemo, useEffect } from 'react';
import metaData from '../data/meta.json';
import { GearItem, DealItem } from '../types';
import { formatPrice } from '../utils/helpers';
import { handleImageError } from '../utils/imageFallback';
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
  Award,
  TrendingDown,
  RotateCcw,
  Sun,
  Moon,
  Zap,
  LayoutGrid,
  Store,
  Globe,
  Clock,
} from 'lucide-react';

interface GearCatalogPageProps {
  gears: GearItem[];
  deals: DealItem[];
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onBackToEvents: () => void;
  dailyBgUrl?: string;
}

// 楽天アフィリエイトID（検索経由の購入も売上としてカウント）
const RAKUTEN_AFFILIATE_ID = '58fb598b.0ed2da59.58fb598c.27018da5';

// 楽天市場の検索結果へのアフィリエイトURL生成関数
const buildRakutenSearchAffiliateUrl = (keyword: string) => {
  const targetUrl = `https://search.rakuten.co.jp/search/mall/${encodeURIComponent(keyword)}/`;
  return `https://hb.afl.rakuten.co.jp/ichiba/${RAKUTEN_AFFILIATE_ID}/?pc=${encodeURIComponent(targetUrl)}&link_type=picttext`;
};

// 人気のワンタップ楽天検索タグ候補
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

// 競技区分タブ定義（超スリム表示用）
const SPORT_TABS = [
  { id: 'all', label: 'すべて', icon: Sparkles, count: 0 },
  { id: 'trail', label: 'トレラン', icon: Mountain, count: 0 },
  { id: 'cycling', label: 'サイクル', icon: Bike, count: 0 },
  { id: 'marathon', label: 'マラソン', icon: Footprints, count: 0 },
  { id: 'adventure', label: 'アドベンチャー', icon: Compass, count: 0 },
];

// ソート順定義
type SortOption = 'recommended' | 'discount_desc' | 'price_asc' | 'price_desc';

export const GearCatalogPage: React.FC<GearCatalogPageProps> = ({
  gears,
  deals,
  theme,
  onToggleTheme,
  onBackToEvents,
  dailyBgUrl,
}) => {
  // 選択中の競技区分（sports）
  const [selectedSport, setSelectedSport] = useState<string>('all');

  // 選択中のギア種別（gearType）
  const [selectedGearType, setSelectedGearType] = useState<string>('all');

  // サイト内検索キーワード
  const [searchQuery, setSearchQuery] = useState<string>('');

  // 楽天市場ダイレクト検索用キーワード
  const [rakutenKeyword, setRakutenKeyword] = useState<string>('');

  // 特価品（40%OFF以上）のみ絞り込み
  const [onlySuperDeals, setOnlySuperDeals] = useState<boolean>(false);

  // 本日新着・値下げのみ絞り込み
  const [onlyFreshUpdates, setOnlyFreshUpdates] = useState<boolean>(false);

  // ソート順（デフォルト：新着・値下げを最優先するおすすめ順）
  const [sortBy, setSortBy] = useState<SortOption>('recommended');

  // スマホでの表示形式（'rich': じっくり詳細紹介モード / 'compact': 2列コンパクト比較モード）
  const [mobileViewMode, setMobileViewMode] = useState<'rich' | 'compact'>('rich');

  // deals データを id をキーとしたマップに変換
  const dealsMap = useMemo(() => {
    const map = new Map<string, DealItem>();
    deals.forEach((d) => map.set(d.gear_id ?? d.id, d));
    return map;
  }, [deals]);

  // meta.json から最終更新日時・本日実測件数を算出
  const updateMetaInfo = useMemo(() => {
    const meta = metaData as {
      last_updated_at?: string;
      run_summary?: {
        updated_date?: string;
        updated_time?: string;
        gears_verified_today?: number;
        deals_added?: number;
        price_drops?: number;
      };
    };
    const rs = meta.run_summary || {};
    const jstNow = new Date(Date.now() + 9 * 3600 * 1000);
    const todayIso = jstNow.toISOString().slice(0, 10);

    let timeLabel = '毎朝7時 自動実測';
    let isToday = false;
    if (meta.last_updated_at) {
      const dt = new Date(meta.last_updated_at);
      if (!isNaN(dt.getTime())) {
        const jstDt = new Date(dt.getTime() + 9 * 3600 * 1000);
        const dtIso = jstDt.toISOString().slice(0, 10);
        const hhmm = jstDt.toISOString().slice(11, 16);
        isToday = dtIso === todayIso;
        timeLabel = isToday
          ? `本日 ${hhmm} 更新`
          : `${jstDt.getUTCMonth() + 1}/${jstDt.getUTCDate()} ${hhmm} 更新`;
      }
    } else if (rs.updated_date && rs.updated_time) {
      isToday = rs.updated_date === todayIso;
      timeLabel = isToday
        ? `本日 ${rs.updated_time} 更新`
        : `${rs.updated_date.slice(5).replace('-', '/')} ${rs.updated_time} 更新`;
    }

    return {
      todayIso,
      timeLabel,
      isToday,
      verifiedCount: rs.gears_verified_today || gears.length,
    };
  }, [gears.length]);

  // gears と deals を統合したリッチなアイテム配列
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
        isBestDeal: Boolean(gear.isBestDeal || deal?.isBestDeal),
      };
    });
  }, [gears, dealsMap]);

  // 40%OFF以上の商品数
  const superDealsCount = useMemo(() => {
    return combinedGears.filter((g) => g.discountRate >= 40).length;
  }, [combinedGears]);

  // 本日新着・値下げの商品数
  const freshUpdatesCount = useMemo(() => {
    return combinedGears.filter((g) => g.isFreshUpdate).length;
  }, [combinedGears]);

  // 利用可能なギア種別一覧とその件数
  const gearTypeOptions = useMemo(() => {
    const relevantGears = selectedSport === 'all'
      ? combinedGears
      : combinedGears.filter((g) => {
          if (!g.sports) return false;
          if (g.sports.includes(selectedSport) || g.sports.includes('all')) return true;
          if (selectedSport === 'adventure' && (g.sports.includes('cycling') || g.sports.includes('trail') || g.sports.includes('rogaining'))) return true;
          return false;
        });

    const typeCounts = new Map<string, number>();
    relevantGears.forEach((g) => {
      const type = g.gearType || 'その他';
      typeCounts.set(type, (typeCounts.get(type) || 0) + 1);
    });

    const list = Array.from(typeCounts.entries()).map(([type, count]) => ({
      type,
      count,
    }));
    list.sort((a, b) => b.count - a.count);
    return list;
  }, [combinedGears, selectedSport]);

  // 競技区分タブごとの件数
  const sportTabsWithCount = useMemo(() => {
    return SPORT_TABS.map((tab) => {
      if (tab.id === 'all') {
        return { ...tab, count: combinedGears.length };
      }
      const count = combinedGears.filter((g) => {
        if (!g.sports) return false;
        if (g.sports.includes(tab.id) || g.sports.includes('all')) return true;
        if (tab.id === 'adventure' && (g.sports.includes('cycling') || g.sports.includes('trail') || g.sports.includes('rogaining'))) return true;
        return false;
      }).length;
      return { ...tab, count };
    });
  }, [combinedGears]);

  // フィルタリング処理
  const filteredGears = useMemo(() => {
    return combinedGears.filter((item) => {
      // 1. 競技区分フィルター
      if (selectedSport !== 'all') {
        const matchesSport = item.sports?.includes(selectedSport) ||
          item.sports?.includes('all') ||
          (selectedSport === 'adventure' && (item.sports?.includes('cycling') || item.sports?.includes('trail') || item.sports?.includes('rogaining')));
        if (!matchesSport) return false;
      }

      // 2. ギア種別フィルター
      if (selectedGearType !== 'all') {
        if (item.gearType !== selectedGearType) return false;
      }

      // 3. 超高割引率（40%OFF以上）
      if (onlySuperDeals && item.discountRate < 40) {
        return false;
      }

      // 4. 本日新着・値下げのみ
      if (onlyFreshUpdates && !item.isFreshUpdate) {
        return false;
      }

      // 5. 検索キーワード
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const inTitle = item.title.toLowerCase().includes(q);
        const inBrand = item.brand?.toLowerCase().includes(q) || false;
        const inDesc = item.standardTitle.toLowerCase().includes(q);
        const inType = item.gearType.toLowerCase().includes(q);
        const inKeywords = item.matchKeywords?.some((kw) => kw.toLowerCase().includes(q)) || false;
        if (!inTitle && !inBrand && !inDesc && !inType && !inKeywords) {
          return false;
        }
      }

      return true;
    });
  }, [combinedGears, selectedSport, selectedGearType, onlySuperDeals, onlyFreshUpdates, searchQuery]);

  // ソート処理
  const sortedGears = useMemo(() => {
    const list = [...filteredGears];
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
      case 'recommended':
      default:
        list.sort(
          (a, b) =>
            (b.isFreshUpdate ? 1 : 0) - (a.isFreshUpdate ? 1 : 0) ||
            (b.isRecentNew ? 1 : 0) - (a.isRecentNew ? 1 : 0) ||
            b.dropAmount - a.dropAmount ||
            (b.isBestDeal ? 1 : 0) - (a.isBestDeal ? 1 : 0) ||
            b.discountRate - a.discountRate
        );
        break;
    }
    return list;
  }, [filteredGears, sortBy]);

  // フィルター全解除
  const handleResetFilters = () => {
    setSelectedSport('all');
    setSelectedGearType('all');
    setSearchQuery('');
    setOnlySuperDeals(false);
    setOnlyFreshUpdates(false);
    setSortBy('recommended');
  };

  // 楽天市場ダイレクト検索の実行（別タブでアフィリエイト付きURLを開く）
  const handleRakutenSearch = (e?: React.FormEvent, customWord?: string) => {
    if (e) e.preventDefault();
    const query = customWord ?? rakutenKeyword;
    if (!query.trim()) return;
    const url = buildRakutenSearchAffiliateUrl(query.trim());
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  // ページ先頭へスクロール
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div className="relative min-h-screen flex flex-col bg-slate-100 dark:bg-[#0b0f19] text-slate-900 dark:text-slate-100 transition-colors w-full">
      {/* P1と共通の日替わり開催地・季節背景 */}
      {dailyBgUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 h-[560px] sm:h-[700px] z-0 overflow-hidden select-none"
        >
          <img
            src={dailyBgUrl}
            alt=""
            loading="eager"
            className="w-full h-full object-cover object-center opacity-[0.58] dark:opacity-[0.46] saturate-110"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-slate-100 dark:to-[#0b0f19]" />
        </div>
      )}
      {/* 1. ギアカタログ専用ヘッダーナビバー */}
      <header className="sticky top-0 z-50 bg-slate-950/95 backdrop-blur-md border-b border-amber-500/60 shadow-xl select-none">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-3">
          {/* 戻るボタン ＆ サイトタイトル */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={onBackToEvents}
              className="group flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white border border-slate-750 hover:border-teal-400 transition-all text-xs sm:text-sm font-bold shadow-xs cursor-pointer"
              title="大会スケジュール一覧へ戻る"
            >
              <ArrowLeft className="w-4 h-4 text-teal-400 group-hover:-translate-x-1 transition-transform" />
              <span className="hidden xs:inline">大会一覧へ</span>
              <span className="xs:hidden">大会へ</span>
            </button>

            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 text-slate-950 flex items-center justify-center shadow-md font-black shrink-0">
                <ShoppingBag className="w-4.5 h-4.5 text-white" />
              </div>
              <div>
                <h1 className="text-sm sm:text-lg font-black text-white tracking-tight flex items-center gap-1.5">
                  <span>おすすめギア</span>
                  <span className="text-amber-400 text-[11px] sm:text-xs font-black px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/40">
                    必携品カタログ
                  </span>
                </h1>
                <p className="text-[10px] text-slate-400 font-bold hidden sm:block">
                  アウトドアレースハブ（OUTDOOR RACE HUB）公式 厳選装備＆特価セール比較
                </p>
              </div>
            </div>
          </div>

          {/* 右側：更新鮮度バッジ ＆ テーマ切り替え */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="flex items-center gap-1.5 px-2 sm:px-3 py-1 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-[10px] sm:text-xs font-bold text-emerald-200 whitespace-nowrap">
              <Clock className="w-3 h-3 text-emerald-400 shrink-0" />
              <span>{updateMetaInfo.timeLabel}</span>
              <span className="hidden md:inline text-slate-400">・</span>
              <span className="hidden md:inline text-amber-300">{updateMetaInfo.verifiedCount}品実測済</span>
            </div>

            <button
              onClick={onToggleTheme}
              className="p-2 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 transition-colors shadow-2xs cursor-pointer"
              aria-label="テーマ切り替え"
              title={theme === 'light' ? 'ダークモードに切り替え' : 'ライトモードに切り替え'}
            >
              {theme === 'light' ? (
                <Moon className="w-4 h-4 text-slate-200" />
              ) : (
                <Sun className="w-4 h-4 text-amber-400" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* メインコンテンツ */}
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-3 sm:px-4 py-3 sm:py-4 space-y-3 sm:space-y-4">
        {/* 2. スリム統合コントロールパネル（巨大黒枠を廃止し、1画面目からすぐ商品が見える構成） */}
        <section className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm rounded-2xl border border-slate-200 dark:border-slate-800 p-2.5 sm:p-3.5 shadow-sm space-y-2.5">
          {/* 1行目：更新鮮度＆件数 ＋ 提携ショップへのコンパクト導線 */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-[11px] font-black">
                <Award className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>厳選 {filteredGears.length}品</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-[10px] sm:text-[11px] font-bold">
                <Clock className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{updateMetaInfo.timeLabel}（{updateMetaInfo.verifiedCount}品実測）</span>
              </span>
              {freshUpdatesCount > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyFreshUpdates((prev) => !prev)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] sm:text-[11px] font-black transition-all cursor-pointer ${
                    onlyFreshUpdates
                      ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs ring-2 ring-emerald-400/40'
                      : 'bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700 hover:bg-amber-100'
                  }`}
                  title="本日新着・値下げされた商品のみを表示"
                >
                  <span>🆕 本日新着・値下げ {freshUpdatesCount}件</span>
                </button>
              )}
            </div>

            {/* 提携プロショップ・ブランド 1行チップ */}
            <div className="flex items-center gap-1.5 shrink-0">
              <a
                href="https://inner-fact.co.jp/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[10px] sm:text-[11px] font-black transition-colors whitespace-nowrap"
                title="天然ラミー（麻）靴下・無縫製パンツ INNER FACT 公式サイトへ"
              >
                <Globe className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>INNER FACT 公式</span>
                <ExternalLink className="w-2.5 h-2.5 shrink-0" />
              </a>
              <a
                href="https://runplus.shopselect.net/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/50 dark:hover:bg-teal-900/60 border border-teal-300 dark:border-teal-700 text-teal-900 dark:text-teal-200 text-[10px] sm:text-[11px] font-black transition-colors whitespace-nowrap"
                title="広島・山岳ランニング専門店 RUNPLUS 公式通販へ"
              >
                <Store className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0" />
                <span>RUNPLUS 公式通販</span>
                <ExternalLink className="w-2.5 h-2.5 shrink-0" />
              </a>
            </div>
          </div>

          {/* 2行目：参戦競技タブ（横スクロール可能な1行スリムピル群） */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {sportTabsWithCount.map((tab) => {
              const isSelected = selectedSport === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setSelectedSport(isSelected ? 'all' : tab.id);
                    setSelectedGearType('all');
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-black transition-all cursor-pointer shrink-0 ${
                    isSelected
                      ? 'bg-teal-700 text-white border-teal-800 dark:bg-teal-600 dark:border-teal-500 shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-white' : 'text-teal-600 dark:text-teal-400'}`} />
                  <span className="whitespace-nowrap">{tab.label}</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}>
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 3行目：種別ドロップダウン ＋ キーワード検索 ＋ 40%OFF ＋ 並び替え */}
          <div className="pt-2 border-t border-slate-150 dark:border-slate-800 flex flex-wrap items-center gap-2">
            {/* 装備種別セレクト */}
            <select
              value={selectedGearType}
              onChange={(e) => setSelectedGearType(e.target.value)}
              aria-label="装備の種類で絞り込む"
              className="py-1.5 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-teal-500 cursor-pointer max-w-[180px]"
            >
              <option value="all">種別: すべて ({filteredGears.length})</option>
              {gearTypeOptions.map((opt) => (
                <option key={opt.type} value={opt.type}>
                  {opt.type} ({opt.count})
                </option>
              ))}
            </select>

            {/* キーワード検索 */}
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="キーワード検索（ザック, インナーファクト...）"
                className="w-full pl-8 pr-14 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-teal-500 transition-all"
              />
              {searchQuery && (
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleRakutenSearch(undefined, searchQuery)}
                    className="px-1.5 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white text-[10px] font-black inline-flex items-center gap-0.5 cursor-pointer"
                    title="このキーワードを楽天市場で探す"
                  >
                    <span>楽天</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs font-bold px-1 cursor-pointer"
                    aria-label="検索をクリア"
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>

            {/* 40%OFF以上超目玉特価チェック */}
            <label className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-black cursor-pointer transition-all select-none ${
              onlySuperDeals
                ? 'border-red-500 bg-red-600 text-white shadow-xs'
                : 'border-red-300 dark:border-red-900/60 bg-red-50/90 dark:bg-red-950/40 text-red-900 dark:text-red-200 hover:bg-red-100'
            }`}>
              <input
                type="checkbox"
                checked={onlySuperDeals}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setOnlySuperDeals(checked);
                  if (checked) {
                    setSortBy('discount_desc');
                  }
                }}
                className="rounded text-red-600 focus:ring-red-500 w-3.5 h-3.5 cursor-pointer"
              />
              <Flame className={`w-3.5 h-3.5 ${onlySuperDeals ? 'text-amber-300 fill-amber-300' : 'text-red-600 fill-red-600'}`} />
              <span className="whitespace-nowrap">40%OFF特価</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                onlySuperDeals ? 'bg-white/25 text-white' : 'bg-red-200 dark:bg-red-900/80 text-red-900 dark:text-red-200'
              }`}>
                {superDealsCount}
              </span>
            </label>

            {/* ソート順セレクタ */}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="並び替え"
              className="py-1.5 px-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-teal-500 cursor-pointer"
            >
              <option value="recommended">おすすめ（新着・値下げ優先）</option>
              <option value="discount_desc">割引率が高い順</option>
              <option value="price_asc">価格が安い順</option>
              <option value="price_desc">価格が高い順</option>
            </select>

            {/* リセットボタン */}
            {(selectedSport !== 'all' || selectedGearType !== 'all' || searchQuery || onlySuperDeals || onlyFreshUpdates) && (
              <button
                onClick={handleResetFilters}
                className="px-2 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs text-slate-600 dark:text-slate-400 font-bold transition-all flex items-center gap-1 cursor-pointer"
                title="すべての検索条件をリセット"
              >
                <RotateCcw className="w-3 h-3" />
                解除
              </button>
            )}
          </div>

          {/* スマホ専用：表示モード切り替え（統合パネル末尾のスリム1行） */}
          <div className="sm:hidden pt-2 border-t border-slate-150 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="font-bold text-slate-600 dark:text-slate-300">
              表示：
              <span className="text-teal-700 dark:text-teal-400 font-black">
                {mobileViewMode === 'rich' ? '詳細カード' : '2列コンパクト'}
              </span>
            </span>
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <button
                onClick={() => setMobileViewMode('rich')}
                className={`px-2 py-0.5 rounded-md text-[11px] font-black transition-all cursor-pointer ${
                  mobileViewMode === 'rich'
                    ? 'bg-amber-500 text-slate-950 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                詳細
              </button>
              <button
                onClick={() => setMobileViewMode('compact')}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-black transition-all cursor-pointer ${
                  mobileViewMode === 'compact'
                    ? 'bg-amber-500 text-slate-950 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <LayoutGrid className="w-3 h-3" />
                <span>2列</span>
              </button>
            </div>
          </div>
        </section>

        {/* 4. おすすめ商品カードグリッド一覧 */}
        {sortedGears.length === 0 ? (
          <div className="text-center py-12 sm:py-16 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-4">
            <ShoppingBag className="w-12 h-12 text-slate-400 mx-auto stroke-[1.5]" />
            <h3 className="text-base sm:text-lg font-black text-slate-800 dark:text-slate-200">
              カタログ内に該当するギアが見つかりませんでした
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              絞り込み条件を変更するか、下のボタンから楽天市場全品から探してみてください。
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
              <button
                onClick={handleResetFilters}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                <span>絞り込み条件をリセットする</span>
              </button>
              {searchQuery && (
                <button
                  onClick={() => handleRakutenSearch(undefined, searchQuery)}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 text-white text-xs font-black shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <Search className="w-4 h-4" />
                  <span>「{searchQuery}」を楽天市場で全件検索</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className={`grid gap-3 sm:gap-5 ${
            mobileViewMode === 'compact'
              ? 'grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
              : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
          }`}>
            {sortedGears.map((item) => {
              // 楽天市場での別型番・類似品検索用URL（アフィリエイト付き）
              const rakutenAlternativeSearchUrl = buildRakutenSearchAffiliateUrl(
                `${item.brand ? item.brand + ' ' : ''}${item.title}`
              );

              // 提携ショップ品（RUNPLUSなど）かどうかの判定
              const isPartnerItem = item.id.startsWith('gear-runplus-');
              const isInnerFact = item.id.startsWith('gear-innerfact-');

              return (
                <div
                  key={item.id}
                  className={`group flex flex-col rounded-2xl transition-all duration-200 overflow-hidden relative ${
                    item.isBestDeal
                      ? 'bg-gradient-to-b from-amber-500/10 via-white to-white dark:from-amber-500/15 dark:via-slate-900 dark:to-slate-900 border-2 border-amber-400 dark:border-amber-400 shadow-md hover:shadow-2xl ring-2 ring-amber-400/30'
                      : isPartnerItem || isInnerFact
                      ? 'bg-white dark:bg-slate-900 border-2 border-teal-500/50 dark:border-teal-500/60 hover:border-teal-400 shadow-sm hover:shadow-xl'
                      : 'bg-white dark:bg-slate-900 border border-slate-250 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-400 shadow-xs hover:shadow-xl'
                  }`}
                >
                  {/* 最安No.1特価品専用ハイライトトップバー */}
                  {item.isBestDeal ? (
                    <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-red-500 text-slate-950 font-black text-[10px] sm:text-[11px] py-1 px-2.5 sm:px-3 flex items-center justify-between shadow-xs">
                      <span className="flex items-center gap-1 truncate">
                        <span>👑</span>
                        <span>カテゴリ最大値引き！No.1 目玉特価</span>
                      </span>
                      <span className="text-[9px] sm:text-[10px] bg-slate-950 text-amber-300 px-1.5 py-0.2 rounded font-black shrink-0">
                        BEST DEAL
                      </span>
                    </div>
                  ) : (isPartnerItem || isInnerFact) ? (
                    <div className="bg-gradient-to-r from-teal-600 via-emerald-600 to-teal-700 text-white font-black text-[10px] sm:text-[11px] py-1 px-2.5 sm:px-3 flex items-center justify-between shadow-xs">
                      <span className="flex items-center gap-1 truncate">
                        <span>⭐</span>
                        <span>{isInnerFact ? 'おすすめブランド：INNER FACT' : 'おすすめショップ：RUNPLUS（広島）'}</span>
                      </span>
                      <span className="text-[9px] bg-slate-950 text-teal-300 px-1.5 py-0.2 rounded font-black shrink-0">
                        OFFICIAL
                      </span>
                    </div>
                  ) : null}

                  {/* カード上部：画像 ＆ 各種セールバッジ */}
                  <div className="relative w-full aspect-square bg-white dark:bg-slate-950 p-3 sm:p-4 flex items-center justify-center border-b border-slate-150 dark:border-slate-800 overflow-hidden">
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      onError={(e) => handleImageError(e, item.gearType)}
                      className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />

                    {/* 左上バッジ：割引率または定番のみ（商品画像を隠さない） */}
                    <div className="absolute top-2 left-2">
                      {item.isBestDeal ? (
                        <span className="bg-gradient-to-r from-red-600 via-rose-600 to-amber-600 text-white font-black text-[11px] sm:text-xs px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-md shadow-lg border border-amber-300 leading-tight flex items-center gap-1">
                          <Flame className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-amber-300 text-amber-300 shrink-0" />
                          <span>{item.discountRate}% OFF 最安</span>
                        </span>
                      ) : item.discountRate > 0 ? (
                        <span className="bg-red-600 text-white font-black text-[11px] sm:text-xs px-2 py-0.5 rounded-md shadow-md border border-white/80 leading-tight">
                          {item.discountRate}% OFF
                        </span>
                      ) : (
                        <span className="bg-slate-900/90 text-teal-300 font-extrabold text-[9px] sm:text-[10px] px-1.5 sm:px-2 py-0.5 rounded shadow border border-teal-500/30 leading-tight backdrop-blur-xs">
                          {item.badge || '必携定番'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* カード中部：商品詳細情報（スマホで超目立つレイアウトに刷新！） */}
                  <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between space-y-2.5 sm:space-y-3">
                    <div className="space-y-2">
                      {/* ステータスバッジ群（新着・実質値下げ・ポイント・種別） */}
                      {(item.isNew || item.isPriceDropped || item.pointRate > 1 || item.gearType) && (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="bg-slate-800 text-white dark:bg-slate-700 font-bold text-[9px] sm:text-[10px] px-1.5 py-0.5 rounded">
                            {item.gearType}
                          </span>
                          {item.isNew && (
                            <span className="bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black text-[9px] sm:text-[10px] px-1.5 py-0.5 rounded leading-tight">
                              🆕 新着
                            </span>
                          )}
                          {item.isPriceDropped && (
                            <span className="bg-rose-600 text-white font-black text-[9px] sm:text-[10px] px-1.5 py-0.5 rounded leading-tight">
                              📉 本日値下げ
                            </span>
                          )}
                          {item.pointRate > 1 && (
                            <span className="bg-amber-400 text-slate-950 font-black text-[9px] sm:text-[10px] px-1.5 py-0.5 rounded inline-flex items-center gap-0.5 leading-tight">
                              <Flame className="w-2.5 h-2.5 fill-red-600 text-red-600" />
                              <span>P{item.pointRate}倍</span>
                            </span>
                          )}
                        </div>
                      )}
                      {/* ブランド ＆ 対象スポーツピル */}
                      <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 font-bold">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-black truncate max-w-[150px]">
                          {item.brand || '厳選ギア'}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {item.sports?.slice(0, 2).map((sp) => (
                            <span key={sp} className="text-[9px] sm:text-[10px] text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/50 px-1.5 py-0.2 rounded border border-teal-200 dark:border-teal-800">
                              {sp === 'trail' ? 'トレイル' : sp === 'cycling' ? 'サイクル' : sp === 'marathon' ? 'マラソン' : 'アドベンチャー'}
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* 商品タイトル */}
                      <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 group-hover:text-amber-500 transition-colors">
                        {item.title}
                      </h4>

                      {/* ★【商品紹介の大幅強化】プロの選定理由・おすすめ解説★ */}
                      <div className="bg-gradient-to-br from-amber-50/90 via-orange-50/50 to-slate-50 dark:from-amber-950/30 dark:via-slate-800/80 dark:to-slate-850 rounded-xl p-2.5 sm:p-3 border-2 border-amber-400/50 dark:border-amber-500/40 shadow-xs">
                        <div className="flex items-center gap-1 text-[10px] sm:text-[11px] font-black text-amber-800 dark:text-amber-300 mb-1">
                          <Zap className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 fill-amber-500" />
                          <span>プロ厳選！大会必携おすすめポイント</span>
                        </div>
                        <p className={`text-slate-800 dark:text-slate-200 font-bold leading-relaxed ${
                          mobileViewMode === 'compact' ? 'line-clamp-2 text-[10px]' : 'line-clamp-4 text-xs'
                        }`}>
                          {item.standardTitle}
                        </p>
                      </div>
                    </div>

                    {/* 価格 ＆ お得額（スマホでも一目でわかる大文字表示） */}
                    <div className="pt-2 border-t border-slate-150 dark:border-slate-800 space-y-1">
                      <div className="flex items-baseline justify-between gap-1">
                        <div>
                          <div className="text-[9px] sm:text-[10px] text-slate-400 font-bold flex items-center gap-1.5 flex-wrap">
                            <span>{item.originalPrice > item.price ? 'セール特価（税込）' : '実売価格（税込）'}</span>
                            {item.priceVerifiedAt && (
                              <span className="text-slate-500 dark:text-slate-400 font-mono">
                                ({new Date(item.priceVerifiedAt).getMonth() + 1}/{new Date(item.priceVerifiedAt).getDate()}確認)
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <div className="text-lg sm:text-2xl font-black font-mono text-amber-600 dark:text-amber-400 tracking-tight">
                              {formatPrice(item.price)}
                            </div>
                            {item.prevPrice && item.prevPrice > item.price && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black">
                                前回比 ¥{(item.prevPrice - item.price).toLocaleString()}値下げ
                              </span>
                            )}
                          </div>
                        </div>

                        {item.originalPrice > item.price && (
                          <div className="text-right">
                            <div className="text-[9px] sm:text-[10px] text-slate-400 line-through font-mono">
                              定価 {formatPrice(item.originalPrice)}
                            </div>
                            <div className="text-[11px] sm:text-xs font-black text-red-600 dark:text-red-400 font-mono flex items-center justify-end gap-0.5">
                              <TrendingDown className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                              <span>¥{item.savedAmount.toLocaleString()}引</span>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* アクションボタン群 */}
                      <div className="pt-2 flex flex-col gap-1.5">
                        {/* パターン1: RUNPLUS（提携BASEストア）商品の場合 */}
                        {isPartnerItem ? (
                          <>
                            <a
                              href={item.affiliateUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-gradient-to-r from-teal-500 via-emerald-500 to-teal-600 hover:from-teal-600 hover:to-emerald-600 text-slate-950 font-black text-xs sm:text-sm shadow-md hover:shadow-lg transition-all cursor-pointer text-center"
                            >
                              <Store className="w-3.5 h-3.5 shrink-0" />
                              <span>RUNPLUS 公式通販で購入</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                            <a
                              href="https://runplus.shopselect.net/"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-300 font-bold text-[10px] sm:text-[11px] transition-colors border border-slate-250 dark:border-slate-700 text-center"
                            >
                              <span>RUNPLUS 取扱一覧を見る</span>
                              <ExternalLink className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                            </a>
                          </>
                        ) : isInnerFact ? (
                          /* パターン2: INNER FACT（楽天＆公式併記）商品の場合 */
                          <>
                            <a
                              href={item.affiliateUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-black text-xs sm:text-sm shadow-md hover:shadow-lg transition-all cursor-pointer text-center"
                            >
                              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                              <span>楽天市場の公式販売ページを開く</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                            <a
                              href="https://inner-fact.co.jp/"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-200 font-black text-[10px] sm:text-[11px] transition-colors border border-amber-300 dark:border-amber-700 text-center"
                            >
                              <Globe className="w-3 h-3 text-amber-600 shrink-0" />
                              <span>INNER FACT 公式サイトで全商品を見る</span>
                              <ExternalLink className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                            </a>
                          </>
                        ) : (
                          /* パターン3: 通常商品 */
                          <>
                            <a
                              href={item.affiliateUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-black text-xs sm:text-sm shadow-md hover:shadow-lg transition-all cursor-pointer text-center"
                            >
                              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                              <span>楽天市場の公式販売ページを開く</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                            <a
                              href={rakutenAlternativeSearchUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-300 font-bold text-[10px] sm:text-[11px] transition-colors border border-slate-250 dark:border-slate-700 text-center"
                              title="楽天市場で他のサイズ・別メーカーの商品を検索"
                            >
                              <Search className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>他サイズ・別メーカーを楽天で検索</span>
                              <ExternalLink className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ======================================================== */}
        {/* 5. ページ下部：楽天市場全品サーチ案内バナー（フォーム＆人気タグ統合） */}
        {/* ======================================================== */}
        <section className="bg-gradient-to-r from-slate-900 via-red-950 to-slate-900 rounded-2xl border border-red-500/40 p-4 sm:p-6 text-white space-y-3 shadow-lg">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="bg-gradient-to-r from-red-600 to-rose-600 text-white font-black text-xs px-2 py-0.5 rounded-md shadow-xs tracking-wider">
                楽天市場
              </span>
              <h3 className="text-sm sm:text-lg font-black">
                お探しのギア・補給食・別サイズを楽天市場で一括検索
              </h3>
            </div>
            <span className="text-[11px] text-amber-300 font-bold">
              楽天ポイント付与＆セール価格対応
            </span>
          </div>

          <form onSubmit={handleRakutenSearch} className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={rakutenKeyword}
                onChange={(e) => setRakutenKeyword(e.target.value)}
                placeholder="楽天市場で探す（例: インナーファクト, ノースフェイス ザック, モルテン...）"
                className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-900/90 border border-slate-700 text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-red-500 transition-all"
              />
              {rakutenKeyword && (
                <button
                  type="button"
                  onClick={() => setRakutenKeyword('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs font-bold p-1 cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-red-600 via-rose-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white text-xs sm:text-sm font-black shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
            >
              <Search className="w-4 h-4" />
              <span>楽天市場で最安値を検索</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[11px] font-bold text-slate-400 mr-1">🔥 人気検索：</span>
            {POPULAR_SEARCH_TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => handleRakutenSearch(undefined, tag)}
                className="text-[11px] font-bold px-2 py-1 rounded-lg bg-slate-800/90 hover:bg-red-950/80 hover:text-amber-300 text-slate-200 border border-slate-700 hover:border-red-500 transition-all cursor-pointer inline-flex items-center gap-1"
              >
                <span>{tag}</span>
                <ExternalLink className="w-2.5 h-2.5 text-slate-400" />
              </button>
            ))}
          </div>
        </section>

        {/* 6. ページ下部：大会スケジュール一覧へのCTAリンク */}
        <section className="bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 rounded-2xl border border-teal-500/40 p-5 sm:p-8 text-center text-white space-y-4 shadow-lg">
          <div className="w-12 h-12 rounded-2xl bg-teal-600 text-white flex items-center justify-center mx-auto shadow-md">
            <Mountain className="w-6 h-6 stroke-[2.2]" />
          </div>
          <div className="max-w-xl mx-auto space-y-2">
            <h3 className="text-base sm:text-2xl font-black">
              装備が揃ったら、次のレースへ挑戦しよう！
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 font-medium">
              全国＆中四国の厳選トレイルラン、ロングライド、アドベンチャーレース、ウルトラマラソンのエントリー状況を網羅しています。
            </p>
          </div>
          <button
            onClick={onBackToEvents}
            className="inline-flex items-center gap-2 px-5 sm:px-6 py-2.5 sm:py-3 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-black text-xs sm:text-sm shadow-xl hover:shadow-2xl hover:scale-105 transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>大会スケジュール一覧を見る（アウトドアレースハブ / OUTDOOR RACE HUB）</span>
          </button>
        </section>
      </main>

      {/* フッター */}
      <footer className="mt-8 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-6 text-center text-xs text-slate-500 dark:text-slate-400 font-medium">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Mountain className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span className="font-black text-slate-900 dark:text-slate-100">アウトドアレースハブ（OUTDOOR RACE HUB）</span>
            <span>— 必携品・おすすめギア攻略カタログ</span>
          </div>
          <p className="text-[11px]">
            ※価格・ポイント倍率は楽天市場および提携公式ストアの最新情報に基づきます。
          </p>
        </div>
      </footer>
    </div>
  );
};

