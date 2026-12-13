import { describe, expect, it } from 'vitest';
import { setup } from './testing';

describe('PUT /api/entries', () => {
  it('upserts: saving again for the same tracker and date overwrites', async () => {
    const { req, trackerId } = setup();
    const id = trackerId('Tennis');
    expect((await req('PUT', '/api/entries', { trackerId: id, date: '2026-10-15', value: 30 })).status).toBe(200);
    const second = await req('PUT', '/api/entries', { trackerId: id, date: '2026-10-15', value: 90 });
    expect(second).toMatchObject({ status: 200, body: { trackerId: id, date: '2026-10-15', value: 90 } });
    const list = await req('GET', '/api/entries?date=2026-10-15');
    expect(list.body).toHaveLength(1);
    expect(list.body[0].value).toBe(90);
  });

  it('rating: accepts an integer 1–5, rejects 7 and 3.5', async () => {
    const { req, trackerId } = setup();
    const id = trackerId('Mood');
    expect((await req('PUT', '/api/entries', { trackerId: id, date: '2026-10-15', value: 4 })).status).toBe(200);
    for (const value of [7, 3.5]) {
      const r = await req('PUT', '/api/entries', { trackerId: id, date: '2026-10-15', value });
      expect(r.status).toBe(400);
      expect(r.body.error).toContain('1–5');
    }
  });

  it('check: accepts 1, rejects 2', async () => {
    const { req } = setup();
    const t = await req('POST', '/api/trackers', { areaId: 2, name: 'Meditate', kind: 'check' });
    expect((await req('PUT', '/api/entries', { trackerId: t.body.id, date: '2026-10-15', value: 1 })).status).toBe(200);
    expect((await req('PUT', '/api/entries', { trackerId: t.body.id, date: '2026-10-15', value: 2 })).status).toBe(400);
  });

  it('quantity: rejects a negative value', async () => {
    const { req, trackerId } = setup();
    const r = await req('PUT', '/api/entries', { trackerId: trackerId('Tennis'), date: '2026-10-15', value: -5 });
    expect(r.status).toBe(400);
    expect(typeof r.body.error).toBe('string');
  });

  it('unknown tracker → 404; impossible date → 400', async () => {
    const { req, trackerId } = setup();
    expect((await req('PUT', '/api/entries', { trackerId: 999, date: '2026-10-15', value: 1 })).status).toBe(404);
    expect((await req('PUT', '/api/entries', { trackerId: trackerId('Tennis'), date: '2026-02-30', value: 1 })).status)
      .toBe(400);
  });
});

describe('GET/DELETE /api/entries', () => {
  it('DELETE removes the row', async () => {
    const { req, trackerId } = setup();
    const id = trackerId('Tennis');
    await req('PUT', '/api/entries', { trackerId: id, date: '2026-10-15', value: 30 });
    expect((await req('DELETE', `/api/entries?trackerId=${id}&date=2026-10-15`)).status).toBe(204);
    expect((await req('GET', '/api/entries?date=2026-10-15')).body).toEqual([]);
  });

  it('GET with a bad date → 400', async () => {
    const { req } = setup();
    expect((await req('GET', '/api/entries?date=nope')).status).toBe(400);
  });
});

describe('DELETE /api/entries validation', () => {
  it('a bad date or tracker id → 400', async () => {
    const { req, trackerId } = setup();
    expect((await req('DELETE', `/api/entries?trackerId=${trackerId('Tennis')}&date=nope`)).status).toBe(400);
    expect((await req('DELETE', '/api/entries?trackerId=x&date=2026-10-15')).status).toBe(400);
  });
});

describe('PUT /api/entries minutes (courses only)', () => {
  const course = async () => {
    const s = setup();
    const id = s.trackerId('CS study');
    await s.req('PATCH', `/api/trackers/${id}`, { unit: 'lesson', totalUnits: 20 });
    const put = (body: object) => s.req('PUT', '/api/entries', { trackerId: id, date: '2026-10-15', ...body });
    return { ...s, id, put };
  };

  it('stores minutes on a course day, even with 0 lessons', async () => {
    const { put } = await course();
    expect(await put({ value: 0, minutes: 40 })).toMatchObject({ status: 200, body: { value: 0, minutes: 40 } });
  });

  it('a PUT without minutes keeps the stored minutes; null clears them', async () => {
    const { put } = await course();
    await put({ value: 0, minutes: 40 });
    expect((await put({ value: 1 })).body).toMatchObject({ value: 1, minutes: 40 });
    expect((await put({ value: 1, minutes: null })).body).toMatchObject({ value: 1, minutes: null });
  });

  it('a new entry without minutes stores null', async () => {
    const { put } = await course();
    expect((await put({ value: 2 })).body).toMatchObject({ value: 2, minutes: null });
  });

  it('the minutes key on a plain tracker → 400, null included; leaving it out is fine', async () => {
    const { req, trackerId } = setup();
    const put = (body: object) => req('PUT', '/api/entries', { trackerId: trackerId('Tennis'), date: '2026-10-15', value: 30, ...body });
    for (const minutes of [30, null]) {
      expect(await put({ minutes })).toMatchObject({ status: 400, body: { error: 'Minutes only apply to courses' } });
    }
    expect(await put({})).toMatchObject({ status: 200, body: { minutes: null } });
  });

  it('negative minutes → 400', async () => {
    const { put } = await course();
    expect((await put({ value: 0, minutes: -1 })).status).toBe(400);
  });
});

describe('PUT /api/entries on a course in a minute unit', () => {
  it('stores minutes = value, so an edited copied day counts its new value', async () => {
    const { req, trackerId } = setup();
    const id = trackerId('Tennis'); // unit: minutes
    const put = (body: object) => req('PUT', '/api/entries', { trackerId: id, date: '2026-10-15', ...body });
    await put({ value: 30 });
    await req('PATCH', `/api/trackers/${id}`, { totalUnits: 600 }); // Make course… copies minutes = 30
    expect((await put({ value: 45 })).body).toMatchObject({ value: 45, minutes: 45 });
    expect((await req('GET', `/api/courses/${id}`)).body).toMatchObject({ minutesSpent: 45 });
  });

  it('a new day and a request naming other minutes both store minutes = value', async () => {
    const { req, trackerId } = setup();
    const id = trackerId('Tennis');
    await req('PATCH', `/api/trackers/${id}`, { totalUnits: 600 });
    const put = (body: object) => req('PUT', '/api/entries', { trackerId: id, date: '2026-10-15', ...body });
    expect((await put({ value: 20 })).body).toMatchObject({ value: 20, minutes: 20 });
    expect((await put({ value: 25, minutes: 99 })).body).toMatchObject({ value: 25, minutes: 25 });
    expect((await put({ value: 25, minutes: null })).body).toMatchObject({ value: 25, minutes: 25 });
  });
});

describe('PUT /api/entries on a minute tracker turned back from a course', () => {
  it('clears the minutes left from the course, so the day counts its new value', async () => {
    const { req, trackerId } = setup('2026-10-15');
    const id = trackerId('Tennis'); // unit: minutes
    const put = (body: object) => req('PUT', '/api/entries', { trackerId: id, date: '2026-10-15', ...body });
    await put({ value: 30 });
    await req('PATCH', `/api/trackers/${id}`, { totalUnits: 600 }); // Make course… copies minutes = 30
    await req('PATCH', `/api/trackers/${id}`, { totalUnits: null }); // turned back: minutes = 30 stays
    expect((await put({ value: 60 })).body).toMatchObject({ value: 60, minutes: null });
    expect((await put({ value: 0 })).body).toMatchObject({ value: 0, minutes: null });
    const d = (await req('GET', '/api/dashboard?from=2026-10-01&to=2026-10-15')).body;
    const fitness = d.areas.find((a: { area: { name: string } }) => a.area.name === 'Fitness');
    expect(fitness.activeDates).not.toContain('2026-10-15'); // 0 minutes of tennis isn't activity
  });
});
