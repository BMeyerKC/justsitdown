import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { merge as mergeInGame } from '../src/ui/progress.ts';
import { createProgressHandler, merge, parseProgress, syncProgress } from './progress.js';

const NOW = 1_000_000;
const bags = { sizer: false, carryOnLimit: null, ownRowOnly: false };
const rules = (at = 5, extra = {}) => ({ cards: [{ who: [{ kind: 'early' }], action: { kind: 'group', group: 1 } }], bags, at, ...extra });
const result = { stars: 2, spareSeconds: 7.7, averageMood: 81 };
const save = (at = 5, how = null) => rules(at, { result: how });
const progress = () => ({ stars: { first: 2 }, rulebooks: { first: rules() }, saves: { 'first-1': save(5, result), 'first-2': save() } });
const none = { stars: {}, rulebooks: {}, saves: {} };

describe('parseProgress', () => {
  it('accepts what the game sends', () => expect(parseProgress(progress(), NOW)).toEqual(progress()));

  it('accepts what a copy of the game without saves sends', () => {
    const { stars, rulebooks } = progress();
    expect(parseProgress({ stars, rulebooks }, NOW)).toEqual({ stars, rulebooks, saves: {} });
  });

  it.each([
    ['no result', 'first-3', rules()],
    ['half a result', 'first-3', save(5, { stars: 2 })],
    ['too many stars', 'first-3', save(5, { ...result, stars: 4 })],
    ['a bad number', 'first-4', save()],
    ['no number', 'first', save()],
  ])('drops a save with %s and keeps the rest', (_, id, damaged) => {
    expect(parseProgress({ ...progress(), saves: { ...progress().saves, [id]: damaged } }, NOW)).toEqual(progress());
  });

  it.each([undefined, null, 'text', [], {}, { stars: {} }, { ...none, saves: null }, { stars: [], rulebooks: {} }, { stars: {}, rulebooks: null }, { ...progress(), email: 'x' }])(
    'refuses %j', (body) => expect(parseProgress(body, NOW)).toBeNull(),
  );

  it.each([0, 4, 1.5, '3', null])('drops %j stars and keeps the rest', (n) => {
    expect(parseProgress({ ...progress(), stars: { first: 2, orlando: n } }, NOW)).toEqual(progress());
  });

  it.each([
    ['a bad flight id', 'a/b', rules()],
    ['a field it does not know', 'orlando', rules(5, { name: 'x' })],
    ['a card it does not know', 'orlando', rules(5, { cards: [{ who: [{ kind: 'shoeSize' }], action: { kind: 'last' } }] })],
    ['a time that is not a number', 'orlando', rules('today')],
    ['nothing in it', 'orlando', null],
  ])('drops a rulebook with %s and keeps the rest', (_, id, damaged) => {
    expect(parseProgress({ ...progress(), rulebooks: { first: rules(), [id]: damaged } }, NOW)).toEqual(progress());
  });

  it('keeps at most 50 flights', () => {
    const many = (value) => Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`f${i}`, value]));
    const saves = Object.fromEntries(Array.from({ length: 180 }, (_, i) => [`f${Math.floor(i / 3)}-${(i % 3) + 1}`, save()]));
    const parsed = parseProgress({ stars: many(1), rulebooks: many(rules()), saves }, NOW);
    expect(Object.values(parsed).map((entries) => Object.keys(entries).length)).toEqual([50, 50, 150]);
  });

  it('does not let a wrong clock win for good', () => {
    const parsed = parseProgress({ stars: {}, rulebooks: { first: rules(NOW * 9) }, saves: { 'first-1': save(NOW * 9) } }, NOW);
    expect([parsed.rulebooks.first.at, parsed.saves['first-1'].at]).toEqual([NOW, NOW]);
  });
});

it('merges the most stars and the latest rulebook of each flight, like the game does', () => {
  const a = { stars: { x: 3, y: 1 }, rulebooks: { x: rules(1), y: rules(9), tie: rules(4, { cards: [] }) }, saves: { 'x-1': save(1), 'x-2': save(9), 'x-3': save(4) } };
  const b = { stars: { x: 2, y: 2, z: 1 }, rulebooks: { x: rules(2), y: rules(8), tie: rules(4) }, saves: { 'x-1': save(2), 'x-2': save(8, result), 'x-3': save(4, result) } };
  expect(merge(a, b)).toEqual({
    stars: { x: 3, y: 2, z: 1 }, rulebooks: { x: rules(2), y: rules(9), tie: rules(4, { cards: [] }) },
    saves: { 'x-1': save(2), 'x-2': save(9), 'x-3': save(4, result) },
  });
  expect(merge(a, b)).toEqual(mergeInGame(a, b));
});

describe('syncProgress', () => {
  function fakeDb() {
    const docs = new Map();
    const transaction = {
      get: async (path) => ({ data: () => docs.get(path) }),
      set: (path, data) => void docs.set(path, data),
    };
    return { docs, doc: (path) => path, runTransaction: (work) => work(transaction) };
  }

  it('saves the first progress, then brings two devices together', async () => {
    const db = fakeDb();
    expect(await syncProgress(db, 'u1', progress(), 1)).toEqual(progress());
    const phone = { stars: { first: 1, orlando: 3 }, rulebooks: { first: rules(9) }, saves: { 'first-2': save(9) } };
    const both = { stars: { first: 2, orlando: 3 }, rulebooks: { first: rules(9) }, saves: { 'first-1': save(5, result), 'first-2': save(9) } };
    expect(await syncProgress(db, 'u1', phone, 2)).toEqual(both);
    expect([...db.docs]).toEqual([['progress/u1', { ...both, savedAt: 2 }]]);
  });
});

it('adds saves to an account from before there were any', async () => {
  const before = { stars: { first: 3 }, rulebooks: {}, savedAt: 1 };
  const transaction = { get: async () => ({ data: () => before }), set: () => {} };
  const db = { doc: (path) => path, runTransaction: (work) => work(transaction) };
  expect(await syncProgress(db, 'u1', progress(), 2)).toEqual({ ...progress(), stars: { first: 3 } });
});

describe('the handler', () => {
  const verify = vi.fn();
  const sync = vi.fn();
  const remove = vi.fn();
  const handler = createProgressHandler({ verify, sync, remove });
  beforeEach(() => {
    verify.mockReset().mockResolvedValue('u1');
    sync.mockReset().mockImplementation(async (_, sent) => sent);
    remove.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => void vi.restoreAllMocks());

  async function send({ method = 'POST', body = progress(), size = 500, token = 'Bearer abc' } = {}) {
    const answer = { status: 200 };
    const res = {
      set: () => res, status: (code) => ((answer.status = code), res),
      json: (sent) => ((answer.body = sent), res), end: () => res,
    };
    await handler({ method, body, rawBody: { length: size }, get: (name) => (name === 'authorization' ? token : undefined) }, res);
    return answer;
  }

  it('answers with the merged progress of whoever the token names', async () => {
    expect(await send()).toEqual({ status: 200, body: progress() });
    expect(verify).toHaveBeenCalledExactlyOnceWith('abc');
    expect(sync).toHaveBeenCalledExactlyOnceWith('u1', progress());
  });

  it('deletes the account of whoever the token names', async () => {
    expect((await send({ method: 'DELETE', body: undefined, size: undefined })).status).toBe(204);
    expect(remove).toHaveBeenCalledExactlyOnceWith('u1');
    expect(sync).not.toHaveBeenCalled();
  });

  it.each([
    ['a GET', { method: 'GET' }, 405],
    ['no token', { token: null }, 401],
    ['another kind of token', { token: 'Basic abc' }, 401],
    ['more than 128 KB', { size: 131_073 }, 413],
    ['a body it does not know', { body: { ...none, email: 'x' } }, 400],
  ])('refuses %s', async (_, request, status) => {
    expect((await send(request)).status).toBe(status);
    expect(sync).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it.each(['id-token-expired', 'id-token-revoked', 'argument-error', 'user-not-found', 'user-disabled'])('answers 401 to %s', async (code) => {
    verify.mockRejectedValue(Object.assign(new Error('no'), { code: `auth/${code}` }));
    for (const method of ['POST', 'DELETE']) expect((await send({ method })).status).toBe(401);
    expect(sync).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it.each([['POST', verify], ['POST', sync], ['DELETE', remove]])('answers 500 when a %s fails, and logs the error only', async (method, step) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('offline');
    step.mockRejectedValue(error);
    expect((await send({ method })).status).toBe(500);
    expect(log.mock.calls).toEqual([['Could not reach the saved progress', error]]);
  });
});
