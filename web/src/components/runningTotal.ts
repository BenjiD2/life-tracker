/** One chart bucket: `x` plus a number per series key. */
export type Row = Record<string, string | number>;

/** The row key that carries the running total, chosen so it can't clash with series keys (t1, s0, pages). */
export const RUNNING_TOTAL_KEY = 'runningTotal';

/**
 * Each row plus the cumulative sum of `keys` over it and every row before it: the running total of a
 * stacked chart, counted from 0 at the first row. Rows are the chart's buckets, already windowed to the range.
 */
export function withRunningTotal(rows: Row[], keys: string[]): Row[] {
  let sum = 0;
  return rows.map((row) => {
    for (const k of keys) sum += Number(row[k]) || 0; // a missing or non-numeric value adds nothing
    sum = Math.round(sum * 100) / 100; // two decimals, like the hours bars, so 0.1 + 0.2 shows as 0.3
    return { ...row, [RUNNING_TOTAL_KEY]: sum };
  });
}
