# Printed Pages for Ebooks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Books can record an optional printed page count, and the Dashboard's Pages read chart counts that book's pages in printed pages.

**Architecture:** A nullable `books.printed_pages` column. The dashboard route builds a per-book scale map (`printedPages / totalPages`) and passes it to the pure `pagesReadByDate` in `server/stats/reading.ts`, which multiplies each page gap. `pagesPerBucket` rounds each bucket to whole pages. Logging, progress and validation stay in device pages.

**Tech Stack:** Hono, Drizzle/SQLite (drizzle-kit migrations), Zod, React/Vite, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-printed-pages-design.md` (on branch `printed-pages`). Authority spec: `docs/superpowers/specs/2026-10-31-life-tracker-design.md`.

## Global Constraints

- Work on branch `printed-pages`. Commit per task. The user pushes and fast-forwards to `main`.
- `tracker.db` is live user data: run `npm run backup` before `npm run db:generate`. Never write test data to `tracker.db`.
- Verify UI on scratch ports only (`PORT=3101 TRACKER_DB=<scratch>/test.db npx tsx server/index.ts`, `API_PORT=3101 npx vite --port 5199`), after checking `lsof -nP -iTCP:3000 -iTCP:5173 -sTCP:LISTEN`.
- `printedPages`: positive integer or null. No relation to `totalPages` is enforced.
- Bucket totals are rounded to whole pages (`Math.round`); per-day values stay unrounded.
- `npm test` and `npm run typecheck` pass at the end of every task.

## Review Focus

1. Clearing printed pages (PATCH `printedPages: null`) returns the book to 1:1 on the Dashboard. Test in Task 2.
2. A PATCH that omits `printedPages` leaves it untouched (e.g. editing the title). Test in Task 2.
3. Editing `totalPages` after `printedPages` is set changes the scale, because the scale is derived per request and never stored. Test in Task 2.
4. A book's first log, measured from `startPage`, is scaled too (the gap, not the position). Test in Task 1.
5. A tiny scaled week (e.g. 0.4 pages) shows as 0 pages while the day still counts as a reading day for heatmaps and goals. Test in Task 1.

---

### Task 1: Scaled pages in the reading stats

**Files:**
- Modify: `server/stats/reading.ts` (`pagesReadByDate`, `readingDates`, `pagesPerBucket`)
- Test: `server/stats/reading.test.ts`

**Interfaces:**
- Produces: `pagesReadByDate(logs, startPages = new Map(), scales: ReadonlyMap<number, number> = new Map()): Map<DateStr, number>`. A missing scale means 1. `readingDates(logs, startPages = new Map(), scales = new Map())` has the same extra parameter and passes it through. `pagesPerBucket` keeps its signature and returns `Math.round`ed `pages`.

- [ ] **Step 1: Write the failing tests** in `server/stats/reading.test.ts`:

```ts
// in describe('pagesReadByDate')
it("scales each book's page gaps by its scale; a missing scale is 1", () => {
  const r = pagesReadByDate(
    [
      { bookId: 1, date: '2026-10-01', pageReached: 90 },
      { bookId: 1, date: '2026-10-02', pageReached: 150 },
      { bookId: 2, date: '2026-10-02', pageReached: 10 },
    ],
    new Map(),
    new Map([[1, 1 / 3]]),
  );
  expect(r.get('2026-10-01')).toBeCloseTo(30);
  expect(r.get('2026-10-02')).toBeCloseTo(30); // 60/3 + 10 unscaled
});

it('scales the gap from the starting page, not the position', () => {
  const r = pagesReadByDate([{ bookId: 1, date: '2026-10-01', pageReached: 330 }], new Map([[1, 300]]), new Map([[1, 0.5]]));
  expect(r.get('2026-10-01')).toBeCloseTo(15);
});

// in describe('readingDates') (import it)
it('a day with a tiny scaled gap is still a reading day', () => {
  const logs = [{ bookId: 1, date: '2026-10-01', pageReached: 1 }];
  expect(readingDates(logs, new Map(), new Map([[1, 0.4]])).has('2026-10-01')).toBe(true);
});

// in describe('pagesPerBucket')
it('rounds each bucket to whole pages', () => {
  const pages = new Map([['2026-10-01', 10.3], ['2026-10-02', 0.4], ['2026-10-06', 0.4]]);
  expect(pagesPerBucket(pages, '2026-10-01', '2026-10-07', 'week')).toEqual([
    { periodStart: '2026-09-28', pages: 11 }, // 10.7 → 11
    { periodStart: '2026-10-05', pages: 0 },  // 0.4 → 0
  ]);
});
```

- [ ] **Step 2: Run them and check they fail**

Run: `npx vitest run server/stats/reading.test.ts`
Expected: the new tests FAIL (unscaled values; `10.7` not `11`).

- [ ] **Step 3: Implement.** Add the `scales` parameter to `pagesReadByDate` (multiply `Math.max(0, gap)` by `scales.get(bookId) ?? 1`) and to `readingDates`. Round in `pagesPerBucket`'s final map. Update the doc comments: pages are in printed pages when a scale is given, and bucket totals are rounded.

- [ ] **Step 4: Run the tests and check they pass**

Run: `npm test && npm run typecheck`
Expected: all PASS (existing dashboard route tests unchanged, since the route passes no scales yet).

- [ ] **Step 5: Commit**

```bash
git add server/stats/reading.ts server/stats/reading.test.ts
git commit -m "feat: scale pages read per book and round bucket totals"
```

### Task 2: `printed_pages` column, schemas and routes

**Files:**
- Modify: `server/db/schema.ts` (`books`), `shared/schemas.ts` (`bookInput`, `bookPatch`), `server/routes/books.ts` (POST insert), `server/routes/dashboard.ts`, `server/routes/goal-progress.ts`
- Create: the migration that `npm run db:generate` writes to `server/db/migrations/` (expected `0006_*.sql` plus `meta/` updates)
- Test: `server/routes/books.test.ts`

**Interfaces:**
- Consumes: `pagesReadByDate` / `readingDates` with a `scales` parameter (Task 1).
- Produces: `Book.printedPages: number | null` (inferred from the schema, so `BookWithPage` and the web get it). `BookInput.printedPages?: number | null`, `BookPatch.printedPages?: number | null`.

- [ ] **Step 1: Write the failing tests** in a new `describe('printed pages (ebook paging)')` in `server/routes/books.test.ts`. Use `setup('2026-10-15')` and the dashboard URL `/api/dashboard?from=2026-07-27&to=2026-10-15`, whose last bucket is `2026-10-12`:

```ts
it('POST defaults printedPages to null; a book with printedPages counts pages read in printed pages', async () => {
  const { req } = setup('2026-10-15');
  const plain = (await req('POST', '/api/books', { title: 'p', author: 'a', totalPages: 300 })).body;
  expect(plain.printedPages).toBeNull();
  const ebook = (await req('POST', '/api/books', { title: 'e', author: 'a', totalPages: 900, printedPages: 300 })).body;
  expect(ebook.printedPages).toBe(300);
  await req('PUT', '/api/reading-log', { bookId: ebook.id, date: '2026-10-14', pageReached: 90 });
  await req('PUT', '/api/reading-log', { bookId: plain.id, date: '2026-10-14', pageReached: 10 });
  const d = (await req('GET', '/api/dashboard?from=2026-07-27&to=2026-10-15')).body;
  expect(d.pagesRead.at(-1)).toEqual({ periodStart: '2026-10-12', pages: 40 }); // 90/3 + 10
});

it('PATCH printedPages null goes back to 1:1; a PATCH without it leaves it alone', async () => {
  // create ebook 900/300, log page 90, PATCH { title: 'x' } → printedPages still 300, last bucket 30;
  // PATCH { printedPages: null } → printedPages null, last bucket 90
});

it('editing totalPages rescales pages read', async () => {
  // create 900/300, log 90 → 30; PATCH { totalPages: 600 } → 90 * 300/600 = 45
});

it('printedPages 0 or a fraction → 400 (POST and PATCH)', async () => {
  // POST printedPages 0 → 400; POST 1.5 → 400; PATCH printedPages 0 → 400
});
```

- [ ] **Step 2: Run them and check they fail**

Run: `npx vitest run server/routes/books.test.ts`
Expected: FAIL (`printedPages` undefined / stripped, unscaled 100).

- [ ] **Step 3: Add the column.** In `books`: `printedPages: integer('printed_pages')`, nullable, with the comment "Page count of the printed edition when the book is read on a device with different paging; pages read are scaled by printedPages / totalPages. Null = same as totalPages." Then:

```bash
npm run backup
npm run db:generate
```

Check that the new SQL is a single `ALTER TABLE \`books\` ADD \`printed_pages\` integer;`. The in-memory test DB runs migrations, so tests pick it up. Tell the user that their running dev server will apply it on its next restart.

- [ ] **Step 4: Schemas and routes.**
  - `shared/schemas.ts`: `printedPages: pages.nullish()` in `bookInput`, and `printedPages: pages.nullable()` in `bookPatch`'s object (`.partial()` makes it optional).
  - `server/routes/books.ts` POST: insert `printedPages: input.printedPages ?? null`. Check that PATCH already writes any `printedPages` key it's given, including null.
  - Add `bookScales(allBooks: Book[]): Map<number, number>` to `server/stats/reading.ts`, which gives `printedPages / totalPages` for books with `printedPages` set, with a one-line unit test in `reading.test.ts`. Use it in `server/routes/dashboard.ts` for both `readingDates` and `pagesReadByDate` (select books once and reuse for `startPages`). Pass it to `readingDates` in `server/routes/goal-progress.ts` too, for consistency.

- [ ] **Step 5: Run the tests and check they pass**

Run: `npm test && npm run typecheck`
Expected: all PASS.

- [ ] **Step 6: Commit**

```bash
git add server/db/schema.ts server/db/migrations shared/schemas.ts server/routes server/stats/reading.ts server/stats/reading.test.ts
git commit -m "feat: optional printed page count per book scales pages read"
```

### Task 3: Books page field and authority spec

**Files:**
- Modify: `web/src/pages/Books.tsx` (`AddBook`, `BookEditor`)
- Modify: `docs/superpowers/specs/2026-10-31-life-tracker-design.md` (data model near line 64, "Pages read on a date" rule near line 169, Books page near line 305, validation near line 377)
- Modify: `docs/superpowers/specs/2026-12-03-printed-pages-design.md` (Status line)

**Interfaces:**
- Consumes: `printedPages` on `Book` / `BookInput` / `BookPatch` (Task 2).

- [ ] **Step 1: Add-book form.** Add `printedPages: ''` to `empty`, and an `<input type="number" aria-label="Printed pages" placeholder="Printed pages" title="Page count of the printed edition, if you read on a device with different paging" style={{ width: '8rem' }}>` right after "Already at page". Submit `printedPages: form.printedPages ? Number(form.printedPages) : null`.

- [ ] **Step 2: Book editor.** After "Tracking from page", add a `<label className="row muted" title=...same tooltip>Printed pages` with `<InlineText type="number" width="5rem" label="Printed pages" placeholder="same" value={book.printedPages == null ? '' : String(book.printedPages)} onSave={(v) => save({ printedPages: v.trim() ? Number(v) : null })} />`. Not `required`: a blank field clears the value.

- [ ] **Step 3: Verify in the app** on scratch ports (see Global Constraints) with a scratch DB. Add a 900-page book with printed pages 300, log page 90 today, and check that Dashboard → Pages read shows 30 this week. In the editor, clear Printed pages and check that it shows 90. Enter 0 and check that the error shows under the editor. Stop both scratch processes.

- [ ] **Step 4: Fold into the authority spec.** Add `printed_pages (nullable)` to the `books` row of the data model. Extend "Pages read on a date": "…multiplied by `printed_pages / total_pages` when `printed_pages` is set, so pages read are in printed-book pages. Weekly/monthly totals are rounded to whole pages." Mention the optional Printed pages field on the Books page, and the validation "`printed_pages`, if set, is a positive integer; it is not checked against `total_pages`". Set the short design's Status to "Implemented 2026-12-03 and folded into `2026-10-31-life-tracker-design.md`."

- [ ] **Step 5: Run the checks**

Run: `npm test && npm run typecheck`
Expected: all PASS.

- [ ] **Step 6: Commit**

```bash
git add web/src/pages/Books.tsx docs/superpowers/specs
git commit -m "feat: printed pages field on the Books page; fold into spec"
```
