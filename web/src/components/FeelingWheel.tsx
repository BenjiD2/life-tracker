import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { coreColor, formatPath } from '../../../shared/feelings';
import { focusOf, ringCount, sectorPath, wheelLayout } from './wheelLayout';

const C = 300;
const R0 = 78;
const R1 = 292;
const MIN_LABEL_ARC = 13;
const LABEL_PAD = 3; // px kept clear at each end of a radial label
const CHAR_EM = 0.58; // rough average glyph width in em, for sizing labels
const MIN_FONT = 7; // floor: a long word shrinks to this but is never dropped

const sameLeading = (a: string[], b: string[]) => a.length <= b.length && a.every((x, i) => x === b[i]);
const samePath = (a: string[], b: string[]) => a.length === b.length && sameLeading(a, b);
const tint = (core: string, pct: number) => `color-mix(in srgb, ${core} ${pct}%, var(--surface))`;
// Core-ring label ink: white on the darker cores, near-black on the lighter ones (both pass 3.7:1 or better).
const DARK_CORES = new Set(['Sad', 'Angry', 'Bad']);

type Props = { loggedToday: string[][]; onLog: (path: string[]) => void; onClose: () => void };

export function FeelingWheel({ loggedToday, onLog, onClose }: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const focus = focusOf(selected);
  const centreRef = useRef<HTMLButtonElement>(null);
  const focusKey = focus.join('/');
  const prevFocusKey = useRef(focusKey);
  // A zoom unmounts the focused wedge; hand keyboard focus to the centre button. Compare keys rather than
  // using a "mounted" flag: StrictMode re-runs effects with refs kept, and the key is unchanged on that re-run.
  useEffect(() => {
    if (prevFocusKey.current !== focusKey) centreRef.current?.focus();
    prevFocusKey.current = focusKey;
  }, [focusKey]);
  const rings = ringCount(focus);
  const ringW = (R1 - R0) / rings;
  const selIsLeaf = selected.length === 3;
  const isDupe = selected.length > 0 && loggedToday.some((p) => samePath(p, selected));

  const pick = (path: string[]) => setSelected(path);
  const onKey = (path: string[]) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pick(path);
    }
  };

  const hint = !selected.length
    ? 'Start anywhere: a core feeling, or a specific word on the outer ring.'
    : selIsLeaf
      ? 'That’s the most specific it gets.'
      : 'Narrow it down on the rings, or log it as it is.';
  const centreCore = focus.length ? coreColor(focus[0]) : null;

  const wedges = wheelLayout(focus).map((w) => {
    const core = coreColor(w.path[0]);
    const fill = w.level === 1 ? core : tint(core, w.level === 2 ? 58 : 34);
    const ri = R0 + w.depth * ringW;
    const ro = ri + ringW;
    const dim = selIsLeaf && !sameLeading(w.path, selected);
    const chosen = samePath(w.path, selected);
    const span = w.a1 - w.a0;
    const rm = (ri + ro) / 2;
    const mid = ((w.a0 + span / 2) * 180) / Math.PI;
    const arc = span * rm;
    const size = w.level === 1 && rings === 3 ? 15 : ringW > 100 ? 15 : arc > 30 ? 13 : 11.5;
    const name = w.path[w.path.length - 1];
    // Labels run radially, so the text must fit the ring's width: shrink to fit (never hide for size).
    const fit = (ringW - 2 * LABEL_PAD) / (name.length * CHAR_EM);
    const fontSize = Math.max(MIN_FONT, Math.min(size, fit));
    const showLabel = arc >= MIN_LABEL_ARC;
    return (
      <g key={w.path.join('/')} className={`wheel-wedge${dim ? ' dim' : ''}${chosen ? ' chosen' : ''}`}>
        <path
          d={sectorPath(w.a0, w.a1, ri, ro, C)}
          fill={fill}
          role="button"
          tabIndex={0}
          aria-label={formatPath(w.path)}
          aria-pressed={chosen}
          onClick={() => pick(w.path)}
          onKeyDown={onKey(w.path)}
        />
        {showLabel && (
          <text
            className={`wheel-label${w.level === 1 ? ` on-core${DARK_CORES.has(w.path[0]) ? ' on-dark' : ''}` : ''}`}
            transform={`translate(${C} ${C}) rotate(${(mid - 90).toFixed(2)}) translate(${rm.toFixed(1)} 0)${mid > 180 ? ' rotate(180)' : ''}`}
            fontSize={fontSize.toFixed(1)}
            fontWeight={w.level === 1 || chosen ? 650 : 500}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {name}
          </text>
        )}
      </g>
    );
  });

  return (
    <div className="wheel-picker">
      <div className="wheel-stage">
        <svg viewBox="0 0 600 600" width="600" height="600" role="group" aria-label="Feelings wheel">
          {wedges}
        </svg>
        <button
          ref={centreRef}
          type="button"
          className="wheel-centre"
          style={{ background: centreCore ? tint(centreCore, 22) : undefined }}
          aria-label={focus.length ? 'Zoom out' : 'How are you feeling?'}
          onClick={() => focus.length && setSelected(focus.slice(0, -1))}
        >
          <span className={focus.length ? 'wheel-centre-name' : 'wheel-centre-hint'}>
            {focus.length ? focus[focus.length - 1] : 'How are you feeling?'}
          </span>
          {focus.length > 0 && <span className="muted wheel-centre-sub">↺ zoom out</span>}
        </button>
      </div>
      <div className="wheel-side">
        <div>
          <div className="muted wheel-side-label">Selected</div>
          <div className="wheel-selected">{selected.length ? formatPath(selected) : '—'}</div>
        </div>
        <div className="muted wheel-hint">{hint}</div>
        <div className="wheel-actions">
          <button type="button" className="primary" disabled={!selected.length || isDupe} onClick={() => onLog(selected)}>
            Log feeling
          </button>
          {isDupe && <span className="muted wheel-hint">Already logged on this day</span>}
          <button type="button" className="link" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
