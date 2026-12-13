import React, { useMemo } from 'react';
import { Compass, ExternalLink, Bike, ArrowRight, Mountain, Sparkles, Crown, Check, X, Globe, Ban } from 'lucide-react';
import { FilterState, RaceEvent } from '../types';

interface ToretoreBannerProps {
  events?: RaceEvent[];
  filters?: FilterState;
  onFilterAdventure: () => void;
  onFilterFeature?: (category: string, featureTag: string, region?: string) => void;
}

const isArwsEvent = (e: RaceEvent): boolean =>
  Boolean(
    e.elements?.some((x) => /arws|arwc|世界選手権|ワールドシリーズ/i.test(x)) ||
      /arws|arwc|magnificent|qualifier/i.test(e.title) ||
      e.id.startsWith('arws-') ||
      e.id.startsWith('arwc-')
  );

const isToretoreEvent = (e: RaceEvent): boolean =>
  Boolean(e.id.startsWith('toretore-') || e.id.includes('rogaining') || e.category === 'adventure');

const is100MileEvent = (e: RaceEvent): boolean =>
  Boolean(e.elements?.includes('100マイル') || e.distance_km >= 155);

/** 大会タイトルからカード表示用の簡潔な大会名を抽出 */
function formatShortRaceName(title: string, maxLen = 22): string {
  let s = title
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/~[^~]+~/g, '')
    .replace(/第\d+回\s*/g, '')
    .replace(/トレニックワールド\s*100mile\s*&\s*100km\s*in\s*/gi, '')
    .replace(/Adventure\s*Race/gi, '')
    .replace(/\s*by\s*UTMB®?/gi, ' UTMB')
    .replace(/Ultra-Trail\s+UTMB/gi, 'UTMB')
    .replace(/トレイルランニングレース|トレイルラン大会|トレイルラン|フルマラソン全国大会|国際ハーフマラソン/g, '')
    .replace(/\b20\d{2}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > maxLen) {
    s = `${s.slice(0, maxLen - 1).trim()}…`;
  }
  return s || title.slice(0, maxLen);
}

/** 優先パターンに合致する順に代表大会を選択 */
function pickFeaturedEvents(list: RaceEvent[], priorityPatterns: RegExp[], limit: number): RaceEvent[] {
  const picked: RaceEvent[] = [];
  const usedIds = new Set<string>();

  for (const pat of priorityPatterns) {
    if (picked.length >= limit) break;
    const found = list.find((e) => !usedIds.has(e.id) && pat.test(e.title));
    if (found) {
      picked.push(found);
      usedIds.add(found.id);
    }
  }
  for (const e of list) {
    if (picked.length >= limit) break;
    if (!usedIds.has(e.id)) {
      picked.push(e);
      usedIds.add(e.id);
    }
  }
  return picked;
}

export const ToretoreBanner: React.FC<ToretoreBannerProps> = ({
  events = [],
  filters,
  onFilterAdventure,
  onFilterFeature,
}) => {
  // 最新の events.json 登録情報をもとに4区分の件数・代表大会を動的集計
  const summary = useMemo(() => {
    const arAll = events.filter(isToretoreEvent);
    const domesticAr = arAll.filter((e) => !isArwsEvent(e));
    const arPicked = pickFeaturedEvents(
      domesticAr,
      [
        /とれとれ/,
        /NXPD\s*MiNi\s*\+/i,
        /NXPD\s*WHITE/i,
        /やんばる/,
        /白石マウンテンマラソン/,
        /城崎温泉/,
        /NXPD\s*2027/i,
        /別所線/,
      ],
      6
    );
    const arNames = Array.from(new Set(arPicked.map((e) => formatShortRaceName(e.title, 18)))).slice(0, 5);

    const mileAll = events.filter(is100MileEvent);
    const trail100All = mileAll.filter((e) => e.category === 'trail');
    const milePicked = pickFeaturedEvents(
      trail100All.length > 0 ? trail100All : mileAll,
      [
        /Mt\.FUJI/i,
        /Hiroshima/i,
        /TAMBA100/i,
        /DEEP JAPAN/i,
        /ONTAKE100/i,
        /LAKE BIWA/i,
        /彩の国/,
        /クマン100/,
        /奥信濃100/,
        /塩屋三山/,
      ],
      8
    );
    const mileShortNames = Array.from(new Set(milePicked.map((e) => formatShortRaceName(e.title, 18))));
    const mileHeadingNames = mileShortNames.slice(0, 3);
    const mileBodyNames = mileShortNames.slice(3, 8);

    const chugokuAll = events.filter((e) => e.region === '中国');
    const shikokuAll = events.filter((e) => e.region === '四国');
    const chugokuPicked = pickFeaturedEvents(
      chugokuAll,
      [/Hiroshima/i, /クマン100/, /鳥取マラソン/, /WAKE ALPS/i, /やまなみ街道/, /備中とと道/],
      4
    );
    const shikokuPicked = pickFeaturedEvents(
      shikokuAll,
      [/千羽海崖/, /高知龍馬/, /善通寺五岳山/, /とくしまマラソン/, /愛媛マラソン/, /鷹羽ヶ森/],
      4
    );
    const chushikokuNames = Array.from(
      new Set([
        ...chugokuPicked.slice(0, 3).map((e) => formatShortRaceName(e.title, 15)),
        ...shikokuPicked.slice(0, 3).map((e) => formatShortRaceName(e.title, 15)),
      ])
    );

    const arwsAll = events.filter(isArwsEvent);
    const arwsNames = arwsAll.slice(0, 5).map((e) => {
      const name = formatShortRaceName(e.title, 18);
      return e.prefecture ? `${name}(${e.prefecture})` : name;
    });

    return {
      arTotalCount: arAll.length,
      domesticArCount: domesticAr.length,
      arBodyText:
        arNames.length > 0
          ? `${arNames.join('・')} 等、国内${domesticAr.length}件＋世界戦を収録！`
          : 'とれとれバイク・NXPD・ロゲイニングなど国内外のアドベンチャー大会を網羅。',
      mileAllCount: mileAll.length,
      trail100Count: trail100All.length,
      mileHeadingText:
        mileHeadingNames.length > 0
          ? `${mileHeadingNames.join('・')} ほか`
          : 'Mt.FUJI100・Hiroshima UTMB・TAMBA100 ほか',
      mileBodyText:
        mileBodyNames.length > 0
          ? `${mileBodyNames.join('・')} 等、全${mileAll.length}件（トレイル${trail100All.length}件）を収録！`
          : `国内主要100マイル＆超長距離レース全${mileAll.length}件を網羅！`,
      chugokuCount: chugokuAll.length,
      shikokuCount: shikokuAll.length,
      chushikokuBodyText:
        chushikokuNames.length > 0
          ? `${chushikokuNames.join('・')}など、中国${chugokuAll.length}件・四国${shikokuAll.length}件を網羅。`
          : '中国地方・四国地方のトレイル＆マラソン主要大会を網羅。',
      arwsCount: arwsAll.length,
      arwsBodyText:
        arwsNames.length > 0
          ? `${arwsNames.join('・')} ほか4日以上の極限遠征全${arwsAll.length}戦！`
          : '世界最高峰ARWSワールドシリーズ＆ARWC世界選手権の4日以上遠征レースを収録！',
    };
  }, [events]);
  // 4つのカードの3ステート判定（通常 ➔ 抽出 ➔ 除外）
  // 1. とれとれ・AR
  const isAdventureInclude =
    filters?.featureTag === 'toretore' && filters?.featureMode !== 'exclude';
  const isAdventureExclude =
    filters?.featureTag === 'toretore' && filters?.featureMode === 'exclude';

  // 2. 100マイル
  const is100MileInclude =
    filters?.featureTag === '100mile' && filters?.featureMode !== 'exclude';
  const is100MileExclude =
    filters?.featureTag === '100mile' && filters?.featureMode === 'exclude';

  // 3. 中国・四国
  const isChugokuInclude = filters?.region === '中国' && filters?.regionMode !== 'exclude';
  const isChugokuExclude = filters?.region === '中国' && filters?.regionMode === 'exclude';
  const isShikokuInclude = filters?.region === '四国' && filters?.regionMode !== 'exclude';
  const isShikokuExclude = filters?.region === '四国' && filters?.regionMode === 'exclude';
  const isRegionCardActive = isChugokuInclude || isChugokuExclude || isShikokuInclude || isShikokuExclude;

  // 4. ARWS & ARWC
  const isArwsInclude =
    filters?.featureTag === 'arws' && filters?.featureMode !== 'exclude';
  const isArwsExclude =
    filters?.featureTag === 'arws' && filters?.featureMode === 'exclude';

  return (
    <div className="space-y-2 sm:space-y-4">
      {/* セクション見出し */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
        <div className="flex items-center gap-2">
          <span className="w-1.5 sm:w-2 h-5 sm:h-6 rounded-full bg-teal-700 dark:bg-teal-400" />
          <h2 className="text-sm sm:text-xl font-black tracking-tight text-slate-950 dark:text-white">
            注目の競技カテゴリー・主要大会クイック抽出
          </h2>
          <span className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 hidden sm:inline">
            — 国内外主要アドベンチャー・100マイル・中四国エリア（※押すたびに［これのみ表示］➔［これを除外］➔［元通り］に切り替わります）
          </span>
        </div>

        <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 py-0.5 overflow-x-auto w-full sm:w-auto no-scrollbar">
          <span className="text-[11px] sm:text-xs font-black text-slate-500 dark:text-slate-400 shrink-0 mr-0.5">
            情報元:
          </span>

          <a
            href="https://arworldseries.com/races"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-black text-indigo-900 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1 rounded-full border border-indigo-300 dark:border-indigo-700 shadow-2xs hover:bg-indigo-100 transition-all shrink-0"
            title="ARWS (Adventure Racing World Series) 公式"
          >
            <Globe className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
            <span>ARWS公式</span>
            <ExternalLink className="w-2.5 h-2.5 opacity-60" />
          </a>

          <a
            href="https://runnet.jp/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-black text-blue-900 dark:text-blue-200 bg-blue-50 dark:bg-blue-950/60 px-2.5 py-1 rounded-full border border-blue-300 dark:border-blue-700 shadow-2xs hover:bg-blue-100 transition-all shrink-0"
            title="RUNNET（ランネット）"
          >
            <span className="w-2 h-2 rounded-full bg-blue-600" />
            <span>RUNNET</span>
            <ExternalLink className="w-2.5 h-2.5 opacity-60" />
          </a>

          <a
            href="https://moshicom.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-black text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 rounded-full border border-emerald-300 dark:border-emerald-700 shadow-2xs hover:bg-emerald-100 transition-all shrink-0"
            title="e-moshicom（モシコム）"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-600" />
            <span>モシコム</span>
            <ExternalLink className="w-2.5 h-2.5 opacity-60" />
          </a>

          <a
            href="https://www.sportsentry.ne.jp/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-black text-orange-900 dark:text-orange-200 bg-orange-50 dark:bg-orange-950/60 px-2.5 py-1 rounded-full border border-orange-300 dark:border-orange-700 shadow-2xs hover:bg-orange-100 transition-all shrink-0"
            title="スポーツエントリー"
          >
            <span className="w-2 h-2 rounded-full bg-orange-600" />
            <span>スポエン</span>
            <ExternalLink className="w-2.5 h-2.5 opacity-60" />
          </a>

          <a
            href="https://cycle.spoen.jp/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-black text-sky-900 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/60 px-2.5 py-1 rounded-full border border-sky-300 dark:border-sky-700 shadow-2xs hover:bg-sky-100 transition-all shrink-0"
            title="スポエンCYCLE（サイクル専門）"
          >
            <Bike className="w-3 h-3 text-sky-600 dark:text-sky-400" />
            <span>スポエンCYCLE</span>
            <ExternalLink className="w-2.5 h-2.5 opacity-60" />
          </a>

          <a
            href="http://toretore.web.fc2.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-black text-amber-900 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/60 px-2.5 py-1 rounded-full border border-amber-300 dark:border-amber-700 shadow-2xs hover:bg-amber-200 transition-all shrink-0"
            title="とれとれバイク関西 公式HP"
          >
            <Compass className="w-3 h-3 text-amber-700" />
            <span>とれとれバイク</span>
            <ExternalLink className="w-2.5 h-2.5 opacity-60" />
          </a>

          <a
            href="https://kochi-navigms.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-black text-teal-900 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 px-2.5 py-1 rounded-full border border-teal-300 dark:border-teal-800 shadow-2xs hover:bg-teal-100 transition-all shrink-0"
            title="ナビゲーションゲーム（kochi-navigms.com）"
          >
            <Compass className="w-3 h-3 text-teal-700" />
            <span>ナビゲーム</span>
            <ExternalLink className="w-2.5 h-2.5 opacity-60" />
          </a>

          <a
            href="https://www.outdoor-sports.info/races-events"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-black text-rose-900 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 px-2.5 py-1 rounded-full border border-rose-300 dark:border-rose-700 shadow-2xs hover:bg-rose-100 transition-all shrink-0"
            title="人力企画（OUTDOOR SPORTS SQUARE）レース・イベント"
          >
            <Mountain className="w-3 h-3 text-rose-600 dark:text-rose-400" />
            <span>人力企画</span>
            <ExternalLink className="w-2.5 h-2.5 opacity-60" />
          </a>

          <a
            href="https://adventure1series.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-black text-violet-900 dark:text-violet-200 bg-violet-50 dark:bg-violet-950/60 px-2.5 py-1 rounded-full border border-violet-300 dark:border-violet-700 shadow-2xs hover:bg-violet-100 transition-all shrink-0"
            title="Adventure 1（アドベンチャーレース A1シリーズ）公式"
          >
            <Globe className="w-3 h-3 text-violet-600 dark:text-violet-400" />
            <span>A1シリーズ</span>
            <ExternalLink className="w-2.5 h-2.5 opacity-60" />
          </a>

          <a
            href="https://trailrunner.jp/taikai.html"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-black text-lime-900 dark:text-lime-200 bg-lime-50 dark:bg-lime-950/60 px-2.5 py-1 rounded-full border border-lime-300 dark:border-lime-700 shadow-2xs hover:bg-lime-100 transition-all shrink-0"
            title="トレイルランナー.JP（国内・海外トレイルランニング大会情報）"
          >
            <Mountain className="w-3 h-3 text-lime-700 dark:text-lime-400" />
            <span>トレイルランナー.JP</span>
            <ExternalLink className="w-2.5 h-2.5 opacity-60" />
          </a>

          <a
            href="https://www.a-extremo.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-black text-cyan-900 dark:text-cyan-200 bg-cyan-50 dark:bg-cyan-950/60 px-2.5 py-1 rounded-full border border-cyan-300 dark:border-cyan-700 shadow-2xs hover:bg-cyan-100 transition-all shrink-0"
            title="有限会社エクストレモ 公式HP（エクストリームシリーズ等）"
          >
            <Compass className="w-3 h-3 text-cyan-700 dark:text-cyan-400" />
            <span>エクストレモ</span>
            <ExternalLink className="w-2.5 h-2.5 opacity-60" />
          </a>
        </div>
      </div>

      {/* スマホ専用：5つのコンパクトボタン（2列グリッドで縦幅を大幅圧縮・3ステート対応） */}
      <div className="grid grid-cols-2 gap-1.5 lg:hidden w-full">
        {/* 黄色: とれとれバイク・読図・AR */}
        <button
          type="button"
          onClick={onFilterAdventure}
          className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border-2 flex items-center justify-between text-left transition-all cursor-pointer select-none ${
            isAdventureInclude
              ? 'bg-amber-400 text-slate-950 border-amber-500 shadow-sm font-black'
              : isAdventureExclude
              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border-rose-500 font-black'
              : 'bg-amber-50/95 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-800 hover:bg-amber-100 font-bold'
          }`}
        >
          <span className={`font-black text-[11px] truncate ${isAdventureExclude ? 'line-through opacity-85' : ''}`}>
            🧭 とれとれ・AR ({summary.arTotalCount})
          </span>
          <span className="text-[10px] font-black shrink-0 ml-1">
            {isAdventureInclude ? '✓' : isAdventureExclude ? '✕' : '→'}
          </span>
        </button>

        {/* 赤色: 国内100マイル */}
        <button
          type="button"
          onClick={() => onFilterFeature && onFilterFeature('all', '100mile')}
          className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border-2 flex items-center justify-between text-left transition-all cursor-pointer select-none ${
            is100MileInclude
              ? 'bg-rose-600 text-white border-rose-700 shadow-sm font-black'
              : is100MileExclude
              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border-rose-500 font-black'
              : 'bg-rose-50/95 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 border-rose-300 dark:border-rose-800 hover:bg-rose-100 font-bold'
          }`}
        >
          <span className={`font-black text-[11px] truncate ${is100MileExclude ? 'line-through opacity-85' : ''}`}>
            👑 国内100マイル ({summary.trail100Count})
          </span>
          <span className="text-[10px] font-black shrink-0 ml-1">
            {is100MileInclude ? '✓' : is100MileExclude ? '✕' : '→'}
          </span>
        </button>

        {/* 緑色: 中国5県 */}
        <button
          type="button"
          onClick={() => onFilterFeature && onFilterFeature('all', 'all', '中国')}
          className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border-2 flex items-center justify-between text-left transition-all cursor-pointer select-none ${
            isChugokuInclude
              ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm font-black'
              : isChugokuExclude
              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border-rose-500 font-black'
              : 'bg-emerald-50/95 dark:bg-emerald-900/65 text-emerald-950 dark:text-emerald-100 border-emerald-300 dark:border-emerald-500/70 hover:bg-emerald-100 dark:hover:bg-emerald-800/75 font-bold'
          }`}
        >
          <span className={`text-[11px] font-black truncate ${isChugokuExclude ? 'line-through' : ''}`}>
            ⛰️ 中国5県 ({summary.chugokuCount})
          </span>
          <span className="text-[10px] font-black shrink-0 ml-1">
            {isChugokuInclude ? '✓' : isChugokuExclude ? '✕' : '→'}
          </span>
        </button>

        {/* 青色: 四国4県 */}
        <button
          type="button"
          onClick={() => onFilterFeature && onFilterFeature('all', 'all', '四国')}
          className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border-2 flex items-center justify-between text-left transition-all cursor-pointer select-none ${
            isShikokuInclude
              ? 'bg-sky-600 text-white border-sky-700 shadow-sm font-black'
              : isShikokuExclude
              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border-rose-500 font-black'
              : 'bg-sky-50/95 dark:bg-sky-900/65 text-sky-950 dark:text-sky-100 border-sky-300 dark:border-sky-500/70 hover:bg-sky-100 dark:hover:bg-sky-800/75 font-bold'
          }`}
        >
          <span className={`text-[11px] font-black truncate ${isShikokuExclude ? 'line-through' : ''}`}>
            ⛰️ 四国4県 ({summary.shikokuCount})
          </span>
          <span className="text-[10px] font-black shrink-0 ml-1">
            {isShikokuInclude ? '✓' : isShikokuExclude ? '✕' : '→'}
          </span>
        </button>

        {/* 藍色: ARWS & ARWC 世界最高峰 */}
        <button
          type="button"
          onClick={() => onFilterFeature && onFilterFeature('adventure', 'arws')}
          className={`col-span-2 min-h-[38px] px-3 py-1.5 rounded-xl border-2 flex items-center justify-between text-left transition-all cursor-pointer select-none ${
            isArwsInclude
              ? 'bg-indigo-600 text-white border-indigo-700 shadow-sm font-black'
              : isArwsExclude
              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border-rose-500 font-black'
              : 'bg-indigo-50/95 dark:bg-indigo-900/65 text-indigo-950 dark:text-indigo-100 border-indigo-300 dark:border-indigo-500/70 hover:bg-indigo-100 dark:hover:bg-indigo-800/75 font-bold'
          }`}
        >
          <span className={`font-black text-[11px] truncate ${isArwsExclude ? 'line-through opacity-85' : ''}`}>
            🌍 ARWS・ARWC 世界最高峰（全{summary.arwsCount}戦）
          </span>
          <span className="text-[10px] font-black shrink-0 ml-2">
            {isArwsInclude ? '✓ 抽出中' : isArwsExclude ? '✕ 除外中' : '抽出 →'}
          </span>
        </button>
      </div>

      {/* PC表示：4連ビジュアルピックアップカード（3ステート対応） */}
      <div className="hidden lg:grid grid-cols-4 gap-4">
        {/* カード1: とれとれバイク＆AR関西・全国アドベンチャー特集 */}
        <div
          onClick={onFilterAdventure}
          className={`group relative rounded-2xl overflow-hidden border-2 transition-all cursor-pointer bg-gradient-to-br from-slate-900 via-slate-850 to-amber-950 text-white p-5 flex flex-col justify-between min-h-[225px] select-none ${
            isAdventureInclude
              ? 'border-amber-400 ring-4 ring-amber-500/40 shadow-xl scale-[1.01]'
              : isAdventureExclude
              ? 'border-rose-500 ring-4 ring-rose-500/40 shadow-xl scale-[1.01] bg-gradient-to-br from-slate-950 via-rose-950 to-slate-900'
              : 'border-slate-800 shadow-sm hover:shadow-md hover:border-slate-700'
          }`}
          title={
            isAdventureInclude
              ? '現在抽出中（クリックで除外に切り替え）'
              : isAdventureExclude
              ? '現在除外中（クリックで解除・元通り）'
              : 'クリックでアドベンチャー＆読図大会を抽出'
          }
        >
          <div className="absolute -right-8 -bottom-8 w-32 h-32 bg-amber-500/20 rounded-full blur-2xl pointer-events-none group-hover:scale-125 transition-transform" />

          <div>
            <div className="flex items-center justify-between gap-1.5 mb-2">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-black transition-colors ${
                  isAdventureInclude
                    ? 'bg-amber-300 text-slate-950 shadow-xs'
                    : isAdventureExclude
                    ? 'bg-rose-500 text-white shadow-xs'
                    : 'bg-amber-400 text-slate-950'
                }`}
              >
                {isAdventureInclude ? (
                  <Check className="w-3 h-3 stroke-[3]" />
                ) : isAdventureExclude ? (
                  <Ban className="w-3 h-3 stroke-[3]" />
                ) : (
                  <Sparkles className="w-3 h-3 fill-current" />
                )}
                とれとれ・AR
              </span>

              {isAdventureInclude ? (
                <span className="text-[10px] font-black bg-amber-500 text-slate-950 px-2 py-0.5 rounded-full flex items-center gap-0.5 shadow-xs animate-pulse">
                  <span>① 抽出中（次:除外）</span>
                </span>
              ) : isAdventureExclude ? (
                <span className="text-[10px] font-black bg-rose-600 text-white px-2 py-0.5 rounded-full flex items-center gap-0.5 shadow-xs animate-pulse">
                  <span>② 除外中（次:元通り）</span>
                </span>
              ) : (
                <span className="text-[11px] font-mono text-amber-300 font-extrabold">2.5万図・全{summary.arTotalCount}件</span>
              )}
            </div>

            <h3 className={`text-sm sm:text-base font-black text-white group-hover:text-amber-300 transition-colors leading-snug ${isAdventureExclude ? 'line-through opacity-75' : ''}`}>
              2.5万分の1地形図で挑む！<br />アドベンチャー＆ロゲイニング
            </h3>

            <p className="text-[12px] text-slate-200 font-medium mt-1.5 line-clamp-2 leading-relaxed">
              {summary.arBodyText}
            </p>
          </div>

          <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-white/15">
            <span
              className={`text-xs font-extrabold flex items-center gap-1 transition-colors ${
                isAdventureInclude
                  ? 'text-white bg-amber-600/60 px-2 py-0.5 rounded-lg border border-amber-400/60'
                  : isAdventureExclude
                  ? 'text-white bg-rose-600/60 px-2 py-0.5 rounded-lg border border-rose-400/60'
                  : 'text-amber-300'
              }`}
            >
              <Bike className="w-3.5 h-3.5" />
              <span>
                {isAdventureInclude ? '除外へ切替 ➔' : isAdventureExclude ? '元通り（解除）' : '一覧へ'}
              </span>
              {isAdventureExclude ? (
                <X className="w-3 h-3 ml-0.5" />
              ) : (
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              )}
            </span>

            <a
              href="http://toretore.web.fc2.com/"
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-[11px] font-extrabold px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-white flex items-center gap-0.5 transition-colors"
            >
              <span>公式HP</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* カード2: 国内100マイル（160km）レース完全網羅 */}
        <div
          onClick={() => onFilterFeature && onFilterFeature('all', '100mile')}
          className={`group relative rounded-2xl overflow-hidden border-2 transition-all cursor-pointer bg-gradient-to-br from-rose-950 via-slate-900 to-amber-950 text-white p-5 flex flex-col justify-between min-h-[225px] select-none ${
            is100MileInclude
              ? 'border-rose-400 ring-4 ring-rose-500/40 shadow-xl scale-[1.01]'
              : is100MileExclude
              ? 'border-rose-500 ring-4 ring-rose-500/40 shadow-xl scale-[1.01] bg-gradient-to-br from-slate-950 via-rose-950 to-slate-900'
              : 'border-slate-800 shadow-sm hover:shadow-md hover:border-slate-700'
          }`}
          title={
            is100MileInclude
              ? '現在100マイル抽出中（クリックで除外に切り替え）'
              : is100MileExclude
              ? '現在100マイル除外中（クリックで解除・元通り）'
              : 'クリックで国内100マイルレースを抽出'
          }
        >
          <div className="absolute -right-8 -bottom-8 w-32 h-32 bg-rose-500/20 rounded-full blur-2xl pointer-events-none group-hover:scale-125 transition-transform" />

          <div>
            <div className="flex items-center justify-between gap-1.5 mb-2">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-black transition-colors ${
                  is100MileInclude
                    ? 'bg-rose-300 text-slate-950 shadow-xs'
                    : is100MileExclude
                    ? 'bg-rose-500 text-white shadow-xs'
                    : 'bg-rose-400 text-slate-950'
                }`}
              >
                {is100MileInclude ? (
                  <Check className="w-3 h-3 stroke-[3]" />
                ) : is100MileExclude ? (
                  <Ban className="w-3 h-3 stroke-[3]" />
                ) : (
                  <Crown className="w-3 h-3 fill-current" />
                )}
                国内100マイル一覧
              </span>

              {is100MileInclude ? (
                <span className="text-[10px] font-black bg-rose-500 text-white px-2 py-0.5 rounded-full flex items-center gap-0.5 shadow-xs animate-pulse">
                  <span>① 抽出中（次:除外）</span>
                </span>
              ) : is100MileExclude ? (
                <span className="text-[10px] font-black bg-rose-600 text-white px-2 py-0.5 rounded-full flex items-center gap-0.5 shadow-xs animate-pulse">
                  <span>② 除外中（次:元通り）</span>
                </span>
              ) : (
                <span className="text-[11px] font-mono text-rose-300 font-extrabold">160km級・{summary.trail100Count}件</span>
              )}
            </div>

            <h3 className={`text-sm sm:text-base font-black text-white group-hover:text-rose-300 transition-colors leading-snug ${is100MileExclude ? 'line-through opacity-75' : ''}`}>
              {summary.mileHeadingText}
            </h3>

            <p className="text-[12px] text-slate-200 font-medium mt-1.5 line-clamp-2 leading-relaxed">
              {summary.mileBodyText}
            </p>
          </div>

          <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-white/15">
            <span
              className={`text-xs font-extrabold flex items-center gap-1 transition-colors ${
                is100MileInclude
                  ? 'text-white bg-rose-600/60 px-2 py-0.5 rounded-lg border border-rose-400/60'
                  : is100MileExclude
                  ? 'text-white bg-rose-600/60 px-2 py-0.5 rounded-lg border border-rose-400/60'
                  : 'text-rose-300'
              }`}
            >
              <Crown className="w-3.5 h-3.5" />
              <span>
                {is100MileInclude ? '除外へ切替 ➔' : is100MileExclude ? '元通り（解除）' : '100マイル表示'}
              </span>
              {is100MileExclude ? (
                <X className="w-3 h-3 ml-0.5" />
              ) : (
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              )}
            </span>
          </div>
        </div>

        {/* カード3: 中国地方＆四国地方 徹底網羅 */}
        <div
          className={`group relative rounded-2xl overflow-hidden border-2 transition-all bg-gradient-to-br from-teal-950 via-slate-900 to-sky-950 text-white p-5 flex flex-col justify-between min-h-[225px] select-none ${
            isRegionCardActive
              ? 'border-emerald-400 ring-4 ring-emerald-500/40 shadow-xl'
              : 'border-slate-800 shadow-sm hover:shadow-md hover:border-slate-700'
          }`}
        >
          <div className="absolute -right-8 -bottom-8 w-32 h-32 bg-teal-500/20 rounded-full blur-2xl pointer-events-none group-hover:scale-125 transition-transform" />

          <div>
            <div className="flex items-center justify-between gap-1.5 mb-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-black bg-emerald-400 text-slate-950">
                ⛰️ 中国＆四国
              </span>

              {isChugokuInclude ? (
                <span className="text-[10px] font-black bg-emerald-500 text-slate-950 px-1.5 py-0.5 rounded-full flex items-center gap-0.5 shadow-xs animate-pulse">
                  <span>中国抽出中</span>
                </span>
              ) : isChugokuExclude ? (
                <span className="text-[10px] font-black bg-rose-600 text-white px-1.5 py-0.5 rounded-full flex items-center gap-0.5 shadow-xs animate-pulse">
                  <span>中国除外中</span>
                </span>
              ) : isShikokuInclude ? (
                <span className="text-[10px] font-black bg-sky-400 text-slate-950 px-1.5 py-0.5 rounded-full flex items-center gap-0.5 shadow-xs animate-pulse">
                  <span>四国抽出中</span>
                </span>
              ) : isShikokuExclude ? (
                <span className="text-[10px] font-black bg-rose-600 text-white px-1.5 py-0.5 rounded-full flex items-center gap-0.5 shadow-xs animate-pulse">
                  <span>四国除外中</span>
                </span>
              ) : (
                <span className="text-[11px] font-mono text-emerald-300 font-extrabold">中国{summary.chugokuCount}・四国{summary.shikokuCount}</span>
              )}
            </div>

            <h3 className="text-sm sm:text-base font-black text-white group-hover:text-emerald-300 transition-colors leading-snug">
              中国5県 ＆ 四国4県<br />地域別主要大会一覧
            </h3>

            <p className="text-[12px] text-slate-200 font-medium mt-1.5 line-clamp-2 leading-relaxed">
              {summary.chushikokuBodyText}
            </p>
          </div>

          <div className="flex items-center justify-between gap-1.5 mt-3 pt-2.5 border-t border-white/15">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onFilterFeature && onFilterFeature('all', 'all', '中国');
              }}
              className={`text-[11px] font-extrabold px-2 py-1 rounded flex items-center gap-0.5 transition-all cursor-pointer ${
                isChugokuInclude
                  ? 'bg-emerald-400 text-slate-950 font-black ring-2 ring-emerald-300 shadow-sm'
                  : isChugokuExclude
                  ? 'bg-rose-600 text-white font-black ring-2 ring-rose-400 shadow-sm'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              }`}
            >
              {isChugokuInclude ? (
                <Check className="w-3 h-3 stroke-[3]" />
              ) : isChugokuExclude ? (
                <Ban className="w-3 h-3 stroke-[3]" />
              ) : (
                <Mountain className="w-3 h-3" />
              )}
              <span>
                {isChugokuInclude ? '中国:除外へ' : isChugokuExclude ? '中国:解除' : `中国地方 (${summary.chugokuCount})`}
              </span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onFilterFeature && onFilterFeature('all', 'all', '四国');
              }}
              className={`text-[11px] font-extrabold px-2 py-1 rounded flex items-center gap-0.5 transition-all cursor-pointer ${
                isShikokuInclude
                  ? 'bg-sky-400 text-slate-950 font-black ring-2 ring-sky-300 shadow-sm'
                  : isShikokuExclude
                  ? 'bg-rose-600 text-white font-black ring-2 ring-rose-400 shadow-sm'
                  : 'bg-sky-400 hover:bg-sky-300 text-slate-950'
              }`}
            >
              {isShikokuInclude ? (
                <Check className="w-3 h-3 stroke-[3]" />
              ) : isShikokuExclude ? (
                <Ban className="w-3 h-3 stroke-[3]" />
              ) : (
                <Mountain className="w-3 h-3" />
              )}
              <span>
                {isShikokuInclude ? '四国:除外へ' : isShikokuExclude ? '四国:解除' : `四国地方 (${summary.shikokuCount})`}
              </span>
            </button>
          </div>
        </div>

        {/* カード4: ARWS & ARWC 世界のアドベンチャーレース（4日以上・世界選手権予選＆世界選手権） */}
        <div
          onClick={() => onFilterFeature && onFilterFeature('adventure', 'arws')}
          className={`group relative rounded-2xl overflow-hidden border-2 transition-all cursor-pointer bg-gradient-to-br from-indigo-950 via-slate-900 to-blue-950 text-white p-5 flex flex-col justify-between min-h-[225px] select-none ${
            isArwsInclude
              ? 'border-indigo-400 ring-4 ring-indigo-500/40 shadow-xl scale-[1.01]'
              : isArwsExclude
              ? 'border-rose-500 ring-4 ring-rose-500/40 shadow-xl scale-[1.01] bg-gradient-to-br from-slate-950 via-rose-950 to-slate-900'
              : 'border-slate-800 shadow-sm hover:shadow-md hover:border-slate-700'
          }`}
          title={
            isArwsInclude
              ? '現在ARWS抽出中（クリックで除外に切り替え：世界戦を除外して国内レースのみ表示）'
              : isArwsExclude
              ? '現在ARWS除外中（クリックで解除・元通り）'
              : 'クリックでARWS/ARWC 4日以上の世界最高峰レースを抽出'
          }
        >
          <div className="absolute -right-8 -bottom-8 w-32 h-32 bg-indigo-500/20 rounded-full blur-2xl pointer-events-none group-hover:scale-125 transition-transform" />

          <div>
            <div className="flex items-center justify-between gap-1.5 mb-2">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-black transition-colors ${
                  isArwsInclude
                    ? 'bg-indigo-300 text-slate-950 shadow-xs'
                    : isArwsExclude
                    ? 'bg-rose-500 text-white shadow-xs'
                    : 'bg-indigo-400 text-slate-950'
                }`}
              >
                {isArwsInclude ? (
                  <Check className="w-3 h-3 stroke-[3]" />
                ) : isArwsExclude ? (
                  <Ban className="w-3 h-3 stroke-[3]" />
                ) : (
                  <Globe className="w-3 h-3" />
                )}
                ARWS & ARWC
              </span>

              {isArwsInclude ? (
                <span className="text-[10px] font-black bg-indigo-500 text-white px-2 py-0.5 rounded-full flex items-center gap-0.5 shadow-xs animate-pulse">
                  <span>① 抽出中（次:除外）</span>
                </span>
              ) : isArwsExclude ? (
                <span className="text-[10px] font-black bg-rose-600 text-white px-2 py-0.5 rounded-full flex items-center gap-0.5 shadow-xs animate-pulse">
                  <span>② 除外中（次:元通り）</span>
                </span>
              ) : (
                <span className="text-[11px] font-mono text-indigo-300 font-extrabold">4日以上・全{summary.arwsCount}戦</span>
              )}
            </div>

            <h3 className={`text-sm sm:text-base font-black text-white group-hover:text-indigo-300 transition-colors leading-snug ${isArwsExclude ? 'line-through opacity-75' : ''}`}>
              世界最高峰アドベンチャー！<br />ワールドシリーズ＆世界選手権
            </h3>

            <p className="text-[12px] text-slate-200 font-medium mt-1.5 line-clamp-2 leading-relaxed">
              {summary.arwsBodyText}
            </p>
          </div>

          <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-white/15">
            <span
              className={`text-xs font-extrabold flex items-center gap-1 transition-colors ${
                isArwsInclude
                  ? 'text-white bg-indigo-600/60 px-2 py-0.5 rounded-lg border border-indigo-400/60'
                  : isArwsExclude
                  ? 'text-white bg-rose-600/60 px-2 py-0.5 rounded-lg border border-rose-400/60'
                  : 'text-indigo-300'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>
                {isArwsInclude ? '除外へ切替 ➔' : isArwsExclude ? '元通り（解除）' : 'ARWS一覧へ'}
              </span>
              {isArwsExclude ? (
                <X className="w-3 h-3 ml-0.5" />
              ) : (
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              )}
            </span>

            <a
              href="https://arworldseries.com/races"
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-[11px] font-extrabold px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-white flex items-center gap-0.5 transition-colors"
            >
              <span>公式HP</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
