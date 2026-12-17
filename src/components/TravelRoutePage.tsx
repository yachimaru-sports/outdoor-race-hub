import React, { useMemo, useState } from 'react';
import { RaceEvent } from '../types';
import { getTravelRouteHubUrl, isOverseasEvent } from '../utils/helpers';
import { trackEvent } from '../utils/analytics';
import {
  ArrowLeft,
  TrainFront,
  Sun,
  Moon,
  ExternalLink,
  MapPin,
  Search,
} from 'lucide-react';

interface TravelRoutePageProps {
  events: RaceEvent[];
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onBackToEvents: () => void;
  dailyBgUrl?: string;
}

const TRAVEL_HUB_BASE_URL = 'https://yachimaru-sports.github.io/travel-route-hub/';

export const TravelRoutePage: React.FC<TravelRoutePageProps> = ({
  events,
  theme,
  onToggleTheme,
  onBackToEvents,
  dailyBgUrl,
}) => {
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [eventFilterText, setEventFilterText] = useState<string>('');

  // 国内大会を開催日順に整理（大会を選ぶだけで交通・宿ルート画面を自動セット）
  const domesticEvents = useMemo(() => {
    const q = eventFilterText.trim().toLowerCase();
    return events
      .filter((ev) => !isOverseasEvent(ev))
      .filter((ev) => {
        if (!q) return true;
        return (
          ev.title.toLowerCase().includes(q) ||
          ev.prefecture.toLowerCase().includes(q) ||
          (ev.venue?.name || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }, [events, eventFilterText]);

  const selectedEvent = useMemo(
    () => events.find((ev) => ev.id === selectedEventId) || null,
    [events, selectedEventId]
  );

  const iframeUrl = useMemo(() => {
    if (!selectedEvent) return TRAVEL_HUB_BASE_URL;
    return getTravelRouteHubUrl(selectedEvent);
  }, [selectedEvent]);

  return (
    <div className="relative min-h-screen flex flex-col bg-slate-200 dark:bg-[#0b0f19] text-slate-900 dark:text-slate-100 transition-colors w-full">
      {/* 日替わり背景 */}
      {dailyBgUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 h-[420px] z-0 overflow-hidden select-none"
        >
          <img
            src={dailyBgUrl}
            alt=""
            loading="eager"
            className="w-full h-full object-cover object-center opacity-[0.24] dark:opacity-[0.26]"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-slate-900/20 via-slate-200/75 to-slate-200 dark:from-transparent dark:via-[#0b0f19]/65 dark:to-[#0b0f19]" />
        </div>
      )}

      {/* 固定ヘッダー（左上に「← 大会へ」戻るボタンを配置） */}
      <header className="sticky top-0 z-50 bg-slate-950/95 backdrop-blur-md border-b border-sky-500/50 shadow-xl select-none">
        <div className="max-w-[1600px] mx-auto px-2 sm:px-4 py-1.5 sm:py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToEvents}
              className="group flex items-center gap-1 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg sm:rounded-xl bg-slate-900 hover:bg-slate-800 text-white border border-slate-700 hover:border-teal-400 transition-all text-[11px] sm:text-sm font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-400 group-hover:-translate-x-1 transition-transform shrink-0" />
              <span className="hidden sm:inline">大会一覧へ</span>
              <span className="sm:hidden">大会へ</span>
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <div className="hidden sm:flex w-8 h-8 rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 items-center justify-center shadow-md shrink-0">
                <TrainFront className="w-4.5 h-4.5 text-white" />
              </div>
              <div className="min-w-0">
                <h1 className="text-[13px] sm:text-lg font-black text-white tracking-tight flex items-center gap-1.5 whitespace-nowrap">
                  <TrainFront className="w-3.5 h-3.5 text-sky-400 sm:hidden shrink-0" />
                  <span>交通情報・遠征ルート</span>
                  <span className="hidden sm:inline-block text-sky-300 text-[11px] font-black px-1.5 py-0.5 rounded bg-sky-400/15 border border-sky-400/35">
                    TRAVEL ROUTE HUB
                  </span>
                </h1>
                <p className="text-[10px] text-slate-400 font-bold hidden sm:block">
                  新幹線・飛行機・車・高速バスの最安＆最短ルートと周辺宿泊を一括比較
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <a
              href={iframeUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackEvent('travel_click', {
                  source: 'travel_page',
                  target: 'travel_route_hub_external',
                })
              }
              className="inline-flex items-center gap-1 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 border border-sky-400/40 text-sky-200 text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap"
            >
              <span className="hidden sm:inline">別タブで開く</span>
              <span className="sm:hidden">別窓</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>

            <button
              type="button"
              onClick={onToggleTheme}
              className="p-1 sm:p-2 rounded-lg sm:rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 transition-colors cursor-pointer shrink-0"
              aria-label="テーマ切り替え"
            >
              {theme === 'light' ? (
                <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              ) : (
                <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* メインエリア：大会クイック選択 ＋ TRAVEL ROUTE HUB シームレス埋め込み */}
      <main className="relative z-10 flex-1 max-w-[1600px] w-full mx-auto px-1.5 sm:px-4 lg:px-6 py-2 sm:py-3.5 flex flex-col gap-2 sm:gap-3">
        {/* 大会から目的地を自動入力するクイックバー */}
        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-300 dark:border-slate-800 rounded-2xl p-2 sm:p-3 shadow-xs flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-slate-800 dark:text-slate-100 shrink-0">
            <MapPin className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <span>大会を選んで会場へルート検索:</span>
          </div>

          <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-1.5 min-w-0">
            <div className="relative sm:w-52 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={eventFilterText}
                onChange={(e) => setEventFilterText(e.target.value)}
                placeholder="大会名・県名で絞込..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-sky-500"
              />
            </div>

            <select
              value={selectedEventId}
              onChange={(e) => setSelectedEventId(e.target.value)}
              aria-label="大会を選択して交通情報を検索"
              className="flex-1 min-w-0 py-1.5 px-2.5 rounded-xl bg-sky-50/70 dark:bg-slate-800 border border-sky-300 dark:border-slate-700 text-xs font-black text-slate-900 dark:text-white cursor-pointer"
            >
              <option value="">-- 自由入力（TRAVEL ROUTE HUB トップを開く） --</option>
              {domesticEvents.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  [{ev.prefecture}] {ev.title} ({ev.date})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 同一ウィンドウ埋め込みビュー */}
        <div className="flex-1 bg-white dark:bg-slate-900 rounded-2xl border border-slate-300 dark:border-slate-800 overflow-hidden shadow-md min-h-[calc(100vh-145px)]">
          <iframe
            key={iframeUrl}
            src={iframeUrl}
            title="TRAVEL ROUTE HUB - 大会交通・宿泊ルート比較"
            className="w-full h-[calc(100vh-145px)] min-h-[620px] border-0"
            loading="eager"
          />
        </div>
      </main>
    </div>
  );
};
