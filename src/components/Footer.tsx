import React from 'react';
import { Mountain, ShieldCheck, Compass, ExternalLink, ShoppingBag, ChevronRight, HelpCircle, Map as MapIcon, Heart } from 'lucide-react';

interface DailyBgCredit {
  label: string;
  credit: string;
  license: string;
  sourceUrl: string;
}

interface FooterProps {
  onOpenCatalog?: () => void;
  onOpenMap?: () => void;
  onOpenGuide?: () => void;
  onOpenTeamInfo?: () => void;
  dailyBgCredit?: DailyBgCredit;
}
import { AccessCounter } from './AccessCounter';

export const Footer: React.FC<FooterProps> = ({
  onOpenCatalog,
  onOpenMap,
  onOpenGuide,
  onOpenTeamInfo,
  dailyBgCredit,
}) => {
  return (
    <footer className="relative z-10 mt-20 border-t border-slate-300 dark:border-slate-800 bg-white dark:bg-[#090d16] text-slate-600 dark:text-slate-400 text-xs py-12 transition-colors">
      <div className="max-w-7xl mx-auto px-4 space-y-6">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-teal-800 text-white flex items-center justify-center shadow-2xs shrink-0">
              <Mountain className="w-4.5 h-4.5 stroke-[2.2]" />
            </div>
            <div>
              <span className="font-black text-sm text-slate-950 dark:text-white tracking-wider">
                アウトドアレースハブ（OUTDOOR RACE HUB）
              </span>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 font-medium">
                〜アウトドア大会一括検索〜｜複数サイトの大会情報＆楽天特価ギア速報ポータル
              </p>
            </div>
          </div>

          {/* 関連コミュニティ・活動紹介リンク（控えめで上品な配置） */}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {onOpenGuide && (
              <button
                onClick={onOpenGuide}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-slate-800 dark:text-slate-200 hover:text-teal-800 dark:hover:text-teal-300 border border-slate-300 dark:border-slate-700 font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <HelpCircle className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>使い方ガイド</span>
              </button>
            )}
            {onOpenMap && (
              <button
                onClick={onOpenMap}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white font-black text-xs shadow-md transition-all cursor-pointer whitespace-nowrap"
              >
                <MapIcon className="w-3.5 h-3.5 text-white" />
                <span>全国レースマップ（日本地図から探す）</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
            {onOpenCatalog && (
              <button
                onClick={onOpenCatalog}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs shadow-md transition-all cursor-pointer whitespace-nowrap"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-slate-950" />
                <span>おすすめギア・必携品カタログ専用ページ</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
            <span className="text-slate-500 dark:text-slate-400 font-bold">運営チーム・関連リンク:</span>
            {onOpenTeamInfo && (
              <button
                type="button"
                onClick={onOpenTeamInfo}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700 font-black transition-colors cursor-pointer whitespace-nowrap"
              >
                <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500 shrink-0" />
                <span>Bけもの道を応援・活動紹介</span>
              </button>
            )}
            <a
              href="https://kochi-navigms.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-slate-800 dark:text-slate-200 hover:text-teal-800 dark:hover:text-teal-300 border border-slate-300 dark:border-slate-700 font-bold transition-colors"
            >
              <Compass className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
              <span>運営：アドベンチャーチーム Bけもの道（高知ナビゲーションゲーム）</span>
              <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
            </a>

            <a
              href="http://toretore.web.fc2.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-slate-800 dark:text-slate-200 hover:text-amber-800 dark:hover:text-amber-300 border border-slate-300 dark:border-slate-700 font-bold transition-colors"
            >
              <Compass className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>とれとれバイク関西 (AR関西)</span>
              <ExternalLink className="w-3 h-3 text-slate-400" />
            </a>
          </div>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800/80 pt-6 text-xs text-slate-600 dark:text-slate-400 leading-relaxed space-y-2">
          <p>
            【免責事項・アフィリエイトについて】
            当サイトに掲載されている大会日程、エントリー期間、必携装備等の情報は変更される場合があります。必ず各大会の公式サイトおよびRUNNET・スポーツエントリー・e-moshicom等の公式受付ページにて最新情報をご確認ください。また、当サイトは楽天アフィリエイトプログラム等のアフィリエイト広告を利用しておすすめのギアを紹介しています。
          </p>
          {dailyBgCredit && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              本日の背景写真: {dailyBgCredit.label}（
              <a
                href={dailyBgCredit.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-teal-700 dark:hover:text-teal-300"
              >
                Photo: {dailyBgCredit.credit} / {dailyBgCredit.license} via Wikimedia Commons
              </a>
              ）
            </p>
          )}
          {(() => {
            const base = import.meta.env.BASE_URL || '/';
            const seoLinks = [
              { label: '全国レースマップ', path: 'map/' },
              { label: 'トレラン大会', path: 'events/trail/' },
              { label: 'マラソン大会', path: 'events/marathon/' },
              { label: 'サイクル大会', path: 'events/cycling/' },
              { label: 'アドベンチャー', path: 'events/adventure/' },
              { label: '特価ギア一覧', path: 'gears/' },
            ];
            return (
              <nav
                aria-label="カテゴリ・マップ一覧"
                className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 pt-1"
              >
                <span className="font-semibold">ページ一覧:</span>
                {seoLinks.map((item) => (
                  <a
                    key={item.path}
                    href={`${base}${item.path}`}
                    className="hover:text-teal-700 dark:hover:text-teal-300 underline-offset-2 hover:underline"
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
            );
          })()}
          {/* リアルタイム累計アクセスカウンター（中央配置） */}
          <div className="py-2 flex justify-center">
            <AccessCounter variant="footer" />
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pt-2 border-t border-slate-250 dark:border-slate-800">
            <div className="font-semibold">
              © {new Date().getFullYear()} アウトドアレースハブ（OUTDOOR RACE HUB）｜運営：アドベンチャーチーム Bけもの道
            </div>
            <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              <span>GitHub Pages 完全無料ホスティング (SPA静的構成)</span>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};
