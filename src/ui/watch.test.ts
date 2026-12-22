import { describe, expect, it } from 'vitest';
import type { Flight, Passenger, PassengerState, Recap, Sim } from '../sim/types.ts';
import { clockState, tickerLine } from './hud.ts';
import { bagStatus, moodReasons } from './inspector.ts';
import { results } from './recapPanel.ts';

const passenger = (over: Partial<Passenger> = {}) =>
  ({ id: 0, name: 'Dana', seat: { row: 9, letter: 'C' }, traits: [], carryOn: { size: 3, looksBig: false, color: 0 }, personalItem: true, ...over }) as unknown as Passenger;
const state = (over: Partial<PassengerState> = {}) =>
  ({ id: 0, phase: 'waiting', bag: 'withOwner', bagBin: null, moodLog: [], ...over }) as unknown as PassengerState;
const simWith = (p: Passenger) => ({ flight: { crowd: [p] } }) as unknown as Sim;

it('turns the clock over at five airline minutes and at departure', () => {
  const flight = { departsAt: 180 } as Flight;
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

it('never calls a late flight zero minutes late', () => {
  const r = { spareSeconds: -0.05, onTime: false, averageMood: 54.9, moodFloor: 55, seatedCount: 50, total: 50, allSeated: true } as Recap;
  expect(results(r)).toEqual([
    { value: '0.1 min', label: 'late', ok: false },
    { value: '54', label: 'average mood, needs 55', ok: false },
    { value: '50 / 50', label: 'seated', ok: true },
  ]);
});
