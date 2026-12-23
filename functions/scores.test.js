import { expect, it, vi } from 'vitest';
import { createScores, readBoardings, tally } from './scores.js';

const boarding = (visitId, spareSeconds, averageMood, cards = 1, passed = true) =>
  ({ visitId, cards: Array(cards).fill({}), result: { passed, spareSeconds, averageMood } });

it('counts each visit once per score, with its best result', () => {
  expect(tally([boarding('a', 5.9, 70, 2), boarding('a', 3, 80.5, 1), boarding('b', 5, 70, 2)]))
    .toEqual({ time: { 5: 2 }, mood: { 70: 1, 80: 1 }, cards: { 1: 1, 2: 1 } });
});

it('counts cards only for a pass, and late boardings as late', () => {
  expect(tally([boarding('a', -0.05, 60, 0, false)])).toEqual({ time: { '-1': 1 }, mood: { 60: 1 }, cards: {} });
});

it('skips boardings that never finished and results the game cannot have', () => {
  expect(tally([{ visitId: 'a', cards: [] }, boarding('b', 1e300, 70), boarding('c', 5, 101), boarding('d', 5, -1)]))
    .toEqual({ time: {}, mood: {}, cards: {} });
});

it('asks for one crowd on one flight, without changed dials or anything personal', async () => {
  const calls = [];
  const query = new Proxy({}, {
    get: (_, name) => (...args) => {
      calls.push([name, ...args]);
      return name === 'get' ? Promise.resolve({ docs: [{ data: () => 'saved' }] }) : query;
    },
  });
  expect(await readBoardings(query, 'first', 267)).toEqual(['saved']);
  expect(calls).toEqual([
    ['collection', 'boardings'],
    ['where', 'flight', '==', 'first'], ['where', 'seed', '==', 267], ['where', 'dialsChanged', '==', false],
    ['select', 'visitId', 'cards', 'result.passed', 'result.spareSeconds', 'result.averageMood'],
    ['limit', 5000], ['get'],
  ]);
});

it('keeps an answer for an hour, but not a failure', async () => {
  let time = 0;
  const read = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue([]);
  const scores = createScores(read, () => time);
  await expect(scores('first', 1)).rejects.toThrow('offline');
  await scores('first', 1);
  time = 3_599_999;
  await scores('first', 1);
  expect(read).toHaveBeenCalledTimes(2);
  await scores('first', 2);
  expect(read).toHaveBeenCalledTimes(3);
  time = 3_600_000;
  await scores('first', 1);
  expect(read).toHaveBeenCalledTimes(4);
});
