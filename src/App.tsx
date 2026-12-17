import React, { useState, useEffect, useMemo, Suspense } from 'react';
import eventsData from './data/events.json';
import dealsData from './data/deals.json';
import gearsData from './data/gears.json';
import metaData from './data/meta.json';
import { RaceEvent, DealItem, GearItem, FilterState, ViewMode } from './types';
import { INITIAL_FILTERS } from './utils/presets';
import { isEventClosingSoon } from './utils/helpers';
import { getDailySeasonalBackground } from './utils/seasonalBg';
import { getRakutenPointEventToday } from './utils/rakutenPointEvent';
import { PREF_SVG_PATHS, NATIONAL_VIEWBOX } from './data/japanPrefPaths';
import { DealsTicker } from './components/DealsTicker';
import { ToretoreBanner } from './components/ToretoreBanner';
import { FilterSection } from './components/FilterSection';
import { EventTableView } from './components/EventTableView';
import { EventCardView } from './components/EventCardView';
import { MobileEventCardList } from './components/MobileEventCardList';
import { EventDetailModal } from './components/EventDetailModal';
import { UpdateTicker, UPDATE_NEWS_DATA } from './components/UpdateTicker';
import { Footer } from './components/Footer';
import { ScrollToTopButton } from './components/ScrollToTopButton';
import { MyRaceCountdownBanner } from './components/MyRaceCountdownBanner';
import { DailyIntroSplash } from './components/DailyIntroSplash';
import { trackEvent, trackPageView } from './utils/analytics';
import { ShoppingBag, ChevronRight, HelpCircle, X, Map as MapIcon, Play, Sparkles, Flame, TrainFront } from 'lucide-react';

const GearCatalogPage = React.lazy(() =>
  import('./components/GearCatalogPage').then((m) => ({ default: m.GearCatalogPage }))
);
const RaceMapPage = React.lazy(() =>
  import('./components/RaceMapPage').then((m) => ({ default: m.RaceMapPage }))
);
const TravelRoutePage = React.lazy(() =>
  import('./components/TravelRoutePage').then((m) => ({ default: m.TravelRoutePage }))
);
const HowToUseModal = React.lazy(() =>
  import('./components/HowToUseModal').then((m) => ({ default: m.HowToUseModal }))
);
const TeamAboutModal = React.lazy(() =>
  import('./components/TeamAboutModal').then((m) => ({ default: m.TeamAboutModal }))
);

const RouteLoadingFallback: React.FC = () => (
  <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-[#0b0f19] text-slate-600 dark:text-slate-300">
    <div className="flex flex-col items-center gap-2.5">
      <div className="w-7 h-7 rounded-full border-2 border-teal-500/30 border-t-teal-500 animate-spin" />
      <span className="text-xs font-bold tracking-wider">読み込み中...</span>
    </div>
  </div>
);

export const App: React.FC = () => {
  // 現在日付を基準に、開催日や申込締切日が過ぎている大会は自動的に「closed（終了）」へリアルタイム補正
  const events = useMemo(() => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const todayStr = `${yyyy}-${mm}-${dd}`;

    // 21日後の日付文字列（締切間近の自動判定用）
    const soonDate = new Date(now.getTime() + 21 * 24 * 60 * 60 * 1000);
    const soonStr = `${soonDate.getFullYear()}-${String(soonDate.getMonth() + 1).padStart(2, '0')}-${String(soonDate.getDate()).padStart(2, '0')}`;

    return (eventsData as RaceEvent[]).map((ev) => {
      const baseDate = ev.date.split(/[~～]/)[0].trim();
      const endDate = (ev as RaceEvent & { end_date?: string }).end_date || baseDate;
      if (endDate < todayStr) {
        return { ...ev, entry_status: 'closed' as const };
      }
      if (ev.entry_deadline && ev.entry_deadline < todayStr) {
        return { ...ev, entry_status: 'closed' as const };
      }
      if (ev.entry_start_date && ev.entry_start_date > todayStr) {
        return { ...ev, entry_status: 'upcoming' as const };
      }
      if (
        ev.entry_deadline &&
        ev.entry_deadline >= todayStr &&
        ev.entry_deadline <= soonStr &&
        (ev.entry_status === 'open' || ev.entry_status === 'upcoming')
      ) {
        return { ...ev, entry_status: 'closing_soon' as const };
      }
      if (
        ev.entry_status === 'upcoming' &&
        ev.entry_start_date &&
        ev.entry_start_date <= todayStr
      ) {
        return { ...ev, entry_status: 'open' as const };
      }
      return ev;
    });
  }, []);

  // 厳選特価・おすすめギア商品（常時最上段カルーセルに表示）
  const deals = useMemo(() => {
    const list = dealsData as DealItem[];
    const discounted = list.filter((d) => (d.discount_rate || 0) >= 15);
    return discounted.length > 0 ? discounted : list;
  }, []);

  // 専門ギアマスター（定番おすすめ＆特価セール情報）
  const gears = useMemo(() => gearsData as GearItem[], []);

  // 本日（JST）の楽天ポイント高還元デー・大型セール判定 ＆ 実測最大割引率
  const rakutenPointEvent = useMemo(() => getRakutenPointEventToday(), []);
  const { maxDiscountRate, gearDealsCount } = useMemo(() => {
    const list = dealsData as DealItem[];
    let maxD = 25;
    for (const d of list) {
      if (typeof d.discount_rate === 'number' && d.discount_rate > maxD) {
        maxD = d.discount_rate;
      }
    }
    return { maxDiscountRate: maxD, gearDealsCount: list.length };
  }, []);

  // 画面ルーティング管理 ('events': 大会一覧, 'gears': おすすめ商品専用ページ, 'map': 全国レースマップ, 'travel': 交通情報)
  const [currentRoute, setCurrentRoute] = useState<'events' | 'gears' | 'map' | 'travel'>(() => {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.toLowerCase();
      if (hash.includes('gear')) return 'gears';
      if (hash.includes('map')) return 'map';
      if (hash.includes('travel')) return 'travel';
    }
    return 'events';
  });

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.toLowerCase();
      if (hash.includes('gear')) {
        setCurrentRoute('gears');
      } else if (hash.includes('map')) {
        setCurrentRoute('map');
      } else if (hash.includes('travel')) {
        setCurrentRoute('travel');
      } else {
        setCurrentRoute('events');
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // ページ切り替え（大会一覧 / 商品一覧 / 全国マップ / 交通情報）をGA4で計測
  useEffect(() => {
    trackPageView(currentRoute);
  }, [currentRoute]);

  const navigateTo = (route: 'events' | 'gears' | 'map' | 'travel') => {
    setCurrentRoute(route);
    if (route === 'gears') {
      window.location.hash = '#/gears';
    } else if (route === 'map') {
      window.location.hash = '#/map';
      trackEvent('map_open', { source: 'navigation' });
    } else if (route === 'travel') {
      window.location.hash = '#/travel';
    } else {
      window.location.hash = '#/';
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // 全国マップページから選択した地方・都道府県をP1フィルターへ引き継いで遷移
  const handleApplyAreaFromMap = (region?: string, prefecture?: string) => {
    setFilters((prev) => ({
      ...prev,
      region: region || 'all',
      regionMode: region ? 'include' : undefined,
      prefecture: prefecture || 'all',
    }));
    navigateTo('events');
  };

  // 使い方ガイドモーダル（?guide=1 クエリによる直リンク対応）＆ 初回限定1行バー表示管理
  const [isGuideOpen, setIsGuideOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('guide') === '1';
    }
    return false;
  });

  const [isGuideBannerDismissed, setIsGuideBannerDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('race_hub_guide_dismissed') === '1';
    } catch {
      return false;
    }
  });

  const handleDismissGuideBanner = () => {
    setIsGuideBannerDismissed(true);
    try {
      localStorage.setItem('race_hub_guide_dismissed', '1');
    } catch {}
  };

  const handleOpenGuide = (source: 'header' | 'banner' | 'footer') => {
    setIsGuideOpen(true);
    handleDismissGuideBanner();
    trackEvent('guide_open', { source });
  };

  const handleCloseGuide = () => {
    setIsGuideOpen(false);
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('guide')) {
        url.searchParams.delete('guide');
        window.history.replaceState({}, '', url.toString());
      }
    } catch {}
  };

  // 大会詳細モーダルの選択状態（?event=<id> クエリによるディープリンク対応）
  const [selectedEvent, setSelectedEvent] = useState<RaceEvent | null>(() => {
    if (typeof window !== 'undefined') {
      const id = new URLSearchParams(window.location.search).get('event');
      if (id) return (eventsData as RaceEvent[]).find((e) => e.id === id) || null;
    }
    return null;
  });

  const handleOpenEventById = (eventId: string) => {
    const found = events.find((e) => e.id === eventId);
    if (found) {
      setCurrentRoute('events');
      setSelectedEvent(found);
    }
  };

  // 大会詳細モーダルが開かれた際にGA4イベントを送信
  useEffect(() => {
    if (selectedEvent) {
      trackEvent('event_detail_view', {
        event_id: selectedEvent.id,
        event_title: selectedEvent.title,
        event_category: selectedEvent.category,
        event_prefecture: selectedEvent.prefecture,
      });
    }
  }, [selectedEvent]);

  // テーマ管理（デフォルト: 'light'）
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('race_hub_theme');
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('race_hub_theme', theme);
    } catch {}
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  // 画面幅に基づく自動レスポンシブ管理（手動PC/スマホ切替は廃止）
  const [isNarrowScreen, setIsNarrowScreen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const onResize = () => setIsNarrowScreen(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    try {
      localStorage.removeItem('race_hub_display_mode');
    } catch {}
    const vp = document.querySelector('meta[name="viewport"]');
    if (vp) {
      vp.setAttribute('content', 'width=device-width, initial-scale=1.0');
    }
  }, []);

  const isPcView = !isNarrowScreen;
  const [isTeamModalOpen, setIsTeamModalOpen] = useState(false);

  // フィルター状態（前回の表示条件を localStorage から復元し、変更時に自動保存）
  const [filters, setFilters] = useState<FilterState>(() => {
    try {
      const saved = localStorage.getItem('race_hub_filters');
      if (!saved) return INITIAL_FILTERS;
      const parsed = JSON.parse(saved);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return INITIAL_FILTERS;
      }
      return {
        ...INITIAL_FILTERS,
        ...parsed,
        selectedCategories: Array.isArray(parsed.selectedCategories)
          ? parsed.selectedCategories
          : INITIAL_FILTERS.selectedCategories,
        excludedCategories: Array.isArray(parsed.excludedCategories)
          ? parsed.excludedCategories
          : INITIAL_FILTERS.excludedCategories,
        selectedElements: Array.isArray(parsed.selectedElements)
          ? parsed.selectedElements
          : INITIAL_FILTERS.selectedElements,
        minDistance:
          typeof parsed.minDistance === 'number' && !Number.isNaN(parsed.minDistance)
            ? parsed.minDistance
            : INITIAL_FILTERS.minDistance,
        maxDistance:
          typeof parsed.maxDistance === 'number' && !Number.isNaN(parsed.maxDistance)
            ? parsed.maxDistance
            : INITIAL_FILTERS.maxDistance,
      };
    } catch {
      return INITIAL_FILTERS;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('race_hub_filters', JSON.stringify(filters));
    } catch {}
  }, [filters]);

  // 検索クエリをデバウンスして GA4 に送信（どの大会・キーワードが探されているか可視化）
  useEffect(() => {
    const q = (filters.searchKeyword || '').trim();
    if (q.length < 2) return;
    const timer = setTimeout(() => {
      trackEvent('filter_search', {
        search_term: q.slice(0, 60),
        region: filters.region,
        categories: (filters.selectedCategories || []).join(','),
      });
    }, 1200);
    return () => clearTimeout(timer);
  }, [filters.searchKeyword, filters.region, filters.selectedCategories]);

  // マイ参戦予定（お気に入り）IDリスト
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('race_hub_favorites');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const handleToggleFavorite = (id: string) => {
    setFavoriteIds((prev) => {
      const isRemoving = prev.includes(id);
      const next = isRemoving ? prev.filter((item) => item !== id) : [...prev, id];
      trackEvent('favorite_toggle', {
        event_id: id,
        action: isRemoving ? 'remove' : 'add',
      });
      try {
        localStorage.setItem('race_hub_favorites', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // 表示モード（テーブル vs カード）
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      const saved = localStorage.getItem('race_hub_view_mode');
      return saved === 'card' ? 'card' : 'table';
    } catch {
      return 'table';
    }
  });

  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('race_hub_view_mode', mode);
    } catch {}
  };

  // 大型スポーツ種目ナビバーからの選択ハンドラ（親チェックボックスと同期）
  const handleSelectSportNav = (
    category: string,
    featureTag = 'all',
    onlyFavorites = false
  ) => {
    const allGenres = ['trail', 'cycling', 'marathon', 'adventure'];
    let selectedCategories = allGenres;
    if (category === 'all' && featureTag === 'rogaining') {
      selectedCategories = ['adventure'];
    } else if (category !== 'all') {
      selectedCategories = [category];
    }
    setFilters((prev) => ({
      ...prev,
      category,
      selectedCategories,
      featureTag,
      onlyFavorites,
    }));
  };

  // アドベンチャーゲーム絞り込みショートカット（3ステートトグル：抽出 ➔ 除外 ➔ 解除）
  const handleFilterAdventure = () => {
    const isAdventureIncluded =
      filters.featureTag === 'toretore' && filters.featureMode !== 'exclude';
    const isAdventureExcluded =
      filters.featureTag === 'toretore' && filters.featureMode === 'exclude';

    if (!isAdventureIncluded && !isAdventureExcluded) {
      // 1. 抽出（これのみ表示・海外レースは除外）
      setFilters({
        ...INITIAL_FILTERS,
        category: 'adventure',
        featureTag: 'toretore',
        featureMode: 'include',
        selectedCategories: ['adventure'],
        region: '海外',
        regionMode: 'exclude',
      });
    } else if (isAdventureIncluded) {
      // 2. 除外（これ以外を表示）
      setFilters({
        ...INITIAL_FILTERS,
        category: 'all',
        featureTag: 'toretore',
        featureMode: 'exclude',
        excludedCategories: ['adventure'],
      });
    } else {
      // 3. 元通り（解除）
      setFilters(INITIAL_FILTERS);
    }
  };

  // ピックアップカード2・3・4からの絞り込みショートカット（3ステートトグル：抽出 ➔ 除外 ➔ 解除）
  const handleFilterFeature = (category: string, featureTag: string, region = 'all') => {
    // ARWS & ARWC（世界アドベンチャーレース）カードの場合
    if (featureTag === 'arws') {
      const isIncluded = filters.featureTag === 'arws' && filters.featureMode !== 'exclude';
      const isExcluded = filters.featureTag === 'arws' && filters.featureMode === 'exclude';

      if (!isIncluded && !isExcluded) {
        // 1. 抽出（これのみ）
        setFilters({
          ...INITIAL_FILTERS,
          category: 'adventure',
          selectedCategories: ['adventure'],
          featureTag: 'arws',
          featureMode: 'include',
          maxDistance: 1000,
          entryStatus: 'all',
        });
      } else if (isIncluded) {
        // 2. 除外（これ以外：ARWSを完全除外して国内一般レースのみ表示！）
        setFilters({
          ...INITIAL_FILTERS,
          category: 'all',
          featureTag: 'arws',
          featureMode: 'exclude',
        });
      } else {
        // 3. 元通り（解除）
        setFilters(INITIAL_FILTERS);
      }
      return;
    }

    // 100マイルカードの場合
    if (featureTag === '100mile') {
      const isIncluded = filters.featureTag === '100mile' && filters.featureMode !== 'exclude';
      const isExcluded = filters.featureTag === '100mile' && filters.featureMode === 'exclude';

      if (!isIncluded && !isExcluded) {
        // 1. 抽出（100マイルのみ）
        setFilters({
          ...INITIAL_FILTERS,
          category: 'all',
          featureTag: '100mile',
          featureMode: 'include',
        });
      } else if (isIncluded) {
        // 2. 除外（100マイルを除外：ミドル・ショートのみ表示！）
        setFilters({
          ...INITIAL_FILTERS,
          category: 'all',
          featureTag: '100mile',
          featureMode: 'exclude',
        });
      } else {
        // 3. 元通り（解除）
        setFilters(INITIAL_FILTERS);
      }
      return;
    }

    // 地域（中国・四国）カードの場合
    if (region !== 'all') {
      const isRegionIncluded = filters.region === region && filters.regionMode !== 'exclude';
      const isRegionExcluded = filters.region === region && filters.regionMode === 'exclude';

      if (!isRegionIncluded && !isRegionExcluded) {
        // 1. 抽出（該当地域のみ）
        setFilters({
          ...INITIAL_FILTERS,
          category: 'all',
          featureTag: 'all',
          region: region,
          regionMode: 'include',
        });
      } else if (isRegionIncluded) {
        // 2. 除外（該当地域以外）
        setFilters({
          ...INITIAL_FILTERS,
          category: 'all',
          featureTag: 'all',
          region: region,
          regionMode: 'exclude',
        });
      } else {
        // 3. 元通り（解除）
        setFilters(INITIAL_FILTERS);
      }
      return;
    }

    // その他の汎用処理
    if (filters.category === category && filters.featureTag === featureTag) {
      setFilters(INITIAL_FILTERS);
    } else {
      setFilters({
        ...INITIAL_FILTERS,
        category,
        featureTag,
        selectedCategories: category === 'all' ? undefined : [category],
      });
    }
  };

  // フィルター手動変更
  const handleFilterChange = (newFilters: FilterState) => {
    setFilters(newFilters);
  };

  // フィルターリセット（「受付中のみ」も含めてすべての絞り込み条件を完全クリア）
  const handleResetFilters = () => {
    setFilters({
      ...INITIAL_FILTERS,
      entryStatus: 'all',
    });
  };

  // 統計値
  const totalEvents = events.length;
  const openCount = useMemo(
    () => events.filter((e) => e.entry_status === 'open' || e.entry_status === 'closing_soon').length,
    [events]
  );
  const dealsCount = deals.length;

  // フィルタリング＆ソート
  const filteredEvents = useMemo(() => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    return events
      .filter((event) => {
        const isFavorite = favoriteIds.includes(event.id);
        const endDateStr = event.date.includes('~') ? event.date.split('~')[1].trim() : event.date;
        const isFutureOrActive = event.date >= todayStr || endDateStr >= todayStr;

        // マイ参戦予定（お気に入り）のみ表示モードの場合
        // 自分が申し込んだ・保存した大会は、受付が終了（closed）していても開催日まで100%確実に全件表示！
        if (filters.onlyFavorites) {
          if (!isFavorite) return false;
          return true;
        }

        // 締切まじかのみ表示モード
        if (filters.onlyClosingSoon && !isEventClosingSoon(event, todayStr)) {
          return false;
        }

        // 自分が保存（マイ参戦予定）している大会で、開催日前のものは、
        // 「受付中のみ表示」フィルターで隠れてしまわないように特別にデフォルト常時表示（保存アイテム保護）
        const isProtectedFavorite = isFavorite && isFutureOrActive;

        // 競技ジャンル（親・種目）の除外判定（NOT検索対応）
        const eventGenre = (event.elements?.includes('ロゲイニング') || event.id.includes('rogaining'))
          ? 'adventure'
          : event.category;

        if (filters.excludedCategories && filters.excludedCategories.includes(eventGenre)) {
          return false;
        }

        // 競技ジャンル（親・種目）のチェックボックス判定（複数選択＆除外OFF対応）
        if (filters.selectedCategories !== undefined) {
          if (!filters.selectedCategories.includes(eventGenre)) {
            return false;
          }
        } else if (filters.category !== 'all' && event.category !== filters.category) {
          return false;
        }

        // エリア絞り込み（抽出 / 除外対応）
        if (filters.region !== 'all') {
          if (filters.regionMode === 'exclude') {
            if (event.region === filters.region) return false;
          } else {
            if (event.region !== filters.region) return false;
          }
        }

        // 都道府県絞り込み
        if (filters.prefecture !== 'all' && event.prefecture !== filters.prefecture) {
          return false;
        }

        const hasKeyword = filters.searchKeyword.trim().length > 0;

        // エントリー受付状況絞り込み（※保存済みアイテム、またはユーザーが特定大会を検索している時は隠さず表示）
        if (!isProtectedFavorite && !hasKeyword) {
          if (filters.entryStatus === 'open_or_closing') {
            if (event.entry_status !== 'open' && event.entry_status !== 'closing_soon') {
              return false;
            }
          } else if (filters.entryStatus !== 'all' && event.entry_status !== filters.entryStatus) {
            return false;
          }
        }

        // 開催時期・月別フィルター
        const monthFilter = filters.monthFilter || 'all';
        if (monthFilter !== 'all') {
          if (monthFilter === 'spring') {
            if (![3, 4, 5].includes(event.month)) return false;
          } else if (monthFilter === 'summer') {
            if (![6, 7, 8].includes(event.month)) return false;
          } else if (monthFilter === 'autumn') {
            if (![9, 10, 11].includes(event.month)) return false;
          } else if (monthFilter === 'winter') {
            if (![12, 1, 2].includes(event.month)) return false;
          } else {
            const targetMonth = Number(monthFilter);
            if (!isNaN(targetMonth) && event.month !== targetMonth) {
              return false;
            }
          }
        }

        // 競技エレメント・特徴チェックボックス（複数選択＆AND絞り込み対応）
        if (filters.selectedElements && filters.selectedElements.length > 0) {
          for (const el of filters.selectedElements) {
            if (el === '100mile') {
              if (!event.elements?.includes('100マイル') && event.distance_km < 155) return false;
            } else if (el === '100km') {
              if (!event.elements?.includes('100km+') && (event.distance_km < 95 || event.distance_km >= 155)) return false;
            } else if (el === 'map') {
              if (!event.elements?.includes('読図')) return false;
            } else if (el === 'mtb') {
              if (!event.elements?.includes('MTB')) return false;
            } else if (el === 'paddle') {
              if (!event.elements?.includes('パドル')) return false;
            } else if (el === 'night') {
              if (!event.elements?.includes('夜間')) return false;
            } else if (el === 'toretore') {
              if (!event.id.startsWith('toretore-') && !event.id.includes('rogaining') && event.category !== 'adventure') return false;
            }
          }
        } else {
          // 単一タグ（クイック抽出・除外）の判定（3ステート対応）
          const featureTag = filters.featureTag || 'all';
          if (featureTag !== 'all') {
            const isExclude = filters.featureMode === 'exclude';
            let match = false;

            if (featureTag === '100mile') {
              match = Boolean(event.elements?.includes('100マイル') || event.distance_km >= 155);
            } else if (featureTag === '100km') {
              match = Boolean(event.elements?.includes('100km+') || (event.distance_km >= 95 && event.distance_km < 155));
            } else if (featureTag === 'toretore') {
              match = Boolean(event.id.startsWith('toretore-') || event.id.includes('rogaining') || event.category === 'adventure');
            } else if (featureTag === 'map') {
              match = Boolean(event.elements?.includes('読図'));
            } else if (featureTag === 'mtb') {
              match = Boolean(event.elements?.includes('MTB'));
            } else if (featureTag === 'paddle') {
              match = Boolean(event.elements?.includes('パドル'));
            } else if (featureTag === 'rogaining') {
              match = Boolean(event.elements?.includes('ロゲイニング'));
            } else if (featureTag === 'night') {
              match = Boolean(event.elements?.includes('夜間'));
            } else if (featureTag === 'arws') {
              match = Boolean(
                event.elements?.some((e) => /arws|arwc|世界選手権|ワールドシリーズ/i.test(e)) ||
                /arws|arwc|magnificent|qualifier/i.test(event.title) ||
                event.id.startsWith('arws-') ||
                event.id.startsWith('arwc-')
              );
            }

            if (isExclude) {
              if (match) return false; // 除外モード：合致したレースを完全非表示
            } else {
              if (!match) return false; // 抽出モード：合致したレースのみ表示
            }
          }
        }

        // 距離レンジ（ARWS抽出時のみ世界遠征レースのため距離上限チェックをバイパス）
        if (!(filters.featureTag === 'arws' && filters.featureMode !== 'exclude')) {
          if (event.distance_km < filters.minDistance) {
            return false;
          }
          if (filters.maxDistance < 900 && event.distance_km > filters.maxDistance) {
            return false;
          }
        }

        // キーワード検索
        if (filters.searchKeyword.trim()) {
          const kw = filters.searchKeyword.toLowerCase().trim();
          const matchTitle = (event.title || '').toLowerCase().includes(kw);
          const matchPref = (event.prefecture || '').toLowerCase().includes(kw);
          const matchRegion = (event.region || '').toLowerCase().includes(kw);
          const matchSub = event.subCategory ? event.subCategory.toLowerCase().includes(kw) : false;
          const matchVenue = event.venue?.name ? event.venue.name.toLowerCase().includes(kw) : false;
          const matchId = (event.id || '').toLowerCase().includes(kw);
          const matchElements = Array.isArray(event.elements)
            ? event.elements.some((el) => typeof el === 'string' && el.toLowerCase().includes(kw))
            : false;
          const matchGear = Array.isArray(event.mandatory_gear)
            ? event.mandatory_gear.some((g) => {
                const gName = typeof g === 'string' ? g : g?.name;
                return typeof gName === 'string' && gName.toLowerCase().includes(kw);
              })
            : false;
          if (!matchTitle && !matchPref && !matchRegion && !matchSub && !matchVenue && !matchId && !matchElements && !matchGear) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        switch (filters.sortBy) {
          case 'category-asc': {
            const order: Record<string, number> = {
              trail: 1,
              marathon: 2,
              cycling: 3,
              adventure: 4,
            };
            const diff = (order[a.category] || 99) - (order[b.category] || 99);
            if (diff !== 0) return diff;
            return new Date(a.date).getTime() - new Date(b.date).getTime();
          }
          case 'date-asc':
            return new Date(a.date).getTime() - new Date(b.date).getTime();
          case 'date-desc':
            return new Date(b.date).getTime() - new Date(a.date).getTime();
          case 'distance-asc':
            return a.distance_km - b.distance_km;
          case 'distance-desc':
            return b.distance_km - a.distance_km;
          case 'elevation-desc':
            return b.elevation_m - a.elevation_m;
          default:
            return 0;
        }
      });
  }, [events, filters, favoriteIds]);

  const latestNews = UPDATE_NEWS_DATA[0];
  const lastUpdated = (() => {
    // meta.json (毎朝8時自動同期日時)・deals.json・UPDATE_NEWS_DATA のうち最新日時を JST で自動表示
    try {
      const candidates: number[] = [];
      if (typeof __BUILD_TIME__ === 'string' && __BUILD_TIME__) {
        const buildT = new Date(__BUILD_TIME__).getTime();
        if (!isNaN(buildT) && buildT > 0) candidates.push(buildT);
      }
      if (metaData && (metaData as { last_updated_at?: string }).last_updated_at) {
        const t = new Date((metaData as { last_updated_at: string }).last_updated_at).getTime();
        if (!isNaN(t) && t > 0) candidates.push(t);
      }
      for (const d of dealsData as Array<{ updated_at?: string }>) {
        if (d.updated_at) {
          const t = new Date(d.updated_at).getTime();
          if (!isNaN(t) && t > 0) candidates.push(t);
        }
      }
      if (latestNews && latestNews.date && latestNews.time) {
        const newsIso = `${latestNews.date.replace(/\./g, '-')}T${latestNews.time}:00+09:00`;
        const t = new Date(newsIso).getTime();
        if (!isNaN(t) && t > 0) candidates.push(t);
      }
      if (candidates.length > 0) {
        const latestTime = new Date(Math.max(...candidates));
        const formatter = new Intl.DateTimeFormat('ja-JP', {
          timeZone: 'Asia/Tokyo',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        });
        const parts = formatter.formatToParts(latestTime);
        const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '';
        return `${getPart('year')}.${getPart('month')}.${getPart('day')} ${getPart('hour')}:${getPart('minute')}`;
      }
    } catch {}
    return latestNews ? `${latestNews.date} ${latestNews.time}` : '2026.11.11 18:30';
  })();

  // 起動時・バックグラウンド復帰時に version.json を照合し、新版があれば自動更新する
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('_v')) {
        url.searchParams.delete('_v');
        window.history.replaceState(null, '', url.pathname + url.search + url.hash);
      }
    } catch {}

    if (!import.meta.env.PROD) return;

    const currentBuild = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : '';
    if (!currentBuild) return;

    const base = import.meta.env.BASE_URL || '/outdoor-race-hub/';
    let lastCheckedAt = 0;

    const checkLatestBuild = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastCheckedAt < 30_000) return;
      lastCheckedAt = now;

      try {
        const res = await fetch(`${base}version.json?t=${now}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { buildTime?: string };
        const remoteBuild = data?.buildTime || '';
        if (!remoteBuild || remoteBuild === currentBuild) return;

        try {
          if (sessionStorage.getItem('race_hub_reloaded_build') === remoteBuild) return;
          sessionStorage.setItem('race_hub_reloaded_build', remoteBuild);
        } catch {}

        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('_v', String(Date.now()));
        window.location.replace(nextUrl.toString());
      } catch {
        // オフライン・通信エラー時は現在の画面を維持
      }
    };

    void checkLatestBuild(true);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkLatestBuild(false);
      }
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        void checkLatestBuild(true);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pageshow', onPageShow);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);

  // 固定ヘッダーの高さ分を考慮したスムーズジャンプハンドラ
  const handleJumpToSection = (targetId: string) => {
    if (targetId === 'gears-catalog' || targetId === 'gears-page') {
      navigateTo('gears');
      return;
    }
    const element = document.getElementById(targetId);
    if (element) {
      const headerOffset = 115;
      const elementPosition = element.getBoundingClientRect().top;
      const offsetPosition = elementPosition + window.pageYOffset - headerOffset;
      window.scrollTo({
        top: offsetPosition,
        behavior: 'smooth',
      });
      element.classList.add('ring-4', 'ring-teal-500', 'transition-all');
      setTimeout(() => {
        element.classList.remove('ring-4', 'ring-teal-500');
      }, 2200);
    }
  };

  const dailyBg = useMemo(() => getDailySeasonalBackground(), []);
  const dailyBgCredit = useMemo(
    () =>
      dailyBg.sourceUrl
        ? {
            label: dailyBg.label,
            credit: dailyBg.credit || 'Wikimedia Commons',
            license: dailyBg.license || 'CC',
            sourceUrl: dailyBg.sourceUrl,
          }
        : undefined,
    [dailyBg]
  );

  const [introReplayKey, setIntroReplayKey] = useState(0);
  const [introMode, setIntroMode] = useState<'opening' | 'scenery'>('opening');
  const [isIntroActive, setIsIntroActive] = useState(false);
  const handleReplayIntro = (mode: 'opening' | 'scenery') => {
    setIntroMode(mode);
    setIntroReplayKey((prev) => prev + 1);
  };

  const renderRouteContent = () => {
    if (currentRoute === 'map') {
      return (
        <>
          <Suspense fallback={<RouteLoadingFallback />}>
            <RaceMapPage
              events={events}
              deals={deals}
              gears={gears}
              favoriteIds={favoriteIds}
              theme={theme}
              isPcView={isPcView}
              showDisplayModeToggle={false}
              onToggleTheme={toggleTheme}
              onToggleDisplayMode={() => {}}
              onToggleFavorite={handleToggleFavorite}
              onSelectEvent={setSelectedEvent}
              onBackToEvents={() => navigateTo('events')}
              onOpenCatalog={() => navigateTo('gears')}
              onOpenGuide={() => handleOpenGuide('header')}
              onApplyAreaToEventsPage={handleApplyAreaFromMap}
              dailyBgUrl={dailyBg.url}
            />
          </Suspense>
          <Footer
            onOpenCatalog={() => navigateTo('gears')}
            onOpenMap={() => navigateTo('map')}
            onOpenGuide={() => handleOpenGuide('footer')}
            onOpenTeamInfo={() => setIsTeamModalOpen(true)}
            dailyBgCredit={dailyBgCredit}
          />
          {selectedEvent && (
            <EventDetailModal
              event={selectedEvent}
              deals={deals}
              gears={gears}
              allEvents={events}
              isFavorite={favoriteIds.includes(selectedEvent.id)}
              onClose={() => setSelectedEvent(null)}
              onSelectEvent={(ev) => setSelectedEvent(ev)}
              onOpenCatalog={() => {
                setSelectedEvent(null);
                navigateTo('gears');
              }}
            />
          )}
          {isGuideOpen && (
            <Suspense fallback={null}>
              <HowToUseModal isOpen={isGuideOpen} onClose={handleCloseGuide} />
            </Suspense>
          )}
          <ScrollToTopButton />
        </>
      );
    }

  if (currentRoute === 'gears') {
    return (
      <>
        <Suspense fallback={<RouteLoadingFallback />}>
          <GearCatalogPage
            gears={gears}
            deals={deals}
            theme={theme}
            onToggleTheme={toggleTheme}
            onBackToEvents={() => navigateTo('events')}
            onOpenTeamInfo={() => setIsTeamModalOpen(true)}
            dailyBgUrl={dailyBg.url}
          />
        </Suspense>
        <ScrollToTopButton />
        {isTeamModalOpen && (
          <Suspense fallback={null}>
            <TeamAboutModal
              isOpen={isTeamModalOpen}
              onClose={() => setIsTeamModalOpen(false)}
              onOpenCatalog={() => navigateTo('gears')}
            />
          </Suspense>
        )}
      </>
    );
  }

  if (currentRoute === 'travel') {
    return (
      <>
        <Suspense fallback={<RouteLoadingFallback />}>
          <TravelRoutePage
            events={events}
            theme={theme}
            onToggleTheme={toggleTheme}
            onBackToEvents={() => navigateTo('events')}
            dailyBgUrl={dailyBg.url}
          />
        </Suspense>
        <ScrollToTopButton />
      </>
    );
  }

  return (
    <div className="relative min-h-screen flex flex-col bg-slate-100 dark:bg-[#0b0f19] text-slate-900 dark:text-slate-100 transition-colors duration-150 w-full overflow-x-clip">
      {/* 季節感・開催地の自然を感じる日替わり背景（視認性を損なわない範囲ではっきりと美しく表示） */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[560px] sm:h-[700px] z-0 overflow-hidden select-none"
      >
        <img
          src={dailyBg.url}
          alt=""
          loading="eager"
          className="w-full h-full object-cover object-center opacity-[0.58] dark:opacity-[0.46] saturate-110"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-slate-100 dark:to-[#0b0f19]" />
      </div>
      {/* 1. 常時固定統合ヘッダー：添付画像の2段ヘッダー（楽天特価カルーセル ＆ アップデート情報バー）を常時最上部に完全固定 */}
      <header className="sticky top-0 z-50 shadow-xl w-full bg-slate-950 border-b border-slate-800 select-none">
        <div id="deals-carousel" className="w-full">
          <DealsTicker
            deals={deals}
            totalEvents={totalEvents}
            openCount={openCount}
            lastUpdated={lastUpdated}
            theme={theme}
            onToggleTheme={toggleTheme}
            onOpenGuide={() => handleOpenGuide('header')}
            onOpenTeamInfo={() => setIsTeamModalOpen(true)}
            pausedExternally={isIntroActive}
          />
        </div>
        <UpdateTicker onJumpToTarget={handleJumpToSection} onOpenEvent={handleOpenEventById} />
      </header>

      {/* メインコンテンツ（ご要望順：注目の競技カテゴリー → すべての大会 → 条件にマッチする → 大会一覧） */}
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-2.5 sm:px-4 py-4 sm:py-8 space-y-4 sm:space-y-8 overflow-x-hidden">
        {(() => {
          const meta = metaData as {
            last_updated_at?: string;
            events_count?: number;
            gears_count?: number;
            deals_count?: number;
            run_summary?: {
              updated_date?: string;
              events_added?: number;
              events_date_fixed?: number;
              events_updated?: number;
              events_archived?: number;
              links_fixed?: number;
              deals_added?: number;
              price_drops?: number;
              gear_changes?: string[];
              event_changes?: string[];
            };
          };
          const rs = meta.run_summary || {};
          const updatedAt = meta.last_updated_at ? new Date(meta.last_updated_at) : null;
          const jstUpdated = updatedAt ? new Date(updatedAt.getTime() + 9 * 3600 * 1000) : null;
          const jstNow = new Date(Date.now() + 9 * 3600 * 1000);
          const todayIso = jstNow.toISOString().slice(0, 10);
          const updatedIso = jstUpdated ? jstUpdated.toISOString().slice(0, 10) : '';
          const updatedTimeLabel = jstUpdated
            ? `${updatedIso === todayIso ? '本日' : `${jstUpdated.getUTCMonth() + 1}/${jstUpdated.getUTCDate()}`} ${jstUpdated.toISOString().slice(11, 16)} 更新`
            : '毎朝6時 自動更新';

          // run_summary が本日分（または最新更新日分）か確認
          const summaryDate = typeof rs.updated_date === 'string' ? rs.updated_date : updatedIso;
          const isFreshSummary = !summaryDate || summaryDate === updatedIso;

          const items = isFreshSummary
            ? [
                Number(rs.events_added) ? `新着 +${rs.events_added}件` : null,
                Number(rs.events_date_fixed) ? `日程修正 ${rs.events_date_fixed}件` : null,
                Number(rs.events_updated) ? `更新 ${rs.events_updated}件` : null,
                Number(rs.events_archived) ? `終了整理 ${rs.events_archived}件` : null,
                Number(rs.links_fixed) ? `リンク修復 ${rs.links_fixed}件` : null,
                Number(rs.deals_added) ? `特価ギア +${rs.deals_added}件` : null,
                Number(rs.price_drops) ? `値下げ ${rs.price_drops}件` : null,
              ].filter(Boolean)
            : [];

          const latestNews = UPDATE_NEWS_DATA[0];
          const summaryText = items.length
            ? items.join('・')
            : `全${meta.events_count || events.length}大会・${meta.gears_count || gears.length}ギア確認済`;

          return (
            <div className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-emerald-200 dark:border-emerald-900/60 text-xs shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0 flex-1">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white font-bold text-[10px] shrink-0 whitespace-nowrap">
                    {updatedTimeLabel}
                  </span>
                  <span className="text-[11px] sm:text-xs text-slate-700 dark:text-slate-200 font-semibold leading-snug">
                    {summaryText}
                  </span>
                  {latestNews && (
                    <button
                      type="button"
                      onClick={() => {
                        if (latestNews.eventId) handleOpenEventById(latestNews.eventId);
                        else if (latestNews.targetId === 'gears-catalog') navigateTo('gears');
                        else handleJumpToSection(latestNews.targetId);
                      }}
                      className="hidden lg:inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-300 hover:underline truncate max-w-md cursor-pointer"
                      title={`${latestNews.date} ${latestNews.title}`}
                    >
                      <span className="text-slate-400">|</span>
                      <span className="truncate">最新: {latestNews.title}</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleOpenGuide('header')}
                    className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold text-[10px] sm:text-[11px] transition-colors shrink-0 cursor-pointer whitespace-nowrap shadow-2xs"
                    title="使い方マニュアルを開く（地図検索・絞り込み・カレンダー登録など）"
                  >
                    <HelpCircle className="w-3 h-3 shrink-0" />
                    <span className="sm:hidden">マニュアル</span>
                    <span className="hidden sm:inline">使い方マニュアル</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      window.scrollTo({ top: 0 });
                      handleReplayIntro('opening');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 dark:hover:bg-amber-900/80 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 font-bold text-[10px] sm:text-[11px] transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                    title="Bけもの道オープニング演出を再生"
                  >
                    <Play className="w-3 h-3 fill-current shrink-0" />
                    <span className="sm:hidden">Bけも</span>
                    <span className="hidden sm:inline">BけもOP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      window.scrollTo({ top: 0 });
                      handleReplayIntro('scenery');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/70 dark:hover:bg-teal-900/80 text-teal-800 dark:text-teal-200 border border-teal-200 dark:border-teal-800 font-bold text-[10px] sm:text-[11px] transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                    title={`日替わり背景を表示（${dailyBg.label}）`}
                  >
                    <span>🏔️</span>
                    <span className="sm:hidden">背景</span>
                    <span className="hidden sm:inline">日替背景</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('open-update-history'))}
                    className="px-2 sm:px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] sm:text-[11px] transition-colors shrink-0 cursor-pointer whitespace-nowrap shadow-2xs"
                  >
                    <span className="sm:hidden">詳細</span>
                    <span className="hidden sm:inline">詳細履歴</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
        {/* ★ 全国マップ ＆ おすすめ商品カタログ ＆ 交通情報（PC・スマホ共通 横3列・コンパクト縦長カード） */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:gap-3.5">
          {/* 1. 左カード：全国レースマップ（日本列島全体＋開催地ピンを大きく表示） */}
          <div
            onClick={() => navigateTo('map')}
            className="group relative overflow-hidden rounded-xl sm:rounded-2xl bg-gradient-to-br from-teal-700 via-emerald-600 to-teal-800 dark:from-teal-800 dark:via-emerald-800 dark:to-teal-950 p-2 sm:p-3 lg:p-3.5 text-white shadow-md hover:shadow-xl hover:scale-[1.01] transition-all cursor-pointer border border-teal-400/70 dark:border-teal-500/60 select-none min-h-[136px] sm:min-h-[152px] lg:min-h-[162px] flex flex-col justify-between"
          >
            {/* 背景装飾：日本列島全体SVG＋開催地ピン（コンパクトカードに合わせて全体表示） */}
            <svg
              aria-hidden="true"
              viewBox={`${NATIONAL_VIEWBOX.x} ${NATIONAL_VIEWBOX.y} ${NATIONAL_VIEWBOX.w} ${NATIONAL_VIEWBOX.h}`}
              preserveAspectRatio="xMaxYMid meet"
              className="pointer-events-none absolute -bottom-2 sm:-bottom-2.5 -right-2 sm:-right-1 w-[96%] sm:w-[75%] h-[85%] sm:h-[108%] opacity-35 group-hover:opacity-50 group-hover:scale-105 transition-all duration-300"
            >
              {Object.entries(PREF_SVG_PATHS).map(([code, pref]) => (
                <path
                  key={code}
                  d={pref.d}
                  fill="#ffffff"
                  stroke="#0f766e"
                  strokeWidth="1.5"
                />
              ))}
              <circle cx="486" cy="148" r="15" fill="#fde047" />
              <circle cx="545" cy="320" r="13" fill="#fde047" />
              <circle cx="512" cy="495" r="15" fill="#fde047" />
              <circle cx="425" cy="445" r="13" fill="#fde047" />
              <circle cx="302" cy="530" r="15" fill="#fde047" />
              <circle cx="186" cy="548" r="14" fill="#fde047" />
              <circle cx="98" cy="676" r="14" fill="#fde047" />
            </svg>

            <div className="relative z-10 space-y-1 sm:space-y-1.5 min-w-0">
              <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
                <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-slate-950/90 text-teal-300 flex items-center justify-center shadow-md shrink-0 group-hover:scale-110 transition-transform">
                  <MapIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </div>
                <span className="px-1.5 py-0.5 rounded bg-slate-950 text-teal-300 text-[9px] sm:text-[10px] font-black tracking-wider uppercase whitespace-nowrap">
                  MAP検索
                </span>
                <span className="hidden sm:inline-block text-[10px] font-black text-slate-950 bg-white/90 px-1.5 py-0.5 rounded shadow-2xs whitespace-nowrap">
                  3段階ズーム
                </span>
              </div>

              <div className="min-w-0">
                <h2 className="text-[11px] sm:text-sm lg:text-[15px] font-black tracking-tight text-white leading-tight">
                  <span className="sm:hidden">
                    全国{totalEvents}大会<br />地図から探す
                  </span>
                  <span className="hidden sm:inline">
                    全国{totalEvents}大会を地図から探す
                  </span>
                </h2>
                <p className="text-[10px] lg:text-[11px] text-teal-50/95 font-bold hidden sm:block mt-0.5 leading-snug">
                  9地方・47都道府県＆開催地ピン対応
                </p>
              </div>
            </div>

            <div className="relative z-10 pt-1.5">
              <div className="w-full sm:w-auto inline-flex items-center justify-center sm:justify-start gap-1 px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl bg-slate-950 text-white font-black text-[10px] sm:text-xs shadow-md group-hover:bg-slate-900 transition-colors whitespace-nowrap">
                <span>地図情報</span>
                <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-teal-400 group-hover:translate-x-1 transition-transform shrink-0" />
              </div>
            </div>
          </div>

          {/* 2. 中央カード：おすすめ商品専用カタログ（楽天ポイント高還元デー・特定日は特別演出） */}
          <div
            onClick={() => navigateTo('gears')}
            className={`group relative overflow-hidden rounded-xl sm:rounded-2xl p-2 sm:p-3 lg:p-3.5 text-slate-950 transition-all cursor-pointer select-none min-h-[136px] sm:min-h-[152px] lg:min-h-[162px] flex flex-col justify-between ${
              rakutenPointEvent.isSpecialDay
                ? 'bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 dark:from-amber-500 dark:via-orange-600 dark:to-rose-600 border-2 border-yellow-200 ring-2 ring-amber-300/80 shadow-[0_0_24px_rgba(251,191,36,0.55)] hover:shadow-[0_0_32px_rgba(251,191,36,0.75)] hover:scale-[1.01]'
                : 'bg-gradient-to-br from-amber-400 via-orange-500 to-amber-600 dark:from-amber-600 dark:via-orange-600 dark:to-amber-700 border border-amber-300 dark:border-amber-500 shadow-md hover:shadow-xl hover:scale-[1.01]'
            }`}
          >
            {/* 特定日限定：斜めに走る光沢シマー演出 */}
            {rakutenPointEvent.isSpecialDay && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/40 to-transparent animate-promo-shimmer"
              />
            )}

            {/* 背景装飾：トレランザック＋リアルなトレランシューズの洗練ベクターイラスト */}
            <svg
              aria-hidden="true"
              viewBox="0 0 240 150"
              preserveAspectRatio="xMaxYMax meet"
              className="pointer-events-none absolute bottom-0 right-1 w-[76%] sm:w-[58%] h-[58%] sm:h-[82%] opacity-40 group-hover:opacity-55 group-hover:scale-105 transition-all duration-300"
            >
              {/* トレランザック（ベスト型バックパック） */}
              <g transform="translate(36, 22)">
                {/* トップループ */}
                <path d="M26 8 C26 1, 44 1, 44 8" fill="none" stroke="#0f172a" strokeWidth="3.5" strokeLinecap="round" />
                {/* メインボディ */}
                <path
                  d="M16 14 C16 8, 54 8, 54 14 L58 68 C58 76, 50 82, 35 82 C20 82, 12 76, 12 68 Z"
                  fill="#ffffff"
                  stroke="#0f172a"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
                {/* V字ハーネス＆チェストストラップ */}
                <path d="M20 12 L25 76 M50 12 L45 76" stroke="#0f172a" strokeWidth="2.5" strokeLinecap="round" opacity="0.65" />
                <line x1="23" y1="34" x2="47" y2="34" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
                <line x1="24" y1="48" x2="46" y2="48" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
                {/* ポケット＆ジップライン */}
                <path d="M25 22 L45 22" stroke="#0f172a" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
                <rect x="27" y="54" width="16" height="16" rx="4" fill="#0f172a" opacity="0.18" />
                {/* ソフトフラスク2本 */}
                <rect x="15" y="28" width="7" height="22" rx="3.5" fill="#fde047" stroke="#0f172a" strokeWidth="1.8" />
                <rect x="48" y="28" width="7" height="22" rx="3.5" fill="#fde047" stroke="#0f172a" strokeWidth="1.8" />
              </g>

              {/* リアルなトレイルランニングシューズ（横顔） */}
              <g transform="translate(108, 66)">
                {/* アッパー本体（履き口・タン・つま先カーブ） */}
                <path
                  d="M12 18 C16 18, 22 28, 34 28 C42 28, 46 14, 52 10 L62 18 C72 28, 92 34, 112 38 C122 40, 124 48, 118 52 L10 52 C4 52, 4 38, 8 28 Z"
                  fill="#ffffff"
                  stroke="#0f172a"
                  strokeWidth="2.8"
                  strokeLinejoin="round"
                />
                {/* サイドのスピードライン */}
                <path
                  d="M24 44 C46 42, 66 36, 86 42"
                  fill="none"
                  stroke="#f97316"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
                {/* シューレース（靴紐） */}
                <line x1="58" y1="18" x2="66" y2="14" stroke="#0f172a" strokeWidth="2.5" strokeLinecap="round" />
                <line x1="65" y1="23" x2="73" y2="19" stroke="#0f172a" strokeWidth="2.5" strokeLinecap="round" />
                <line x1="72" y1="28" x2="80" y2="24" stroke="#0f172a" strokeWidth="2.5" strokeLinecap="round" />
                {/* クッションミッドソール */}
                <path
                  d="M8 52 L119 52 C121 56, 118 60, 110 60 L12 60 C6 60, 6 55, 8 52 Z"
                  fill="#fde047"
                  stroke="#0f172a"
                  strokeWidth="2.2"
                />
                {/* トレイル用ラグソール（ギザギザ突起） */}
                <path
                  d="M12 60 L110 60 L108 65 L100 65 L98 61 L90 61 L88 65 L80 65 L78 61 L70 61 L68 65 L60 65 L58 61 L50 61 L48 65 L40 65 L38 61 L30 61 L28 65 L20 65 L18 61 L12 65 Z"
                  fill="#0f172a"
                />
              </g>
            </svg>

            <div className="relative z-10 space-y-1 sm:space-y-1.5 min-w-0">
              <div className="flex items-center justify-between gap-1 flex-wrap">
                <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
                  <div
                    className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-slate-950 text-amber-400 flex items-center justify-center shadow-md shrink-0 group-hover:scale-110 transition-transform ${
                      rakutenPointEvent.isSpecialDay ? 'ring-2 ring-yellow-200' : ''
                    }`}
                  >
                    <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </div>
                  {rakutenPointEvent.isSpecialDay ? (
                    <>
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-950 text-amber-300 text-[9px] sm:text-[10px] font-black tracking-wider border border-amber-300/60 shadow-xs whitespace-nowrap">
                        <Sparkles className="w-2.5 h-2.5 text-yellow-300 shrink-0" />
                        <span>{rakutenPointEvent.stampText}</span>
                      </span>
                      <span className="hidden sm:inline-block text-[10px] font-black text-slate-950 bg-yellow-200/95 px-1.5 py-0.5 rounded shadow-xs whitespace-nowrap">
                        最大{maxDiscountRate}%OFF
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="px-1.5 py-0.5 rounded bg-slate-950 text-white text-[9px] sm:text-[10px] font-black tracking-wider uppercase whitespace-nowrap">
                        ギア特集
                      </span>
                      <span className="hidden sm:inline-block text-[10px] font-black text-slate-900 bg-white/85 px-1.5 py-0.5 rounded shadow-2xs whitespace-nowrap">
                        最大{maxDiscountRate}%OFF
                      </span>
                    </>
                  )}
                </div>

                {/* 特定日限定：目立つ二重枠スタンプ（PCのみ） */}
                {rakutenPointEvent.isSpecialDay && (
                  <div className="hidden xl:flex items-center justify-center shrink-0">
                    <div className="px-1.5 py-0.5 rounded-lg bg-red-600/95 text-white border-2 border-yellow-200 shadow-lg animate-stamp-pulse">
                      <div className="border border-dashed border-yellow-200/80 rounded px-1.5 py-0.5 flex flex-col items-center leading-none">
                        <span className="text-[7px] font-black tracking-widest text-yellow-200 uppercase flex items-center gap-0.5">
                          <Flame className="w-2 h-2 fill-yellow-200 text-yellow-200" />
                          SPECIAL
                        </span>
                        <span className="text-[9px] font-black text-white whitespace-nowrap mt-0.5">
                          {rakutenPointEvent.stampText}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="min-w-0">
                <h2 className="text-[11px] sm:text-sm lg:text-[15px] font-black tracking-tight text-slate-950 leading-tight">
                  <span className="sm:hidden">
                    {rakutenPointEvent.isSpecialDay
                      ? '🔥限定特価\nおすすめギア'
                      : '必携品・\nおすすめギア'}
                  </span>
                  <span className="hidden sm:inline">
                    必携品・おすすめギアカタログ
                  </span>
                </h2>
                <p
                  className={`text-[10px] lg:text-[11px] font-bold hidden sm:block mt-0.5 leading-snug ${
                    rakutenPointEvent.isSpecialDay ? 'text-slate-950' : 'text-slate-900'
                  }`}
                >
                  {rakutenPointEvent.isSpecialDay
                    ? `${rakutenPointEvent.badgeLabel}・${gearDealsCount}品特価`
                    : '競技・距離別TOP3＆毎日実測特価を比較！'}
                </p>
              </div>
            </div>

            {/* Bけもの道スタンプ（スマホでは文字と重ならないボタン上の右端に配置、PCでは右上に配置） */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-9 right-1 sm:bottom-auto sm:top-2.5 sm:right-2.5 w-9 h-9 sm:w-14 sm:h-14 rounded-full bg-white/95 p-0.5 sm:p-1 shadow-lg shadow-slate-950/35 ring-2 ring-white/80 -rotate-12 group-hover:scale-105 group-hover:-rotate-6 transition-all z-10 flex items-center justify-center"
            >
              <img
                src={`${import.meta.env.BASE_URL || '/'}hero-bg/bkemo-stamp.png`}
                alt="Bけもの道"
                className="w-full h-full object-contain"
              />
            </div>

            <div className="relative z-10 pt-1.5">
              <div
                className={`w-full sm:w-auto inline-flex items-center justify-center sm:justify-start gap-1 px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl bg-slate-950 font-black text-[10px] sm:text-xs shadow-md group-hover:bg-slate-900 transition-colors whitespace-nowrap ${
                  rakutenPointEvent.isSpecialDay
                    ? 'text-amber-300 ring-1 ring-yellow-300/70'
                    : 'text-white'
                }`}
              >
                <span>商品情報</span>
                <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-400 group-hover:translate-x-1 transition-transform shrink-0" />
              </div>
            </div>
          </div>

          {/* 3. 右カード：交通情報・遠征アクセスルート比較（新幹線＋飛行機＋信号機ビジュアルへ刷新） */}
          <div
            onClick={() => navigateTo('travel')}
            className="group relative overflow-hidden rounded-xl sm:rounded-2xl bg-gradient-to-br from-sky-600 via-blue-600 to-indigo-700 dark:from-sky-700 dark:via-blue-700 dark:to-indigo-900 p-2 sm:p-3 lg:p-3.5 text-white shadow-md hover:shadow-xl hover:scale-[1.01] transition-all cursor-pointer border border-sky-300/70 dark:border-sky-500/60 select-none min-h-[136px] sm:min-h-[152px] lg:min-h-[162px] flex flex-col justify-between"
          >
            {/* 背景装飾：スタイリッシュな新幹線＋上昇ジェット機＋高速道路標識SVG */}
            <svg
              aria-hidden="true"
              viewBox="0 0 240 150"
              preserveAspectRatio="xMaxYMax meet"
              className="pointer-events-none absolute bottom-0 right-1 w-[82%] sm:w-[64%] h-[60%] sm:h-[84%] opacity-40 group-hover:opacity-55 group-hover:scale-105 transition-all duration-300"
            >
              {/* 上空：上昇ジェット機＆コントレイル（飛行機雲） */}
              <path
                d="M 10 56 Q 68 38 118 22"
                fill="none"
                stroke="#e0f2fe"
                strokeWidth="2"
                strokeDasharray="5 4"
                strokeLinecap="round"
              />
              <g transform="translate(116, 6) rotate(-16)">
                <path
                  d="M0 11 L20 9 L30 0 L35 0 L30 9 L44 9 L49 3 L53 3 L50 11 L53 19 L49 19 L44 13 L30 13 L35 22 L30 22 L20 13 L0 11 Z"
                  fill="#ffffff"
                />
              </g>

              {/* 右奥：高速道路の案内標識風ゲート */}
              <g transform="translate(184, 24)">
                <rect x="20" y="34" width="4" height="82" rx="2" fill="#e2e8f0" opacity="0.85" />
                <rect x="2" y="4" width="40" height="32" rx="5" fill="#0f766e" stroke="#ffffff" strokeWidth="2" />
                <line x1="9" y1="14" x2="35" y2="14" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />
                <line x1="9" y1="22" x2="26" y2="22" stroke="#bae6fd" strokeWidth="2" strokeLinecap="round" />
                <path d="M31 20 L36 22 L31 24" fill="none" stroke="#fde047" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </g>

              {/* 手前：スピード感のある流線型新幹線＋高架レール */}
              <g transform="translate(4, 82)">
                {/* スピードライン */}
                <line x1="0" y1="18" x2="22" y2="18" stroke="#bae6fd" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
                <line x1="6" y1="26" x2="20" y2="26" stroke="#bae6fd" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
                {/* 高架レール */}
                <line x1="8" y1="46" x2="216" y2="46" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
                <line x1="16" y1="53" x2="210" y2="53" stroke="#bae6fd" strokeWidth="1.5" strokeDasharray="10 6" />
                {/* 流線型ロングノーズ車体 */}
                <path
                  d="M 16 12 L 136 12 C 166 12, 194 24, 208 38 C 210 41, 206 43, 198 43 L 16 43 Z"
                  fill="#ffffff"
                />
                {/* ツートンブルーライン */}
                <path
                  d="M 16 30 L 194 30 L 199 35 L 16 35 Z"
                  fill="#0284c7"
                />
                {/* コックピット流線ウィンドウ */}
                <path
                  d="M 142 15 C 156 15, 172 20, 180 26 L 142 26 Z"
                  fill="#0f172a"
                />
                {/* 連窓 */}
                <rect x="28" y="18" width="16" height="7" rx="2" fill="#0f172a" />
                <rect x="50" y="18" width="16" height="7" rx="2" fill="#0f172a" />
                <rect x="72" y="18" width="16" height="7" rx="2" fill="#0f172a" />
                <rect x="94" y="18" width="16" height="7" rx="2" fill="#0f172a" />
                <rect x="116" y="18" width="16" height="7" rx="2" fill="#0f172a" />
                {/* LEDヘッドライト閃光 */}
                <ellipse cx="196" cy="34" rx="4" ry="2" fill="#fde047" />
              </g>
            </svg>

            <div className="relative z-10 space-y-1 sm:space-y-1.5 min-w-0">
              <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
                <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-slate-950/90 text-sky-300 flex items-center justify-center shadow-md shrink-0 group-hover:scale-110 transition-transform">
                  <TrainFront className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </div>
                <span className="px-1.5 py-0.5 rounded bg-slate-950 text-sky-300 text-[9px] sm:text-[10px] font-black tracking-wider uppercase whitespace-nowrap">
                  遠征アクセス
                </span>
                <span className="hidden sm:inline-block text-[10px] font-black text-slate-950 bg-white/90 px-1.5 py-0.5 rounded shadow-2xs whitespace-nowrap">
                  交通・宿を比較
                </span>
              </div>

              <div className="min-w-0">
                <h2 className="text-[11px] sm:text-sm lg:text-[15px] font-black tracking-tight text-white leading-tight">
                  <span className="sm:hidden">
                    会場への<br />交通・アクセス
                  </span>
                  <span className="hidden sm:inline">
                    大会会場への交通情報・アクセス
                  </span>
                </h2>
                <p className="text-[10px] lg:text-[11px] text-sky-50/95 font-bold hidden sm:block mt-0.5 leading-snug">
                  新幹線・飛行機・車・高速バスの最安ルートを比較！
                </p>
              </div>
            </div>

            <div className="relative z-10 pt-1.5">
              <div className="w-full sm:w-auto inline-flex items-center justify-center sm:justify-start gap-1 px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl bg-slate-950 text-white font-black text-[10px] sm:text-xs shadow-md group-hover:bg-slate-900 transition-colors whitespace-nowrap">
                <span>交通情報</span>
                <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-sky-400 group-hover:translate-x-1 transition-transform shrink-0" />
              </div>
            </div>
          </div>
        </div>

        {/* 2. 注目の競技カテゴリー・主要大会クイック抽出 */}
        <ToretoreBanner
          events={events}
          filters={filters}
          onFilterAdventure={handleFilterAdventure}
          onFilterFeature={handleFilterFeature}
        />

        {/* 3. 出場予定カウントダウン＆必携装備準備率バナー（お気に入り登録時のみ表示） */}
        <MyRaceCountdownBanner
          events={events}
          favoriteIds={favoriteIds}
          onSelectEvent={setSelectedEvent}
        />

        {/* 3.5 初回訪問時のみ表示される1行スリムガイドバー（ガイドを開くか×で二度と非表示） */}
        {!isGuideBannerDismissed && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-teal-50/90 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/70 text-xs shadow-2xs">
            <div className="flex items-center gap-2 min-w-0">
              <HelpCircle className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
              <p className="text-slate-700 dark:text-slate-200 font-medium truncate sm:whitespace-normal">
                <strong className="font-black text-teal-800 dark:text-teal-300">はじめての方へ：</strong>
                日本地図検索・条件絞り込み・お気に入り・カレンダー登録が1分で完結します
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleOpenGuide('banner')}
                className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-black text-[11px] transition-colors cursor-pointer whitespace-nowrap shadow-2xs"
              >
                マニュアルを見る
              </button>
              <button
                type="button"
                onClick={handleDismissGuideBanner}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-teal-100/70 dark:hover:bg-teal-900/50 transition-colors cursor-pointer"
                aria-label="この案内を閉じる"
                title="閉じる（次回から表示しません）"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* 4. 条件にマッチする（多次元検索パネル） */}
        <div id="filter-section">
          <FilterSection
            events={events}
            filters={filters}
            favoriteIds={favoriteIds}
            onFilterChange={handleFilterChange}
            onResetFilters={handleResetFilters}
            viewMode={viewMode}
            onViewModeChange={handleViewModeChange}
            totalFilteredCount={filteredEvents.length}
            onOpenMap={() => navigateTo('map')}
          />
        </div>

        {/* 5. 大会情報一覧（PC表示 / スマホ表示の自動・手動切替に対応・条件変更時アニメーション付き） */}
        <div
          id="events-section"
          key={`${filters.category}-${filters.region}-${filters.regionMode || ''}-${filters.prefecture}-${filters.featureTag || ''}-${filters.featureMode || ''}-${filters.entryStatus}-${filters.onlyFavorites}-${filters.monthFilter || ''}-${filters.sortBy}-${viewMode}-${isPcView}-${(filters.selectedCategories || []).join(',')}`}
          className="animate-list-reveal"
        >
          {isPcView ? (
            <div>
              {viewMode === 'table' ? (
                <EventTableView
                  events={filteredEvents}
                  deals={deals}
                  favoriteIds={favoriteIds}
                  sortBy={filters.sortBy}
                  onSortChange={(newSort) => setFilters((prev) => ({ ...prev, sortBy: newSort }))}
                  onToggleFavorite={handleToggleFavorite}
                  onSelectEvent={setSelectedEvent}
                />
              ) : (
                <EventCardView
                  events={filteredEvents}
                  favoriteIds={favoriteIds}
                  onToggleFavorite={handleToggleFavorite}
                  onSelectEvent={setSelectedEvent}
                />
              )}
            </div>
          ) : (
            <div>
              <MobileEventCardList
                events={filteredEvents}
                deals={deals}
                gears={gears}
                favoriteIds={favoriteIds}
                onToggleFavorite={handleToggleFavorite}
                onSelectEvent={setSelectedEvent}
              />
            </div>
          )}
        </div>
      </main>

      {/* 大会詳細モーダル */}
      {selectedEvent && (
        <EventDetailModal
          event={selectedEvent}
          deals={deals}
          gears={gears}
          allEvents={events}
          isFavorite={favoriteIds.includes(selectedEvent.id)}
          onClose={() => setSelectedEvent(null)}
          onSelectEvent={(ev) => setSelectedEvent(ev)}
          onOpenCatalog={() => {
            setSelectedEvent(null);
            navigateTo('gears');
          }}
        />
      )}

      {/* 使い方ガイドモーダル */}
      {isGuideOpen && (
        <Suspense fallback={null}>
          <HowToUseModal isOpen={isGuideOpen} onClose={handleCloseGuide} />
        </Suspense>
      )}

      {/* フッター */}
      <Footer
        onOpenCatalog={() => navigateTo('gears')}
        onOpenMap={() => navigateTo('map')}
        onOpenGuide={() => handleOpenGuide('footer')}
        onOpenTeamInfo={() => setIsTeamModalOpen(true)}
        dailyBgCredit={dailyBgCredit}
      />

      {/* 右下常駐：一番上へ戻るボタン（PC・スマホ共通） */}
      <ScrollToTopButton />
    </div>
    );
  };

  return (
    <>
      <div key={currentRoute} className="animate-page-enter">
        {renderRouteContent()}
      </div>
      <DailyIntroSplash
        bgUrl={`${import.meta.env.BASE_URL || '/'}hero-bg/Openning.jpeg`}
        sceneryUrl={dailyBg.url}
        placeLabel={dailyBg.label}
        eventTitle={dailyBg.eventTitle}
        dataVersion={`${(metaData as { last_updated_at?: string }).last_updated_at || ''}_${typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : ''}`}
        mode={introMode}
        replayKey={introReplayKey}
        onActiveChange={setIsIntroActive}
      />
      {isTeamModalOpen && (
        <Suspense fallback={null}>
          <TeamAboutModal
            isOpen={isTeamModalOpen}
            onClose={() => setIsTeamModalOpen(false)}
            onOpenCatalog={() => navigateTo('gears')}
          />
        </Suspense>
      )}
    </>
  );
};

export default App;
