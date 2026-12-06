import React, { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';

/**
 * 画面右下に常駐し、スクロール後にクリックすると一番上へスムーズに戻るフローティングボタン
 */
export const ScrollToTopButton: React.FC = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setVisible(window.scrollY > 300);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleScrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!visible) return null;

  return (
    <button
      type="button"
      onClick={handleScrollToTop}
      aria-label="一番上へ戻る"
      title="一番上へ戻る"
      className="fixed bottom-4 right-3 sm:bottom-6 sm:right-5 z-40 inline-flex items-center gap-1 px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-full bg-teal-700/90 hover:bg-teal-600 active:scale-95 text-white font-black text-xs sm:text-sm shadow-lg shadow-slate-900/30 border border-teal-400/50 backdrop-blur-xs transition-all cursor-pointer select-none"
    >
      <ArrowUp className="w-4 h-4 stroke-[2.6]" />
      <span className="hidden sm:inline">TOPへ</span>
    </button>
  );
};
