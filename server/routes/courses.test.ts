import { describe, expect, it } from 'vitest';
import { setup } from './testing';

const today = '2026-10-15';

async function withCourse() {
  const s = setup(today);
  const id = s.trackerId('CS study');
  await s.req('PATCH', `/api/trackers/${id}`, { totalUnits: 40, unitsBefore: 4 });
  return { ...s, id };
}

describe('courses', () => {
  it('GET /api/courses lists only courses, with progress from logged entries', async () => {
    const { req, id } = await withCourse();
    await req('PUT', '/api/entries', { trackerId: id, date: '2026-10-10', value: 3 });
    await req('PUT', '/api/entries', { trackerId: id, date: '2026-10-14', value: 3 });
    const r = await req('GET', '/api/courses');
    expect(r.status).toBe(200);
    expect(r.body).toHaveLength(1);
    expect(r.body[0]).toMatchObject({ id, name: 'CS study', totalUnits: 40, unitsDone: 10, percent: 25, started: '2026-10-10' });
  });

  it('a just-converted course lists with started null and an empty chart', async () => {
    const { req, id } = await withCourse();
    expect((await req('GET', '/api/courses')).body[0]).toMatchObject({ unitsDone: 4, started: null, weeksToGo: null });
    expect((await req('GET', `/api/courses/${id}`)).body).toMatchObject({ bucket: 'week', perBucket: [] });
  });

  it('GET /api/courses/:id includes buckets', async () => {
    const { req, id } = await withCourse();
    await req('PUT', '/api/entries', { trackerId: id, date: '2026-10-01', value: 2 });
    const r = await req('GET', `/api/courses/${id}`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id, unitsDone: 6, bucket: 'week' });
    expect(r.body.perBucket).toEqual([
      { periodStart: '2026-09-28', units: 2, minutes: 2 }, // CS study is in minutes: its value is its time
      { periodStart: '2026-10-05', units: 0, minutes: 0 },
      { periodStart: '2026-10-12', units: 0, minutes: 0 },
    ]);
  });

  it('a minutes-only day: time, started and its bucket come from minutes, in detail and list', async () => {
    const { req, id } = await withCourse();
    expect((await req('PATCH', `/api/trackers/${id}`, { unit: 'Lesson', minutesPerUnit: 45 })).status).toBe(200);
    await req('PUT', '/api/entries', { trackerId: id, date: '2026-10-14', value: 0, minutes: 40 });
    const r = await req('GET', `/api/courses/${id}`);
    expect(r.body).toMatchObject({ minutesSpent: 40, measuredMinutesPerUnit: null, minutesPerUnit: 45, started: '2026-10-14' });
    expect(r.body.perBucket).toEqual([{ periodStart: '2026-10-12', units: 0, minutes: 40 }]);
    expect((await req('GET', '/api/courses')).body[0]).toMatchObject({ minutesSpent: 40, started: '2026-10-14' });
  });

  it('a plain tracker or a missing id → 404', async () => {
    const { req, trackerId } = await withCourse();
    expect((await req('GET', `/api/courses/${trackerId('Chinese study')}`)).status).toBe(404);
    expect((await req('GET', '/api/courses/999')).status).toBe(404);
  });

  it('a finished course is still listed, archived', async () => {
    const { req, id } = await withCourse();
    await req('PATCH', `/api/trackers/${id}`, { finished: '2026-10-14' });
    expect((await req('GET', '/api/courses')).body[0]).toMatchObject({ id, finished: '2026-10-14', archived: true });
  });
});
