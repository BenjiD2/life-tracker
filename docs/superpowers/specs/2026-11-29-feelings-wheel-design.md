# Feelings Wheel: Design

**Date:** 2026-11-29
**Status:** Reviewed by a builder check (nothing open); awaiting the user's approval. Once implemented, fold into
`2026-10-31-life-tracker-design.md` (the authority) and keep this as the record of why.
**Mockups:** `docs/superpowers/specs/feelings-mockup/` (README there); clickable copy at
https://claude.ai/artifact/9fGeBzJzMLgS1C9v4iwA1L. `WheelPicker.dc.html` is the chosen picker,
`Dashboard.dc.html` the charts.

## 1. Why

The Mood area today is one 1–5 rating per day. The user wants more detail about *what* they
were feeling, using a feelings wheel (7 core feelings → ~40 middle → ~80 specific, the common
"Feelings Wheel" with Happy, Sad, Disgusted, Angry, Fearful, Bad, Surprised). They want to:

1. see **the main emotions they've been feeling** over time, coloured like the wheel; and
2. see, **when their mood was low, what they were feeling**.

**Success:** on a low day the user taps through the wheel to *Fearful › Anxious › Worried* in a
few clicks; weeks later the dashboard shows Fearful rising in mid October and lists
*Fearful › Anxious › Worried* at the top of their low-mood days.

## 2. Goals, non-goals, anti-goals

**Goals**
- Log any number of feelings per day, each a path from general to specific, stopping at any level.
- Pick them on an interactive, zooming wheel inside the Mood card on Today.
- Dashboard: main feelings per bucket by core feeling; feelings on low-mood days.

**Non-goals**
- The 1–5 rating stays exactly as it is. Feelings sit beside it; neither requires the other.
- The wheel's words aren't editable in the app (fixed data in code).
- No goals sourced from feelings, no streaks, no heatmap of feelings.
- No narrow-screen / phone layout: the app is used in a full browser window (spec §1).
- Feelings don't appear in Manage (not a tracker; see §3).

**Anti-goals**
- Logging must stay quick: the wheel must not make the Today page long or busy when not in use.
- Must not force false precision: stopping at "Fearful" is a full, valid answer.
- Must not touch the user's existing entries or the rating's behaviour.

## 3. Approaches

**Storage (picked: A)**
- **A. A `feelings` table tied to the area named "Mood" by name.** *Picked.* Mirrors how books
  belong to the area named "Reading" (`shared/books-area.ts`). Smallest change; follows an
  existing pattern. Cost: no Manage controls (rename, reorder, archive) for the picker; the
  user said that's fine.
- B. A new tracker kind `feelings` with a side table. Gets Manage controls, but every switch on
  `kind` (validation, totals, heatmap activity, goals) needs a new branch: roughly twice the work.
- C. JSON in the Mood entry's `note`. Rejected: needs a rating first, turns data into parsed text.

**Picker look (picked: zooming wheel)**, chosen from three clickable mockups:
- **Zooming wheel** (sunburst). *Picked*, "for the sake of being a little more interesting";
  also shows every word at a glance.
- Flowing columns (core → middle → specific, the chosen row flowing into the next column). Kept
  in the mockups in case the user wants to switch later.
- Chip rows in a panel. Rejected as too "buttony / solid".

## 4. Design

### 4.1 The wheel data: `shared/feelings.ts`
- The full wheel from the user's image as a constant tree: 7 cores, each with its middle words,
  each with its specific words, plus each core's colour. Copy the tree exactly from
  `feelings-mockup/WheelPicker.dc.html` (`RAW`), which was transcribed from the image. Order is
  the order there (it's the wheel's clockwise order).
- Some specific words repeat under different parents (*Overwhelmed* under Fearful › Anxious and
  Bad › Stressed; also *Inferior*, *Embarrassed*, *Disappointed*). They're distinct feelings
  because the path differs.
- A helper that says whether a path is on the wheel, and one that returns a path's core colour.
- **Colours** *(my call)*: start from the image (Happy `#E5846C`, Sad `#CE7A88`, Disgusted
  `#A97CB6`, Angry `#7473B2`, Fearful `#19A3BE`, Bad `#2BB89A`, Surprised `#E8A64C`) and adjust
  lightness where neighbours in a stacked bar are hard to tell apart (Happy / Surprised / Sad;
  Angry / Disgusted), keeping each recognisably its wheel colour. They must read in both the
  light and dark themes (`styles.css` follows `prefers-color-scheme`). The builder tunes them
  with the dataviz palette checks.

### 4.2 Storage
- New table *(my call on shape)*:
  ```
  feelings  id, date ('YYYY-MM-DD'), path (text, levels joined by '/', e.g. 'Fearful/Anxious/Worried')
            UNIQUE (date, path)
  ```
  One `path` column, not `core/middle/leaf` columns, because SQLite treats NULLs as distinct in
  a UNIQUE index, so `('Fearful', NULL, NULL)` could be stored twice. No word on the wheel
  contains `/`. Grouping by core is a split in `server/stats/`.
- Not linked to an area or tracker in the schema. `shared/mood-area.ts` (like `books-area.ts`):
  the area named "Mood", trimmed, case-insensitive.
- Migration via `npm run db:generate`. **Run `npm run backup` first** (CLAUDE.md: the user's
  dev server migrates their real `tracker.db` on restart).

### 4.3 API (Zod schemas in `shared/schemas.ts`)
- `GET /api/feelings?date=YYYY-MM-DD` → that day's feelings, in the order logged (by id).
- `POST /api/feelings` `{ date, path: string[] }` (1–3 names) → the row.
  - 400 if the path isn't on the wheel (unknown core, a middle not under that core, a specific
    word not under that middle, or more than 3 levels).
  - Logging a path already logged that day returns the existing row with 200 (idempotent, like
    saving an entry again); a new one returns 201. *(My call.)*
- `DELETE /api/feelings/:id` → 204; 404 if no such row.
- Dates follow the existing entry rules (any valid `DateStr`; Today's ◀ ▶ allows past days).

### 4.4 Today page
- In the card of the area named "Mood", after its trackers, a **Feelings** row in the same
  label / control grid as tracker rows:
  ```
  Mood       [1][2][3][4][5]
  Feelings   (Fearful › Anxious › Worried ×) (Bad › Tired ×)   + Add feeling
  ```
  Chips are tinted with their core colour and show the path; × removes that one feeling.
  The row shows for the date selected on Today, like trackers.
- **Collapsed by default, every time** (no remembered state). **+ Add feeling** opens the wheel
  inline under the row; logging closes it and adds the chip; a **Close** link closes it without
  logging.
- No area named "Mood" → no Feelings row (data is kept).
- The Mood card shows even when the area has no active trackers (Today otherwise hides such
  cards), holding just the Feelings row, since neither requires the other. *(My call.)*

### 4.5 The wheel (see `WheelPicker.dc.html`)
- SVG sunburst, fixed size about 600 × 600 px, with a side panel: the selected path, a hint,
  **Log feeling**, and an "Already logged today" note when the selected path is already logged
  that day (Log disabled).
- **Rings:** the full wheel shows three rings (core, middle, specific), wedge angles weighted by
  how many specific words each holds, so the outer ring is even. Core ring is the core colour;
  middle and specific rings are progressively lighter tints of it, as in the image. Labels run
  radially, flipped on the left half so they read left to right.
- **Clicking a wedge selects its path.** If it has children, the wheel **zooms**: that feeling
  moves to the centre and its descendants fill the whole circle (one or two rings), so the words
  get large. If it's a specific word, the wheel zooms to its parent and highlights it (others
  dimmed). Clicking an outer word on the full wheel selects the full path in one click.
- **The centre** shows "How are you feeling?" on the full wheel, else the zoomed-into feeling
  in its tint; clicking it zooms out one level.
- **Log feeling** logs whatever is selected, at whatever depth (stop anywhere).
- A zoom animation is welcome but optional (builder's call).
- **Keyboard** *(my call)*: wedges are focusable and activate on Enter / Space, with an
  accessible name of the path; the centre is a real button.

### 4.6 Dashboard (see `Dashboard.dc.html`)
At the end of the Mood area's card (after the rating trend and any subject sections), a
**Feelings** section. It follows the range filter. With no feelings in the range it's left out,
like other empty charts.

- **Main feelings:** stacked bars per bucket (the dashboard's existing week / month buckets),
  one stack per core feeling, height = number of feelings logged in that bucket whose path
  starts with that core. Stacks and legend in wheel order (as in `shared/feelings.ts`), wheel
  colours, legend with each core's total in the range. Title
  "Feelings per week" / "per month". **No running-total line** *(my call)*: a cumulative count
  of picks says nothing useful, so this is the one bar chart without it (note the exception
  when folding into the spec).
- **On low-mood days:** a ranked list of the paths logged on low-mood days in the range, at the
  depth they were logged, with counts and a bar in the core colour; the subtitle gives how many
  low days there were. Top 8, ties broken by wheel order *(my call)*.
  - **Low-mood day** *(my call)*: a date where any `rating` tracker in the Mood area has a value
    of 1 or 2. Archived rating trackers count, as their history does everywhere else.
  - A path logged at a shallower depth is its own row (*Fearful › Anxious* and
    *Fearful › Anxious › Worried* are separate) *(my call; the alternative, rolling everything
    up to the middle ring, was raised but not chosen)*.
  - No low days in the range → "No days rated 1–2 in this range". Low days with no feelings →
    "No feelings logged on low days".

### 4.7 Other rules
- **Mood area activity** *(my call)*: a date with any feeling counts as an active day for the
  Mood area (heatmap, area-scoped consistency goals), the way pages read count for Reading.
- Calculation lives in `server/stats/feelings.ts` (pure: arrays + range in, values out), wired
  into `GET /api/dashboard` as new fields on `DashboardData`.
- Tests per CLAUDE.md: stats unit tests (bucket counts by core, low-day list incl. depth and
  tie order, ranges), route tests (happy path + validation failure for POST, idempotent repeat,
  DELETE 404), wheel-validity helper tests.

## 5. Left to the builder
- Component structure, the SVG maths, label sizing and hiding labels too small to read.
- Exact colour tuning within §4.1's constraints.
- Zoom animation, hover styling, chart tooltip contents.
- Field names on `DashboardData` and the shape of the stats functions.
