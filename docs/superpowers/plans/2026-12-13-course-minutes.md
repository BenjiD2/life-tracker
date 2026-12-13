# Course Minutes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A course's day logs lessons and real minutes; minutes make the day active and are the course's time; past course days get their estimate copied in once.

**Architecture:** A nullable `entries.minutes` column. One pure rule, `entryMinutes`, decides an entry's time everywhere; the Dashboard sums it per bucket from entries instead of multiplying bucket totals. `activeDates` counts minutes. The migration and Make course… copy estimates into `minutes` once.

**Tech Stack:** Hono, Drizzle/SQLite, Zod, React/Vite, Recharts, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-13-course-minutes-design.md`. Authority: `docs/superpowers/specs/2026-10-31-life-tracker-design.md` (Task 5 folds this in).

## Global Constraints

- Branch `course-minutes` (exists). Commit per task. The user pushes and fast-forwards `main`.
- `tracker.db` is live: `npm run backup` before `npm run db:generate`. The user's `tsx watch` applies the migration on restart: expected. Never write test data to it.
- Scratch ports only for running the app (`PORT=3101 TRACKER_DB=<dir>/test.db npx tsx server/index.ts`, `API_PORT=3101 npx vite --port 5199`), after `lsof -nP -iTCP:3000 -iTCP:5173 -sTCP:LISTEN`. Stop them when done. Use a directory under `.superpowers/` (git-ignored) for scratch files.
- A course = `kind === 'quantity' && totalUnits !== null`.
- `npm test` passes at the end of every task; `npm run typecheck` too, except between Tasks 1 and 2 (Task 1 changes `minutesPerBucket`'s signature; Task 2 rewires its caller once `entries.minutes` exists).

## Review Focus

1. **Saving lessons from Today must not wipe that day's minutes** (and vice versa): PUT without `minutes` keeps the stored value. Test in Task 2.
2. **Make course… on a tracker whose days already have minutes** (turned back, then converted again) must not overwrite them. Test in Task 2.
3. **A minutes-only course day** (0 lessons, 40 min) shows on the area heatmap and in subject time on the Dashboard. Test in Task 2.
4. **Plain trackers' time is unchanged** (minute trackers and estimated ones give the same Dashboard minutes as before). Test in Task 1.
5. **A course section on the Dashboard still gets a time chart** after courses stop being "estimated". Covered in Task 4's chart rule; checked in the click-through.

---

### Task 1: Time and activity rules (pure)

**Files:**
- Modify: `shared/subjects.ts`, `shared/subjects.test.ts`
- Modify: `server/stats/streaks.ts`, `server/stats/streaks.test.ts`
- Modify: `server/stats/time.ts`, `server/stats/time.test.ts`

**Interfaces:**
- Produces (`shared/subjects.ts`):
  ```ts
  export type CourseTimeRule = TimeRule & Pick<Tracker, 'totalUnits'>;
  export const isCourse = (t: Pick<Tracker, 'kind' | 'totalUnits'>) => t.kind === 'quantity' && t.totalUnits !== null;
  /** Minutes an entry is worth: its logged minutes when set; else a course's 0 (its value if in a minute unit); else value × minutesFactor (0 when none). */
  export function entryMinutes(t: CourseTimeRule, e: { value: number; minutes: number | null }): number
  /** Plain trackers with a minutes-per-unit estimate; courses never are. */
  export function isEstimated(t: CourseTimeRule): boolean
  /** Course, minutes factor, or `hasLoggedMinutes` (any of its entries has minutes). */
  export function countsTowardTime(t: CourseTimeRule, hasLoggedMinutes: boolean): boolean
  ```
  `minutesBySubject(groups, rows)` loosens to `T extends { id: number }` and includes a tracker when it has rows (the server only emits rows for trackers that count).
- Produces: `activeDates(entries: { trackerId; date; value?: number; minutes?: number | null }[], …)` — active when `value !== 0 || (minutes ?? 0) > 0`.
- Produces (`server/stats/time.ts`), replacing `minutesPerBucket`:
  ```ts
  export function minutesPerBucket(
    trackers: ({ id: number } & CourseTimeRule)[],
    entries: { trackerId: number; date: DateStr; value: number; minutes: number | null }[],
    from: DateStr, to: DateStr, bucket: Period,
  ): { trackerId: number; periodStart: DateStr; minutes: number }[]
  ```
  Zero-filled rows for every tracker that `countsTowardTime` (with `hasLoggedMinutes` from its entries), in `trackers` order then bucket; only entries inside [from, to].

- [ ] **Step 1: Failing tests**
  - `entryMinutes`: plain minute tracker `{value: 30, minutes: null}` → 30; estimated plain (45/unit) value 2 → 90; course (Lesson, 45/unit) `{value: 2, minutes: null}` → 0; course `{value: 0, minutes: 40}` → 40; course in unit `minutes`, `{value: 25, minutes: null}` → 25; plain tracker turned back (Lesson, 45) `{value: 1, minutes: 50}` → 50; check tracker → 0.
  - `isEstimated`: plain with minutesPerUnit → true; course with minutesPerUnit → false; minute-unit plain → false.
  - `countsTowardTime`: course without factor → true; Lesson plain no factor, `false` → false, `true` → true.
  - `activeDates`: entry `{value: 0, minutes: 40}` active; `{value: 0, minutes: 0}` not; `{value: 0, minutes: null}` not.
  - `minutesPerBucket`: same output as before for a minute tracker and an estimated tracker (week buckets, zero-filled); a course row sums logged minutes (a 0-lesson 40-min day counts); a Lesson tracker with no factor and no minutes gets no rows; entries outside [from, to] ignored.
  - `minutesBySubject`: groups with rows are included without needing a minutes factor (update its existing tests' fixtures).
- [ ] **Step 2: Run** `npx vitest run shared/subjects.test.ts server/stats/streaks.test.ts server/stats/time.test.ts` — Expected: FAIL (missing exports / wrong signature).
- [ ] **Step 3: Implement** the signatures above. Leave `minutesFactor` as is (estimates for plain trackers).
- [ ] **Step 4: Run** the same — Expected: PASS. (Callers of the old `minutesPerBucket` break typecheck until Task 2: run `npm test` here, `npm run typecheck` in Task 2.)
- [ ] **Step 5: Commit** — `feat: per-entry time and minutes-aware activity rules`

---

### Task 2: Minutes column, migration copy, entries API, Dashboard

**Files:**
- Modify: `server/db/schema.ts` (entries), new migration under `server/db/migrations/`
- Modify: `shared/schemas.ts` (`entryInput`)
- Modify: `server/routes/entries.ts`, `server/routes/entries.test.ts`
- Modify: `server/routes/catalog.ts`, `server/routes/catalog.test.ts`
- Modify: `server/routes/dashboard.ts`, `server/routes/dashboard.test.ts`, `server/routes/goal-progress.ts` (pass minutes through to `activeDates`; entries rows already carry it)

**Interfaces:**
- Consumes: Task 1's `minutesPerBucket`, `activeDates`, `isCourse`, `minutesFactor`.
- Produces: `Entry.minutes: number | null`; `EntryInput.minutes?: number | null` (finite, ≥ 0).

- [ ] **Step 1: Failing tests**
  - entries: `PUT {trackerId: course, date, value: 0, minutes: 40}` → 200 with `minutes: 40`; `PUT` same day `{value: 1}` (no minutes) → `minutes` still 40; `{value: 1, minutes: null}` → `minutes: null`; minutes on a plain tracker → 400 `Minutes only apply to courses`; `minutes: -1` → 400.
  - catalog: Make course (`PATCH {totalUnits: 20}`) on seeded "CS study" with `minutesPerUnit: 45` and entries 2 / 1 lessons → entries get `minutes` 90 / 45; an entry that already has `minutes: 50` keeps 50; a Lesson tracker with no factor copies nothing (minutes stay null); setting `totalUnits` on an existing course (20 → 30) copies nothing again. Finish floor: a course whose last activity is a `{value: 0, minutes: 30}` day on 10-12 → `finished: '2026-10-11'` is 400.
  - dashboard: a course with one `{value: 0, minutes: 40}` day in range → that date is in the Learning area's `activeDates`, and `trackerMinutes` has 40 for its bucket.
- [ ] **Step 2: Run** `npx vitest run server/routes` — Expected: the new tests FAIL.
- [ ] **Step 3: Schema + migration.** Add `minutes: real('minutes')` to `entries`. `npm run backup`, then `npm run db:generate`. Append to the generated SQL, after the `ALTER`, a `--> statement-breakpoint` and:
  ```sql
  UPDATE `entries` SET `minutes` = `value` * (
    SELECT CASE WHEN t.`minutes_per_unit` IS NOT NULL THEN t.`minutes_per_unit`
                WHEN lower(trim(t.`unit`)) IN ('minutes','minute','min','mins') THEN 1 END
    FROM `trackers` t WHERE t.`id` = `entries`.`tracker_id`)
  WHERE `minutes` IS NULL AND `tracker_id` IN
    (SELECT `id` FROM `trackers` WHERE `kind` = 'quantity' AND `total_units` IS NOT NULL);
  ```
  (No factor → `value * NULL` = NULL: nothing copied.)
- [ ] **Step 4: Entries route.** `entryInput.minutes: z.number().finite().min(0, 'must be 0 or more').nullable().optional()`. Refuse non-null `minutes` for a non-course (400 `Minutes only apply to courses`). Insert `minutes ?? null`; on conflict set `minutes` only when the key is present in the request.
- [ ] **Step 5: Catalog.** In PATCH, when `tracker.totalUnits === null && patch.totalUnits != null`, run the tracker update and `UPDATE entries SET minutes = value × minutesFactor(tracker) WHERE trackerId = id AND minutes IS NULL` (skip when the factor is null) in one `db.transaction`. Finish floor query: latest date with `value > 0 OR minutes > 0`.
- [ ] **Step 6: Dashboard.** `trackerMinutes: minutesPerBucket(allTrackers, allEntries, from, to, bucket)`. `activeDates` already receives full entry rows (with `minutes`).
- [ ] **Step 7: Run** `npm test && npm run typecheck` — Expected: PASS.
- [ ] **Step 8: Commit** — `feat: minutes on course entries, one-time estimate copy`

---

### Task 3: Course stats and API with minutes

**Files:**
- Modify: `server/stats/courses.ts`, `server/stats/courses.test.ts`
- Modify: `shared/types.ts` (`CourseStats`, `CourseDetail`)
- Modify: `server/routes/courses.ts`, `server/routes/courses.test.ts`

**Interfaces:**
- Consumes: `entryMinutes` (Task 1).
- Produces: `courseStats(course: CourseRule, entries: { date; value; minutes: number | null }[], today)` where `CourseRule` gains `totalUnits` as `number` (already) and `unit`; `CourseStats.minutesSpent: number` (never null) = Σ `entryMinutes`; new `CourseStats.minutesPerUnit: number | null` = Σ minutes ÷ Σ value over entries with `minutes !== null`, null when that Σ value is 0. `started` / `lastLogged` use days with `value > 0 || minutes > 0`. `courseBuckets` rows: `{ periodStart, units, minutes }`.

- [ ] **Step 1: Failing tests** (`today = '2026-10-15'`, course Lesson 45/unit, total 100, before 5)
  - `[{10-10, value 0, minutes 40}, {10-11, value 2, minutes null}]` → `minutesSpent` 40; `minutesPerUnit` null (the only day with minutes has 0 lessons).
  - `[{v 2, m 100}, {v 0, m 30}, {v 3, m null}]` → `minutesPerUnit` 65 (130 ÷ 2), `minutesSpent` 130.
  - `started` = '2026-10-10' for a minutes-only first day.
  - buckets carry `minutes` per bucket (zero-filled).
  - route: detail of a course with a minutes-only day → `minutesSpent: 40`, `perBucket[i].minutes: 40`.
- [ ] **Step 2: Run** `npx vitest run server/stats/courses.test.ts server/routes/courses.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement**; the route selects `minutes` with entries. Update the existing courses tests whose `minutesSpent` assumed the estimate (they now expect logged minutes; e.g. "minutes exclude unitsBefore" uses entries with `minutes` set).
- [ ] **Step 4: Run** `npm test && npm run typecheck` — Expected: PASS.
- [ ] **Step 5: Commit** — `feat: course time from logged minutes, minutes per lesson`

---

### Task 4: Today, Manage, course page, Dashboard charts

**Files:**
- Modify: `web/src/components/TrackerInput.tsx`, `web/src/pages/Today.tsx`
- Modify: `web/src/pages/Manage.tsx`
- Modify: `web/src/pages/Course.tsx`
- Modify: `web/src/components/AreaCharts.tsx`

**Interfaces:**
- Consumes: `Entry.minutes`, `api.putEntry` with `minutes`, `isCourse`, `isMinuteUnit`, `isEstimated`, `CourseStats.minutesPerUnit`, `perBucket[].minutes`.

- **Today:** for a course not in a minute unit, `TrackerInput` renders `[lessons] {unit}  [minutes] min` (two `InlineText`s, ids `t{id}` and `t{id}-min`, labels `"{name}"` and `"Minutes on {name}"`). `onSave(value, note, minutes)`: saving either field sends both — blank lessons → 0, blank minutes → `null`; both blank → `onClear()`. `Today.save` passes `minutes` through to `putEntry`. Other trackers unchanged (no `minutes` key sent).
- **Manage:** hide the "≈ min each" field when `t.totalUnits !== null`.
- **Course page:** stats line parts: `≈ {h} h spent`, `≈ {minutesPerUnit rounded} min per {unit singular}` (when non-null), rate, weeks to go. Below the units chart, an **Hours per week/month** `StackedBars` (`decimals`, unit `h`, `runningTotal` on) of `perBucket.minutes / 60`, omitted when all zero.
- **Dashboard (`AreaCharts.quantityCharts`):** `timed` = trackers with rows in `data.trackerMinutes`. Add the time chart when any timed tracker has time and some timed tracker `isEstimated` or `isCourse` (time not otherwise visible). Title `Estimated total time per {bucket} (hours)` when any timed tracker `isEstimated`, else `Time per {bucket} (hours)`; "(est.)" and lighter fill only for `isEstimated`. `subjectTimeChart` title: `Time by subject per {bucket} (hours)` unless an estimated tracker is in the area (then keep "Estimated …").

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Run** `npm run typecheck && npm test` — Expected: PASS.
- [ ] **Step 3: Verify on scratch ports** with a scratch DB: make "CS study" a course (Lesson, 45/unit) after logging two lesson days → their minutes are copied; on Today log `0` lessons + `40` min → the day lights on the Dashboard heatmap and C++ time; course page shows min per lesson and the hours chart; Manage hides "≈ min each" for it. Hand the visual click-through to the user if no browser tools are available.
- [ ] **Step 4: Commit** — `feat: log minutes on course days`

---

### Task 5: Migration check on real data, spec

**Files:**
- Modify: `docs/superpowers/specs/2026-10-31-life-tracker-design.md`
- Modify: `docs/superpowers/specs/2026-12-13-course-minutes-design.md` (Status → implemented and folded)

- [ ] **Step 1: Check the migration on a copy of the real DB.** Copy the latest `backups/` snapshot (taken in Task 2 before the migration) into `.superpowers/`; record per course Σ `value × minutes_per_unit`; start the server once on port 3101 with `TRACKER_DB` set to the copy (runs migrations), stop it; record Σ `minutes` per course. Expected: equal for each course with an estimate, and no plain tracker's entries gained `minutes`.
- [ ] **Step 2: Update the main spec:** §3 tables (`entries.minutes`), Courses (minutes, the one-time copy on migration and on Make course…, estimate kept hidden), Derived values (time of an entry, counts toward time, estimated, active day, minutes per lesson), §5 Today (course row's two inputs) and Courses page line and hours chart, Dashboard chart titles, §7 validation (minutes only on courses, ≥ 0; omitted keeps).
- [ ] **Step 3: Run** `npm test && npm run typecheck` — Expected: PASS. Stop any scratch servers; `lsof` shows only the user's on 3000/5173.
- [ ] **Step 4: Commit** — `docs: fold course minutes into the spec`
