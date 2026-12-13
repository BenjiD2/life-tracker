import { z } from 'zod';
import { isDateStr } from './dates';
import { BOOK_STATUSES, KINDS, PERIODS } from './enums';

export const dateStr = z.string().refine(isDateStr, 'must be a real date in YYYY-MM-DD form');
const id = z.number().int().positive();
const name = z.string().trim().min(1, 'is required');

export const areaInput = z.object({
  name,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a hex color like #1a2b3c'),
});
export const areaPatch = areaInput.partial().strict();

// Empty or whitespace means no subject, so clearing the field in the UI stores null.
const subject = z.string().trim().transform((s) => s || null).nullable();
const minutesPerUnit = z.number().finite().positive('must be more than 0').nullable();
/** A course's size: set ⇒ the (quantity) tracker is a course. */
const totalUnits = z.number().int().positive('must be at least 1');
/** Units of a course done before tracking began. */
const unitsBefore = z.number().int().min(0, 'must be 0 or more');
// .strict(): `position` is set by the server, so sending it is an error rather than silently ignored.
export const trackerInput = z.object({
  areaId: id,
  name,
  kind: z.enum(KINDS),
  unit: z.string().trim().min(1).nullish(),
  subject: subject.optional(),
  minutesPerUnit: minutesPerUnit.optional(),
  totalUnits: totalUnits.nullish(),
  unitsBefore: unitsBefore.optional(),
}).strict();
// .strict(): `kind` is immutable after creation, so sending it is an error rather than silently ignored.
export const trackerPatch = z
  .object({
    name, unit: z.string().trim().min(1).nullable(), archived: z.boolean(), areaId: id, subject, minutesPerUnit,
    /** Null turns a course back into a plain tracker. */
    totalUnits: totalUnits.nullable(),
    unitsBefore,
    /** Marks the course done (and archives it); null reopens it. */
    finished: dateStr.nullable(),
  })
  .partial()
  .strict();
/** Every tracker id, archived included, in the new order. */
export const trackerOrder = z.object({ ids: z.array(id) });

export const entryInput = z.object({
  trackerId: id,
  date: dateStr,
  value: z.number().finite(),
  note: z.string().nullish(),
  /** Courses only (the key at all, null included): real minutes spent. Omitted keeps the stored value; null clears it. A course in a minute unit stores its value instead. */
  minutes: z.number().finite().min(0, 'must be 0 or more').nullable().optional(),
});
export const entryKey = z.object({ trackerId: z.coerce.number().int().positive(), date: dateStr });
export const feelingInput = z.object({ date: dateStr, path: z.array(z.string()).min(1).max(3) });
export const dateQuery = z.object({ date: dateStr });
export const rangeQuery = z
  .object({ from: dateStr, to: dateStr })
  .refine((q) => q.from <= q.to, 'from must be on or before to');

export type AreaInput = z.infer<typeof areaInput>;
export type AreaPatch = z.infer<typeof areaPatch>;
export type TrackerInput = z.infer<typeof trackerInput>;
export type TrackerPatch = z.infer<typeof trackerPatch>;
export type TrackerOrder = z.infer<typeof trackerOrder>;
export type EntryInput = z.infer<typeof entryInput>;
export type FeelingInput = z.infer<typeof feelingInput>;

const pages = z.number().int().positive('must be at least 1');
const optionalText = z.string().trim().min(1).nullish();

const startPage = z.number().int().min(0, 'must be 0 or more');
export const bookInput = z.object({
  title: name, author: name, totalPages: pages, topic: optionalText, startPage: startPage.optional(),
  /** Page count of the printed edition, when read on a device with different paging. */
  printedPages: pages.nullish(),
  /** When reading began, if not the day the book is added. */
  started: dateStr.optional(),
});
export const bookPatch = z
  .object({
    title: name, author: name, totalPages: pages, topic: optionalText, startPage,
    /** Null clears it (back to 1:1). */
    printedPages: pages.nullable(),
    status: z.enum(BOOK_STATUSES),
    /** When the book was finished, if not today (e.g. the last page was logged on a past date). */
    finished: dateStr,
    /** When reading began. */
    started: dateStr,
  })
  .partial()
  .strict();
export const readingLogInput = z.object({
  bookId: id,
  date: dateStr,
  pageReached: z.number().int().min(0, 'must be 0 or more'),
  /** Also mark the book done, as of `date`. Only valid on the book's last page. */
  finish: z.boolean().optional(),
});

export type BookInput = z.infer<typeof bookInput>;
export type BookPatch = z.infer<typeof bookPatch>;
export type ReadingLogInput = z.infer<typeof readingLogInput>;

const goalBase = { title: name, areaId: id };
const goalTarget = z.number({ error: 'is required' }).min(1, 'must be at least 1');
const completionBase = { ...goalBase, type: z.literal('completion'), deadline: dateStr.nullish() };
const completionGoalInput = z.discriminatedUnion('source', [
  z.object({ ...completionBase, source: z.literal('books'), target: goalTarget, bookTopic: optionalText }),
  z.object({
    ...completionBase,
    source: z.literal('tracker'),
    target: goalTarget,
    sourceTrackerId: z.number({ error: 'is required for a tracker goal' }).int().positive('is required for a tracker goal'),
  }),
  // A checklist's target is its item count.
  z.object({ ...completionBase, source: z.literal('checklist') }),
]);
export const goalInput = z.discriminatedUnion('type', [
  z.object({
    ...goalBase,
    type: z.literal('consistency'),
    period: z.enum(PERIODS),
    targetDays: z.number().int().min(1, 'must be at least 1'),
    scopeTrackerId: id.nullish(),
  }),
  completionGoalInput,
]);
export const goalPatch = z
  .object({
    title: name,
    target: z.number().min(1, 'must be at least 1'),
    targetDays: z.number().int().min(1, 'must be at least 1'),
    deadline: dateStr.nullable(),
  })
  .partial()
  .strict();
export const goalItemInput = z.object({ label: name });
export const goalItemPatch = z.object({ label: name, done: z.boolean() }).partial().strict();

export type GoalInput = z.infer<typeof goalInput>;
export type GoalPatch = z.infer<typeof goalPatch>;
export type GoalItemInput = z.infer<typeof goalItemInput>;
export type GoalItemPatch = z.infer<typeof goalItemPatch>;
