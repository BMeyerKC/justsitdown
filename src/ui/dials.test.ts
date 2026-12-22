import { afterEach, expect, it, vi } from 'vitest';
import { createSim, stepSim } from '../sim/engine.ts';
import { regionalFlight } from '../sim/flights.ts';
import { emptyRulebook } from '../sim/rules.ts';
import { SECONDS } from '../sim/tuning.ts';
import { createDials, createStopwatch } from './dials.ts';

const flight = regionalFlight();
const stopwatch = createStopwatch();
const dials = createDials(flight, stopwatch);
afterEach(() => void dials.reset());

it('turns a dial by its short or full name, and puts it back', () => {
  const { stowSmall } = SECONDS;
  expect(dials.set('stowSmall', 1)).toBe(`SECONDS.stowSmall: ${stowSmall} -> 1 (original ${stowSmall})`);
  expect(SECONDS.stowSmall).toBe(1);
  dials.set('GOALS.moodFloor', 10);
  expect(flight.moodFloor).toBe(10);
  dials.reset();
  expect([SECONDS.stowSmall, flight.moodFloor]).toEqual([stowSmall, regionalFlight().moodFloor]);
});

it('knows whether any dial is turned', () => {
  expect(dials.changed()).toBe(false);
  dials.set('GOALS.moodFloor', 10);
  expect(dials.changed()).toBe(true);
  dials.reset();
  expect(dials.changed()).toBe(false);
});

it('explains a name or value it cannot use, and changes nothing', () => {
  expect(dials.set('stowsmall', 1)).toMatch(/no dial/);
  expect(dials.set('max', 1)).toBe('Which one? CONFUSION.max or RESTROOM_DELAY.max');
  expect(dials.set('scan', Number.NaN)).toMatch(/number/);
  expect(SECONDS.scan).toBeGreaterThan(0);
});

it('has a finite value and a note for every dial', () => {
  const table = vi.spyOn(console, 'table').mockImplementation(() => {});
  dials.show();
  const rows = table.mock.calls[0][0] as { value: number; 'what it does': string }[];
  table.mockRestore();
  expect(rows.length).toBeGreaterThan(40);
  for (const row of rows) expect(Number.isFinite(row.value) && row['what it does'].length > 0).toBe(true);
});

it('times each step, and starts again with a new boarding', () => {
  const run = () => {
    const sim = createSim(flight, emptyRulebook());
    while (sim.finishedAt === null) {
      stepSim(sim);
      stopwatch.watch(sim);
    }
    return stopwatch.table();
  };
  const first = run();
  const average = (start: string) => first.find((r) => r.step.startsWith(start))!['average s'];
  expect(average('Stows a small')).toBeLessThan(average('Stows a large'));
  expect(first.find((r) => r.step === 'Sits down')!.people).toBe(flight.crowd.length);
  expect(run()).toEqual(first);
});
