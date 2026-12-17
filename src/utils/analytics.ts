/**
 * 管理者専用アクセス解析＆イベント計測ユーティリティ (Google Analytics 4 / GA4 対応)
 * サイトの裏側で「どの大会がクリックされたか」「どの楽天商品がクリックされたか」を安全に集計
 */

declare global {
  interface Window {
    dataLayer?: any[];
    gtag?: (...args: any[]) => void;
  }
}

// カスタムイベント送信（申込ボタン・公式サイト・ギア・交通ルート・共有・検索・マップ操作のクリック追跡）
export const trackEvent = (
  eventName:
    | 'entry_click'
    | 'official_click'
    | 'rakuten_click'
    | 'gear_click'
    | 'travel_click'
    | 'share_click'
    | 'filter_search'
    | 'favorite_toggle'
    | 'calendar_add'
    | 'event_detail_view'
    | 'guide_open'
    | 'map_open'
    | 'map_zoom_region'
    | 'map_zoom_prefecture'
    | 'map_pin_click',
  params: Record<string, any> = {}
) => {
  if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
    try {
      window.gtag('event', eventName, params);
    } catch (e) {
      // 解析エラーで画面が止まるのを防止
    }
  }
};

/**
 * SNS共有・URLコピー時に Unassigned 流入を防ぐための UTM パラメータ付与ヘルパー
 */
export const buildShareUrl = (
  baseUrl: string,
  source: 'x' | 'line' | 'copy',
  campaign = 'race_share'
): string => {
  if (!baseUrl) return '';
  try {
    const u = new URL(baseUrl);
    u.searchParams.set('utm_source', source);
    u.searchParams.set('utm_medium', source === 'copy' ? 'referral' : 'social');
    u.searchParams.set('utm_campaign', campaign);
    return u.toString();
  } catch {
    return baseUrl;
  }
};

// SPAのページ切り替え（大会一覧 / 商品一覧 / 全国マップ / 交通情報）をGA4のページビューとして計測
export const trackPageView = (route: 'events' | 'gears' | 'map' | 'travel') => {
  if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
    try {
      const pagePath =
        route === 'gears'
          ? '/outdoor-race-hub/#/gears'
          : route === 'map'
          ? '/outdoor-race-hub/#/map'
          : route === 'travel'
          ? '/outdoor-race-hub/#/travel'
          : '/outdoor-race-hub/';
      const pageTitle =
        route === 'gears'
          ? 'おすすめ商品・特価ギア | アウトドアレースハブ（OUTDOOR RACE HUB）'
          : route === 'map'
          ? '全国レースマップ | アウトドアレースハブ（OUTDOOR RACE HUB）'
          : route === 'travel'
          ? '交通情報・遠征ルート | アウトドアレースハブ（OUTDOOR RACE HUB）'
          : '大会一覧 | アウトドアレースハブ（OUTDOOR RACE HUB）';

      window.gtag('event', 'page_view', {
        page_path: pagePath,
        page_title: pageTitle,
        page_location: window.location.href,
      });
    } catch (e) {
      // 解析エラーで画面が止まるのを防止
    }
  }
};
