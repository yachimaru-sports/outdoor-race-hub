import React, { useEffect, useState } from 'react';
import {
  X,
  Compass,
  Heart,
  ExternalLink,
  ShoppingBag,
  Share2,
  Check,
  Mountain,
  Users,
  Sparkles,
} from 'lucide-react';

interface TeamAboutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenCatalog: () => void;
}

export const TeamAboutModal: React.FC<TeamAboutModalProps> = ({
  isOpen,
  onClose,
  onOpenCatalog,
}) => {
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const siteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${import.meta.env.BASE_URL || '/'}`
      : 'https://kochi-navigms.com/';

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(siteUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // クリップボード非対応環境では無視
    }
  };

  const handleOpenCatalogWithClose = () => {
    onClose();
    onOpenCatalog();
  };

  const shareText =
    'アドベンチャーチーム Bけもの道が運営する全国のトレラン・マラソン・サイクル・アドベンチャーレース一括検索ポータル「アウトドアレースハブ」';
  const lineShareUrl = `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(siteUrl)}&text=${encodeURIComponent(shareText)}`;
  const fbShareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(siteUrl)}`;
  const xShareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(siteUrl)}`;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-2.5 sm:p-4 animate-fadeIn"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="team-about-modal-title"
    >
      <div
        className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ヘッダー */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 bg-gradient-to-r from-teal-900 via-emerald-900 to-slate-900 text-white border-b border-emerald-700/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-300/40 text-emerald-200 text-[10px] font-black">
                  <Mountain className="w-2.5 h-2.5" />
                  <span>アウトドアスポーツ振興・運営チーム</span>
                </span>
              </div>
              <h2
                id="team-about-modal-title"
                className="text-base sm:text-lg font-black tracking-tight text-white mt-0.5 truncate"
              >
                アドベンチャーチーム Bけもの道
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0"
            aria-label="閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 本文 */}
        <div className="p-4 sm:p-6 space-y-5">
          {/* 運営の想い（ミッション） */}
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/35 p-4 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-black text-emerald-800 dark:text-emerald-300">
              <Users className="w-4 h-4 shrink-0" />
              <span>私たちがこのサイトを運営する理由</span>
            </div>
            <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed font-medium">
              『アウトドアレースハブ』は、アドベンチャーレースをはじめとした日本のアウトドアスポーツの楽しさを広げ、仲間や大会参加者を増やすことを目的に、
              <strong className="font-black text-emerald-800 dark:text-emerald-300">
                アドベンチャーチーム Bけもの道
              </strong>
              が有志で運営している無料ポータルサイトです。
            </p>
          </div>

          {/* 応援する3つの方法 */}
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 text-sm font-black text-slate-900 dark:text-white">
              <Heart className="w-4 h-4 text-rose-500 fill-rose-500 shrink-0" />
              <span>Bけもの道を応援する 3つの方法</span>
            </div>

            {/* ① おすすめ商品経由でお買い物 */}
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 p-3.5 sm:p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-amber-500 text-slate-950 text-[11px] font-black flex items-center justify-center shrink-0">
                  1
                </span>
                <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                  <span>ご負担0円で応援！おすすめ商品経由でお買い物</span>
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-400/40 text-amber-950 dark:text-amber-200 text-[10px] font-black">
                    <Sparkles className="w-2.5 h-2.5" />
                    追加費用なし
                  </span>
                </h3>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                当サイトの「おすすめ商品・必携品カタログ」経由で楽天市場などのお買い物をしていただくと、購入者様のご負担0円のまま、チームの遠征・レース活動費やサイト維持費の応援になります。
              </p>
              <button
                type="button"
                onClick={handleOpenCatalogWithClose}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-xs font-black transition-all shadow-xs cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                <span>おすすめ商品を見て応援する</span>
              </button>
            </div>

            {/* ② 仲間にシェア */}
            <div className="rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/25 p-3.5 sm:p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-sky-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">
                  2
                </span>
                <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                  仲間にシェアしてアウトドア仲間を増やす
                </h3>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                このサイトを仲間やSNSで紹介していただけると、大会に参加する人が増え、日本のアウトドアシーンがさらに盛り上がります！
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black transition-colors cursor-pointer border ${
                    copiedUrl
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-600'
                  }`}
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>URLをコピーしました！</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="w-3.5 h-3.5" />
                      <span>URLをコピーしてシェア</span>
                    </>
                  )}
                </button>

                <a
                  href={lineShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#06C755] hover:bg-[#05b34c] text-white text-xs font-black transition-colors shadow-2xs"
                >
                  <span>LINEでシェア</span>
                  <ExternalLink className="w-3 h-3 opacity-85" />
                </a>

                <a
                  href={fbShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1877F2] hover:bg-[#166fe5] text-white text-xs font-black transition-colors shadow-2xs"
                >
                  <span>Facebookでシェア</span>
                  <ExternalLink className="w-3 h-3 opacity-85" />
                </a>

                <a
                  href={xShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition-colors border border-slate-700"
                >
                  <span>𝕏 Xでシェアする</span>
                  <ExternalLink className="w-3 h-3 opacity-80" />
                </a>
              </div>
            </div>

            {/* ③ チーム公式サイト */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50 p-3.5 sm:p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-teal-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">
                  3
                </span>
                <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                  チーム公式サイト（高知ナビゲーションゲーム）を見る
                </h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Bけもの道の活動や開催イベント（高知ナビゲーションゲーム）はこちらからご覧いただけます。
              </p>
              <a
                href="https://kochi-navigms.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-600 text-white text-xs font-black transition-colors shadow-xs"
              >
                <Compass className="w-3.5 h-3.5 shrink-0" />
                <span>アドベンチャーチーム Bけもの道 公式サイトへ</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
