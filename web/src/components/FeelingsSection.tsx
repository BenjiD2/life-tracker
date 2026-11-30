import { coreColor, coreColorOr, formatPath, WHEEL } from '../../../shared/feelings';
import type { DashboardData } from '../../../shared/types';
import { formatMonth, formatShort } from '../format';
import { StackedBars } from './Charts';

/** Mood-area dashboard section: feelings per bucket by core, and what was felt on low-mood days. Hidden when nothing was logged. */
export function FeelingsSection({ data }: { data: DashboardData }) {
  const { feelingsPerBucket, lowMood } = data;
  if (feelingsPerBucket.every((b) => Object.values(b.counts).every((n) => n === 0))) return null;

  const total = (core: string) => feelingsPerBucket.reduce((sum, b) => sum + (b.counts[core] ?? 0), 0);
  const series = WHEEL.map((c) => ({ key: c.name, label: c.name, legendLabel: `${c.name} ${total(c.name)}`, color: coreColor(c.name) }));
  const rows = feelingsPerBucket.map((b) => ({ x: b.periodStart, ...b.counts }));
  const top = Math.max(1, ...lowMood.feelings.map((f) => f.count));

  return (
    <div className="subject-section">
      <h3>Feelings</h3>
      <div className="chart-title">Feelings per {data.bucket}</div>
      <StackedBars data={rows} series={series} xFormat={data.bucket === 'week' ? formatShort : formatMonth}
        unit="feelings" unitOne="feeling" hideZero runningTotal={false} />

      {lowMood.days === 0 ? (
        <p className="muted">No days rated 1–2 in this range</p>
      ) : (
        <>
          <div className="chart-title">
            Feelings logged on the {lowMood.days} {lowMood.days === 1 ? 'day' : 'days'} rated 1–2
          </div>
          {lowMood.feelings.length === 0 ? (
            <p className="muted">No feelings logged on low days</p>
          ) : (
            <ol className="low-feelings">
              {lowMood.feelings.map((f) => (
                <li key={f.path.join('/')}>
                  <span className="low-name">{formatPath(f.path)}</span>
                  <span className="low-count">{f.count}×</span>
                  <span className="low-bar"><span style={{ width: `${(f.count / top) * 100}%`, background: coreColorOr(f.path[0], 'var(--muted)') }} /></span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
}
