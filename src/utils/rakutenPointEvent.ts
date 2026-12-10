export interface RakutenPointEventInfo {
  isSpecialDay: boolean;
  isDoubleEvent: boolean;
  badgeLabel: string;
  stampText: string;
  subMessage: string;
}

/**
 * 日本時間（JST）の本日の日付から、楽天市場の公式ポイント高還元デー・大型セール期間を判定する
 * - 毎月 5と0のつく日（5, 10, 15, 20, 25, 30日）
 * - 毎月 1日（ワンダフルデー）
 * - 毎月 18日（いちばの日・ご愛顧感謝デー）
 * - 3月/6月/9月/12月 4日〜11日（楽天スーパーSALE定番開催期間）
 */
export function getRakutenPointEventToday(now: Date = new Date()): RakutenPointEventInfo {
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const month = jst.getUTCMonth() + 1;
  const day = jst.getUTCDate();

  const isFiveOrZeroDay = day % 5 === 0;
  const isWonderfulDay = day === 1;
  const isIchibaDay = day === 18;
  const isSuperSalePeriod = [3, 6, 9, 12].includes(month) && day >= 4 && day <= 11;
  const isSuperSaleLastDay = [3, 6, 9, 12].includes(month) && day === 11;

  const pointDayLabel = isFiveOrZeroDay
    ? '5と0のつく日'
    : isWonderfulDay
    ? 'ワンダフルデー(1日)'
    : isIchibaDay
    ? 'いちばの日(18日)'
    : '';

  if (isSuperSalePeriod && pointDayLabel) {
    return {
      isSpecialDay: true,
      isDoubleEvent: true,
      badgeLabel: `楽天スーパーSALE × ${pointDayLabel}`,
      stampText: 'スーパーSALE×5と0!',
      subMessage: '楽天スーパーSALE＆5と0のつく日重複！装備まとめ買いの大チャンス',
    };
  }

  if (isSuperSalePeriod) {
    return {
      isSpecialDay: true,
      isDoubleEvent: true,
      badgeLabel: isSuperSaleLastDay ? '楽天スーパーSALE 最終日' : '楽天スーパーSALE開催中',
      stampText: isSuperSaleLastDay ? 'スーパーSALE最終日!' : 'スーパーSALE開催中!',
      subMessage: isSuperSaleLastDay
        ? '楽天スーパーSALE最終日！買い回りポイントUP＆特価装備をチェック'
        : '楽天スーパーSALE開催中！買い回りポイントUP＆大幅値引き装備を更新中',
    };
  }

  if (pointDayLabel) {
    const shortStamp = isFiveOrZeroDay
      ? '5と0のつく日!'
      : isWonderfulDay
      ? 'ワンダフルデー!'
      : 'いちばの日!';
    return {
      isSpecialDay: true,
      isDoubleEvent: false,
      badgeLabel: `${pointDayLabel} ポイントUP`,
      stampText: shortStamp,
      subMessage: `${pointDayLabel}は楽天カード利用＆エントリーでポイント高還元デー！`,
    };
  }

  return {
    isSpecialDay: false,
    isDoubleEvent: false,
    badgeLabel: '',
    stampText: '',
    subMessage: '',
  };
}
