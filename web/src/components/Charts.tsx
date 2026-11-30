import type { ComponentProps } from 'react';
import {
  Bar, CartesianGrid, ComposedChart, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { RUNNING_TOTAL_KEY, withRunningTotal, type Row } from './runningTotal';

// Categorical slots in fixed order (dataviz reference palette); a series keeps its slot by position, never by rank.
export const SLOTS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)'];

const CHART_HEIGHT = 180;
const axis = { stroke: 'var(--axis)', tick: { fill: 'var(--ink-muted)', fontSize: 11 }, tickLine: false };
const yAxisWidth = (decimals: boolean) => (decimals ? 48 : 36);

export interface Series {
  key: string;
  label: string;
  /** Legend text when it should differ from `label` (the tooltip name), e.g. to add a total. */
  legendLabel?: string;
  color: string;
  /** Bar fill opacity; lighter marks an estimated series. */
  opacity?: number;
}

interface ChartProps {
  data: Row[];
  series: Series[];
  xFormat?: (x: string) => string;
}

/** What every chart shares: recessive grid, one x axis, the left y axis, hover tooltip, optional legend. */
function chrome({ xFormat, unit, unitOne, hideZero, legend, legendLabels, cursor, yAxis }: {
  xFormat?: (x: string) => string;
  unit?: string;
  /** Singular unit for a value of exactly 1. */
  unitOne?: string;
  /** Leave out tooltip rows whose value is 0. */
  hideZero?: boolean;
  legend: boolean;
  /** Legend text by series name, where it differs from the name. */
  legendLabels?: Record<string, string>;
  cursor: ComponentProps<typeof Tooltip>['cursor'];
  yAxis: ComponentProps<typeof YAxis>;
}) {
  return (
    <>
      <CartesianGrid vertical={false} stroke="var(--grid)" />
      <XAxis dataKey="x" {...axis} tickFormatter={xFormat} minTickGap={16} />
      <YAxis {...axis} axisLine={false} {...yAxis} />
      <Tooltip
        cursor={cursor}
        content={({ active, payload, label }) =>
          active && payload?.length ? (
            <div className="chart-tooltip">
              <div style={{ fontWeight: 600, marginBottom: 2 }}>{xFormat ? xFormat(String(label)) : label}</div>
              {payload.filter((p) => p.value !== undefined && p.value !== null && !(hideZero && p.value === 0)).map((p) => (
                <div key={String(p.dataKey)} className="row">
                  <span className="swatch" style={{ background: p.color }} />
                  <span>{p.name}</span>
                  <span style={{ marginLeft: 'auto', fontVariantNumeric: 'tabular-nums' }}>{p.value}{unit ? ` ${p.value === 1 && unitOne ? unitOne : unit}` : ''}</span>
                </div>
              ))}
            </div>
          ) : null
        }
      />
      {legend && <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12 }} itemSorter={null} // drawing order: the saved series order, then the running total
        // Legend text stays in ink; the swatch alone carries the series color.
        formatter={(value) => <span style={{ color: 'var(--muted)' }}>{legendLabels?.[value] ?? value}</span>} />}
    </>
  );
}

/**
 * Stacked bars of every series, plus a running-total line of the stacks' cumulative sum on its own
 * right-hand axis, so the growing total never squashes the bars. The legend always shows, to name the line
 * (with `runningTotal={false}` there is no line or right axis; the legend names the series).
 */
export function StackedBars({ data, series, xFormat, unit, unitOne, hideZero, decimals = false, runningTotal = true }: ChartProps & {
  unit?: string;
  /** Singular unit for a value of 1 ("1 feeling"). */
  unitOne?: string;
  /** Hide 0-value tooltip rows (a stack of many sparse series). */
  hideZero?: boolean;
  /** Draw the running-total line and its right axis (default). Off where a cumulative sum means nothing (feelings). */
  runningTotal?: boolean;
  /** Allow fractional y ticks (e.g. hours). */
  decimals?: boolean;
}) {
  return (
    <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
      <ComposedChart data={runningTotal ? withRunningTotal(data, series.map((s) => s.key)) : data} barCategoryGap="25%">
        {chrome({
          xFormat, unit, unitOne, hideZero, legend: true,
          legendLabels: Object.fromEntries(series.filter((s) => s.legendLabel).map((s) => [s.label, s.legendLabel!])),
          cursor: { fill: 'var(--cell-empty)', opacity: 0.6 },
          yAxis: { width: yAxisWidth(decimals), allowDecimals: decimals },
        })}
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} name={s.label} stackId="a" fill={s.color} fillOpacity={s.opacity}
            // 2px surface gap between stacked segments; only the top segment gets rounded ends.
            stroke="var(--surface)" strokeWidth={2}
            radius={i === series.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />
        ))}
        {runningTotal && (
          <>
            <YAxis yAxisId="total" orientation="right" axisLine={false} tickLine={false} width={yAxisWidth(decimals)}
              tick={{ fill: 'var(--running-total)', fontSize: 11 }} allowDecimals={decimals} />
            <Line yAxisId="total" dataKey={RUNNING_TOTAL_KEY} name="Running total" stroke="var(--running-total)" strokeWidth={2}
              dot={{ r: 3, fill: 'var(--running-total)', stroke: 'var(--surface)', strokeWidth: 1 }} activeDot={{ r: 5 }}
              isAnimationActive={false} />
          </>
        )}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** One 2px line per series with 8px dots. A legend shows only with two or more series (one is named by the chart title). */
export function TrendLines({ data, series, xFormat, yDomain, yTicks, dots = true }: ChartProps & {
  yDomain?: [number, number];
  yTicks?: number[];
  /** Draw a dot per point. Off for dense ranges, where dots pile into clutter. */
  dots?: boolean;
}) {
  return (
    <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
      <LineChart data={data}>
        {chrome({
          xFormat, legend: series.length > 1, cursor: { stroke: 'var(--axis)' },
          yAxis: { width: yAxisWidth(false), domain: yDomain, ticks: yTicks, allowDecimals: false },
        })}
        {series.map((s) => (
          <Line key={s.key} dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2}
            dot={dots && { r: 4, fill: s.color, stroke: 'var(--surface)', strokeWidth: 2 }} activeDot={{ r: 5 }}
            connectNulls isAnimationActive={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
