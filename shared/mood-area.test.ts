import { describe, expect, it } from 'vitest';
import { isMoodArea } from './mood-area';

describe('isMoodArea', () => {
  it('matches "Mood", ignoring case and surrounding spaces', () => {
    for (const name of ['Mood', 'mood', ' mood ']) expect(isMoodArea({ name })).toBe(true);
  });
  it('rejects other names', () => {
    for (const name of ['Moods', 'Fitness', '']) expect(isMoodArea({ name })).toBe(false);
  });
});
