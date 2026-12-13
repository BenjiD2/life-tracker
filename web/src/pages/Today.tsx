import { useEffect, useRef, useState } from 'react';
import { isBooksArea } from '../../../shared/books-area';
import { isMoodArea } from '../../../shared/mood-area';
import { addDays, todayLocal } from '../../../shared/dates';
import { groupBySubject } from '../../../shared/subjects';
import type { Area, BookWithPage, CourseSummary, DateStr, Entry, FeelingLog, GoalWithProgress, Tracker } from '../../../shared/types';
import * as api from '../api';
import { FeelingsRow } from '../components/FeelingsRow';
import { GoalStrip } from '../components/GoalStrip';
import { InlineText } from '../components/InlineText';
import { TrackerInput } from '../components/TrackerInput';
import { formatDay, formatNumber } from '../format';
import { logPage } from '../logPage';
import { useAttempt } from '../useAttempt';

export function Today() {
  const [date, setDate] = useState<DateStr>(() => todayLocal());
  const [areas, setAreas] = useState<Area[]>([]);
  const [trackers, setTrackers] = useState<Tracker[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [feelings, setFeelings] = useState<FeelingLog[]>([]);
  const [books, setBooks] = useState<BookWithPage[]>([]);
  const [goals, setGoals] = useState<GoalWithProgress[]>([]);
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const dateRef = useRef(date);
  dateRef.current = date;
  const [loadError, setLoadError] = useState<string | null>(null);

  /** The goal strip, reading rows and course progress depend on every write. */
  const refreshProgress = () =>
    Promise.all([api.getGoals(), api.getBooks(), api.getCourses()])
      .then(([g, b, c]) => { setGoals(g); setBooks(b); setCourses(c); })
      .catch((e) => setLoadError(api.errorMessage(e)));
  const { errors, attempt, clearErrors } = useAttempt(refreshProgress);

  useEffect(() => {
    Promise.all([api.getAreas(), api.getTrackers()])
      .then(([a, t]) => { setAreas(a); setTrackers(t); })
      .catch((e) => setLoadError(api.errorMessage(e)));
    refreshProgress();
  }, []);

  useEffect(() => {
    let live = true;
    clearErrors();
    api.getEntries(date).then((e) => live && setEntries(e)).catch((e) => setLoadError(api.errorMessage(e)));
    setFeelings([]);
    // Merge, not replace: a feeling logged while this read was in flight must survive its (older) reply.
    api.getFeelings(date).then((f) => live && setFeelings((prev) => mergeFeelings(prev, f))).catch((e) => setLoadError(api.errorMessage(e)));
    return () => { live = false; };
  }, [date]);

  // `minutes` is passed only for a course's day; leaving it out keeps the stored minutes.
  const save = (t: Tracker, value: number, note: string | null, minutes?: number | null) =>
    attempt(`t${t.id}`, async () => {
      const row = await api.putEntry({ trackerId: t.id, date, value, note, ...(minutes !== undefined && { minutes }) });
      setEntries((prev) => [...prev.filter((e) => e.trackerId !== t.id), row]);
    });
  const clear = (t: Tracker) =>
    attempt(`t${t.id}`, async () => {
      await api.deleteEntry(t.id, date);
      setEntries((prev) => prev.filter((e) => e.trackerId !== t.id));
    });
  const logFeeling = async (path: string[]) => {
    const forDate = date;
    let ok = false;
    await attempt('feelings', async () => {
      let row: FeelingLog;
      try {
        row = await api.logFeeling({ date: forDate, path });
      } catch (e) {
        if (dateRef.current === forDate) throw e; // a stale failure must not show under the new date
        return;
      }
      // The date may have changed while the request was in flight: don't merge a stale row.
      if (dateRef.current !== forDate) return;
      setFeelings((prev) => mergeFeelings(prev, [row]));
      ok = true;
    });
    return ok;
  };
  const removeFeeling = (id: number) => {
    const forDate = date;
    return attempt('feelings', async () => {
      try {
        await api.deleteFeeling(id);
      } catch (e) {
        if (dateRef.current !== forDate) return; // a stale failure must not show under the new date
        // Our list may be wrong (say, removed in another tab, so this is a 404): re-read it, keeping the chip only if the server still has it.
        const fresh = await api.getFeelings(forDate).catch(() => null);
        if (fresh && dateRef.current === forDate) setFeelings((prev) => mergeFeelings(prev.filter((f) => f.id !== id), fresh));
        throw e;
      }
      setFeelings((prev) => prev.filter((f) => f.id !== id)); // ids are unique across dates, so harmless if the date moved
    });
  };
  const savePage = (b: BookWithPage, page: number) => attempt(`b${b.id}`, () => logPage(b, date, page));

  const today = todayLocal();
  const active = trackers.filter((t) => !t.archived);
  const reading = books.filter((b) => b.status === 'reading');

  return (
    <div className="today">
      <GoalStrip goals={goals} areas={areas} />

      <div className="date-nav">
        <button type="button" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">◀</button>
        <input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <button type="button" onClick={() => setDate(addDays(date, 1))} disabled={date >= today} aria-label="Next day">▶</button>
        <span className="date-label">{date === today ? 'Today' : formatDay(date)}</span>
        {date !== today && <button type="button" className="link" onClick={() => setDate(today)}>Back to today</button>}
      </div>

      {loadError && <div className="banner-error">Couldn’t reach the server: {loadError}</div>}

      {areas.map((area) => {
        const own = active.filter((t) => t.areaId === area.id);
        const mood = isMoodArea(area);
        if (own.length === 0 && !mood) return null;
        return (
          <section key={area.id} className="card area-card" style={{ borderLeftColor: area.color }}>
            <h2>{area.name}</h2>
            {groupBySubject(own, trackers.filter((t) => t.areaId === area.id)).map((g) => (
              <div key={g.key ?? ''}>
                {g.label !== null && <h3 className="subject-head">{g.label}</h3>}
                {g.trackers.map((t) => (
                  <TrackerInput
                    key={`${t.id}-${date}`}
                    tracker={t}
                    entry={entries.find((e) => e.trackerId === t.id)}
                    onSave={(v, n, m) => save(t, v, n, m)}
                    onClear={() => clear(t)}
                    error={errors[`t${t.id}`]}
                    progress={courseProgress(courses.find((c) => c.id === t.id))}
                  />
                ))}
              </div>
            ))}
            {mood && (
              <FeelingsRow key={date} date={date} feelings={feelings} onLog={logFeeling} onRemove={removeFeeling} error={errors.feelings} />
            )}
          </section>
        );
      })}

      {reading.length > 0 && (
        <section className="card area-card" style={{ borderLeftColor: areas.find(isBooksArea)?.color }}>
          <h2>Reading</h2>
          {reading.map((b) => (
            <PageRow key={`${b.id}-${date}`} book={b} onSave={(p) => savePage(b, p)} error={errors[`b${b.id}`]} />
          ))}
        </section>
      )}

      {active.length === 0 && !loadError && <p className="muted">No trackers yet. Add some on the Manage page.</p>}
    </div>
  );
}

/** A course's all-time progress beside its input, "12 / 20"; nothing for a plain tracker. */
const courseProgress = (c: CourseSummary | undefined) => c && `${formatNumber(c.unitsDone)} / ${c.totalUnits}`;

/** Union by id (incoming wins), in id order, which is log order. */
function mergeFeelings(prev: FeelingLog[], incoming: FeelingLog[]): FeelingLog[] {
  const ids = new Set(incoming.map((f) => f.id));
  return [...prev.filter((f) => !ids.has(f.id)), ...incoming].sort((a, b) => a.id - b.id);
}

function PageRow({ book, onSave, error }: { book: BookWithPage; onSave: (page: number) => void; error?: string }) {
  return (
    <div className="tracker">
      <label className="tracker-name" htmlFor={`b${book.id}`}>{book.title}</label>
      <div className="tracker-control quantity">
        <InlineText
          id={`b${book.id}`}
          type="number"
          label={book.title}
          min={0}
          max={book.totalPages}
          required
          value={String(book.currentPage)}
          onSave={(v) => onSave(Number(v))}
        />
        <span className="unit">/ {book.totalPages} pages</span>
      </div>
      {error && <div className="field-error">{error}</div>}
    </div>
  );
}
