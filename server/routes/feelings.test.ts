import { describe, expect, it } from 'vitest';
import type { FeelingLog } from '../../shared/types';
import { setup } from './testing';

describe('feelings API', () => {
  it('logs a feeling at any depth and lists the day in order', async () => {
    const { req } = setup();
    const a = await req('POST', '/api/feelings', { date: '2026-10-15', path: ['Fearful', 'Anxious', 'Worried'] });
    expect(a).toMatchObject({ status: 201, body: { date: '2026-10-15', path: ['Fearful', 'Anxious', 'Worried'] } });
    await req('POST', '/api/feelings', { date: '2026-10-15', path: ['Bad'] });
    await req('POST', '/api/feelings', { date: '2026-10-16', path: ['Happy'] });
    const day = await req('GET', '/api/feelings?date=2026-10-15');
    expect(day.body.map((f: FeelingLog) => f.path)).toEqual([['Fearful', 'Anxious', 'Worried'], ['Bad']]);
  });

  it('logging the same path twice in a day returns the existing row with 200', async () => {
    const { req } = setup();
    const body = { date: '2026-10-15', path: ['Fearful', 'Anxious'] };
    const first = await req('POST', '/api/feelings', body);
    const second = await req('POST', '/api/feelings', body);
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);
    const day = await req('GET', '/api/feelings?date=2026-10-15');
    expect(day.body).toHaveLength(1);
  });

  it('refuses a path not on the wheel with 400', async () => {
    const { req } = setup();
    for (const path of [['fearful'], ['Fearful', 'Worried'], ['Bad', 'Anxious'], ['Fearful', 'Anxious', 'Worried', 'X'], []])
      expect((await req('POST', '/api/feelings', { date: '2026-10-15', path })).status).toBe(400);
    const res = await req('POST', '/api/feelings', { date: '2026-10-15', path: ['Fearful', 'Worried'] });
    expect(res.body.error).toBe('Not a feeling on the wheel: Fearful › Worried');
  });

  it('refuses a bad date with 400', async () => {
    const { req } = setup();
    expect((await req('POST', '/api/feelings', { date: '2026-13-01', path: ['Happy'] })).status).toBe(400);
  });

  it('deletes by id; deleting again is 404', async () => {
    const { req } = setup();
    const { body } = await req('POST', '/api/feelings', { date: '2026-10-15', path: ['Happy'] });
    expect((await req('DELETE', `/api/feelings/${body.id}`)).status).toBe(204);
    expect((await req('DELETE', `/api/feelings/${body.id}`)).status).toBe(404);
    expect((await req('GET', '/api/feelings?date=2026-10-15')).body).toEqual([]);
  });
});
