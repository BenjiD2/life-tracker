import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { groupBySubject } from '../../../shared/subjects';
import type { Area, CourseSummary, Tracker } from '../../../shared/types';
import * as api from '../api';
import { formatNumber, formatShort, unitWord } from '../format';

/** Courses: quantity trackers with a total. Active ones by area and subject, then finished, then stopped. */
export function Courses() {
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [trackers, setTrackers] = useState<Tracker[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.getCourses(), api.getTrackers(), api.getAreas()])
      .then(([c, t, a]) => { setCourses(c); setTrackers(t); setAreas(a); })
      .catch((e) => setError(api.errorMessage(e)));
  }, []);

  const active = courses.filter((c) => !c.archived);
  const finished = courses.filter((c) => c.finished !== null).sort((a, b) => b.finished!.localeCompare(a.finished!));
  const stopped = courses.filter((c) => c.archived && c.finished === null);
  const activeAreas = areas.filter((a) => active.some((c) => c.areaId === a.id));

  return (
    <div>
      {error && <div className="banner-error">{error}</div>}

      <section className="card">
        <h2>Active</h2>
        {courses.length === 0 && !error && <p className="muted">No courses yet. In Manage, use "Make course…" on a quantity tracker.</p>}
        {courses.length > 0 && active.length === 0 && <p className="muted">No active courses.</p>}
        {activeAreas.map((area) => (
          <div key={area.id}>
            {activeAreas.length > 1 && <h3>{area.name}</h3>}
            {groupBySubject(active.filter((c) => c.areaId === area.id), trackers.filter((t) => t.areaId === area.id)).map((g) => (
              <div key={g.key ?? ''}>
                {g.label !== null && <h3 className="subject-head">{g.label}</h3>}
                <ul className="list">
                  {g.trackers.map((c) => (
                    <li key={c.id} className="stack">
                      <Link to={`/courses/${c.id}`}><strong>{c.name}</strong></Link>
                      <ProgressBar course={c} color={area.color} />
                      <span className="muted">{progressLine(c)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ))}
      </section>

      {finished.length > 0 && (
        <section className="card">
          <h2>Finished</h2>
          <ul className="list">
            {finished.map((c) => (
              <li key={c.id} className="row">
                <Link to={`/courses/${c.id}`}><strong>{c.name}</strong></Link>
                {c.subject && <span className="muted">{c.subject}</span>}
                <span className="muted" style={{ marginLeft: 'auto' }}>
                  {c.started ? `${formatShort(c.started)} – ` : ''}{formatShort(c.finished!)}
                  {c.minutesSpent !== null && ` · ${formatNumber(c.minutesSpent / 60)} h`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {stopped.length > 0 && (
        <details className="card">
          <summary className="muted">Stopped ({stopped.length})</summary>
          <ul className="list">
            {stopped.map((c) => (
              <li key={c.id} className="row">
                <Link to={`/courses/${c.id}`}>{c.name}</Link>
                <span className="muted">{progressLine(c)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** "37 / 100 lessons (37%)" */
export const progressLine = (c: CourseSummary) =>
  `${formatNumber(c.unitsDone)} / ${c.totalUnits} ${unitWord(c.unit, c.totalUnits)} (${c.percent}%)`;

/** Capped at 100%: the numbers beside it say when a course has gone past its total. */
export function ProgressBar({ course, color }: { course: CourseSummary; color?: string }) {
  return (
    <span className="bar" title={progressLine(course)}>
      <span style={{ width: `${Math.min(course.percent, 100)}%`, background: color ?? 'var(--accent)' }} />
    </span>
  );
}
