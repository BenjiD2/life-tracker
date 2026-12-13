import { formatDate } from '../../shared/dates';
import type { DateStr } from '../../shared/types';

/** Minutes as hours to two decimals, so a few minutes isn't 0. */
export const hours = (minutes: number) => Math.round(minutes / 0.6) / 100;

export const formatNumber = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });

/** 'Sat, Oct 31' */
export const formatDay = (d: DateStr) => formatDate(d, { weekday: 'short', month: 'short', day: 'numeric' });

/** "Oct '26" for monthly axis ticks. */
export const formatMonth = (d: DateStr) => `${formatDate(d, { month: 'short' })} '${d.slice(2, 4)}`;

/** 'Oct 12' for axis ticks. */
export const formatShort = (d: DateStr) => formatDate(d, { month: 'short', day: 'numeric' });

/** A tracker's unit as a word for `n` of it: 'Lesson', 37 → 'lessons'. No unit reads as 'units'. */
export function unitWord(unit: string | null, n: number): string {
  const word = (unit ?? 'unit').trim().toLowerCase();
  return n === 1 || word.endsWith('s') ? word : `${word}s`;
}
