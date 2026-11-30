import type { Area } from './types';

/**
 * Feelings aren't linked to an area in the schema, so the area named "Mood" (the seeded one,
 * case-insensitive) is where feelings count: its active days include days with a logged feeling.
 */
export const isMoodArea = (area: Pick<Area, 'name'>) => area.name.trim().toLowerCase() === 'mood';
