import { expect, it } from 'vitest';
import { hasShown } from './traits.ts';
import type { HiddenTrait, Passenger, PassengerState, Sim, SimEvent } from './types.ts';

const p = { id: 0, seat: { row: 9, letter: 'C' } } as Passenger;
const shown = (trait: HiddenTrait, state: Partial<PassengerState> = {}, ...events: Partial<SimEvent>[]) =>
  hasShown(trait, p, { passengers: [{ phase: 'waiting', bagBin: null, ...state }], events } as unknown as Sim);

it('keeps habits hidden until they happen, and then for good', () => {
  for (const trait of ['folder', 'hoverer', 'binHog', 'restroomRunner', 'sneakyBag'] as const) expect(shown(trait)).toBe(false);
  expect(shown('sprinter', { phase: 'away' })).toBe(false);

  expect(shown('folder', { phase: 'seated' }, { type: 'folding', passengerId: 0 })).toBe(true);
  expect(shown('folder', {}, { type: 'folding', passengerId: 1 })).toBe(false);
  expect(shown('binHog', { bagBin: { row: 8, lastRow: 9, side: 'left' } })).toBe(false);
  expect(shown('binHog', { bagBin: { row: 1, lastRow: 2, side: 'left' } })).toBe(true);
});

it('does not reveal a sneaky bag that was never measured', () => {
  expect(shown('sneakyBag', {}, { type: 'bagChecked', passengerId: 0, detail: 'limit' })).toBe(false);
  expect(shown('sneakyBag', {}, { type: 'bagChecked', passengerId: 0, detail: 'oversized' })).toBe(true);
  expect(shown('sneakyBag', {}, { type: 'bagRejected', passengerId: 0 })).toBe(true);
});
