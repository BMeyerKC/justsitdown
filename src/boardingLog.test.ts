import { afterEach, expect, it, vi } from 'vitest';
import { createBoardingLog, fetchScores } from './boardingLog.ts';
import { createSim, runToEnd } from './sim/engine.ts';
import { firstFlight } from './sim/flights.ts';
import { buildRecap } from './sim/recap.ts';
import type { Rulebook } from './sim/types.ts';

const flight = firstFlight();
const rulebook: Rulebook = {
  cards: [{ id: 'card-1', who: [{ kind: 'early' }], action: { kind: 'group', group: 1 } }],
  bags: { sizer: false, carryOnLimit: null, ownRowOnly: false },
};
const sim = createSim(flight, rulebook);
runToEnd(sim);
const recap = buildRecap(sim);

function setup() {
  const sent: Record<string, unknown>[] = [];
  return { sent, log: createBoardingLog('0.3.0', (body) => void sent.push(JSON.parse(body))) };
}
afterEach(() => void vi.unstubAllGlobals());

it('sends the rules at the start, and the same boarding with its outcome at the end', () => {
  const { sent, log } = setup();
  log.started(flight, rulebook, false);
  log.finished(recap, false);
  const { id, visitId, ...rest } = sent[0];
  expect(rest).toEqual({
    version: '0.3.0', flight: 'first', seed: flight.seed,
    cards: [{ who: [{ kind: 'early' }], action: { kind: 'group', group: 1 } }],
    bags: rulebook.bags, dialsChanged: false, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  const { headline: _, hint: __, onTime: ___, allSeated: ____, moodFloor: _____, starSpareSeconds: ______, starMood: _______, ...result } = recap;
  expect(sent[1]).toEqual({ ...sent[0], id, visitId, result });
});

it('gives a restarted boarding a new id in the same visit', () => {
  const { sent, log } = setup();
  log.started(flight, rulebook, false);
  log.started(flight, rulebook, false);
  expect(sent[0].id).not.toBe(sent[1].id);
  expect(sent[0].visitId).toBe(sent[1].visitId);
});

it('remembers a dial that was changed at the start or by the end', () => {
  const { sent, log } = setup();
  log.started(flight, rulebook, true);
  log.finished(recap, false);
  log.started(flight, rulebook, false);
  log.finished(recap, true);
  expect(sent.map((r) => r.dialsChanged)).toEqual([true, true, false, true]);
});

it('still sends a boarding when the browser does not know its time zone', () => {
  vi.stubGlobal('Intl', { DateTimeFormat: () => ({ resolvedOptions: () => ({}) }) });
  const { sent, log } = setup();
  log.started(flight, rulebook, false);
  expect(sent[0].timeZone).toBe('');
});

it('never disturbs play', () => {
  const failing = createBoardingLog('0.3.0', () => {
    throw new Error('blocked');
  });
  failing.started(flight, rulebook, false);
  failing.finished(recap, false);
  vi.stubGlobal('crypto', {}); // as on a plain http address
  const { sent, log } = setup();
  log.started(flight, rulebook, false);
  log.finished(recap, false);
  expect(sent).toEqual([]);
});

it('asks for the scores of one flight and crowd', async () => {
  const scores = { time: { 5: 1 }, mood: {}, cards: {} };
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => scores });
  vi.stubGlobal('fetch', fetch);
  expect(await fetchScores(flight)).toEqual(scores);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(`/api/boardings?flight=first&seed=${flight.seed}`);
});

it.each([
  ['the server refuses', async () => ({ ok: false })],
  ['the answer is a web page', async () => ({ ok: true, json: () => Promise.reject(new SyntaxError()) })],
  ['there is no connection', () => Promise.reject(new TypeError())],
])('has no scores when %s', async (_, fetch) => {
  vi.stubGlobal('fetch', fetch);
  expect(await fetchScores(flight)).toBeNull();
});
