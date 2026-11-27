# Book Start Dates and Running Totals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the user see, set, and edit a book's start date, and add a running-total line, on its own right-hand axis, to every Dashboard bar chart.

**Architecture:** `books.started` already exists, so the API only needs to accept it, with validation in `server/routes/books.ts`. The Books page shows and edits it. The running total is a pure helper in `shared/`. `TrendChart` gains a `runningTotal` flag that switches its bar mode to a Recharts `ComposedChart` with a second y axis. `BarCharts` and `PagesChart` turn that flag on.

**Tech Stack:** Hono, Drizzle/SQLite, Zod, React, Recharts 3, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-27-started-and-running-totals-design.md`. Also read the project's `CLAUDE.md` and `docs/superpowers/specs/2026-10-31-life-tracker-design.md`, which is the authority and gets updated in Tasks 2 and 4.

## Global Constraints

- Dates are `DateStr` ('YYYY-MM-DD') compared as strings. `Date` appears only in `shared/dates.ts`.
- Errors are JSON `{ error }` with status 400 / 404 / 409. Request bodies are Zod schemas in `shared/schemas.ts`.
- No migration: `books.started` already exists (nullable text). Don't run `db:generate`.
- Tests live under `server/**` and `shared/**` only (see `vitest.config.ts`). UI is verified by running the app on scratch ports (3101 / 5199) against a scratch DB, never `tracker.db`.
- Running-total copy is exactly "Running total" (legend and tooltip).
- Run `npm test` and `npm run typecheck` before each commit.

## Review Focus

1. **Finishing via the page log on a date before `started`** (PUT `/reading-log` with `finish: true`). This should be a 400, the same rule as PATCH. Tested in Task 1.
2. **Marking a book done whose `started` is today, with no explicit `finished`.** `finished` defaults to today, which is equal and allowed. Tested in Task 1.
3. **Legacy rows with `started: null`.** The UI must not render "Started null", and PATCH must still work on them. Tested in Task 1 (API). Checked by hand in Task 2 (UI).
4. **Fractional hours charts.** The running total must not show float noise such as `0.30000000000000004`. Tested in Task 3.
5. **A single-series chart (Pages read) with the line on.** The legend must appear so "Running total" is named. Checked by hand in Task 4.

---

### Task 1: API accepts and validates `started`

**Files:**
- Modify: `shared/schemas.ts` (`bookInput`, `bookPatch`)
- Modify: `server/routes/books.ts`
- Test: `server/routes/books.test.ts`

**Interfaces:**
- Produces: `BookInput.started?: DateStr` and `BookPatch.started?: DateStr`. Web callers (Task 2) send these through the existing `api.createBook` and `api.updateBook`.

- [ ] **Step 1: Write the failing tests** in `books.test.ts`, inside `describe('books')`. `withBook` creates the book on 2026-10-15:

```ts
it('POST with started uses it; started in the future → 400', async () => {
  const { req } = setup('2026-10-15');
  expect((await req('POST', '/api/books', { title: 'a', author: 'b', totalPages: 10, started: '2026-09-01' })).body)
    .toMatchObject({ started: '2026-09-01' });
  expect((await req('POST', '/api/books', { title: 'a', author: 'b', totalPages: 10, started: '2026-10-16' })).status).toBe(400);
});

it('PATCH started edits it; future → 400; after finished → 400', async () => {
  const { req, book } = await withBook();
  expect((await req('PATCH', `/api/books/${book.id}`, { started: '2026-09-01' })).body).toMatchObject({ started: '2026-09-01' });
  expect((await req('PATCH', `/api/books/${book.id}`, { started: '2026-10-16' })).status).toBe(400);
  await req('PATCH', `/api/books/${book.id}`, { status: 'done', finished: '2026-10-01' });
  const r = await req('PATCH', `/api/books/${book.id}`, { started: '2026-10-02' });
  expect(r.status).toBe(400);
  expect(r.body.error).toContain('finished');
});

it('PATCH finished before started → 400; done with default finished on the start day is fine', async () => {
  const { req, book } = await withBook(); // started 2026-10-15
  expect((await req('PATCH', `/api/books/${book.id}`, { status: 'done', finished: '2026-10-14' })).status).toBe(400);
  expect((await req('PATCH', `/api/books/${book.id}`, { status: 'done' })).body).toMatchObject({ finished: '2026-10-15' });
});

it('PUT reading-log finishing on a date before started → 400', async () => {
  const { req, book } = await withBook(200); // started 2026-10-15
  expect((await req('PUT', '/api/reading-log', { bookId: book.id, date: '2026-10-14', pageReached: 200, finish: true })).status).toBe(400);
});

it('PATCH works on a legacy book with started null', async () => {
  const { req, db, book } = await withBook();
  db.update(books).set({ started: null }).where(eq(books.id, book.id)).run();
  expect((await req('PATCH', `/api/books/${book.id}`, { status: 'done', finished: '2026-10-01' })).status).toBe(200);
});
```

(Check that `setup` returns `db`. If it doesn't, add it to `setup`'s return value in `server/routes/testing.ts`. Import `books` and `eq` as the route does.)

- [ ] **Step 2: Run** `npx vitest run server/routes/books.test.ts`. Expected: the new tests fail (the Zod `.strict()` rejects `started`, and there are no date checks yet).

- [ ] **Step 3: Implement.**
  - `shared/schemas.ts`: add `started: dateStr.optional()` to `bookInput`. Add `started: dateStr` to `bookPatch`'s object (it's already `.partial()`). Give it a doc comment: `/** When reading began, if not the day the book was added. */`
  - `server/routes/books.ts`:
    - POST: use `started: input.started ?? today()`. Return 400 `"started can't be in the future"` when `started > today()`.
    - PATCH: after computing `finished`, set `started = patch.started ?? book.started`.
      - If `patch.started` is set and `> today()`, return 400 `"started can't be in the future"`.
      - If `started && finished && started > finished`, return 400 ``started (${started}) can't be after finished (${finished})``. The message must contain "finished".
    - PUT `/reading-log`: if `finish && book.started && log.date < book.started`, return 400 ``can't finish before the start date (${book.started})``.

- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.

- [ ] **Step 5: Commit:** `git commit -m "feat: set and edit a book's start date"`

---

### Task 2: Books page shows and edits the start date

**Files:**
- Modify: `web/src/pages/Books.tsx`
- Modify: `docs/superpowers/specs/2026-10-31-life-tracker-design.md` (§ Books page item 3, and the validation list near "A book's `start_page`")

**Interfaces:**
- Consumes: `BookPatch.started` and `BookInput.started` from Task 1. `formatShort` (`'Oct 12'`) from `web/src/format.ts`. `InlineText` already supports `type="date"`.

- [ ] **Step 1: Implement.**
  - **Reading rows:** add a muted `Started {formatShort(b.started)}` after the author/topic span, only when `b.started` is set.
  - **Finished rows:** the right-hand date becomes `{formatShort(started)} – {formatDay(finished)}` when both are set. Otherwise show just the finish date, as now.
  - **`BookEditor`:** add `<label className="row muted">Started <InlineText type="date" label="Started" value={book.started ?? ''} required onSave={(v) => save({ started: v })} /></label>`, after "Started at page". Because the label says "Started", rename the existing page label to "Tracking from page" so the two aren't confused. Keep its `title` tooltip.
  - **`AddBook`:** add a `started` field to the form state (default `''`) and an `<input type="date" aria-label="Started" title="When you started reading; blank means today">`. Send `started: form.started || undefined`.

- [ ] **Step 2: Update the main spec.**
  - Item 3 (Books) gains: "each book shows its start date (editable, optionally set when adding; defaults to the day it's added)".
  - The validation list gains: "`started` is not in the future and not after `finished`; finishing via a page log on a date before `started` is rejected".

- [ ] **Step 3: Verify in the app.**
  - Check `lsof -nP -iTCP:3000 -iTCP:5173 -sTCP:LISTEN`, then start a scratch copy: `PORT=3101 TRACKER_DB=<scratchpad>/test.db npx tsx server/index.ts` and `API_PORT=3101 npx vite --port 5199`.
  - Add a book with a past start date. Edit it. Try a future date and check the error shows under the row. Mark it done and check the finished shelf shows the range.
  - Set a scratch book's `started` to NULL with `sqlite3` and check the row shows no "Started" text.
  - Stop both servers.

- [ ] **Step 4: Run** `npm run typecheck`, then commit: `git commit -m "feat: show and edit book start dates on the Books page"`

---

### Task 3: Running-total helper

**Files:**
- Create: `shared/running-total.ts`
- Test: `shared/running-total.test.ts`

**Interfaces:**
- Produces: `export const RUNNING_TOTAL_KEY = 'runningTotal'` and `export function withRunningTotal<R extends Record<string, string | number>>(rows: R[], keys: string[]): (R & { runningTotal: number })[]`. Each output row carries the cumulative sum of `keys`, over that row and every row before it. Missing or non-numeric values count as 0. The result is rounded to 2 decimals. The input isn't mutated.

- [ ] **Step 1: Write the failing tests:**

```ts
import { describe, expect, it } from 'vitest';
import { withRunningTotal } from './running-total';

describe('withRunningTotal', () => {
  it('sums every key per row, cumulatively, keeping the row', () => {
    expect(withRunningTotal([{ x: 'a', t1: 2, t2: 3 }, { x: 'b', t1: 0, t2: 1 }, { x: 'c', t1: 4, t2: 0 }], ['t1', 't2']))
      .toEqual([{ x: 'a', t1: 2, t2: 3, runningTotal: 5 }, { x: 'b', t1: 0, t2: 1, runningTotal: 6 }, { x: 'c', t1: 4, t2: 0, runningTotal: 10 }]);
  });
  it('treats missing keys as 0 and ignores keys not listed', () => {
    expect(withRunningTotal([{ x: 'a', t1: 1, other: 99 }, { x: 'b' }], ['t1', 't2']).map((r) => r.runningTotal)).toEqual([1, 1]);
  });
  it('rounds away float noise from fractional hours', () => {
    expect(withRunningTotal([{ x: 'a', h: 0.1 }, { x: 'b', h: 0.2 }], ['h'])[1].runningTotal).toBe(0.3);
  });
  it('empty in, empty out', () => {
    expect(withRunningTotal([], ['t1'])).toEqual([]);
  });
});
```

- [ ] **Step 2: Run** `npx vitest run shared/running-total.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `withRunningTotal` as described in the Interfaces block. Round with `Math.round(sum * 100) / 100`, applied to the running sum each step.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit:** `git commit -m "feat: running-total helper for chart rows"`

---

### Task 4: Running-total line on Dashboard bar charts

**Files:**
- Modify: `web/src/components/TrendChart.tsx`
- Modify: `web/src/components/AreaCharts.tsx` (`BarCharts`)
- Modify: `web/src/pages/Dashboard.tsx` (`PagesChart`)
- Modify: `web/src/styles.css` (new token)
- Modify: `docs/superpowers/specs/2026-10-31-life-tracker-design.md` (§ Dashboard, "Quantity charts never mix units…")

**Interfaces:**
- Consumes: `withRunningTotal` and `RUNNING_TOTAL_KEY` from Task 3.
- Produces: a new `TrendChart` prop, `runningTotal?: boolean` (bar charts only). Default `false`, so other callers are unchanged.

- [ ] **Step 1: Add the colour token.** In `styles.css`, next to `--series-1…4`, add `--running-total`: light `#7a4fd1`, dark `#9d80f2`. Purple is distinct from the blue, orange, green, and amber slots. Check it reads against the card surface in both schemes, and adjust if it doesn't.

- [ ] **Step 2: Extend `TrendChart`.** When `kind === 'bar' && runningTotal`:
  - Render a `ComposedChart` instead of `BarChart`, with `data={withRunningTotal(data, series.map((s) => s.key))}`.
  - Bars get `yAxisId="left"`. The existing `YAxis` becomes `yAxisId="left"`.
  - Add a second `<YAxis yAxisId="right" orientation="right" axisLine={false} tickLine={false} tick={{ fill: 'var(--running-total)', fontSize: 11 }} allowDecimals={decimals} width={decimals ? 48 : 36} />`.
  - Add `<Line yAxisId="right" dataKey={RUNNING_TOTAL_KEY} name="Running total" stroke="var(--running-total)" strokeWidth={2} dot={{ r: 3, fill: 'var(--running-total)', stroke: 'var(--surface)', strokeWidth: 1 }} isAnimationActive={false} />`.
  - Show the legend whenever `runningTotal` is on, so a single-series chart still names the line.
  - In the tooltip, label the `RUNNING_TOTAL_KEY` row "Running total". Today the label is looked up in `series`, so add a fallback.
  - Restructure as you see fit: the `common` fragment holds the left `YAxis`, which now needs the `yAxisId` only in combined mode. Either pass `yAxisId` everywhere (Recharts defaults it to `0`) or build the axis per mode.

- [ ] **Step 3: Wire it up.** Pass `runningTotal` in `BarCharts` (every spec) and in `PagesChart`. Leave `RatingChart` unchanged.

- [ ] **Step 4: Update the main spec.** In § Dashboard, after "each unit gets its own bar chart, stacked by tracker", add: "Every bar chart (including Pages read) also draws a **Running total** line: the cumulative sum of its stacks from 0 at the start of the range, on a right-hand axis coloured to match."

- [ ] **Step 5: Verify in the app** (scratch ports and scratch DB, as in Task 2).
  - Seed a few weeks of quantity entries, including one tracker with minutes per unit so the estimated-hours chart appears, and some reading logs.
  - Check that each bar chart and Pages read show the line, the right axis in purple, "Running total" in the legend and tooltip, and bars at their usual height.
  - Switch the range to "this year" and to a custom range, and check the line restarts at the range start.
  - Check dark mode (toggle the system appearance).
  - Stop both servers.

- [ ] **Step 6: Run** `npm test && npm run typecheck`, then commit: `git commit -m "feat: running-total line on dashboard bar charts"`
