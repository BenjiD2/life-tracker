# Life Tracker — Design Spec

**Date:** 2026-10-31
**Status:** v1 implemented 2026-10-31. This spec is kept current: change it when behaviour changes.

## 1. Purpose

A personal, single-user web app for logging and visualizing progress across
several areas of life: **fitness, reading, habits, mood, and learning**
(computer science and Chinese). The point is to see progress at a glance:
streaks, heatmaps, goal progress bars, and trends.

### Success criteria

- Logging a full day takes about 30 seconds from one screen.
- Every area shows a meaningful progress visual on a dashboard.
- Adding a new thing to track (a new habit, a new sport) requires **no code or
  schema change**, only a form in the app.
- Costs nothing to run.

### Usage context

- Primarily used on a laptop in the browser. Phone access is nice-to-have and
  deferred.
- One user. No authentication, no social features.

## 2. Stack and hosting

| Concern | Choice |
|---|---|
| Front end | React + TypeScript, built with Vite |
| Charts | Recharts (heatmap may be a small custom component) |
| Server | Hono on Node.js |
| Database | SQLite (single file, `tracker.db`) |
| ORM / migrations | Drizzle (schema in TypeScript, generated SQL migrations committed to git) |
| Validation | Zod on every API request body |
| Tests | Vitest |
| Hosting | Runs locally on the laptop (`localhost`). Cost: $0 |

**Later, not in v1:** phone access through Tailscale (free private network
between the user's own devices) pointing at the laptop. If always-on access is
wanted, deploy the same code to Fly.io or Railway (~$0–5/month) and add
authentication at that time.

**Backups:** `npm run backup` writes a dated snapshot to `backups/`
(git-ignored) using SQLite's online backup, safe while the app runs. Run it
before any migration. `backups/` is on the same disk, so copy snapshots to
iCloud Drive or similar for off-machine safety. Restore: stop the server and
copy a snapshot over `tracker.db`.

## 3. Data model

### Tables

```
areas        id, name, color
trackers     id, area_id → areas, name, kind ('check'|'quantity'|'rating'),
             unit (nullable), archived (bool, default false),
             subject (nullable), minutes_per_unit (real, nullable),
             position (integer, saved order),
             total_units (nullable), units_before (default 0),
             finished ('YYYY-MM-DD', nullable)   -- courses, see below
entries      id, tracker_id → trackers, date ('YYYY-MM-DD'), value (number),
             note (nullable), minutes (real, nullable)   -- courses, see below
             UNIQUE (tracker_id, date)
books        id, title, author, total_pages, start_page (default 0),
             printed_pages (nullable: the printed edition's page count, for a
             book read on a device with different paging),
             status ('reading'|'done'|'dropped'),
             topic (nullable), started (date, nullable), finished (date, nullable)
reading_log  id, book_id → books, date ('YYYY-MM-DD'), page_reached
             UNIQUE (book_id, date)
goals        id, title, area_id → areas, type ('consistency'|'completion'),
             created ('YYYY-MM-DD', set when the goal is created),
             -- consistency fields
             scope_tracker_id (nullable → trackers), period ('week'|'month'),
             target_days,
             -- completion fields
             source ('books'|'tracker'|'checklist'), target, deadline (nullable),
             source_tracker_id (nullable → trackers), book_topic (nullable)
goal_items   id, goal_id → goals, label, done_at (date, nullable)
feelings     id, date ('YYYY-MM-DD'), path (text: wheel levels joined by '/',
             e.g. 'Fearful/Anxious/Worried')
             UNIQUE (date, path)
```

Fields that belong to the other goal type are null. Zod validation enforces
that the right fields are present for each `type` and `source`.

`feelings` rows are not linked to an area or tracker in the schema: the area
named "Mood" (see Derived values) is where they count. `path` is one column
rather than core/middle/leaf columns because SQLite treats NULLs as distinct in
a UNIQUE index, so a shallow path could be stored twice. No word on the wheel
contains `/`.

### Meaning of `entries.value`

The tracker's `kind` decides how `value` is read, and which input the UI shows:

| `kind` | `value` | UI input | Typical visuals |
|---|---|---|---|
| `check` | always `1` | checkbox | streaks, heatmap |
| `quantity` | amount in the tracker's `unit` | number field | totals per week/month, intensity heatmap |
| `rating` | integer 1–5 | five buttons | trend line, average |

An area can hold any mix of tracker kinds.

### Subjects and minutes per unit

- **Subject** is an optional free-text tag that groups trackers inside an area
  (for example *Chinese* and *C++* inside *Learning*). Adding one needs no
  setup: type it on the tracker. Grouping ignores case and surrounding spaces;
  the heading uses the spelling of the group's lowest-id tracker, archived ones
  included. Empty means
  no subject. The same tag in two areas makes two separate groups.
- **Minutes per unit** (quantity trackers only, positive) is how many minutes
  one unit is worth, so lessons, modules, or chapters can be converted into
  estimated time. Courses don't use it (see Courses).

### Courses

A **course** is a quantity tracker with `total_units` set: something with an
end (a lesson series, a textbook's chapters). Everything else about it (area,
subject, unit, order, entries) is an ordinary tracker, so its units and time
count toward its subject, area heatmap, charts and goals like any tracker's.
`units_before` is how many were done before tracking began. Setting a total
("Make course…" in Manage) converts a tracker with its history; clearing it
turns the course back into a plain tracker (its `units_before` is kept,
unused, so setting a total again restores it).

A course's day holds lessons (`value`, often 0) and the real **minutes**
spent (`entries.minutes`); only course entries take minutes. A course's
time is its logged minutes, never an estimate: its `minutes_per_unit` is
kept, hidden and ignored, so turning it back into a plain tracker restores
its estimate. History is carried forward once: the migration that added
the column, and Make course… (in the same transaction), set `minutes =
value × minutes factor` on that course's entries whose `minutes` is null
(a course in a minute unit copies `value`; one with no time rule copies
nothing). Days that already have minutes (a course turned back, then
converted again) keep them. Copied days are indistinguishable from logged
ones. From then on, a course in a minute unit stores `minutes = value` on
every save (any `minutes` sent is overridden), so editing a copied day
never keeps stale minutes. Clearing the total leaves `minutes` on entries;
a plain tracker in a minute unit ignores them (its value is its time) and
clears a day's `minutes` when that day is saved.

`finished` marks a course done. **A finished course is always archived**: the
server sets `archived` when `finished` is set, clears both when `finished` is
set to null (Reopen), and clears `finished` when a finished course is
unarchived (so Manage's Unarchive reopens it). An archived course without
`finished` is *stopped*. Done courses therefore leave Today and Manage's
active list, and still chart while they have data in range, like any archived
tracker.

### Order

- Trackers are ordered by ascending `position`, ties by id, everywhere. A new
  tracker gets the highest position + 1, so it lands at the end of its group;
  changing its subject or area keeps its position. (The migration that added
  the column set `position = id`, keeping creation order.)
- Groups within an area (`groupBySubject` in `shared/subjects.ts`): the
  no-subject group first, then subjects by the lowest position among their
  trackers, archived included. Group order is always worked out from the
  area's full list, so Manage, Today and the Dashboard agree.
- **Moves** (pure functions in `shared/subjects.ts`) look for neighbours only
  among active trackers in the same area. A tracker swaps with the nearest one
  above or below in its group. A subject swaps its whole block (archived
  trackers included, internal order kept) with the nearest subject that has an
  active tracker; the area's existing position numbers are handed out in the
  new order, so interleaved blocks work and other areas don't move. The
  no-subject group never moves, and no subject passes it. A move that isn't
  possible changes nothing. There is no separate list of subjects.
- `PUT /api/trackers/order` takes `{ ids }`, every tracker id (archived
  included) in the new order, and sets each position to its index in one
  transaction. `GET /api/trackers` returns trackers in this order.

### Starting configuration (seed data)

| Area | Trackers |
|---|---|
| Fitness | Tennis (quantity, minutes), Pickleball (quantity, minutes), Lifting (quantity, minutes) |
| Habits | Created by the user in the Manage screen |
| Mood | Mood (rating); feelings are logged from the wheel, not a tracker |
| Learning | Chinese study (quantity, minutes), CS study (quantity, minutes) |
| Reading | Uses the `books` and `reading_log` tables |

### Derived values (calculated when needed, never stored)

- **Area active day:** a date counts as active for an area if any of the area's
  trackers has an entry on that date with a value > 0 or `minutes` > 0
  (`isActiveEntry`; values are never negative)
  (logging `0` minutes is not activity; a course day of 0 lessons and 40
  minutes is). The same rule makes a day active for tracker-scoped goals and a
  course's dates. No separate "worked out" checkbox. Books aren't linked to
  an area, so the area named "Reading" (case-insensitive) also counts every
  date with pages read > 0. Likewise feelings aren't a tracker, so the area
  named "Mood" (case-insensitive, trimmed; `shared/mood-area.ts`) also counts
  every date with a logged feeling. Both apply to the heatmap and to area-wide
  consistency goals, not to goals scoped to one tracker.
- **Low-mood day:** a date where any `rating` tracker in the Mood area, archived
  ones included, has a value of 1 or 2.
- **The feelings wheel** (`shared/feelings.ts`): a fixed tree in code, not
  editable in the app: 7 core feelings (Happy, Sad, Disgusted, Angry, Fearful,
  Bad, Surprised), each with middle words, each with specific words, in
  clockwise wheel order. A path is 1–3 names, each an exact child of the
  previous, and stopping at any depth is a full answer. Some specific words
  repeat under different parents (*Overwhelmed* under Fearful › Anxious and
  Bad › Stressed); they are distinct feelings because the path differs. Each
  core has one colour (tuned in the file for the light and dark themes and so
  neighbouring stacks are tellable apart); `coreColor` reads it.
- **Pages read on a date:** `page_reached` minus the previous `page_reached`
  for the same book (for a book's first log, minus its `start_page`: the page
  already reached before tracking began, so prior progress isn't counted as
  reading on the first day). A downward correction counts as 0, never negative,
  so pages re-logged after a correction count again. When a book has
  `printed_pages`, each of its gaps is multiplied by `printed_pages /
  total_pages`, so pages read are in printed-book pages and an e-reader week
  compares with a paper one. The scale is derived on each request, so setting,
  clearing or changing it (or `total_pages`) rescales all of that book's past
  days. Logging, "page X of Y", progress and validation stay in the book's own
  pages. Weekly/monthly totals are rounded to whole pages, but a bucket with
  any reading shows at least 1, so it agrees with reading days and the chart
  never hides logged reading.
- **Course progress** (`server/stats/courses.ts`), over the course's full
  history: *units done* = `units_before` + sum of its entries; *percent* =
  units done ÷ `total_units`, rounded down (so 100% means complete), and may pass 100 (bars cap at 100%);
  *started* / *last logged* = first / last active day (value > 0 or minutes
  > 0); *time spent* = Σ each entry's time (below; `units_before` adds no
  time); *minutes per lesson* (the measured pace, returned as the course's
  `measuredMinutesPerUnit`, apart from the hidden estimate) = Σ minutes ÷ Σ units over
  entries that have minutes (a 0-lesson day with minutes counts; a
  lessons-only day is left out of both), null when those hold no units;
  *rate* = units logged in the 28 days
  ending today ÷ 4, per week; *weeks to go* = remaining ÷ rate rounded up,
  only for an unarchived course with rate and remaining above 0. Its chart
  buckets run from started to today (a finished course: to the later of
  `finished` and last logged), weekly up to ~26 weeks, monthly beyond, each
  with units and minutes.
- **Goal progress:** calculated from `entries`, `books`, `reading_log`, and
  `goal_items`. Goals store only their rules.
- **Streaks:** see section 4.
- **Minutes factor** of a quantity tracker (`shared/subjects.ts`):
  `minutes_per_unit` when set (it wins over the unit, and lets an `hours`
  tracker use 60); else 1 when the unit is a minute unit (`minutes`,
  `minute`, `min`, `mins`, trimmed, any case); else none.
- **Time of an entry** in minutes (`entryMinutes`): its `minutes` when set
  (so a course turned back never hides logged time), except on a plain
  tracker in a minute unit, whose `value` is its time; else for a course 0,
  or `value` in a minute unit; else `value × minutes factor` (0 with none).
  Changing `minutes_per_unit` re-estimates all of a plain tracker's history.
  Dashboard time is summed per bucket from each entry's time.
- **Counts toward time:** a course, a tracker with a minutes factor, or one
  with any entry that has `minutes`. Others have no time rows or charts.
- **Estimated:** a plain (non-course) quantity tracker with
  `minutes_per_unit`; courses are real time. Labelling is per tracker, so a
  course turned back with an estimate is "(est.)" as a whole.

## 4. Goals

### Consistency goals ("keep it up")

Example: *Fitness: 12 active days per month.*

- **Scope:** the whole area (any tracker in the area counts), or a single
  tracker if `scope_tracker_id` is set.
- **Period:** `week` (Monday–Sunday) or `month` (calendar month).
- **Current progress:** active days in the current period / `target_days`.
- **Period streak:** the number of consecutive *completed* periods, counting
  back from the most recent one, in which the target was met. The current,
  unfinished period adds to the streak if the target is already met, but
  doesn't break the streak if it isn't met yet.
- **Visuals:** calendar heatmap, progress ring for the current period, period
  streak count.

### Completion goals ("get it done")

Example: *Read 20 books in 2026.*

- **Source** decides the current value:
  - `books`: number of books with `status = 'done'`, filtered by `book_topic`
    when set (case-insensitive, ignoring surrounding spaces), counting only
    books finished on or after the goal's creation date and on or before the
    deadline (if any).
  - `tracker`: sum of `value` across all entries of `source_tracker_id`.
  - `checklist`: number of `goal_items` with `done_at` set. The target equals
    the number of items.
- **Pace:** if `deadline` is set, the expected value today is
  `target × (days elapsed / total days)`, from the goal's creation date to the
  deadline. The UI shows ahead or behind by the difference, rounded to whole
  units; the exact expected value is in the bar's tooltip.
- **Visuals:** progress bar and pace line.

## 5. Screens

1. **Today (home page).** Every non-archived tracker, grouped by area, shown as
   its kind's input. Already-logged trackers show their value. A date picker
   (◀ ▶) allows logging past days. A reading row allows updating the page for
   any book with status `reading`. A strip at the top shows current goal
   progress. Inside an area, trackers with a subject sit under a small subject
   heading: ungrouped trackers first, then subjects, in the saved order (§3).
   The Mood card ends with a **Feelings** row for the selected date: chips
   tinted with the core colour showing the path (*Fearful › Anxious › Worried*),
   each with × to remove it, and **+ Add feeling**. The row is collapsed on
   every visit and each date change (no remembered state). Adding opens a
   zooming wheel inline under the row; **Close** dismisses it without logging.
   The Mood card shows even when the area has no active trackers, holding just
   the Feelings row. With no area named "Mood" there is no row (data is kept).
   Feelings and the 1–5 rating are independent; neither requires the other.

   The wheel is an SVG sunburst, 600 × 600, with a side panel (selected path,
   hint, **Log feeling**, and an "Already logged on this day" note that disables Log when
   the path is already logged that day). The full wheel shows all three rings,
   wedge angles weighted by the number of specific words. Clicking a wedge
   selects its path: with children, the wheel zooms so that feeling sits in the
   centre and its descendants fill the circle; a specific word zooms to its
   parent and highlights it. The centre says "How are you feeling?" and, when
   zoomed, zooms out one level. Log feeling logs the selection at whatever
   depth. Labels run radially, shrink to fit their ring (floor about 7px) and
   are hidden only when their arc is under about 13px, so every word shows on
   the full wheel. Wedges are keyboard-focusable (Enter / Space) with the path
   as accessible name. The wheel closes only after a successful log; a log
   response that arrives after the selected date has changed is ignored (and a
   stale failure isn't shown under the new date). Removing follows the same
   rule, and a failed remove re-reads the day's feelings, so a chip already
   removed elsewhere disappears. The day's list loads merged by id, so a
   feeling logged while it loads survives the load's older reply.
2. **Dashboard.** A time-range filter above the cards: presets (last 4 weeks,
   last 12 weeks (default), last 6 months, this year, last 12 months) and a
   custom from–to range, kept in the URL. One card per area: heatmap of active
   days, goal progress bars, ring, and pace line, quantity charts (below),
   mood trend line, pages read, feelings. Totals are per week for ranges up to ~26
   weeks, per month beyond. Heatmaps, totals, mood, and pages follow the range; goals always
   show current progress.

   Quantity charts never mix units: each unit gets its own bar chart, stacked
   by tracker. Every bar chart (including pages read) also draws a **Running
   total** line: the cumulative sum of its stacks from 0 at the start of the
   range, on a right-hand axis coloured to match. It always has dots: a
   chart has at most ~26 buckets, so they never crowd. Inside an area card, after
   the heatmap and goals:
   - **Time by subject** (hours, stacked by subject, with a final
     "No subject" stack for time-counting trackers outside any subject), shown
     when the area has a subject and two or more stacks have time; titled
     **Estimated time by subject** when any of the area's trackers is estimated.
   - Ungrouped trackers: one chart per unit, then the rating trend.
   - One bordered section per subject, in the saved order (§3), with the same
     charts for its trackers.

   The one exception is the Mood card's **Feelings** chart (below), which has
   no running total: a cumulative count of picks says nothing useful
   (`StackedBars` takes `runningTotal={false}`).

   Subject stacks and each chart's series follow the saved order ("No subject"
   stays the last stack). Colours are assigned by that order, so reordering
   changes a tracker's colour.

   Ungrouped trackers and each subject section also get a **Time** chart
   (hours, stacked by every tracker that counts toward time) when some of
   their time isn't on a unit chart already, i.e. any of them is estimated or
   not in a minute unit (a course, or one turned back with logged minutes),
   and there is time in the range. It is titled **Estimated total
   time** when any of them is estimated. Estimated trackers are marked: lighter
   fill and "(est.)" in the legend, which estimated charts always show;
   courses are solid. A tracker keeps
   one colour across a section's charts. Archived trackers still chart while
   they have data in the range (a total, logged minutes, a rating or a check). Chart titles name the unit and bucket ("Minutes
   per week"). A subject section lists days logged per check tracker, and with
   nothing in the range says so instead of showing empty charts.

   The Mood card ends with a **Feelings** section (after the rating trend and
   any subject sections), following the range filter and left out when no
   feeling was logged in the range:
   - **Feelings per week / month:** stacked bars per bucket, one stack per core
     feeling (wheel order, wheel colours), height = feelings logged in that
     bucket whose path starts with that core; the legend gives each core's total
     in the range. The tooltip names the bare core, lists only the cores with
     feelings in that bucket and says "1 feeling" / "N feelings". No running total.
   - **Feelings on the N days rated 1–2:** the paths logged on low-mood days
     (§3) in the range, at the depth they were logged, with counts and a bar in
     the core colour: top 8, ties in wheel order. A shallower path is its own
     row (*Fearful › Anxious* and *Fearful › Anxious › Worried* are separate).
     With no low days it says "No days rated 1–2 in this range"; with low days
     but no feelings, "No feelings logged on low days".
3. **Books.** Books being read now (with progress bars and a page-update
   input), a finished shelf, a dropped list, adding books (optionally with the
   page already reached, the date started, and the printed edition's page count
   for a book read on a device with different paging; blank in the editor
   clears it), editing a book's details, and
   changing status. Reading and finished books show the start date (`started`: the
   day it was added unless set; editable in a book's details); finished books
   show started – finished.
4. **Courses.** Active courses grouped by area (named when there's more
   than one) and subject in the saved order, each with a progress bar
   (area colour) and "12 / 20 lessons (60%)"; a **Finished** shelf, newest
   first, with started – finished and hours; a collapsed **Stopped** list.
   Each course has its own page (`/courses/:id`): subject and dates,
   progress, "≈ 27.8 h spent · ≈ 52 min per lesson · 4.1 lessons/week · ~15
   weeks to go" (minutes per lesson rounded to whole minutes; parts other
   than hours shown when known), a units-per-week (or month) chart with
   running total, then **Hours per week** (or month; hours rounded to 2
   decimals, running total) when any bucket has minutes, inline
   **Total** and **Already done**, and **Mark done** with a date (default
   today) / **Reopen** (finished) / **Resume** (stopped), plus a link to
   Manage. On Today a course row has two inputs, `[ 1 ] lessons  [ 40 ] min`,
   then its all-time "12 / 20". Saving either field saves both: blank lessons
   with minutes saves 0 lessons; blank minutes with lessons saves minutes as
   null (left out of the pace); both blank deletes the day's entry. A course
   in a minute unit shows only its one input.
5. **Manage.** Create and edit areas, trackers, goals, and checklist items.
   Trackers are archived; areas, goals, and checklist items are deleted (areas
   only when empty, section 7). A goal's title, target, target days, and
   deadline can be edited; to change anything else, delete it and create a new
   one. Each tracker has a subject field (suggesting the subjects already
   used in its area) and, for quantity trackers that aren't courses, a "≈ [ ]
   min each" field. That field shows when the unit isn't a minute unit, or
   when a value is already set, so it can still be cleared after a unit is
   renamed. Each area's active
   trackers are grouped by subject like Today, with ↑ / ↓ on each tracker
   (move within its group) and on each subject heading (move the subject); a
   button that can't move is disabled, and all of them are while a move saves.
   One click is one step and saves straight away. The archived list follows
   the saved order but has no move buttons. A quantity tracker that isn't a
   course has **Make course…** (asks total and already done); a course shows
   both as editable fields and a **View course** link.

## 6. Code organization

```
life-tracker/
├── shared/                  used by server and browser
│   ├── books-area.ts        which area counts reading
│   ├── dates.ts             date strings, week/month periods
│   ├── enums.ts             allowed values for the database and request schemas
│   ├── feelings.ts          the feelings wheel tree, colours, path checks and ordering
│   ├── mood-area.ts         which area counts feelings
│   ├── subjects.ts          subject grouping and order, moves, time rules
│   ├── types.ts             row types (from the Drizzle schema) and API types
│   └── schemas.ts           Zod input schemas
├── server/
│   ├── db/                  Drizzle schema, client, seed, migrations (committed)
│   ├── stats/               pure functions, no database or HTTP access
│   ├── routes/              thin handlers: validate → query → stats → JSON
│   ├── scripts/backup.ts    npm run backup
│   ├── app.ts               createApp(db, today)
│   └── index.ts
└── web/src/
    ├── api.ts               client typed from the server's routes (Hono hc)
    ├── pages/               Today, Dashboard, Books, Courses, Course, Manage
    └── components/          Heatmap, ProgressRing, PaceBar, Charts, FeelingWheel, …
```

`stats/` functions take plain arrays plus a `today` date string and return
plain values, so they can be tested without a database.

## 7. Rules and error handling

- **Dates** are `'YYYY-MM-DD'` strings in the user's local time zone, used
  everywhere. JavaScript `Date` objects are never used to store or compare
  entry dates.
- **One entry per tracker per day:** saving again overwrites the existing
  entry. Multiple sessions in a day are logged as the combined total.
  `reading_log` follows the same rule per book per day.
- **Validation (Zod), with errors shown next to the input:**
  - `rating` value must be an integer 1–5.
  - `check` value must be 1. Unchecking deletes the entry, as does clicking the
    selected rating again or blanking a quantity.
  - `quantity` value must be ≥ 0.
  - An entry's `minutes` is a finite number ≥ 0 or null. A `PUT
    /api/entries` may carry the `minutes` key (null included) only for a
    course (400 otherwise). One that omits `minutes` keeps the stored value
    (so saving lessons never wipes the day's minutes); null clears it. A
    course in a minute unit always stores `minutes = value`, whatever is sent;
    a plain tracker in a minute unit always stores `minutes = null`.
  - `page_reached` must be between 0 and the book's `total_pages`.
  - Goal fields must match the goal's `type` and `source`, on create and on edit.
    A checklist's target can't be set. A tracker goal needs a quantity tracker.
    A new goal's deadline must be after today; an edited one, after the goal's
    creation date.
  - `minutes_per_unit` is positive and finite, or null; a non-null value on a
    check or rating tracker is refused (400). An empty subject is stored as null.
  - `position` is refused on tracker create and edit (400); it changes only
    through `PUT /api/trackers/order`, whose `ids` must list every tracker
    exactly once (400 otherwise).
  - A book's `start_page` is between 0 and `total_pages`, and `total_pages`
    can't drop below `start_page` or any logged `page_reached`.
  - A book's `printed_pages`, if set, is a positive integer; it is not checked
    against `total_pages` (a printed edition can be longer or shorter).
  - A book's dates run `started` ≤ `finished` ≤ today, whether set on the book
    or by a page log that marks it done. `started` is always set (the day
    the book was added, unless given).
- **Feelings (`/api/feelings`):**
  - `GET ?date=` returns that day's feelings in the order logged.
  - `POST { date, path }`: `path` is 1–3 names and must be on the wheel (an
    unknown core, a middle not under that core, a specific word not under that
    middle, or a fourth level) or the answer is 400 "Not a feeling on the
    wheel: …". It is idempotent like saving an entry again: a path already
    logged that date returns the existing row with 200; a new one returns 201.
  - `DELETE /:id` returns 204, or 404 when there is no such feeling.
  - Dates follow the entry rules (any valid date, so past days can be logged).
- **Courses (`PATCH`/`POST /api/trackers`):** `total_units` a positive
  integer or null and `units_before` an integer ≥ 0, only on quantity
  trackers; `units_before` ≤ `total_units`, and > 0 only with a total.
  `finished` only on a course, ≤ today and ≥ its last active day.
  `archived` and `finished` in one request must agree. Clearing the total of
  a finished course is refused with 409 (reopen first). Units done past the
  total are allowed. `GET /api/courses` lists every course (archived
  included) with its progress, in saved order (`measuredMinutesPerUnit` is
  the measured pace; `minutesPerUnit` stays the hidden estimate); `GET /api/courses/:id` adds the
  chart buckets (units and minutes), 404 for a missing tracker or one that
  isn't a course.
- **Blank fields:** blanking a page or a required number reverts it; it never
  saves 0.
- **Logging the last page:** setting `page_reached = total_pages` asks the user
  whether to mark the book `done`, with `finished` set to the date of that log
  (not today, when logging a past date). The page and the status save in one
  transaction; answering no still saves the page.
- **Archiving** a tracker hides it from Today and Manage's active list.
  Its entries remain and still count in history and goals. Trackers are never
  deleted, and a tracker's `kind` can't change after creation.
- **Refused with 409:** deleting an area that still has trackers (archived
  included; the message names them) or goals; moving a tracker to another area
  while a goal is scoped to it.

## 8. Testing

- **Vitest unit tests on `stats/`** using small hand-made datasets. Required
  cases:
  - Week and month boundaries, including a Sunday-to-Monday rollover and
    month ends of 28, 30, and 31 days.
  - A period streak with the current period unfinished, met, and not yet met.
  - Area active days with multiple trackers logged on the same day (counted
    once).
  - Pages read with gaps between logs, and a book's first log.
  - A completion goal with no data, one past its deadline, and a pace
    calculation on the deadline day.
- **Route tests:** one happy-path and one validation-failure test per write
  endpoint, against a temporary SQLite database.
- UI checked by running the app.

## 9. Out of scope for v1

- AI reviews of activity (possible v2: a weekly review using the Claude API,
  with an `ai_reviews` table and the key kept on the server).
- A "show on Today" setting per tracker.
- Detailed workout tracking (exercises, sets, reps).
- Phone access and deployment.
- Authentication.
- Data export (synced folder backups are enough for v1).
