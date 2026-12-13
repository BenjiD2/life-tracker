import { isCourse, isMinuteUnit } from '../../../shared/subjects';
import type { Entry, Tracker } from '../../../shared/types';
import { courseDaySave } from '../courseDay';
import { InlineText } from './InlineText';

interface Props {
  tracker: Tracker;
  entry: Entry | undefined;
  /** `minutes` is set only by a course's day (lessons and minutes save together); other trackers leave it out. */
  onSave: (value: number, note: string | null, minutes?: number | null) => void;
  onClear: () => void;
  error?: string;
  /** A course's progress, shown after the input ("12 / 20"). */
  progress?: string;
}

/** The input a tracker's kind calls for (spec §3): checkbox, number with unit, or 1–5 buttons. */
export function TrackerInput({ tracker, entry, onSave, onClear, error, progress }: Props) {
  const note = entry?.note ?? null;
  return (
    <div className="tracker">
      <label className="tracker-name" htmlFor={`t${tracker.id}`}>{tracker.name}</label>
      <div className="tracker-control">
        {tracker.kind === 'check' && (
          <input
            id={`t${tracker.id}`}
            type="checkbox"
            checked={entry !== undefined}
            onChange={(e) => (e.target.checked ? onSave(1, note) : onClear())}
          />
        )}
        {tracker.kind === 'quantity' && isCourse(tracker) && !isMinuteUnit(tracker.unit) ? (
          <CourseDayFields tracker={tracker} entry={entry} onSave={onSave} onClear={onClear} />
        ) : tracker.kind === 'quantity' && <QuantityField id={`t${tracker.id}`} tracker={tracker} entry={entry} onSave={onSave} onClear={onClear} />}
        {progress && <span className="muted" title="Course progress, all time">{progress}</span>}
        {tracker.kind === 'rating' && (
          <div className="rating" role="group" aria-label={tracker.name}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                className={entry?.value === n ? 'on' : ''}
                aria-pressed={entry?.value === n}
                // Clicking the selected rating again clears it.
                onClick={() => (entry?.value === n ? onClear() : onSave(n, note))}
              >
                {n}
              </button>
            ))}
          </div>
        )}
      </div>
      {error && <div className="field-error">{error}</div>}
    </div>
  );
}

function QuantityField({ id, tracker, entry, onSave, onClear }: Omit<Props, 'error' | 'progress'> & { id: string }) {
  return (
    <span className="quantity">
      <InlineText
        id={id}
        type="number"
        label={tracker.name}
        placeholder="0"
        value={entry === undefined ? '' : String(entry.value)}
        // Blanking the field clears the day's entry.
        onSave={(v) => (v.trim() === '' ? onClear() : onSave(Number(v), entry?.note ?? null))}
      />
      {tracker.unit && <span className="unit">{tracker.unit}</span>}
    </span>
  );
}

/** A course's day: lessons and real minutes, saved together (spec: Today), so saving one never drops the other. */
function CourseDayFields({ tracker, entry, onSave, onClear }: Omit<Props, 'error' | 'progress'>) {
  const lessons = entry === undefined ? '' : String(entry.value);
  const minutes = entry?.minutes == null ? '' : String(entry.minutes);
  const save = (l: string, m: string) => {
    const next = courseDaySave(l, m);
    if (next === 'clear') onClear();
    else onSave(next.value, entry?.note ?? null, next.minutes);
  };
  return (
    <>
      <span className="quantity">
        <InlineText id={`t${tracker.id}`} type="number" label={tracker.name} placeholder="0"
          value={lessons} onSave={(v) => save(v, minutes)} />
        {tracker.unit && <span className="unit">{tracker.unit}</span>}
      </span>
      <span className="quantity">
        <InlineText id={`t${tracker.id}-min`} type="number" label={`Minutes on ${tracker.name}`} placeholder="0" min={0}
          value={minutes} onSave={(v) => save(lessons, v)} />
        <span className="unit">min</span>
      </span>
    </>
  );
}
