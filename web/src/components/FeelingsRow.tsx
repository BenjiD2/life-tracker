import { useState } from 'react';
import { coreColorOr, formatPath } from '../../../shared/feelings';
import type { DateStr, FeelingLog } from '../../../shared/types';
import { FeelingWheel } from './FeelingWheel';

type Props = {
  date: DateStr;
  feelings: FeelingLog[];
  /** Resolves true when the feeling was saved; the wheel closes only then. */
  onLog: (path: string[]) => Promise<boolean>;
  onRemove: (id: number) => void;
  error?: string;
};

/** The Feelings row of the Mood card. Closed on every mount; Today keys it by date. */
export function FeelingsRow({ date, feelings, onLog, onRemove, error }: Props) {
  const [open, setOpen] = useState(false);
  const log = async (path: string[]) => {
    if (await onLog(path)) setOpen(false);
  };
  return (
    <div className="tracker feelings-row" data-date={date}>
      <span className="tracker-name">Feelings</span>
      <div className="tracker-control feeling-chips">
        {feelings.map((f) => (
          <span
            key={f.id}
            className="feeling-chip"
            style={{ background: `color-mix(in srgb, ${coreColorOr(f.path[0], 'var(--muted)')} 30%, var(--surface))`, borderColor: coreColorOr(f.path[0], 'var(--muted)') }}
          >
            {formatPath(f.path)}
            <button type="button" className="chip-x" aria-label={`Remove ${formatPath(f.path)}`} onClick={() => onRemove(f.id)}>×</button>
          </span>
        ))}
        {!open && <button type="button" className="link" onClick={() => setOpen(true)}>+ Add feeling</button>}
      </div>
      {error && <div className="field-error">{error}</div>}
      {open && (
        <div className="feeling-wheel-slot">
          <FeelingWheel loggedToday={feelings.map((f) => f.path)} onLog={log} onClose={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}
