import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHandler } from './handler.js';
import { saveBoarding } from './store.js';

const start = {
  id: '3f0c8f0e-6b1f-4d0c-9d5e-0a4f6c1b2a3d', visitId: 'b7a1c2d3-1111-4222-8333-abcdefabcdef', version: '0.3.0', flight: 'first', seed: 267,
  cards: [], bags: { sizer: false, carryOnLimit: null, ownRowOnly: false }, dialsChanged: false, timeZone: 'America/Chicago',
};
const result = {
  passed: true, stars: 1, spareSeconds: 1, averageMood: 71, seatedCount: 19, total: 19, jams: [],
  angriest: { passengerId: 4, name: 'Sam', mood: 12, text: 'Sam was passed twice.' },
};

/** Sends one request and returns the status. */
async function send(handler, { method = 'POST', body = start, size = 500, headers = {} } = {}) {
  let status;
  const res = { status: (code) => ((status = code), res), set: () => res, end: () => res };
  await handler({ method, body, rawBody: { length: size }, get: (name) => headers[name] }, res);
  return status;
}

describe('the handler', () => {
  const save = vi.fn();
  const handler = createHandler(save);
  beforeEach(() => void save.mockReset());

  it.each([
    ['a GET', { method: 'GET' }, 405],
    ['more than 8 KB', { size: 8193 }, 413],
    ['a record it does not know', { body: { ...start, ip: '1.2.3.4' } }, 400],
  ])('refuses %s', async (_, request, status) => {
    expect(await send(handler, request)).toBe(status);
    expect(save).not.toHaveBeenCalled();
  });

  it.each([['US', 'US'], [undefined, null], ['USA; drop', null]])('reads the country %s as %s', async (header, country) => {
    expect(await send(handler, { size: 8192, headers: { 'x-country-code': header } })).toBe(204);
    expect(save).toHaveBeenCalledExactlyOnceWith(start, country);
  });

  it('answers 500 when saving fails, and logs the error only', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('offline');
    save.mockRejectedValue(error);
    expect(await send(handler)).toBe(500);
    expect(log.mock.calls).toEqual([['Could not save a boarding', error]]);
    log.mockRestore();
  });
});

it('leaves a trace of a refused record, without its contents', async () => {
  const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
  await send(createHandler(vi.fn()), { body: { ...start, ip: '1.2.3.4' } });
  expect(log.mock.calls).toEqual([['Refused a boarding that functions/record.js does not know']]);
  log.mockRestore();
});

describe('saving', () => {
  /** The few parts of Firestore that saving uses. */
  function fakeDb() {
    const docs = new Map();
    const doc = (path) => ({
      path,
      async create(data) {
        if (docs.has(path)) throw Object.assign(new Error('exists'), { code: 6 });
        docs.set(path, data);
      },
    });
    const transaction = {
      get: async ({ path }) => ({ get: (field) => docs.get(path)?.[field] }),
      set: ({ path }, data) => void docs.set(path, data),
    };
    return { docs, doc, runTransaction: (work) => work(transaction) };
  }
  let db;
  const saved = () => [...db.docs.values()];
  beforeEach(() => void (db = fakeDb()));

  it('saves a start once', async () => {
    await saveBoarding(db, start, 'US', 1);
    await saveBoarding(db, start, 'CA', 2);
    expect([...db.docs]).toEqual([[`boardings/${start.id}`, { ...start, country: 'US', startedAt: 1 }]]);
  });

  it('completes a start with its end', async () => {
    await saveBoarding(db, start, 'US', 1);
    await saveBoarding(db, { ...start, dialsChanged: true, result }, 'US', 2);
    expect(saved()).toEqual([{ ...start, dialsChanged: true, result, country: 'US', startedAt: 1, finishedAt: 2 }]);
  });

  it('keeps an end that arrives first', async () => {
    await saveBoarding(db, { ...start, result }, 'US', 1);
    await saveBoarding(db, start, 'US', 2);
    expect(saved()).toEqual([{ ...start, result, country: 'US', startedAt: null, finishedAt: 1 }]);
  });

  it('never changes a finished boarding', async () => {
    await saveBoarding(db, { ...start, result }, 'US', 1);
    await saveBoarding(db, { ...start, result: { ...result, stars: 3 } }, 'US', 2);
    expect(saved()[0].result.stars).toBe(1);
  });

  it('reports a failure other than a repeated start', async () => {
    const broken = { doc: () => ({ create: () => Promise.reject(Object.assign(new Error('denied'), { code: 7 })) }) };
    await expect(saveBoarding(broken, start, 'US', 1)).rejects.toThrow('denied');
  });
});
