import { describe, expect, it } from 'vitest';
import type { Flight, JamCause, Passenger, PassengerState, Recap, Sim } from '../sim/types.ts';
import { clockState, jamLine, tickerLine } from './hud.ts';
import { bagStatus, gateLine, moodReasons } from './inspector.ts';
import { results } from './recapPanel.ts';

const passenger = (over: Partial<Passenger> = {}) =>
  ({ id: 0, name: 'Dana', seat: { row: 9, letter: 'C' }, traits: [], carryOn: { size: 3, looksBig: false, color: 0 }, personalItem: true, ...over }) as unknown as Passenger;
const state = (over: Partial<PassengerState> = {}) =>
  ({ id: 0, phase: 'waiting', bag: 'withOwner', bagBin: null, moodLog: [], ...over }) as unknown as PassengerState;
const simWith = (p: Passenger) => ({ flight: { crowd: [p] } }) as unknown as Sim;

it('turns the clock over in the last fifth of the boarding and at departure', () => {
  const flight = { boardingOpensAt: 30, departsAt: 180 } as Flight;
  expect([0, 149, 150, 180, 180.05].map((t) => clockState(flight, t))).toEqual(['normal', 'normal', 'final', 'final', 'late']);
});

describe('ticker', () => {
  it('skips routine events and arrivals that are not a sprint', () => {
    const line = (p: Passenger, type: 'scanned' | 'arrived') => tickerLine(simWith(p), { t: 0, type, passengerId: 0 });
    expect(line(passenger(), 'scanned')).toBeNull();
    expect(line(passenger(), 'arrived')).toBeNull();
    expect(line(passenger({ traits: ['sprinter'] }), 'arrived')).toContain('Dana');
  });
  it('copes with an event that belongs to nobody', () => {
    expect(tickerLine(simWith(passenger()), { t: 0, type: 'departureMissed', passengerId: null })).toBeTruthy();
    expect(tickerLine(simWith(passenger()), { t: 0, type: 'binFull', passengerId: null })).toBeNull();
  });
  it('counts the people a latecomer walked past', () => {
    const line = (detail: string) => tickerLine(simWith(passenger()), { t: 0, type: 'cutIn', passengerId: 0, detail });
    expect(line('8')).toBe('9C Dana walked past 8 people in the line.');
    expect(line('1')).toBe('9C Dana walked past 1 person in the line.');
  });
});

describe('jam line', () => {
  const line = (phase: PassengerState['phase'], waiting: number, cause: JamCause = 'seatShuffle') =>
    jamLine({ ...simWith(passenger()), passengers: [state({ phase }), ...Array.from({ length: waiting }, () => state({ blockedBy: 0 }))] }, { passengerId: 0, cause });
  it('says what is going on and how many are waiting', () => {
    expect(line('shuffling', 3)).toBe('9C Dana is waiting for a seatmate to get up. 3 people are waiting.');
    expect(line('shuffling', 1)).toBe('9C Dana is waiting for a seatmate to get up.');
  });
  it('is silent once nobody is waiting any more', () => {
    expect(line('stowing', 0, 'stowing')).toBeNull();
  });
  it('is silent about folding, which has its own line, and about people who are doing nothing', () => {
    expect(line('folding', 3, 'folding')).toBeNull();
    expect(line('walking', 3, 'slowWalking')).toBeNull();
  });
  it('does not blame what they are doing now for a jam they caused earlier', () => {
    expect(line('sitting', 3, 'folding')).toBeNull();
    expect(line('stowing', 3, 'desk')).toBeNull();
  });
});

it('shows the boarding group and when someone reached the gate', () => {
  const p = passenger();
  const sim = (phase: PassengerState['phase']) =>
    ({ flight: { crowd: [p] }, plan: { groups: [{ label: 'Group 2' }], groupIndexOf: [0] }, passengers: [state({ phase })] }) as unknown as Sim;
  expect(gateLine(sim('away'), p)).toBe('Group 2. Not at the gate yet.');
  expect(gateLine(sim('waiting'), p)).toMatch(/^Group 2\. [A-Z].*[^.]\.$/);
});

it('adds up mood reasons, biggest first, at most three', () => {
  const log = [
    { t: 0, delta: -2, reason: 'squeezed' }, { t: 1, delta: -5, reason: 'blocked' }, { t: 2, delta: -6, reason: 'blocked' },
    { t: 3, delta: 6, reason: 'seated' }, { t: 4, delta: -0.2, reason: 'waiting' }, { t: 5, delta: -4, reason: 'rushed' },
  ] satisfies PassengerState['moodLog'];
  expect(moodReasons(log).map((r) => r.points)).toEqual([-11, 6, -4]);
});

it('does not say that a sneaky bag is too big', () => {
  expect(bagStatus(passenger({ traits: ['sneakyBag'] }), state())).toBe('With them.');
});

describe('recap results', () => {
  const recap = (over: Partial<Recap> = {}) =>
    ({ passed: true, onTime: true, spareSeconds: 45, starSpareSeconds: 30, averageMood: 80, starMood: 75, seatedCount: 50, total: 50, allSeated: true, ...over }) as Recap;
  const stars = (over: Partial<Recap>) => results(recap(over)).flatMap((r) => r.stars);

  it('never calls a late flight 0:00 late', () => {
    expect(results(recap({ passed: false, onTime: false, spareSeconds: -0.05, averageMood: 54.9 }))).toEqual([
      { value: '0:01', label: 'late', ok: false, stars: ['On-time star: not yet', 'Star at 2:00: not yet'] },
      { value: '54', label: 'average mood', ok: false, stars: ['Star at 75: not yet'] },
      { value: '50 / 50', label: 'seated', ok: true, stars: [] },
    ]);
  });
  it('says whether each star was won, whatever happened to the others', () => {
    expect(stars({})).toEqual(['On-time star: won', 'Star at 2:00: won', 'Star at 75: won']);
    expect(stars({ spareSeconds: 5, averageMood: 74.9 })).toEqual(['On-time star: won', 'Star at 2:00: not yet', 'Star at 75: not yet']);
    expect(stars({ averageMood: 10 })).toEqual(['On-time star: won', 'Star at 2:00: won', 'Star at 75: not yet']);
    expect(stars({ onTime: false, spareSeconds: -3 })).toEqual(['On-time star: not yet', 'Star at 2:00: not yet', 'Star at 75: won']);
    expect(stars({ onTime: false, allSeated: false, spareSeconds: -90 })[2]).toBe('Star at 75: needs everyone seated');
  });
  it('does not round a near miss up to the star target', () => {
    expect(results(recap({ spareSeconds: 29.95 }))[0]).toMatchObject({ value: '1:59', stars: ['On-time star: won', 'Star at 2:00: not yet'] });
  });
  it('compares with the previous result', () => {
    const before = results(recap(), recap({ spareSeconds: -7.5, averageMood: 70.4 })).map((r) => r.before);
    expect(before).toEqual(['Last time 0:30 late', 'Last time 70', undefined]);
  });
});
