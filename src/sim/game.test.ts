// The real flight, from rulebook to recap, with nothing faked.
import { describe, expect, it, test } from 'vitest';
import { createSim, runToEnd, stepSim } from './engine.ts';
import { regionalFlight, stressFlight } from './flights.ts';
import { buildRecap } from './recap.ts';
import { emptyRulebook } from './rules.ts';
import type { BagRules, Phase, Recap, RuleCard, Rulebook, Selector, Sim } from './types.ts';
import { thoughtOf } from './voice.ts';

const rows = (from: number, to: number): Selector => ({ kind: 'rows', from, to });
const inGroups = (who: Selector[], bags: Partial<BagRules> = {}): Rulebook => ({
  cards: who.map((s, i): RuleCard => ({ id: `${i}`, who: [s], action: { kind: 'group', group: i + 1 } })),
  bags: { ...emptyRulebook().bags, ...bags },
});

const BOOKS: Record<string, Rulebook> = {
  'no rules': emptyRulebook(),
  'early arrivals by the window first, sizer': {
    cards: [[{ kind: 'seatKind', seatKind: 'window' }, { kind: 'early' }], [{ kind: 'early' }]].map(
      (who, i) => ({ id: `${i}`, who: who as Selector[], action: { kind: 'group', group: i + 1 } })),
    bags: { ...emptyRulebook().bags, sizer: true },
  },
  'windows first, sizer': inGroups([{ kind: 'seatKind', seatKind: 'window' }], { sizer: true }),
  'back to front': inGroups([rows(9, 13), rows(6, 8), rows(1, 5)]),
  'front to back, strict bags': inGroups([rows(1, 5), rows(6, 8), rows(9, 13)], { ownRowOnly: true, carryOnLimit: 30 }),
};

const PHASES: Record<Phase, true> = {
  away: true, entering: true, waiting: true, hovering: true, lining: true, inLine: true, atDesk: true, walking: true, stowing: true,
  folding: true, findingBin: true, bagToDoor: true, handingBag: true, toRestroom: true, inRestroom: true, shuffling: true, sitting: true, seated: true,
};

const thoughtIn = new Map<Phase, string[]>();
const recaps: Record<string, Recap> = {};

/** Runs to the end, asking what people think twice a second. */
function watch(sim: Sim): Sim {
  for (let tick = 0; sim.finishedAt === null; tick++) {
    if (tick % 10 === 0) {
      for (const p of sim.flight.crowd) {
        const { phase } = sim.passengers[p.id];
        thoughtIn.set(phase, [...(thoughtIn.get(phase) ?? []), thoughtOf(sim, p)].slice(-500));
      }
    }
    stepSim(sim);
  }
  return sim;
}

const expectSane = (text: string) => {
  expect(text).toMatch(/^\S.*\S$/);
  expect(text).not.toMatch(/undefined|null|NaN|Infinity|\[object|\d\.\d/);
};

describe.each(Object.entries(BOOKS))('%s', (name, book) => {
  const sim = watch(createSim(regionalFlight(), book));
  const recap = (recaps[name] = buildRecap(sim));

  it('seats everyone', () => {
    expect(sim.seatedCount).toBe(50);
    expect(sim.passengers.filter((p) => p.phase !== 'seated')).toEqual([]);
    expect(recap).toMatchObject({ allSeated: true, seatedCount: 50, total: 50 });
  });

  it('runs identically every time', () => {
    expect(runToEnd(createSim(regionalFlight(), structuredClone(book)))).toEqual(sim);
  });

  it('has a recap that reads well and adds up', () => {
    for (const text of [recap.headline, recap.hint, recap.angriest.text, ...recap.jams.map((j) => j.text)]) expectSane(text);
    expect(recap.jams).toHaveLength(3);
    expect(recap.spareSeconds).toBeCloseTo(sim.flight.departsAt - sim.finishedAt!);
    expect(recap.angriest.mood).toBe(Math.min(...sim.passengers.map((p) => p.mood)));
  });
});

test('people have a thought in every phase', () => {
  expect([...thoughtIn.keys()].sort()).toEqual(Object.keys(PHASES).sort());
  for (const thoughts of thoughtIn.values()) for (const text of new Set(thoughts)) expectSane(text);
});

test('the rules decide how it goes', () => {
  expect(recaps['no rules'].stars).toBe(1);
  expect(recaps['windows first, sizer'].stars).toBe(2);
  expect(recaps['early arrivals by the window first, sizer'].stars).toBe(3);
  expect(recaps['back to front'].passed).toBe(false);
  expect(recaps['front to back, strict bags'].spareSeconds).toBeLessThan(recaps['no rules'].spareSeconds);
});

test('the ranking is not luck: it holds on average across other crowds', () => {
  const seeds = [1, 2, 3, 4, 5, 6];
  const average = (book: Rulebook) => {
    const all = seeds.map((seed) => buildRecap(runToEnd(createSim(regionalFlight(seed), book))));
    return { spare: all.reduce((sum, r) => sum + r.spareSeconds, 0) / all.length, stars: all.map((r) => r.stars) };
  };
  const none = average(emptyRulebook());
  const frontToBack = average(inGroups([rows(1, 4), rows(5, 8), rows(9, 13)]));
  const windowsFirst = average(inGroups([{ kind: 'seatKind', seatKind: 'window' }]));
  expect(frontToBack.spare).toBeLessThan(none.spare - 10);
  expect(windowsFirst.spare).toBeGreaterThan(frontToBack.spare + 20);
  expect(Math.max(...none.stars)).toBeLessThan(3);
  expect(Math.max(...frontToBack.stars)).toBe(0);
});

test('the 402-seat flight can finish before it departs', () => {
  expect(buildRecap(runToEnd(createSim(stressFlight(), emptyRulebook())))).toMatchObject({ onTime: true, seatedCount: 402 });
});
