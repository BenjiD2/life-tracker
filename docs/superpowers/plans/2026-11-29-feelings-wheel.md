# Feelings Wheel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Log any number of feelings per day from a zooming feelings wheel in the Mood card, and chart them on the dashboard (main feelings per bucket; feelings on low-mood days).

**Architecture:** The wheel is constant data in `shared/feelings.ts`. Feelings live in a new `feelings` table (one `path` string per row, unique per date) tied to the area named "Mood" by name, like books and "Reading". Pure stats in `server/stats/feelings.ts` feed new `DashboardData` fields. The web gets a pure `wheelLayout` geometry module, a `FeelingWheel` SVG component, a Feelings row on Today, and a Feelings section on the dashboard.

**Tech Stack:** TypeScript, Hono, Drizzle + better-sqlite3, Zod, React 19, Recharts, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-feelings-wheel-design.md` (approved). Mockups: `docs/superpowers/specs/feelings-mockup/` (`WheelPicker.dc.html` is the reference for the wheel; its `RAW` tree is the wheel data). Authority on existing behaviour: `docs/superpowers/specs/2026-10-31-life-tracker-design.md`. Read `CLAUDE.md` first.

## Global Constraints

- `tracker.db` is the user's live data. **Run `npm run backup` before `npm run db:generate`** and before editing `server/db/schema.ts` (their `tsx watch` restarts and migrates on any server file change).
- Verify UI on scratch ports only: check `lsof -nP -iTCP:3000 -iTCP:5173 -sTCP:LISTEN`, then `PORT=3101 TRACKER_DB=<scratch>/test.db npx tsx server/index.ts` and `API_PORT=3101 npx vite --port 5199`. Stop both when done. Test data never goes in `tracker.db`.
- Dates are `DateStr` strings; `Date` only inside `shared/dates.ts`. `server/stats/` stays pure.
- Errors are JSON `{ error }` via `fail()` / `validate()` in `server/routes/http.ts`.
- Path strings join levels with `'/'` (e.g. `'Fearful/Anxious/Worried'`). UI shows them joined with `' › '`.
- Core colours start from: Happy `#E5846C`, Sad `#CE7A88`, Disgusted `#A97CB6`, Angry `#7473B2`, Fearful `#19A3BE`, Bad `#2BB89A`, Surprised `#E8A64C`.
- Tints in the UI mix toward `var(--surface)`, not white, so they work in the dark theme: `color-mix(in srgb, <core> N%, var(--surface))`.
- Each commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Work on branch `feelings-wheel`. Don't push.
- Every task ends green: `npm test` and `npm run typecheck`.

## Review Focus

1. **Same feeling logged twice quickly** (double-click Log): the server returns the existing row with 200, and Today shows one chip. Pinned in Task 2 (route test) and Task 5 (chip list replaces by id).
2. **Path not exactly on the wheel**, e.g. `['fearful']`, `['Fearful','Worried']` (skips a level), `['Bad','Anxious']`, 4 levels, `[]`: 400. Pinned in Task 1 (`isOnWheel` tests) and Task 2 (route test).
3. **Mood area renamed or missing:** dashboard still returns the feelings fields, nothing crashes, and feelings add no activity anywhere. Pinned in Task 3 (dashboard route test).
4. **Feelings just outside the range** whose week overlaps the range start must not count, like `totalsPerBucket`. Pinned in Task 3 (stats test).
5. **Changing the Today date while the wheel is open:** the wheel closes, and chips belong to the new date (no stale or late-arriving list). Pinned in Task 5 (manual verification step).

---

### Task 1: Wheel data and Mood-area helper

**Files:**
- Create: `shared/feelings.ts`, `shared/feelings.test.ts`, `shared/mood-area.ts`, `shared/mood-area.test.ts`

**Interfaces:**
- Produces:
  - `type FeelingNode = { name: string; children: FeelingNode[] }`
  - `type Core = FeelingNode & { color: string }`
  - `const WHEEL: Core[]`: the seven cores in wheel order Happy, Sad, Disgusted, Angry, Fearful, Bad, Surprised, with children exactly as `RAW` in `feelings-mockup/WheelPicker.dc.html`
  - `const PATH_SEP = '/'`; `joinPath(path: string[]): string`; `splitPath(s: string): string[]`
  - `isOnWheel(path: string[]): boolean`: 1–3 names, each an exact child of the previous level
  - `coreColor(core: string): string` (throws on an unknown core)
  - `comparePaths(a: string[], b: string[]): number`: wheel order level by level (index among siblings); a prefix sorts before its extensions
  - `formatPath(path: string[]): string`: joined with `' › '`
  - `isMoodArea(area: Pick<Area, 'name'>): boolean`: trimmed, case-insensitive `'mood'`, mirroring `shared/books-area.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// shared/feelings.test.ts
it('has 7 cores, 41 middle and 82 specific feelings', () => {
  expect(WHEEL.map((c) => c.name)).toEqual(['Happy', 'Sad', 'Disgusted', 'Angry', 'Fearful', 'Bad', 'Surprised']);
  expect(WHEEL.flatMap((c) => c.children)).toHaveLength(41);
  expect(WHEEL.flatMap((c) => c.children.flatMap((m) => m.children))).toHaveLength(82);
});
it('isOnWheel accepts any depth along a real path', () => {
  for (const p of [['Fearful'], ['Fearful', 'Anxious'], ['Fearful', 'Anxious', 'Worried'], ['Bad', 'Stressed', 'Overwhelmed'], ['Angry', 'Let down']])
    expect(isOnWheel(p)).toBe(true);
});
it('isOnWheel rejects wrong case, skipped levels, wrong parents, too deep, empty', () => {
  for (const p of [['fearful'], ['Fearful', 'Worried'], ['Bad', 'Anxious'], ['Fearful', 'Anxious', 'Worried', 'X'], [], ['Fearful ']])
    expect(isOnWheel(p)).toBe(false);
});
it('joinPath / splitPath round-trip', () => {
  expect(joinPath(['Bad', 'Stressed', 'Out of control'])).toBe('Bad/Stressed/Out of control');
  expect(splitPath('Bad/Stressed/Out of control')).toEqual(['Bad', 'Stressed', 'Out of control']);
});
it('no wheel word contains the separator', () => { /* walk WHEEL, expect no name to include '/' */ });
it('comparePaths follows the wheel and puts a prefix first', () => {
  const sorted = [['Sad'], ['Fearful', 'Anxious', 'Worried'], ['Happy', 'Content'], ['Fearful', 'Anxious'], ['Fearful', 'Scared']].sort(comparePaths);
  expect(sorted).toEqual([['Happy', 'Content'], ['Sad'], ['Fearful', 'Scared'], ['Fearful', 'Anxious'], ['Fearful', 'Anxious', 'Worried']]);
});
it('coreColor', () => { expect(coreColor('Fearful')).toMatch(/^#[0-9a-fA-F]{6}$/); expect(() => coreColor('Calm')).toThrow(); });

// shared/mood-area.test.ts
it('matches "Mood" trimmed and case-insensitive only', () => {
  expect(isMoodArea({ name: ' mood ' })).toBe(true);
  expect(isMoodArea({ name: 'Moods' })).toBe(false);
});
```

- [ ] **Step 2: Run `npx vitest run shared/feelings.test.ts shared/mood-area.test.ts`.** Expected: FAIL (modules missing).
- [ ] **Step 3: Implement both modules.** Copy the tree from the mockup's `RAW`. Colours start at the Global Constraints values. Tune lightness only in Task 6, where they're seen side by side.
- [ ] **Step 4: Run the same command.** Expected: PASS. Then `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: feelings wheel data and Mood area helper`.

---

### Task 2: `feelings` table and API

**Files:**
- Modify: `server/db/schema.ts` (add table), `shared/schemas.ts`, `shared/types.ts`, `server/app.ts`, `web/src/api.ts`
- Create: `server/routes/feelings.ts`, `server/routes/feelings.test.ts`, the generated migration in `server/db/migrations/`

**Interfaces:**
- Consumes: `isOnWheel`, `joinPath`, `splitPath` (Task 1)
- Produces:
  - Table `feelings`: `id` integer PK autoincrement, `date` text not null, `path` text not null, `uniqueIndex('feelings_date_path').on(date, path)`
  - `type FeelingLog = { id: number; date: DateStr; path: string[] }` in `shared/types.ts` (the API shape; the route splits `path`)
  - `feelingInput = z.object({ date: dateStr, path: z.array(z.string()).min(1).max(3) })`, plus `type FeelingInput`
  - Routes: `GET /api/feelings?date=` → `FeelingLog[]` by id; `POST /api/feelings` → `FeelingLog`, 201 new / 200 existing / 400 off the wheel; `DELETE /api/feelings/:id` → 204 / 404
  - `web/src/api.ts`: `getFeelings(date: DateStr)`, `logFeeling(json: FeelingInput)`, `deleteFeeling(id: number)`

- [ ] **Step 1: Write the failing route tests** in `server/routes/feelings.test.ts` using `setup()`:

```ts
it('logs a feeling at any depth and lists the day in order', async () => {
  const { req } = setup();
  const a = await req('POST', '/api/feelings', { date: '2026-10-15', path: ['Fearful', 'Anxious', 'Worried'] });
  expect(a).toMatchObject({ status: 201, body: { date: '2026-10-15', path: ['Fearful', 'Anxious', 'Worried'] } });
  await req('POST', '/api/feelings', { date: '2026-10-15', path: ['Bad'] });
  await req('POST', '/api/feelings', { date: '2026-10-16', path: ['Happy'] });
  const day = await req('GET', '/api/feelings?date=2026-10-15');
  expect(day.body.map((f: FeelingLog) => f.path)).toEqual([['Fearful', 'Anxious', 'Worried'], ['Bad']]);
});
it('logging the same path twice in a day returns the existing row with 200', async () => {
  // second POST: status 200, same id; GET lists one
});
it('refuses a path not on the wheel with 400', async () => {
  for (const path of [['fearful'], ['Fearful', 'Worried'], ['Bad', 'Anxious'], ['Fearful', 'Anxious', 'Worried', 'X'], []])
    expect((await req('POST', '/api/feelings', { date: '2026-10-15', path })).status).toBe(400);
});
it('refuses a bad date with 400', async () => { /* date: '2026-13-01' → 400 */ });
it('deletes by id; deleting again is 404', async () => { /* 204 then 404; GET empty */ });
```

- [ ] **Step 2: Run `npx vitest run server/routes/feelings.test.ts`.** Expected: FAIL (404s: no route).
- [ ] **Step 3: `npm run backup`**, then add the table to `server/db/schema.ts` and run `npm run db:generate`. Expected: a new `0005_*.sql` with `CREATE TABLE \`feelings\`` and the unique index, and no changes to other tables. Read it before going on.
- [ ] **Step 4: Implement `feelingRoutes(db: Db)`** in `server/routes/feelings.ts` and mount it in `createApp`. For POST: validate, check `isOnWheel` (400 `"Not a feeling on the wheel: <path joined ' › '>"`), select an existing (date, path) row and return it with 200, else insert and return 201. Add the three `api.ts` functions.
- [ ] **Step 5: Run `npm test && npm run typecheck`.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: feelings table and API` (include the migration and its `meta/` snapshot).

---

### Task 3: Feelings stats, dashboard data, Mood-area activity

**Files:**
- Create: `server/stats/feelings.ts`, `server/stats/feelings.test.ts`
- Modify: `shared/types.ts` (`DashboardData`), `server/routes/dashboard.ts`, `server/routes/goal-progress.ts`, `server/routes/dashboard.test.ts`, `server/routes/goals.test.ts`

**Interfaces:**
- Consumes: `WHEEL`, `splitPath`, `comparePaths`, `isMoodArea` (Task 1); `feelings` table (Task 2); `bucketStarts` (`server/stats/buckets.ts`); `periodBounds` (`shared/dates.ts`)
- Produces:
  - `feelingsPerBucket(rows: { date: DateStr; path: string }[], from: DateStr, to: DateStr, bucket: Period): { periodStart: DateStr; counts: Record<string, number> }[]`: one row per bucket from `bucketStarts`, `counts` has every core in wheel order (0-filled), and only dates inside [from, to] count
  - `lowMoodDates(entries: { trackerId: number; date: DateStr; value: number }[], ratingIds: ReadonlySet<number>, from: DateStr, to: DateStr): Set<DateStr>`: dates in range where any of `ratingIds` has value ≤ 2
  - `lowMoodFeelings(rows: { date: DateStr; path: string }[], lowDates: ReadonlySet<DateStr>, limit = 8): { path: string[]; count: number }[]`: count desc, ties by `comparePaths`
  - `feelingDates(rows: { date: DateStr }[]): Set<DateStr>`
  - `DashboardData` gains `feelingsPerBucket` (as returned) and `lowMood: { days: number; feelings: { path: string[]; count: number }[] }`

- [ ] **Step 1: Write the failing stats tests** (`server/stats/feelings.test.ts`):

```ts
it('feelingsPerBucket counts by core per week, zero-filled, only inside the range', () => {
  const rows = [
    { date: '2026-09-30', path: 'Fearful' },               // before from, though its week overlaps
    { date: '2026-10-01', path: 'Fearful/Anxious' },
    { date: '2026-10-02', path: 'Fearful/Anxious/Worried' },
    { date: '2026-10-06', path: 'Happy' },
  ];
  const r = feelingsPerBucket(rows, '2026-10-01', '2026-10-07', 'week');
  expect(r.map((b) => b.periodStart)).toEqual(['2026-09-28', '2026-10-05']);
  expect(r[0].counts).toMatchObject({ Fearful: 2, Happy: 0 });
  expect(Object.keys(r[0].counts)).toEqual(['Happy', 'Sad', 'Disgusted', 'Angry', 'Fearful', 'Bad', 'Surprised']);
  expect(r[1].counts.Happy).toBe(1);
});
it('lowMoodDates: any rating tracker at 1 or 2, inside the range', () => {
  const e = [{ trackerId: 1, date: '2026-10-01', value: 2 }, { trackerId: 1, date: '2026-10-02', value: 3 },
    { trackerId: 9, date: '2026-10-03', value: 1 }, { trackerId: 1, date: '2026-09-01', value: 1 }];
  expect([...lowMoodDates(e, new Set([1]), '2026-10-01', '2026-10-31')]).toEqual(['2026-10-01']);
});
it('lowMoodFeelings keeps logged depth, counts desc, ties in wheel order, top 8', () => {
  const low = new Set(['2026-10-01', '2026-10-02']);
  const rows = [
    { date: '2026-10-01', path: 'Fearful/Anxious' }, { date: '2026-10-02', path: 'Fearful/Anxious' },
    { date: '2026-10-01', path: 'Fearful/Anxious/Worried' }, { date: '2026-10-01', path: 'Sad' },
    { date: '2026-10-05', path: 'Happy' }, // not a low day
  ];
  expect(lowMoodFeelings(rows, low)).toEqual([
    { path: ['Fearful', 'Anxious'], count: 2 }, { path: ['Sad'], count: 1 }, { path: ['Fearful', 'Anxious', 'Worried'], count: 1 },
  ]);
  // plus: 10 distinct low-day paths → length 8
});
```

- [ ] **Step 2: Write the failing dashboard route tests** (`server/routes/dashboard.test.ts`; log via the API):
  - Mood rated 2 on 10-10 with feelings `Fearful/Anxious` on 10-10 and `Happy` on 10-12: `lowMood` is `{ days: 1, feelings: [{ path: ['Fearful','Anxious'], count: 1 }] }`, and `feelingsPerBucket` sums to 2 across buckets.
  - A feeling on a day with no Mood entry makes that day appear in the Mood area's `activeDates`.
  - After `PATCH /api/areas/:moodId { name: 'Feels' }`, the feelings-only day is in no area's `activeDates`, `lowMood.days` is 0, and the response still has both fields.
  - In `goals.test.ts`: an area-wide consistency goal on Mood counts a feelings-only day.
- [ ] **Step 3: Run `npx vitest run server/stats/feelings.test.ts server/routes/dashboard.test.ts server/routes/goals.test.ts`.** Expected: FAIL.
- [ ] **Step 4: Implement the stats module.** In `dashboard.ts` and `goal-progress.ts`, load `feelings` once. For a Mood area, `alsoActive` also gets `feelingDates(rows)` (concatenate with `readDays` when an area is both, which is harmless). `ratingIds` = rating trackers, archived included, in areas where `isMoodArea`.
- [ ] **Step 5: Run `npm test && npm run typecheck`.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: feelings stats on the dashboard; feelings count as Mood activity`.

---

### Task 4: Wheel geometry and `FeelingWheel` component

**Files:**
- Create: `web/src/components/wheelLayout.ts`, `web/src/components/wheelLayout.test.ts`, `web/src/components/FeelingWheel.tsx`
- Modify: `web/src/styles.css` (wheel classes)

**Interfaces:**
- Consumes: `WHEEL`, `coreColor`, `formatPath` (Task 1)
- Produces:
  - `type Wedge = { path: string[]; depth: number /* ring index from the centre, 0-based */; a0: number; a1: number /* radians, clockwise from 12 o'clock */; level: 1 | 2 | 3 /* path.length */ }`
  - `focusOf(selected: string[]): string[]`: `selected` if it has children, else its parent
  - `wheelLayout(focus: string[]): Wedge[]`: every descendant of `focus` down to the specific ring, angles weighted by the number of specific words under each node, spanning [0, 2π)
  - `sectorPath(a0: number, a1: number, rInner: number, rOuter: number, c: number): string`: SVG `d`; a full circle is capped just under 2π
  - `<FeelingWheel loggedToday: string[][]; onLog: (path: string[]) => void; onClose: () => void />`

- [ ] **Step 1: Write the failing tests** (`wheelLayout.test.ts`):

```ts
it('full wheel: 7 + 41 + 82 wedges over three rings, closing the circle', () => {
  const w = wheelLayout([]);
  expect(w.filter((x) => x.depth === 0)).toHaveLength(7);
  expect(w.filter((x) => x.depth === 2)).toHaveLength(82);
  const outer = w.filter((x) => x.depth === 2);
  expect(outer[0].a0).toBe(0);
  expect(outer.at(-1)!.a1).toBeCloseTo(2 * Math.PI);
  outer.forEach((x) => expect(x.a1 - x.a0).toBeCloseTo((2 * Math.PI) / 82)); // weighted by specific words → even outer ring
});
it('zoomed on a core: its middles at depth 0 and specifics at depth 1, full circle', () => {
  const w = wheelLayout(['Fearful']);
  expect(w.filter((x) => x.depth === 0).map((x) => x.path.at(-1))).toEqual(['Scared', 'Anxious', 'Insecure', 'Weak', 'Rejected', 'Threatened']);
  expect(w.every((x) => x.path[0] === 'Fearful')).toBe(true);
});
it('focusOf: a specific word focuses its parent', () => {
  expect(focusOf(['Fearful', 'Anxious', 'Worried'])).toEqual(['Fearful', 'Anxious']);
  expect(focusOf(['Fearful'])).toEqual(['Fearful']);
  expect(focusOf([])).toEqual([]);
});
it('sectorPath never degenerates on a full circle', () => {
  expect(sectorPath(0, 2 * Math.PI, 78, 290, 300)).not.toContain('NaN');
});
```

- [ ] **Step 2: Run `npx vitest run web/src/components/wheelLayout.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement `wheelLayout.ts`**, then `FeelingWheel.tsx`, matching spec §4.5 and `WheelPicker.dc.html`:
  - Fixed 600 × 600 SVG; centre radius about 78, outer about 292; ring width = available ÷ ring count.
  - Fills: core = colour; middle and specific are lighter tints (Global Constraints).
  - Radial labels flipped on the left half; hide a label whose arc is under about 13px.
  - The chosen wedge gets an ink stroke. When a specific word is selected, wedges not on its path dim to 0.35.
  - The centre is a `<button>` ("How are you feeling?" or the focus name) that zooms out one level.
  - Each wedge `<path>` has `role="button"`, `tabIndex={0}`, `aria-label={formatPath(path)}`, and handles click / Enter / Space.
  - Side panel: selected path, hint, **Log feeling** (disabled when nothing is selected or the path is in `loggedToday`, with "Already logged today"), and a **Close** link.
  - Zoom animation is optional.
- [ ] **Step 4: Run `npm test && npm run typecheck`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: zooming feelings wheel component`.

---

### Task 5: Feelings row on Today

**Files:**
- Create: `web/src/components/FeelingsRow.tsx`
- Modify: `web/src/pages/Today.tsx`, `web/src/styles.css` (chip styles)

**Interfaces:**
- Consumes: `getFeelings`, `logFeeling`, `deleteFeeling`, `FeelingLog` (Task 2); `FeelingWheel` (Task 4); `isMoodArea`, `coreColor`, `formatPath` (Task 1); `useAttempt` (existing)
- Produces: `<FeelingsRow date: DateStr; feelings: FeelingLog[]; onLog: (path: string[]) => void; onRemove: (id: number) => void; error?: string />`

- [ ] **Step 1: In `Today.tsx`**, fetch `getFeelings(date)` beside `getEntries(date)` inside the same `live`-guarded effect. On log, merge the returned row by id (`[...prev.filter((f) => f.id !== row.id), row]`, keeping order by id) so a repeat never duplicates a chip. On remove, filter it out. Errors go under key `'feelings'` via `attempt`.
- [ ] **Step 2: Render the Mood card when `isMoodArea(area)` even if it has no active trackers.** Put `<FeelingsRow key={date} …/>` after its trackers. `key={date}` closes an open wheel when the date changes.
- [ ] **Step 3: Implement `FeelingsRow`.** Use the `.tracker` grid row labelled "Feelings". Chips are tinted by core with an × button (`aria-label="Remove <path>"`). **+ Add feeling** opens the wheel inline. Logging closes it. The wheel starts closed on every render of a new date.
- [ ] **Step 4: Run `npm test && npm run typecheck`.** Expected: PASS.
- [ ] **Step 5: Verify on scratch ports** (Global Constraints) in a full browser window. Expected:
  - The row starts collapsed. You can log `Fearful` (stop at core), `Fearful › Anxious › Worried` (one click on the full wheel) and `Bad › Tired`.
  - Logging the same path again shows "Already logged today".
  - × removes a chip.
  - Opening the wheel then pressing ◀ closes it and shows the previous day's chips only.
  - Renaming the Mood area in Manage removes the row. Renaming it back restores it with the data intact.
  - Tab reaches wedges and Enter selects. Dark theme is readable.
- [ ] **Step 6: Commit** `feat: log feelings from the wheel on Today`.

---

### Task 6: Feelings section on the dashboard

**Files:**
- Create: `web/src/components/FeelingsSection.tsx`
- Modify: `web/src/components/Charts.tsx` (`StackedBars`), `web/src/pages/Dashboard.tsx` (`AreaCard`), `shared/feelings.ts` (colour tuning), `web/src/styles.css`

**Interfaces:**
- Consumes: `DashboardData.feelingsPerBucket`, `DashboardData.lowMood` (Task 3); `WHEEL`, `coreColor`, `formatPath`, `isMoodArea` (Task 1)
- Produces: `StackedBars` gains `runningTotal?: boolean` (default `true`; when `false`, no right axis, no line, no legend entry). `<FeelingsSection data: DashboardData />`

- [ ] **Step 1: Add `runningTotal`** to `StackedBars`. Existing charts stay unchanged (default `true`).
- [ ] **Step 2: Implement `FeelingsSection`**, rendered last in `AreaCard` when `isMoodArea(area)`. Leave it out entirely when every bucket's counts are 0.
  - **Main chart:** title `Feelings per ${data.bucket}`; `StackedBars` with `runningTotal={false}`; series = `WHEEL` in order, `label: \`${name} ${totalInRange}\``, `color: coreColor(name)`; rows from `feelingsPerBucket`.
  - **On low-mood days:** subtitle `Feelings logged on the ${days} days rated 1–2`, with singular "day" for 1. Then an ordered list of `formatPath(path)`, `count×`, and a bar in the core colour scaled to the top count.
  - **Empty states:** `days === 0` → "No days rated 1–2 in this range"; `days > 0` with no feelings → "No feelings logged on low days".
- [ ] **Step 3: Tune core colours** in `shared/feelings.ts`. Neighbouring stacks (Happy / Surprised / Sad; Angry / Disgusted) must differ clearly in lightness in both themes, and each must stay recognisably its wheel hue. Check against the dataviz skill's palette guidance.
- [ ] **Step 4: Run `npm test && npm run typecheck`.** Expected: PASS.
- [ ] **Step 5: Verify on scratch ports.** Seed the scratch DB through the API with about 3 weeks of ratings and feelings, including two days rated 1–2. Expected:
  - Stacks follow wheel order with no running-total line.
  - The legend shows totals.
  - The low-mood list keeps depths separate and ranks correctly.
  - Changing the range updates both.
  - A range with no feelings hides the section.
  - Other areas' charts still show their running-total line.
- [ ] **Step 6: Commit** `feat: feelings charts in the Mood area`.

---

### Task 7: Fold into the main spec

**Files:**
- Modify: `docs/superpowers/specs/2026-10-31-life-tracker-design.md`, `docs/superpowers/specs/2026-11-29-feelings-wheel-design.md` (status line), `README.md`

- [ ] **Step 1: Update the main spec:**
  - §3: the `feelings` table, and a "Mood area" derived-value note next to the Reading one, including Mood activity.
  - §5: Today's Feelings row, the dashboard Feelings section, and the running-total exception.
  - §6: `feelings.ts`, `mood-area.ts`.
  - §7: path validation, the idempotent POST, and DELETE 404.
- [ ] **Step 2: Set the feelings design doc's status** to "Implemented 2026-MM-DD on branch `feelings-wheel` and folded into …". Add "feelings" to README's feature line.
- [ ] **Step 3: Run `npm test && npm run typecheck`** one last time. Expected: PASS.
- [ ] **Step 4: Commit** `docs: fold the feelings wheel into the design spec`.
