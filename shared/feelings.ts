export type FeelingNode = { name: string; children: FeelingNode[] };
export type Core = FeelingNode & { color: string };

/** [colour, { middle feeling: [specific feelings] }]; key order is clockwise wheel order. */
const RAW: Record<string, [string, Record<string, string[]>]> = {
  Happy: ['#EA876C', { Playful: ['Aroused', 'Cheeky'], Content: ['Free', 'Joyful'], Interested: ['Curious', 'Inquisitive'], Proud: ['Successful', 'Confident'], Accepted: ['Respected', 'Valued'], Powerful: ['Courageous', 'Creative'], Peaceful: ['Loving', 'Thankful'], Trusting: ['Sensitive', 'Intimate'], Optimistic: ['Hopeful', 'Inspired'] }],
  Sad: ['#B9566C', { Lonely: ['Isolated', 'Abandoned'], Vulnerable: ['Victimised', 'Fragile'], Despair: ['Grief', 'Powerless'], Guilty: ['Ashamed', 'Remorseful'], Depressed: ['Empty', 'Inferior'], Hurt: ['Disappointed', 'Embarrassed'] }],
  Disgusted: ['#B58BCB', { Disapproving: ['Judgmental', 'Embarrassed'], Disappointed: ['Appalled', 'Revolted'], Awful: ['Nauseated', 'Detestable'], Repelled: ['Horrified', 'Hesitant'] }],
  Angry: ['#5654A8', { 'Let down': ['Betrayed', 'Resentful'], Humiliated: ['Disrespected', 'Ridiculed'], Bitter: ['Indignant', 'Violated'], Mad: ['Furious', 'Jealous'], Aggressive: ['Provoked', 'Hostile'], Frustrated: ['Infuriated', 'Annoyed'], Distant: ['Withdrawn', 'Numb'], Critical: ['Sceptical', 'Dismissive'] }],
  Fearful: ['#3DBBE0', { Scared: ['Helpless', 'Frightened'], Anxious: ['Overwhelmed', 'Worried'], Insecure: ['Inadequate', 'Inferior'], Weak: ['Worthless', 'Insignificant'], Rejected: ['Excluded', 'Persecuted'], Threatened: ['Nervous', 'Exposed'] }],
  Bad: ['#168A6C', { Bored: ['Indifferent', 'Apathetic'], Busy: ['Pressured', 'Rushed'], Stressed: ['Overwhelmed', 'Out of control'], Tired: ['Sleepy', 'Unfocused'] }],
  Surprised: ['#E8A64C', { Startled: ['Shocked', 'Dismayed'], Confused: ['Disillusioned', 'Perplexed'], Amazed: ['Astonished', 'Awe'], Excited: ['Eager', 'Energetic'] }],
};

/** The feelings wheel: 7 cores, each with middle feelings, each with specific ones, in wheel order. */
export const WHEEL: Core[] = Object.entries(RAW).map(([name, [color, mids]]) => ({
  name,
  color,
  children: Object.entries(mids).map(([mid, leaves]) => ({
    name: mid,
    children: leaves.map((leaf) => ({ name: leaf, children: [] })),
  })),
}));

export const PATH_SEP = '/';
export const joinPath = (path: string[]) => path.join(PATH_SEP);
export const splitPath = (s: string) => s.split(PATH_SEP);

/** True for 1-3 names, each an exact child of the previous level. */
export const isOnWheel = (path: string[]) => {
  if (path.length < 1 || path.length > 3) return false;
  let siblings: FeelingNode[] = WHEEL;
  for (const name of path) {
    const node = siblings.find((n) => n.name === name);
    if (!node) return false;
    siblings = node.children;
  }
  return true;
};

export const coreColor = (core: string): string => {
  const found = WHEEL.find((c) => c.name === core);
  if (!found) throw new Error(`Unknown core feeling: ${core}`);
  return found.color;
};

/** Like coreColor, but returns `fallback` for a core not on the wheel (stored rows can outlive wheel edits). */
export const coreColorOr = (core: string, fallback: string): string => WHEEL.find((c) => c.name === core)?.color ?? fallback;

/**
 * Wheel order level by level (index among siblings); a prefix sorts before its extensions.
 * Unknown names sort first (index -1); callers validate with isOnWheel.
 */
export const comparePaths = (a: string[], b: string[]): number => {
  let siblings: FeelingNode[] = WHEEL;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const ia = siblings.findIndex((n) => n.name === a[i]);
    const ib = siblings.findIndex((n) => n.name === b[i]);
    if (ia !== ib) return ia - ib;
    siblings = siblings[ia]?.children ?? [];
  }
  return a.length - b.length;
};

export const formatPath = (path: string[]) => path.join(' › ');
