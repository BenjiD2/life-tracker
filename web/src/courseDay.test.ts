import { describe, expect, it } from 'vitest';
import { courseDaySave } from './courseDay';

describe('courseDaySave', () => {
  it('saves lessons and minutes together', () =>
    expect(courseDaySave('1', '40')).toEqual({ value: 1, minutes: 40 }));
  it('blank lessons with minutes saves 0 lessons', () =>
    expect(courseDaySave('', '40')).toEqual({ value: 0, minutes: 40 }));
  it('blank minutes with lessons saves minutes as null', () =>
    expect(courseDaySave('2', ' ')).toEqual({ value: 2, minutes: null }));
  it('both blank clears the day', () => expect(courseDaySave(' ', '')).toBe('clear'));
});
