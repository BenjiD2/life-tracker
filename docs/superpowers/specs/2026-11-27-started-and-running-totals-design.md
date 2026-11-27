# Book Start Dates and Running Totals: Design

**Date:** 2026-11-27
**Status:** Implemented 2026-11-27 on branch `started-and-running-totals` and folded into
`2026-10-31-life-tracker-design.md`, which is now the authority. Kept as the record of why.

## 1. Why

- **Start dates.** The user wants to record when they started a book.
  `books.started` already exists, but it's set silently to the day the book was added, never
  shown, and can't be edited. For books the user was already reading before tracking began
  (two current books started tracking at pages 47 and 51), that date is wrong.
- **Running totals.** The user wants the Dashboard charts to show progress over time, not just
  each week on its own. The existing custom range on the Dashboard decides where the running
  total starts.

**Success:** the user can set the real start date of *Pragmatic Programmer* and see it on the
Books page. Each Dashboard bar chart shows a running-total line climbing across the selected range.

## 2. Goals, non-goals, anti-goals

**Goals**
- Show a book's start date, edit it, and optionally set it when adding a book.
- Draw a running-total line over every Dashboard bar chart.

**Non-goals**
- Start dates don't feed into any stats, goals, or heatmaps (they don't today either).
- No new range control: the existing range filter (presets plus custom from–to) is the control.
- No running total for rating trends or the heatmap.

**Anti-goals**
- Bars must not shrink to slivers next to the total (that's why the line gets its own axis).

## 3. Approaches (cumulative charts)

Mocked up and compared in the browser:

- **A. Bars plus a running-total line on a second, right-hand axis.** *Picked.* It shows the
  weekly rhythm and the overall progress in one view, which is what the user asked for
  ("a line graph combined").
- B. A per-chart switch between "Per week" and "Cumulative" (stacked areas). It never shows
  both views at once.
- C. A separate cumulative chart under each bar chart. It doubles the length of the area cards.

Start dates had one sensible way: an editable field on the existing book editor.

## 4. Design

### Book start date
- `bookInput` gets an optional `started` (`DateStr`, defaults to today). `bookPatch` gets `started`.
- Validation (400): `started` can't be in the future, and it can't be after `finished`.
  Setting `finished` before `started` is also a 400. *(My call.)*
- Books page: Reading rows show "Started 31 Oct". Finished rows show "31 Oct – 16 Nov" in
  place of the finish date alone. The book editor gets a "Started" date field that saves on
  change, like the other fields. The add form gets an optional "Started" date input.
  *(My call on wording and placement.)*
- No migration: the column already exists and every current book has a value.

### Running-total line (approach A)
- Applies to every chart that `BarCharts` draws (quantity per unit, estimated total time,
  estimated time by subject) and to "Pages read".
- The line is the running total of the sum of all the chart's stacked series, counted from 0
  at the first bucket of the selected range. It sums exactly what the bars show, so a partial
  first or last bucket is consistent with its bar.
- It's drawn on a right-hand y axis whose tick labels match the line colour. The legend shows
  "Running total". The hover tooltip adds a "Running total" row.
- Line colour: one fixed neutral-contrast colour shared by all charts, distinct from the
  series slots. *(My call. The builder picks a token that works in light and dark.)*
- The calculation is a small pure function (rows plus series keys in, rows with a `total`
  key out), with unit tests. *(My call.)*

## 5. Left to the builder
- How `TrendChart` grows a combined bar-plus-line mode (Recharts `ComposedChart`).
- Exact styling of the right axis and line (dots on or off for dense ranges, following the
  rating chart's rule).
- Update the main spec (§ Dashboard and § Books, and validation) in the same change.
