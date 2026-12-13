import { describe, expect, it } from 'vitest';
import { setup } from './testing';

describe('areas', () => {
  it('POST creates, PATCH renames, GET lists', async () => {
    const { req } = setup();
    const created = await req('POST', '/api/areas', { name: 'Music', color: '#123456' });
    expect(created).toMatchObject({ status: 201, body: { name: 'Music', color: '#123456' } });
    const patched = await req('PATCH', `/api/areas/${created.body.id}`, { name: 'Piano' });
    expect(patched).toMatchObject({ status: 200, body: { name: 'Piano', color: '#123456' } });
    expect((await req('GET', '/api/areas')).body).toHaveLength(6);
  });

  it('POST without a name → 400 with an error string', async () => {
    const { req } = setup();
    const r = await req('POST', '/api/areas', { color: '#123456' });
    expect(r.status).toBe(400);
    expect(typeof r.body.error).toBe('string');
  });

  it('DELETE refuses an area that still has trackers (409), allows an empty one (204)', async () => {
    const { req } = setup();
    const fitness = (await req('GET', '/api/areas')).body.find((a: { name: string }) => a.name === 'Fitness');
    const refused = await req('DELETE', `/api/areas/${fitness.id}`);
    expect(refused.status).toBe(409);
    expect(typeof refused.body.error).toBe('string');
    const empty = await req('POST', '/api/areas', { name: 'Empty', color: '#000000' });
    expect((await req('DELETE', `/api/areas/${empty.body.id}`)).status).toBe(204);
  });

  it('PATCH or DELETE on a missing area → 404', async () => {
    const { req } = setup();
    expect((await req('PATCH', '/api/areas/999', { name: 'x' })).status).toBe(404);
    expect((await req('DELETE', '/api/areas/999')).status).toBe(404);
  });
});

describe('deleting an area whose trackers are archived', () => {
  it('409 names the trackers, says they are archived, and does not suggest deleting them', async () => {
    const { req } = setup();
    const area = (await req('POST', '/api/areas', { name: 'Music', color: '#123456' })).body;
    const t = (await req('POST', '/api/trackers', { areaId: area.id, name: 'Piano', kind: 'check' })).body;
    await req('PATCH', `/api/trackers/${t.id}`, { archived: true });
    const r = await req('DELETE', `/api/areas/${area.id}`);
    expect(r.status).toBe(409);
    expect(r.body.error).toContain('Piano (archived)');
    expect(r.body.error).not.toContain('delete them');
  });
});

describe('moving a tracker that a goal is scoped to', () => {
  it('is refused (409) and names the goal', async () => {
    const { req, trackerId } = setup();
    const areas = (await req('GET', '/api/areas')).body;
    const fitness = areas.find((a: { name: string }) => a.name === 'Fitness').id;
    const habits = areas.find((a: { name: string }) => a.name === 'Habits').id;
    await req('POST', '/api/goals', {
      type: 'consistency', title: 'Tennis twice a week', areaId: fitness, period: 'week', targetDays: 2, scopeTrackerId: trackerId('Tennis'),
    });
    const r = await req('PATCH', `/api/trackers/${trackerId('Tennis')}`, { areaId: habits });
    expect(r.status).toBe(409);
    expect(r.body.error).toContain('Tennis twice a week');
    // moving an unscoped tracker still works
    expect((await req('PATCH', `/api/trackers/${trackerId('Lifting')}`, { areaId: habits })).status).toBe(200);
  });
});

describe('trackers', () => {
  it('POST creates a tracker; unknown area → 404; bad kind → 400', async () => {
    const { req } = setup();
    const t = await req('POST', '/api/trackers', { areaId: 2, name: 'Meditate', kind: 'check' });
    expect(t).toMatchObject({ status: 201, body: { name: 'Meditate', kind: 'check', unit: null, archived: false } });
    expect((await req('POST', '/api/trackers', { areaId: 999, name: 'x', kind: 'check' })).status).toBe(404);
    expect((await req('POST', '/api/trackers', { areaId: 2, name: 'x', kind: 'bogus' })).status).toBe(400);
  });

  it('PATCH refuses to change kind (400)', async () => {
    const { req, trackerId } = setup();
    const r = await req('PATCH', `/api/trackers/${trackerId('Tennis')}`, { kind: 'rating' });
    expect(r.status).toBe(400);
    expect(typeof r.body.error).toBe('string');
  });

  it('archiving keeps the tracker in GET /api/trackers', async () => {
    const { req, trackerId } = setup();
    const id = trackerId('Tennis');
    expect((await req('PATCH', `/api/trackers/${id}`, { archived: true })))
      .toMatchObject({ status: 200, body: { id, archived: true } });
    const all = (await req('GET', '/api/trackers')).body;
    expect(all.find((t: { id: number }) => t.id === id)).toMatchObject({ archived: true });
  });
});

describe('tracker subject and minutes per unit', () => {
  const learning = async (req: ReturnType<typeof setup>['req']) =>
    (await req('GET', '/api/areas')).body.find((a: { name: string }) => a.name === 'Learning').id;

  it('POST stores a trimmed subject and minutes per unit; both default to null', async () => {
    const { req } = setup();
    const areaId = await learning(req);
    const r = await req('POST', '/api/trackers', { areaId, name: 'Chinese lessons', kind: 'quantity', unit: 'lessons', subject: ' Chinese ', minutesPerUnit: 40 });
    expect(r).toMatchObject({ status: 201, body: { subject: 'Chinese', minutesPerUnit: 40 } });
    const plain = await req('POST', '/api/trackers', { areaId, name: 'Flashcards', kind: 'quantity', unit: 'minutes' });
    expect(plain.body).toMatchObject({ subject: null, minutesPerUnit: null });
  });

  it('PATCH clears with an empty subject or null minutes per unit', async () => {
    const { req } = setup();
    const t = (await req('POST', '/api/trackers', { areaId: await learning(req), name: 'L', kind: 'quantity', unit: 'lessons', subject: 'Chinese', minutesPerUnit: 40 })).body;
    expect((await req('PATCH', `/api/trackers/${t.id}`, { subject: '  ' })).body.subject).toBeNull();
    expect((await req('PATCH', `/api/trackers/${t.id}`, { minutesPerUnit: null })).body.minutesPerUnit).toBeNull();
  });

  it('minutes per unit on a check or rating tracker → 400; null is accepted', async () => {
    const { req, trackerId } = setup();
    const check = await req('POST', '/api/trackers', { areaId: await learning(req), name: 'Did it', kind: 'check', minutesPerUnit: 30 });
    expect(check.status).toBe(400);
    expect(typeof check.body.error).toBe('string');
    expect((await req('PATCH', `/api/trackers/${trackerId('Mood')}`, { minutesPerUnit: 10 })).status).toBe(400);
    expect((await req('PATCH', `/api/trackers/${trackerId('Mood')}`, { minutesPerUnit: null })).status).toBe(200);
  });

  it('zero or negative minutes per unit → 400', async () => {
    const { req, trackerId } = setup();
    expect((await req('PATCH', `/api/trackers/${trackerId('Tennis')}`, { minutesPerUnit: 0 })).status).toBe(400);
    expect((await req('PATCH', `/api/trackers/${trackerId('Tennis')}`, { minutesPerUnit: -5 })).status).toBe(400);
  });
});

describe('errors', () => {
  it('malformed JSON → 400 with an error string, not 500', async () => {
    const { app } = setup();
    const res = await app.request('/api/areas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
    expect(res.status).toBe(400);
    expect(typeof (await res.json()).error).toBe('string');
  });

  it('PATCH /areas with a bad colour → 400', async () => {
    const { req } = setup();
    const area = (await req('GET', '/api/areas')).body[0];
    const r = await req('PATCH', `/api/areas/${area.id}`, { color: 'red' });
    expect(r.status).toBe(400);
    expect(typeof r.body.error).toBe('string');
  });
});

describe('tracker order', () => {
  type T = { id: number; position: number };
  const ids = (ts: T[]) => ts.map((t) => t.id);

  it('a new tracker goes after every existing one', async () => {
    const { req } = setup();
    const before: T[] = (await req('GET', '/api/trackers')).body;
    const t = (await req('POST', '/api/trackers', { areaId: 2, name: 'Meditate', kind: 'check' })).body;
    expect(t.position).toBeGreaterThan(Math.max(...before.map((b) => b.position)));
  });

  it('PUT /order saves the order, which GET follows', async () => {
    const { req } = setup();
    const reversed = ids((await req('GET', '/api/trackers')).body).reverse();
    const put = await req('PUT', '/api/trackers/order', { ids: reversed });
    expect(put.status).toBe(200);
    expect(ids(put.body)).toEqual(reversed);
    const got: T[] = (await req('GET', '/api/trackers')).body;
    expect(ids(got)).toEqual(reversed);
    expect(got.map((t) => t.position)).toEqual(reversed.map((_, i) => i));
  });

  it('PUT /order must list every tracker exactly once (400, order unchanged)', async () => {
    const { req } = setup();
    const order = ids((await req('GET', '/api/trackers')).body);
    for (const bad of [order.slice(1), [...order, 999], [...order.slice(1), order[1]]]) {
      const r = await req('PUT', '/api/trackers/order', { ids: bad });
      expect(r.status).toBe(400);
      expect(typeof r.body.error).toBe('string');
    }
    expect(ids((await req('GET', '/api/trackers')).body)).toEqual(order);
  });

  it('position is not accepted by POST or PATCH (400)', async () => {
    const { req, trackerId } = setup();
    expect((await req('POST', '/api/trackers', { areaId: 2, name: 'x', kind: 'check', position: 5 })).status).toBe(400);
    expect((await req('PATCH', `/api/trackers/${trackerId('Tennis')}`, { position: 5 })).status).toBe(400);
  });
});

describe('courses on trackers', () => {
  const course = async (today = '2026-10-15') => {
    const s = setup(today);
    const id = s.trackerId('CS study');
    const patch = (body: unknown) => s.req('PATCH', `/api/trackers/${id}`, body);
    const log = (date: string, value: number) => s.req('PUT', '/api/entries', { trackerId: id, date, value });
    return { ...s, id, patch, log };
  };

  it('PATCH totalUnits + unitsBefore makes a course; unrelated PATCHes leave the fields alone', async () => {
    const { patch } = await course();
    expect(await patch({ totalUnits: 100, unitsBefore: 5 }))
      .toMatchObject({ status: 200, body: { totalUnits: 100, unitsBefore: 5, finished: null } });
    expect((await patch({ name: 'CS', subject: 'C++' })).body).toMatchObject({ totalUnits: 100, unitsBefore: 5, finished: null });
  });

  it('course fields on a rating tracker → 400', async () => {
    const { req, trackerId } = setup();
    expect((await req('PATCH', `/api/trackers/${trackerId('Mood')}`, { totalUnits: 10 })).status).toBe(400);
    expect((await req('PATCH', `/api/trackers/${trackerId('Mood')}`, { unitsBefore: 3 })).status).toBe(400);
  });

  it('unitsBefore > totalUnits → 400, whichever side changes', async () => {
    const { patch } = await course();
    expect((await patch({ totalUnits: 10, unitsBefore: 11 })).status).toBe(400);
    await patch({ totalUnits: 100, unitsBefore: 5 });
    expect((await patch({ totalUnits: 4 })).status).toBe(400);
    expect((await patch({ unitsBefore: 101 })).status).toBe(400);
  });

  it('POST with totalUnits creates a course; unitsBefore without totalUnits → 400', async () => {
    const { req } = setup();
    const ok = await req('POST', '/api/trackers', { areaId: 4, name: 'Rust book', kind: 'quantity', unit: 'chapter', totalUnits: 20, unitsBefore: 2 });
    expect(ok).toMatchObject({ status: 201, body: { totalUnits: 20, unitsBefore: 2, finished: null } });
    expect((await req('POST', '/api/trackers', { areaId: 4, name: 'x', kind: 'quantity', unitsBefore: 2 })).status).toBe(400);
    expect((await req('POST', '/api/trackers', { areaId: 4, name: 'x', kind: 'check', totalUnits: 2 })).status).toBe(400);
  });

  it('finished on a non-course → 400', async () => {
    const { patch } = await course();
    expect((await patch({ finished: '2026-10-14' })).status).toBe(400);
  });

  it('finished sets archived; finished:null clears both', async () => {
    const { patch } = await course();
    await patch({ totalUnits: 100 });
    expect((await patch({ finished: '2026-10-14' })).body).toMatchObject({ finished: '2026-10-14', archived: true });
    expect((await patch({ finished: null })).body).toMatchObject({ finished: null, archived: false });
  });

  it('unarchiving a finished course reopens it', async () => {
    const { patch } = await course();
    await patch({ totalUnits: 100, finished: '2026-10-14' });
    expect((await patch({ archived: false })).body).toMatchObject({ finished: null, archived: false });
  });

  it('archiving an active course leaves finished null', async () => {
    const { patch } = await course();
    await patch({ totalUnits: 100 });
    expect((await patch({ archived: true })).body).toMatchObject({ finished: null, archived: true });
  });

  it('finished after today → 400; before the last entry with value > 0 → 400; a later 0-value entry does not count', async () => {
    const { patch, log } = await course();
    await patch({ totalUnits: 100 });
    await log('2026-10-10', 2);
    await log('2026-10-12', 0);
    expect((await patch({ finished: '2026-10-09' })).status).toBe(400);
    expect((await patch({ finished: '2026-10-16' })).status).toBe(400);
    expect((await patch({ finished: '2026-10-10' })).status).toBe(200);
  });

  it('archived and finished disagreeing in one PATCH → 400', async () => {
    const { patch } = await course();
    await patch({ totalUnits: 100 });
    expect((await patch({ finished: '2026-10-14', archived: false })).status).toBe(400);
  });

  it('clearing totalUnits on a finished course → 409; on an active one → plain tracker', async () => {
    const { patch } = await course();
    await patch({ totalUnits: 100, unitsBefore: 5, finished: '2026-10-14' });
    expect((await patch({ totalUnits: null })).status).toBe(409);
    await patch({ finished: null });
    expect((await patch({ totalUnits: null })).body).toMatchObject({ totalUnits: null });
  });

  it('clearing totalUnits keeps unitsBefore, so setting a total again restores the course', async () => {
    const { patch } = await course();
    await patch({ totalUnits: 100, unitsBefore: 5 });
    await patch({ totalUnits: null });
    expect((await patch({ totalUnits: 100 })).body).toMatchObject({ totalUnits: 100, unitsBefore: 5 });
  });
});

describe('Make course… copies the estimate into minutes once', () => {
  const lessons = async (minutesPerUnit: number | null) => {
    const s = setup();
    const id = s.trackerId('CS study');
    await s.req('PATCH', `/api/trackers/${id}`, { unit: 'Lesson', minutesPerUnit });
    const put = (date: string, body: object) => s.req('PUT', '/api/entries', { trackerId: id, date, ...body });
    const patch = (body: unknown) => s.req('PATCH', `/api/trackers/${id}`, body);
    /** Logged minutes by date, for the days 10-10 to 10-12 that have an entry. */
    const minutes = async () => {
      const out: Record<string, number | null> = {};
      for (const date of ['2026-10-10', '2026-10-11', '2026-10-12'])
        for (const e of (await s.req('GET', `/api/entries?date=${date}`)).body) out[e.date] = e.minutes;
      return out;
    };
    return { ...s, id, put, patch, minutes };
  };

  it('gives past days lessons × ≈ min each', async () => {
    const { put, patch, minutes } = await lessons(45);
    await put('2026-10-10', { value: 2 });
    await put('2026-10-11', { value: 1 });
    expect((await patch({ totalUnits: 20 })).status).toBe(200);
    expect(await minutes()).toEqual({ '2026-10-10': 90, '2026-10-11': 45 });
  });

  it("doesn't overwrite minutes a day already has (a course turned back, then converted again)", async () => {
    const { put, patch, minutes } = await lessons(45);
    await patch({ totalUnits: 20 });
    await put('2026-10-10', { value: 1, minutes: 50 });
    await patch({ totalUnits: null });
    await put('2026-10-11', { value: 1 });
    await patch({ totalUnits: 20 });
    expect(await minutes()).toEqual({ '2026-10-10': 50, '2026-10-11': 45 });
  });

  it('a tracker with no time rule copies nothing', async () => {
    const { put, patch, minutes } = await lessons(null);
    await put('2026-10-10', { value: 2 });
    await patch({ totalUnits: 20 });
    expect(await minutes()).toEqual({ '2026-10-10': null });
  });

  it('changing the total of an existing course copies nothing again', async () => {
    const { put, patch, minutes } = await lessons(45);
    await patch({ totalUnits: 20 });
    await put('2026-10-10', { value: 2 });
    await patch({ totalUnits: 30 });
    expect(await minutes()).toEqual({ '2026-10-10': null });
  });

  it('finish floor: a minutes-only day counts as the last logged day', async () => {
    const { put, patch } = await lessons(45);
    await patch({ totalUnits: 20 });
    await put('2026-10-10', { value: 2 });
    await put('2026-10-12', { value: 0, minutes: 30 });
    expect(await patch({ finished: '2026-10-11' })).toMatchObject({ status: 400, body: { error: expect.stringContaining('2026-10-12') } });
    expect((await patch({ finished: '2026-10-12' })).status).toBe(200);
  });
});
