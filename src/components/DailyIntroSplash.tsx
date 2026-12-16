import React, { useEffect, useRef, useState } from 'react';

interface DailyIntroSplashProps {
  bgUrl: string;
  sceneryUrl?: string;
  placeLabel: string;
  eventTitle?: string;
  dataVersion?: string;
  mode?: 'opening' | 'scenery';
  replayKey?: number;
  onActiveChange?: (active: boolean) => void;
}

type IntroPhase = 'hidden' | 'preloading' | 'playing' | 'skipping';

const STORAGE_KEY = 'race_hub_intro_seen_date';
const VERSION_STORAGE_KEY = 'race_hub_intro_seen_version';
const FALLBACK_BG_PATH = 'hero-bg/Openning.jpeg';

declare global {
  interface Window {
    __introBootTimer?: number;
  }
}

/**
 * 日本時間（JST）の本日の日付文字列（YYYY-MM-DD）を返す
 */
function getJstTodayIso(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * 初回マウント時にオープニング演出を再生すべきか判定する
 * （データ更新・ビルド更新後、最初に開くときは必ず再生する）
 */
function shouldPlayOnMount(dataVersion?: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    // テスト・確認用クエリ ?intro=1 がある場合は常に再生
    const params = new URLSearchParams(window.location.search);
    if (params.get('intro') === '1') return true;
    if (dataVersion) {
      return localStorage.getItem(VERSION_STORAGE_KEY) !== dataVersion;
    }
    return localStorage.getItem(STORAGE_KEY) !== getJstTodayIso();
  } catch {
    return false;
  }
}

/**
 * データ更新後の初回アクセス時に、PC・スマホ共通でオープニング画像を一瞬表示する演出
 */
export const DailyIntroSplash: React.FC<DailyIntroSplashProps> = ({
  bgUrl,
  sceneryUrl,
  placeLabel,
  eventTitle,
  dataVersion,
  mode = 'opening',
  replayKey = 0,
  onActiveChange,
}) => {
  const targetUrl = mode === 'scenery' && sceneryUrl ? sceneryUrl : bgUrl;
  const [phase, setPhase] = useState<IntroPhase>(() => (shouldPlayOnMount(dataVersion) ? 'preloading' : 'hidden'));
  const [runId, setRunId] = useState<number>(0);
  const [activeBgUrl, setActiveBgUrl] = useState<string>(targetUrl);
  const [showPreloadHint, setShowPreloadHint] = useState<boolean>(false);

  const fallbackBgUrl = `${import.meta.env.BASE_URL || '/'}${FALLBACK_BG_PATH}`;
  const imgRef = useRef<HTMLImageElement | null>(null);
  const prevReplayKeyRef = useRef<number>(replayKey);
  const finishTimerRef = useRef<number | null>(null);
  const skipTimerRef = useRef<number | null>(null);
  const seenTimerRef = useRef<number | null>(null);
  const onActiveChangeRef = useRef(onActiveChange);
  onActiveChangeRef.current = onActiveChange;

  const clearAllTimers = () => {
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    if (skipTimerRef.current !== null) {
      window.clearTimeout(skipTimerRef.current);
      skipTimerRef.current = null;
    }
    if (seenTimerRef.current !== null) {
      window.clearTimeout(seenTimerRef.current);
      seenTimerRef.current = null;
    }
  };

  // HTML側の初期暗幕を、playing または hidden に遷移したタイミングでシームレスに除去する
  useEffect(() => {
    if (phase === 'preloading') return;
    try {
      if (typeof window.__introBootTimer === 'number') {
        window.clearTimeout(window.__introBootTimer);
        window.__introBootTimer = undefined;
      }
      document.documentElement.removeAttribute('data-intro-boot');
      document.getElementById('initial-intro-curtain')?.remove();
    } catch {}
  }, [phase]);

  // 演出のアクティブ状態を親へ通知（裏側の自動カルーセル等を一時停止させるため）
  useEffect(() => {
    onActiveChangeRef.current?.(phase !== 'hidden');
  }, [phase]);

  // アンマウント時は確実に非アクティブ通知を戻す
  useEffect(() => {
    return () => {
      onActiveChangeRef.current?.(false);
    };
  }, []);

  // targetUrl の変化に追従
  useEffect(() => {
    setActiveBgUrl(targetUrl);
  }, [targetUrl]);

  // 上部ボタン等の手動再再生トリガー検知
  useEffect(() => {
    if (replayKey > prevReplayKeyRef.current) {
      prevReplayKeyRef.current = replayKey;
      clearAllTimers();
      setActiveBgUrl(targetUrl);
      setShowPreloadHint(false);
      setRunId((prev) => prev + 1);
      setPhase('preloading');
    }
  }, [replayKey, targetUrl]);

  // 実DOM <img> ベースのプリロード＆デコード完了待ち：2フレーム同期で確実に景色を表示してから再生
  useEffect(() => {
    if (phase !== 'preloading') {
      setShowPreloadHint(false);
      return;
    }

    let cancelled = false;
    let triggered = false;
    let raf1: number | null = null;
    let raf2: number | null = null;

    const triggerPlay = () => {
      if (cancelled || triggered) return;
      triggered = true;
      raf1 = requestAnimationFrame(() => {
        if (cancelled) return;
        setShowPreloadHint(false);
        setPhase('playing');
      });
    };

    const handleDomImageReady = () => {
      triggerPlay();
    };

    const hintTimer = window.setTimeout(() => {
      if (!cancelled && !triggered) {
        setShowPreloadHint(true);
      }
    }, 350);

    const switchToFallbackOrPlay = () => {
      if (cancelled || triggered) return;
      if (activeBgUrl !== fallbackBgUrl) {
        setActiveBgUrl(fallbackBgUrl);
      } else {
        triggerPlay();
      }
    };

    const imgEl = imgRef.current;
    if (imgEl && imgEl.complete) {
      if (imgEl.naturalWidth > 0) {
        handleDomImageReady();
      } else {
        switchToFallbackOrPlay();
      }
    }

    const fallbackTimer = window.setTimeout(() => {
      if (cancelled || triggered) return;
      const curImg = imgRef.current;
      if (curImg && curImg.complete && curImg.naturalWidth > 0) {
        handleDomImageReady();
      } else if (activeBgUrl !== fallbackBgUrl) {
        setActiveBgUrl(fallbackBgUrl);
      } else {
        triggerPlay();
      }
    }, 1200);

    return () => {
      cancelled = true;
      window.clearTimeout(hintTimer);
      window.clearTimeout(fallbackTimer);
      if (raf1 !== null) cancelAnimationFrame(raf1);
      if (raf2 !== null) cancelAnimationFrame(raf2);
    };
  }, [phase, activeBgUrl, fallbackBgUrl, runId]);

  // 再生開始から1200ms経過後に当日再生済みとして記録（起動直後の自動リロードと競合して未再生既読になる事故を防止）
  useEffect(() => {
    if (phase !== 'playing') return;

    seenTimerRef.current = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, getJstTodayIso());
        if (dataVersion) localStorage.setItem(VERSION_STORAGE_KEY, dataVersion);
      } catch {}
      seenTimerRef.current = null;
    }, 1200);

    finishTimerRef.current = window.setTimeout(() => {
      setPhase('hidden');
      finishTimerRef.current = null;
    }, 2850);

    return () => {
      if (seenTimerRef.current !== null) {
        window.clearTimeout(seenTimerRef.current);
        seenTimerRef.current = null;
      }
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
        finishTimerRef.current = null;
      }
    };
  }, [phase, runId, dataVersion]);

  // 実DOM <img> の onLoad / onError ハンドラ
  const handleImgLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (phase !== 'preloading') return;
    const imgEl = e.currentTarget;
    if (imgEl.naturalWidth <= 0) return;
    requestAnimationFrame(() => {
      setShowPreloadHint(false);
      setPhase((prev) => (prev === 'preloading' ? 'playing' : prev));
    });
  };

  const handleImgError = () => {
    if (phase !== 'preloading') return;
    if (activeBgUrl !== fallbackBgUrl) {
      setActiveBgUrl(fallbackBgUrl);
    } else {
      setPhase('playing');
    }
  };

  // タップ・クリック・Escapeキーによる即スキップ
  const handleSkip = () => {
    if (phase === 'hidden' || phase === 'skipping') return;
    clearAllTimers();
    try {
      localStorage.setItem(STORAGE_KEY, getJstTodayIso());
      if (dataVersion) localStorage.setItem(VERSION_STORAGE_KEY, dataVersion);
    } catch {}
    setPhase('skipping');
    skipTimerRef.current = window.setTimeout(() => {
      setPhase('hidden');
      skipTimerRef.current = null;
    }, 220);
  };

  useEffect(() => {
    if (phase === 'hidden') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleSkip();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    return () => clearAllTimers();
  }, []);

  if (phase === 'hidden') return null;

  const isPlaying = phase === 'playing';
  const isSkipping = phase === 'skipping';
  const isScenery = mode === 'scenery';

  return (
    <div
      key={runId}
      role="dialog"
      aria-label="アウトドアレースハブ（OUTDOOR RACE HUB）オープニング"
      onClick={handleSkip}
      className={`fixed inset-0 h-[100dvh] z-[9999] select-none overflow-hidden cursor-pointer transition-opacity duration-200 ${
        isSkipping ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* 外側シネマティック暗幕（オープニングは和紙ベース、日替わり背景はダークベース） */}
      <div
        className={`absolute inset-0 ${isScenery ? 'bg-[#060b14]' : 'bg-[#f5f3ed]'} ${
          isPlaying ? 'intro-gpu-layer animate-intro-curtain' : ''
        }`}
      >
        <div
          className={`absolute inset-0 overflow-hidden pointer-events-none ${
            isPlaying ? 'intro-gpu-layer animate-intro-scenery-fade' : 'opacity-[0.001]'
          }`}
        >
          <div
            className={`w-full h-full flex items-center justify-center ${
              isPlaying && !prefersReducedMotion() ? 'intro-gpu-layer animate-intro-scenery-motion' : ''
            }`}
          >
            <img
              ref={imgRef}
              src={activeBgUrl}
              alt={isScenery ? placeLabel : 'Bけもの道 オープニング'}
              loading="eager"
              decoding="async"
              onLoad={handleImgLoad}
              onError={handleImgError}
              {...({ fetchpriority: 'high' } as React.ImgHTMLAttributes<HTMLImageElement>)}
              className={`w-full h-full object-center ${isScenery ? 'object-cover' : 'object-contain'}`}
            />
            {isScenery && (
              <>
                <div className="absolute inset-0 bg-slate-950/25" />
                <div className="absolute inset-0 bg-gradient-to-b from-slate-950/45 via-transparent to-slate-950/75" />
              </>
            )}
          </div>
        </div>

        {/* 日替わり背景モード時のみ：開催地キャプションを表示 */}
        {isScenery && (
          <div
            className={`absolute inset-x-0 bottom-12 sm:bottom-16 px-4 pointer-events-none ${
              isPlaying ? 'intro-gpu-layer animate-intro-caption-exit' : 'opacity-0'
            }`}
          >
            <div
              style={{ textShadow: '0 2px 16px rgba(0, 0, 0, 0.7)' }}
              className={`flex flex-col items-center text-center ${
                isPlaying ? 'intro-gpu-layer animate-intro-caption-enter' : ''
              }`}
            >
              <span className="text-[10px] sm:text-xs font-bold tracking-[0.3em] uppercase text-teal-200">
                TODAY&apos;S FIELD
              </span>
              <p className="mt-1 text-lg sm:text-2xl font-black tracking-wide text-white">
                {placeLabel}
              </p>
              {eventTitle && (
                <p className="mt-0.5 text-[11px] sm:text-xs text-white/90 font-medium truncate max-w-[88vw]">
                  {eventTitle}
                </p>
              )}
            </div>
          </div>
        )}

        {/* 低速回線時（350ms以上待機）のみ表示する控えめなロードインジケーター */}
        {phase === 'preloading' && showPreloadHint && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 pointer-events-none animate-pulse">
            <div className={`w-6 h-6 rounded-full border-2 animate-spin ${isScenery ? 'border-teal-300/25 border-t-teal-300' : 'border-slate-400/35 border-t-slate-700'}`} />
            <span className={`text-[10px] font-bold tracking-[0.28em] uppercase ${isScenery ? 'text-teal-200/85' : 'text-slate-600'}`}>
              LOADING...
            </span>
          </div>
        )}

        {/* 右下：タップで即スキップヒント */}
        <div className="fixed bottom-5 right-5 pointer-events-none">
          <span className="inline-block px-2.5 py-1 rounded-full bg-slate-900/70 border border-slate-700/30 text-white text-[10px] font-bold">
            タップでスキップ
          </span>
        </div>
      </div>
    </div>
  );
};
