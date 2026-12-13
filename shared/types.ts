import type { areas, books, entries, goalItems, goals, readingLog, trackers } from '../server/db/schema';
import type { BOOK_STATUSES, GOAL_SOURCES, GOAL_TYPES, KINDS, PERIODS } from './enums';

/** A calendar date in local time, formatted 'YYYY-MM-DD'. */
export type DateStr = string;
export type Period = (typeof PERIODS)[number];
export type Kind = (typeof KINDS)[number];
export type BookStatus = (typeof BOOK_STATUSES)[number];
export type GoalType = (typeof GOAL_TYPES)[number];
export type GoalSource = (typeof GOAL_SOURCES)[number];

// Row types come from the schema. These imports are type-only, so the web still bundles no server code.
export type Area = typeof areas.$inferSelect;
export type Tracker = typeof trackers.$inferSelect;
export type Entry = typeof entries.$inferSelect;
export type Book = typeof books.$inferSelect;
export type ReadingLogRow = typeof readingLog.$inferSelect;
export type Goal = typeof goals.$inferSelect;
export type GoalItem = typeof goalItems.$inferSelect;

/** Calculated, never stored. `percent` is 0–100, and 0 when `target` is 0. */
export interface GoalProgress {
  current: number;
  target: number;
  percent: number;
  /** Consecutive periods met (consistency goals); null for completion goals. */
  streak: number | null;
  /** Where the value should be today on a straight line to the deadline; null without a deadline. */
  expected: number | null;
}

/** A logged feeling as the API returns it: `path` is the wheel levels, outermost last. */
export type FeelingLog = { id: number; date: DateStr; path: string[] };
export type BookWithPage = Book & { currentPage: number };
export type GoalWithProgress = Goal & { items: GoalItem[]; progress: GoalProgress };

/** A course's progress, calculated from its entries (server/stats/courses.ts), never stored. */
export interface CourseStats {
  /** unitsBefore + every unit logged. */
  unitsDone: number;
  /** Whole percent of totalUnits, rounded down (100 only when complete); may pass 100. */
  percent: number;
  /** First and last active days (value > 0 or minutes > 0); null with none. */
  started: DateStr | null;
  lastLogged: DateStr | null;
  /** Σ each entry's time (`entryMinutes`): logged minutes, never the estimate; unitsBefore has no known time. */
  minutesSpent: number;
  /**
   * Measured pace: Σ minutes ÷ Σ units over entries that have minutes; null when those hold no units.
   * Named apart from the tracker's own (hidden, ignored) `minutesPerUnit` estimate, which CourseSummary /
   * CourseDetail also carry.
   */
  measuredMinutesPerUnit: number | null;
  /** Units per week over the 28 days ending today. */
  ratePerWeek: number;
  /** Weeks left at the recent rate, rounded up; null when archived, not moving, or complete. */
  weeksToGo: number | null;
}
/** A tracker with a total, plus its progress. */
export type CourseSummary = Tracker & CourseStats & { totalUnits: number };
export type CourseDetail = CourseSummary & { bucket: Period; perBucket: { periodStart: DateStr; units: number; minutes: number }[] };

/** Everything on the dashboard for the range [from, to]. Goals always show their current progress. */
export interface DashboardData {
  today: DateStr;
  from: DateStr;
  to: DateStr;
  /** Bar size for totals: weeks for ranges up to ~26 weeks, months beyond. */
  bucket: Period;
  /** Every tracker, archived included: they still chart while they have data in the range. */
  trackers: Tracker[];
  /** Active dates within the range, ascending. */
  areas: { area: Area; activeDates: DateStr[] }[];
  goals: GoalWithProgress[];
  /** Quantity trackers, one row per bucket overlapping the range, zero-filled. Only days inside the range count. */
  trackerTotals: { trackerId: number; periodStart: DateStr; total: number }[];
  /**
   * Time in minutes, summed per bucket from each entry's `entryMinutes` (shared/subjects.ts), bucketed and zero-filled
   * like `trackerTotals`. Rows only for trackers that `countsTowardTime` (course, minutes factor, or any logged minutes).
   */
  trackerMinutes: { trackerId: number; periodStart: DateStr; minutes: number }[];
  /** Days logged per check tracker within the range; trackers with none are left out. */
  checkDays: { trackerId: number; days: number }[];
  /** Rating entries within the range, ascending by date. */
  mood: { trackerId: number; date: DateStr; value: number }[];
  /** Pages read per bucket, zero-filled. */
  pagesRead: { periodStart: DateStr; pages: number }[];
  /** Feelings logged per core per bucket, zero-filled, only days inside the range. */
  feelingsPerBucket: { periodStart: DateStr; counts: Record<string, number> }[];
  /** Days in the range with a Mood rating of 2 or lower, and the feelings logged on those days. */
  lowMood: { days: number; feelings: { path: string[]; count: number }[] };
}
