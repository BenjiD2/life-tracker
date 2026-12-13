import { describe, expect, it } from 'vitest';
import { unitWord } from './format';

describe('unitWord', () => {
  it('lower-cases and pluralises unless n is 1', () => {
    expect(unitWord('Lesson', 37)).toBe('lessons');
    expect(unitWord('Lesson', 1)).toBe('lesson');
    expect(unitWord('Lesson', 0)).toBe('lessons');
  });
  it('leaves a unit already ending in s alone', () => {
    expect(unitWord('minutes', 3)).toBe('minutes');
  });
  it('no unit → units', () => {
    expect(unitWord(null, 2)).toBe('units');
    expect(unitWord(null, 1)).toBe('unit');
  });
});
