import { shortMonthDay } from './daily-date';

/** "Nov 2 – Nov 8". Only the period label is left here since the habit records became daily checks (#372). */
export const spanText = ({ from, to }: { from: string; to: string }) =>
  `${shortMonthDay(from)} – ${shortMonthDay(to)}`;
