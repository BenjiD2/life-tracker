# Printed Pages for Ebooks — Design (short)

**Date:** 2026-12-03
**Status:** Implemented 2026-12-03 and folded into
`2026-10-31-life-tracker-design.md`.

## Why

The user reads some books on an Xteink e-reader, which shows roughly 3 device
pages per printed page. Pages read are measured in whatever page numbers the
user logs, so an Xteink week looks ~3× bigger on the Dashboard's Pages read
chart than a paper week. They want weekly page counts comparable across
platforms, measured in printed-book pages.

**Success:** a week of reading the same amount looks about the same on the
Pages read chart whether it was read on paper or on the Xteink.

## Goals, non-goals, anti-goals

- **Goal:** each book can optionally record its printed page count; pages
  read for that book are scaled to printed pages.
- **Non-goal:** a book read across both platforms. One platform per book; if
  the user reads both, they log it in physical pages themselves.
- **Non-goal:** device presets / a devices table.
- **Anti-goal:** changing what the user types or sees on the book itself.
  Page logging, "page X of Y", progress bars and validation stay in the
  book's own (device) pages.

## Approaches

- **A. Scale factor per book** (e.g. 0.33). Simple, but the user has to know
  the ratio, and it drifts per book (font, margins, layout).
- **B. Optional printed page count per book (chosen).** The scale is
  `printedPages / totalPages`; blank means 1:1. Exact per book from a number
  that's easy to look up, same code size as A.
- **C. Devices with ratios.** A table and a management screen for one device,
  and still drifts like A. Dropped.

The user picked B.

## Design

- **Data:** `books.printed_pages` integer, nullable (null = same as
  `total_pages`). One drizzle migration (nullable column, no backfill). Back
  up `tracker.db` before generating.
- **Schemas:** `printedPages` on `bookInput` (optional, nullish) and
  `bookPatch` (nullable, so it can be cleared); a positive integer when set.
  No relation to `totalPages` is enforced; a printed edition can have more
  or fewer pages than the device.
- **Stats:** `pagesReadByDate` takes a per-book scale map alongside
  `startPages` (missing = 1) and multiplies each book's page gap by it.
  Values stay unrounded internally. `readingDates` is unaffected in practice
  (a positive gap stays positive) but goes through the same function.
- **Rounding** *(builder's call)*: `pagesPerBucket` rounds each bucket's sum
  to a whole number, so the API and chart show whole pages. The running total
  sums the rounded buckets (drift under one page per bucket). A bucket with
  any reading shows at least 1 (review fix), so it never contradicts reading
  days.
- **Retroactive:** the Dashboard computes over full history, so setting or
  changing a book's printed pages rescales all of that book's past days.
  That's intended.
- **Routes:** the dashboard route builds the scale map from books
  (`printedPages / totalPages` when `printedPages` is set). Books routes
  accept and return the field.
- **UI (Books page):** an optional "Printed pages" input in the add form and
  in the book editor (blank clears it), with a tooltip like "Page count of
  the printed edition, if you read on a device with different paging".
  Nothing else on the page changes.
- **Spec:** update the authority spec's data model, the "Pages read on a
  date" rule, and the Books page description.

## Left to the builder

Exact labels and widths; test cases (at least: scaled gaps, a book's first
log scaled from `start_page`, null = unscaled, mixed books on one day,
bucket rounding, patch clearing to null).
