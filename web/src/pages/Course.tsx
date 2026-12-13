import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { todayLocal } from '../../../shared/dates';
import type { Area, CourseDetail } from '../../../shared/types';
import * as api from '../api';
import { StackedBars } from '../components/Charts';
import { InlineText } from '../components/InlineText';
import { formatMonth, formatNumber, formatShort, hours, unitWord } from '../format';
import { useAttempt } from '../useAttempt';
import { ProgressBar, progressLine } from './Courses';

/** One course on its own: progress, time, pace, charts of units and hours per week, and Mark done / Reopen. */
export function Course() {
  const id = Number(useParams().id);
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [areas, setAreas] = useState<Area[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [doneOn, setDoneOn] = useState(todayLocal());

  const refresh = () => api.getCourse(id).then(setCourse).catch((e) => setLoadError(api.errorMessage(e)));
  useEffect(() => {
    refresh();
    api.getAreas().then(setAreas).catch(() => {}); // only for the colour
  }, [id]);
  const { errors, attempt } = useAttempt(refresh);

  if (loadError && !course)
    return <div className="card"><p>{loadError === 'Course not found' ? 'Course not found.' : loadError}</p><Link to="/courses">All courses</Link></div>;
  if (!course) return null;

  const c = course;
  const color = areas.find((a) => a.id === c.areaId)?.color ?? 'var(--accent)';
  const save = (json: Parameters<typeof api.updateTracker>[1]) => attempt('course', () => api.updateTracker(c.id, json));
  const perWeek = c.bucket === 'week';
  const pace = [
    `≈ ${formatNumber(c.minutesSpent / 60)} h spent`,
    c.measuredMinutesPerUnit !== null && `≈ ${Math.round(c.measuredMinutesPerUnit)} min per ${unitWord(c.unit, 1)}`,
    c.ratePerWeek > 0 && `${formatNumber(c.ratePerWeek)} ${unitWord(c.unit, c.ratePerWeek)}/week`,
    c.weeksToGo !== null && `~${c.weeksToGo} ${c.weeksToGo === 1 ? 'week' : 'weeks'} to go`,
  ].filter(Boolean).join(' · ');

  return (
    <div>
      <p><Link to="/courses">← All courses</Link></p>
      <section className="card stack" style={{ borderLeft: `4px solid ${color}` }}>
        <div className="row">
          <h2 style={{ margin: 0 }}>{c.name}</h2>
          <span className="muted" style={{ marginLeft: 'auto' }}>
            {[c.subject, c.started && `started ${formatShort(c.started)}`, c.finished && `finished ${formatShort(c.finished)}`]
              .filter(Boolean).join(' · ')}
          </span>
        </div>
        <ProgressBar course={c} color={color} />
        <span>{progressLine(c)}</span>
        {pace && <span className="muted">{pace}</span>}

        {c.perBucket.length > 0 && (
          <div>
            <div className="chart-title">{`${unitWord(c.unit, 2)[0].toUpperCase()}${unitWord(c.unit, 2).slice(1)} per ${perWeek ? 'week' : 'month'}`}</div>
            <StackedBars
              data={c.perBucket.map((b) => ({ x: b.periodStart, units: b.units }))}
              series={[{ key: 'units', label: c.name, color }]}
              unit={unitWord(c.unit, 2)}
              unitOne={unitWord(c.unit, 1)}
              xFormat={perWeek ? formatShort : formatMonth}
            />
          </div>
        )}
        {c.perBucket.some((b) => b.minutes > 0) && (
          <div>
            <div className="chart-title">{`Hours per ${perWeek ? 'week' : 'month'}`}</div>
            <StackedBars
              data={c.perBucket.map((b) => ({ x: b.periodStart, hours: hours(b.minutes) }))}
              series={[{ key: 'hours', label: c.name, color }]}
              unit="h"
              decimals
              runningTotal
              xFormat={perWeek ? formatShort : formatMonth}
            />
          </div>
        )}

        <div className="row">
          <label className="row muted">Total
            <InlineText type="number" width="5rem" label="Total units" required min={1}
              value={String(c.totalUnits)} onSave={(v) => save({ totalUnits: Number(v) })} />
          </label>
          <label className="row muted" title="Done before you started tracking this course">Already done
            <InlineText type="number" width="5rem" label="Units already done" required min={0}
              value={String(c.unitsBefore)} onSave={(v) => save({ unitsBefore: Number(v) })} />
          </label>
          <span style={{ marginLeft: 'auto' }} className="row">
            {c.finished !== null ? (
              <button type="button" onClick={() => save({ finished: null })}>Reopen</button>
            ) : c.archived ? (
              <button type="button" onClick={() => save({ archived: false })}>Resume</button>
            ) : (
              <>
                <input type="date" aria-label="Finished on" max={todayLocal()} value={doneOn}
                  onChange={(e) => e.target.value && setDoneOn(e.target.value)} />
                <button type="button" className="primary" onClick={() => save({ finished: doneOn })}>Mark done</button>
              </>
            )}
            <Link to="/manage">Edit in Manage</Link>
          </span>
        </div>
        {errors.course && <div className="field-error">{errors.course}</div>}
      </section>
    </div>
  );
}
