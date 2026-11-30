import { describe, expect, it } from 'vitest';
import type { FeelingNode } from './feelings';
import { PATH_SEP, WHEEL, comparePaths, coreColor, coreColorOr, formatPath, isOnWheel, joinPath, splitPath } from './feelings';

const names = (nodes: FeelingNode[]): string[] => nodes.flatMap((n) => [n.name, ...names(n.children)]);

describe('WHEEL', () => {
  it('has 7 cores, 41 middle and 82 specific feelings', () => {
    expect(WHEEL.map((c) => c.name)).toEqual(['Happy', 'Sad', 'Disgusted', 'Angry', 'Fearful', 'Bad', 'Surprised']);
    expect(WHEEL.flatMap((c) => c.children)).toHaveLength(41);
    expect(WHEEL.flatMap((c) => c.children.flatMap((m) => m.children))).toHaveLength(82);
  });
  it('no wheel word contains the separator', () => {
    const all = names(WHEEL);
    expect(all.length).toBe(7 + 41 + 82);
    for (const n of all) expect(n.includes(PATH_SEP)).toBe(false);
  });
});

describe('isOnWheel', () => {
  it('accepts any depth along a real path', () => {
    for (const p of [['Fearful'], ['Fearful', 'Anxious'], ['Fearful', 'Anxious', 'Worried'], ['Bad', 'Stressed', 'Overwhelmed'], ['Angry', 'Let down']])
      expect(isOnWheel(p)).toBe(true);
  });
  it('rejects wrong case, skipped levels, wrong parents, too deep, empty', () => {
    for (const p of [['fearful'], ['Fearful', 'Worried'], ['Bad', 'Anxious'], ['Fearful', 'Anxious', 'Worried', 'X'], [], ['Fearful ']])
      expect(isOnWheel(p)).toBe(false);
  });
});

describe('paths', () => {
  it('joinPath / splitPath round-trip', () => {
    expect(joinPath(['Bad', 'Stressed', 'Out of control'])).toBe('Bad/Stressed/Out of control');
    expect(splitPath('Bad/Stressed/Out of control')).toEqual(['Bad', 'Stressed', 'Out of control']);
  });
  it('comparePaths follows the wheel and puts a prefix first', () => {
    const sorted = [['Sad'], ['Fearful', 'Anxious', 'Worried'], ['Happy', 'Content'], ['Fearful', 'Anxious'], ['Fearful', 'Scared']].sort(comparePaths);
    expect(sorted).toEqual([['Happy', 'Content'], ['Sad'], ['Fearful', 'Scared'], ['Fearful', 'Anxious'], ['Fearful', 'Anxious', 'Worried']]);
  });
  it('formatPath joins with a chevron', () => {
    expect(formatPath(['Fearful', 'Anxious', 'Worried'])).toBe('Fearful › Anxious › Worried');
  });
});

describe('coreColor', () => {
  it('returns a hex colour and throws on an unknown core', () => {
    expect(coreColor('Fearful')).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(() => coreColor('Calm')).toThrow();
  });
});

describe('coreColorOr', () => {
  it('returns the core colour, or the fallback for an unknown core without throwing', () => {
    expect(coreColorOr('Fearful', 'grey')).toBe(coreColor('Fearful'));
    expect(coreColorOr('Calm', 'grey')).toBe('grey');
  });
});
