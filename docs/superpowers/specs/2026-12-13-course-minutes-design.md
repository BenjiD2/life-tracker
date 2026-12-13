# Course Minutes — Design

**Date:** 2026-12-13
**Status:** Approved 2026-12-13. Implemented and folded into `2026-10-31-life-tracker-design.md` 2026-12-13; that spec is the authority.

## Why

A course logs lessons per day, and its time is an estimate: lessons ×
"≈ min each". A day spent on a course without finishing a lesson logs 0
lessons, which the app treats as no activity and no time. The user wants
to log **time spent** on a course every day they work on it, plus the
lessons completed (often 0), so partial progress counts, and to learn
roughly how long a lesson really takes.

**Success:** 40 minutes on *GetCracked* with no lesson finished shows on
the Learning heatmap, in C++ time and on the course page; the course page
says roughly how long a lesson takes from what was logged.

## Goals, non-goals, anti-goals

- **Goal:** a course's day holds lessons and minutes; minutes count as
  real time and make the day active even with 0 lessons.
- **Goal:** courses stop using estimates (the user's choice). Past course
  days are carried forward once, so history keeps its hours.
- **Goal:** the course page shows actual minutes per lesson.
- **Non-goal:** several sessions per day (one combined entry per tracker
  per day still holds).
- **Non-goal:** minutes on plain (non-course) trackers. Minute trackers
  already log time; others keep "≈ min each".
- **Non-goal:** comparing the measured pace with the old estimate.
- **Anti-goal:** losing or changing the hours shown for past days.
- **Anti-goal:** making Today slower to log than one extra number.

## Approaches

- **A minutes column on entries (chosen).** The course's day row holds
  both numbers; time reads `minutes`.
- **A hidden minutes tracker paired with each course.** Two trackers per
  course to keep linked, ordered, archived and charted in step; dropped.
- **A sessions table.** Multiple sittings per day; more than needed, and
  breaks one-entry-per-day; dropped.

**Carrying history forward:** the user picked a plain one-time copy
(past course days get `minutes = lessons × ≈ min each`) over copying with
a "carried over" flag. Copied days are indistinguishable from real logs,
so the measured minutes per lesson starts at the old estimate and moves
as real days accumulate; the user accepted that.

## Design

### Data

- `entries.minutes` real, nullable. Only course entries use it.
- One migration (back up `tracker.db` first). Today that copies the
  history of the user's two courses so far, *C++ 100d Interview* and
  *Core Theory*; the other three get it when converted. The migration is: the column, plus a one-time
  `UPDATE entries SET minutes = value × minutes_per_unit` for entries of
  current courses (quantity, `total_units` set) whose tracker has
  `minutes_per_unit` set and whose `minutes` is null. A course in a
  minute unit with no `minutes_per_unit` copies `minutes = value`. A
  course with neither (no time rule) copies nothing.
- A course **keeps** its `minutes_per_unit`, hidden and ignored while it
  is a course *(my call)*, so turning it back into a plain tracker
  restores its estimate.

### Time and activity rules

- **Time of an entry** (`shared/subjects.ts`): a course entry's time is
  its `minutes`; with none, 0, except a course in a minute unit, whose
  `value` is already minutes *(my call, from the review)*. Any other entry's time is the existing rule
  (`value × minutesFactor`). An entry of a plain tracker that still has
  `minutes` (a course turned back) uses its `minutes` when set, else the
  estimate *(my call: never hide logged time)*.
- **Counts toward time:** a tracker counts if it is a course, has a
  minutes factor (as today), or any of its entries has `minutes` (a
  course turned back keeps its logged hours on the charts) *(my call, from
  the review)*.
- **Estimated:** only non-course trackers with `minutes_per_unit` are
  "(est.)" on charts; courses are real time. A course turned back that has
  an estimate is labelled "(est.)" as a whole even though some of its days
  hold real minutes *(accepted: rare, and labelling is per tracker)*.
- **Active day:** an entry with `value > 0` **or** `minutes > 0`. This
  feeds heatmaps, area and tracker-scoped consistency goals, a course's
  `started` / `lastLogged`, and the finish-date floor.
- **Dashboard time** (`trackerMinutes`) is summed per bucket from each
  entry's time, not from bucket totals × factor, since a course's time no
  longer follows its lesson count.
- Tracker completion goals still sum `value` (lessons); unchanged.

### Make course…

Converting a tracker (PATCH `totalUnits` from null to a number) runs the
same one-time copy for that tracker's entries with null `minutes`, in the
same transaction. Clearing the total leaves `minutes` on entries.

### API

- `PUT /api/entries` takes optional `minutes` (number ≥ 0, finite, or
  null). Allowed only for a course (400 otherwise). Omitted keeps the
  stored value; null clears it.
- Course stats gain `minutesPerUnit`: Σ minutes ÷ Σ lessons over the
  course's entries **that have minutes** (a 0-lesson day with minutes
  counts toward the minutes; a lessons-only day with no minutes is left
  out of both sums, so it can't drag the pace down), excluding
  `unitsBefore`; null when those days hold no lessons *(my call, from the
  review)*. `minutesSpent` becomes Σ entry minutes (never null for a
  course). `perBucket` rows gain `minutes`.

### Screens

- **Today:** a course row has two inputs, `[ 1 ] lessons  [ 40 ] min`,
  then "12 / 50". Saving either field saves both; a blank lessons field
  with minutes set saves 0 lessons; a blank minutes field with lessons
  set saves minutes as null (allowed, left out of the pace); blanking both
  deletes the day's entry. A course in a minute unit shows only its one
  input, as now.
- **Course page:** the stats line becomes
  "≈ 27.8 h spent · ≈ 52 min per lesson · 4.1 lessons/week · ~15 weeks to
  go". Below the lessons chart, an **Hours per week** chart *(my call)*.
- **Manage:** courses hide the "≈ min each" field.
- **Dashboard:** no layout change; course time appears in the subject's
  time charts as real (solid) time.

### Spec

Fold into `2026-10-31-life-tracker-design.md` in the same change
(data model, derived values, Courses, Today, validation).

### Testing

Test-first. Stats: entry time for course / plain / reverted entries;
active day from minutes only; per-bucket minutes from entries; course
`minutesPerUnit` and `minutesSpent`. Routes: PUT minutes on a course,
400 on a plain tracker, omitted keeps, null clears; Make course copies
once and doesn't overwrite logged minutes; dashboard shows a
minutes-only course day as active with its time. Migration: checked
against a copy of the real DB that every course entry with an estimate got
minutes and no hours moved. UI checked by running the app on scratch
ports.

## Left to the builder

How `AreaCharts` reads the new "estimated" and "counts toward time"
rules, component structure, and test layout.
