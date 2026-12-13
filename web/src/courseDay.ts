/**
 * What saving a course day on Today does, from its two fields as text: both blank deletes the day's entry;
 * otherwise both are saved together, blank lessons as 0 and blank minutes as null (left out of the pace).
 */
export function courseDaySave(lessons: string, minutes: string): 'clear' | { value: number; minutes: number | null } {
  const blank = (s: string) => s.trim() === '';
  if (blank(lessons) && blank(minutes)) return 'clear';
  return { value: blank(lessons) ? 0 : Number(lessons), minutes: blank(minutes) ? null : Number(minutes) };
}
