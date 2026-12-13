# Courses — Design

**Date:** 2026-12-13
**Status:** Implemented 2026-12-13 and folded into
`2026-10-31-life-tracker-design.md`.

## Why

The user learns from courses (*C++ 100d Interview*, *SpeakChinese*,
*GetCracked*, *Cpp Presentation*, *Core Theory*). Each is logged today as a
quantity tracker in the Learning area with unit "Lesson", a subject, and
minutes per lesson. That counts lessons per day and feeds the subject's
heatmap and estimated time, but a course has an end and the tracker doesn't
know it: there's no "how far through am I", and finishing one means
archiving it, which looks the same as abandoning it.

They want, like Books: **% complete** per course, a way to **mark a course
done** so it leaves the day-to-day picture, and a **view of one course on its
own**. The course's lessons and time must still count toward its subject and
area exactly as today.

**Success:** opening a course shows how far through it the user is, how much
time it has taken and roughly how long is left; finishing one moves it to a
finished shelf without changing any Learning chart.

## Goals, non-goals, anti-goals

- **Goal:** any quantity tracker can become a course by giving it a total.
  The user's five existing courses get a percentage as soon as totals are
  entered, from their existing history.
- **Goal:** a Courses page (active courses with progress, a finished shelf)
  and a page per course.
- **Goal:** mark done / reopen.
- **Non-goal:** "finish N courses" completion goals. Possible later as a goal
  source; not now.
- **Non-goal:** logging "lesson reached" like a book's page. Courses keep
  daily counts.
- **Non-goal:** a dropped status. Archiving a course (without finishing it)
  already means "stopped".
- **Anti-goal:** double counting or a second source of truth. A course's
  lessons live only in `entries`; subject charts, heatmaps, time and goals
  must read exactly what they read today.
- **Anti-goal:** changing how logging works on Today.

## Approaches

- **A. A course is a tracker with an end (chosen).** Optional total, an
  "already done" count, and a finished date on `trackers`. Charts need no
  change because the data stays in `entries`. Progress is a sum of daily
  counts, so a mistaken entry moves the % until fixed.
- **B. Separate `courses` + course log tables, like books.** Most like Books,
  but every Learning chart would need a second data source (as Reading is
  special-cased today) and existing lesson history would need migrating.
  Several times the work, and it puts at risk the part the user wants kept.
- **C. A `courses` table pointing at a tracker.** A with an extra table and
  nothing gained. Dropped.

The user picked A.

## Design

### Data

Three nullable/defaulted columns on `trackers` (one Drizzle migration, no
backfill; run `npm run backup` before generating):

```
total_units    integer, nullable  -- set ⇒ this tracker is a course
units_before   integer, not null, default 0  -- done before tracking began
finished       text 'YYYY-MM-DD', nullable  -- set ⇒ the course is done
```

A **course** is a quantity tracker with `total_units` set. Everything else
about it (area, subject, unit, minutes per unit, position, entries) is an
ordinary tracker.

**Done implies archived** *(my call)*: marking done sets `finished` and
`archived = true` in one update; reopening clears `finished` and sets
`archived = false`. So every existing "active tracker" rule (Today, Manage's
active list, subject moves, charts showing archived trackers while they have
data in range) already does the right thing for done courses, with no new
condition. An archived course with no `finished` is a course the user
stopped.

The server keeps the rule in both directions *(my call, from the review)*:
`archived: false` on a finished course also clears `finished`, so Manage's
existing **Unarchive** button acts as Reopen, and the data can never be
finished-but-active. Archiving an active course leaves `finished` null
(stopped, not done).

### Derived values (`server/stats/courses.ts`, pure)

For a course, over its full history:

- **Units done** = `units_before` + sum of its entries' `value`.
- **% complete** = units done ÷ `total_units`, rounded down to a whole %
  (review fix: 199/200 shows 99%, so 100% means complete).
  The bar caps at 100%; the numbers don't ("103 / 100").
- **Started** = date of its earliest entry with value > 0; none if no entries.
- **Time spent** = sum of each entry's time in minutes (the existing rule in
  `shared/subjects.ts`), shown in hours; "—" when the tracker doesn't count
  toward time. `units_before` adds no time (we don't know when it happened).
- **Recent rate** = units logged in the 28 days ending today ÷ 4, per week.
- **Weeks to go** = remaining ÷ recent rate, rounded up; shown only for an
  active course with rate > 0 and remaining > 0.
- **Units per bucket**: weekly buckets from started to today (for a
  finished course, to the later of `finished` and its last entry, so the
  running total always ends at units done minus `units_before`), monthly when that spans more than ~26 weeks (the Dashboard's
  rule), with a running total line. Reuse the existing bucket helpers.

### API

- `GET /api/courses` → every course (archived included): tracker fields plus
  units done, %, started, finished, time spent, recent rate, weeks to go.
- `GET /api/courses/:id` → the same for one course, plus units per bucket.
  404 if no such tracker or it isn't a course.
- Setting fields goes through the existing `PATCH /api/trackers/:id`, which
  gains `totalUnits` (positive integer or null), `unitsBefore` (integer ≥ 0)
  and `finished` (date or null). `trackerInput` gains `totalUnits` and
  `unitsBefore` too.

**Validation** (400 unless noted):
- `totalUnits` / `unitsBefore` only on quantity trackers (like
  `minutesPerUnit`).
- `unitsBefore` ≤ `totalUnits`.
- `finished` only on a course; `finished` ≤ today and ≥ its last entry
  with value > 0 (when there are entries), so a past finish date can't leave
  lessons after it *(my call, from the review)*. Entries logged after that
  later (only possible through the API, since Today hides archived trackers)
  are still counted and charted, not refused. Setting `finished` also sets `archived = true`; setting it to
  null also sets `archived = false`.
- Clearing `totalUnits` on a finished course is refused (409: reopen it
  first).
- Units done may exceed the total (mis-logs, bonus lessons); not refused.

### Screens

- **Nav:** a **Courses** link after Books.
- **Courses page (`/courses`):** active courses (not archived) grouped by
  subject in the saved order, each a row: name, progress bar, "37 / 100
  lessons (37%)", and a link to the course. Then a **Finished** shelf (name,
  started – finished, total time), most recently finished first. Then a
  collapsed **Stopped** list (archived, not finished). With no courses, a
  line saying to set a total on a tracker in Manage.
- **Course page (`/courses/:id`):**
  ```
  C++ 100d Interview                C++ · started 2 Nov
  ████████████░░░░░░░░  37 / 100 lessons (37%)
  ≈ 27.8 h spent · 4.1 lessons/week · ~15 weeks to go
  [lessons per week chart, with running total]
                                     [Mark done] [Edit]
  ```
  The unit word comes from the tracker's unit, pluralised the way the
  Dashboard already does. **Mark done** sets `finished` to today; a date
  field next to it allows a past date. A finished course shows "finished
  12 Dec" and **Reopen** instead. The course page edits its own **total**
  and **already done** inline, so finished and stopped courses (which Manage
  shows only as a name in its archived list) stay editable *(my call, from
  the review)*. **Edit** links to the tracker in Manage for everything else.
- **Manage (converting):** an active quantity tracker that isn't a course
  shows a **Make course…** button; it opens "total [ ] · already done [ ]"
  and saving sets `totalUnits` (and `unitsBefore`). Nothing moves: same
  tracker, same entries, so its logged history counts toward the % at once.
  A course shows those two fields, editable, and a link to its course page;
  clearing the total turns it back into a plain tracker, keeping its
  already-done number for if the total is set again (review fix; refused with 409
  while finished). None of the user's trackers is archived today, so all five
  existing courses can be given a total there.
- **Today:** a course's row shows a small "37 / 100" beside its input
  *(my call: progress where the logging happens)*. No prompt on reaching the
  total *(my call: Today stays quick; the Courses page shows Mark done)*.
- **Dashboard:** unchanged. Done courses chart like archived trackers.

### Spec

Fold into `2026-10-31-life-tracker-design.md` in the same change: data model,
derived values, screens, validation.

### Testing

Test-first. Stats unit tests: units done with `units_before`, over-100%,
started with zero-value entries, rate and weeks to go (rate 0, finished),
bucket switch to monthly. Route tests: courses list/detail, 404 for a
non-course, each validation rule, done ⇒ archived, reopen ⇒ unarchived,
unarchive ⇒ finished cleared.
UI checked by running the app on scratch ports against a scratch DB.

## Left to the builder

Component structure, styling within the existing look, and how the course
page's chart reuses `Charts.tsx`.
