// The real flight, from rulebook to recap, with nothing faked.
import { describe, expect, it, test } from 'vitest';
import { createSim, runToEnd, stepSim } from './engine.ts';
import { regionalFlight, stressFlight } from './flights.ts';
import { buildRecap } from './recap.ts';
import { emptyRulebook } from './rules.ts';
import type { BagRules, Phase, Recap, RuleCard, Rulebook, Selector, Sim, VisibleTrait } from './types.ts';
import { thoughtOf } from './voice.ts';

const rows = (from: number, to: number): Selector => ({ kind: 'rows', from, to });
const inGroups = (who: Selector[], bags: Partial<BagRules> = {}): Rulebook => ({
  cards: who.map((s, i): RuleCard => ({ id: `${i}`, who: [s], action: { kind: 'group', group: i + 1 } })),
  bags: { ...emptyRulebook().bags, ...bags },
});

const first = (trait: VisibleTrait): RuleCard => ({ id: trait, who: [{ kind: 'trait', trait }], action: { kind: 'first' } });
const early: RuleCard = { id: 'early', who: [{ kind: 'early' }], action: { kind: 'group', group: 1 } };

const BOOKS: Record<string, Rulebook> = {
  'no rules': emptyRulebook(),
  'early arrivals by the window first, sizer': {
    cards: [[{ kind: 'seatKind', seatKind: 'window' }, { kind: 'early' }], [{ kind: 'early' }]].map(
      (who, i) => ({ id: `${i}`, who: who as Selector[], action: { kind: 'group', group: i + 1 } })),
    bags: { ...emptyRulebook().bags, sizer: true },
  },
  'windows first, sizer': inGroups([{ kind: 'seatKind', seatKind: 'window' }], { sizer: true }),
  'windows first': inGroups([{ kind: 'seatKind', seatKind: 'window' }]),
  'windows first, limit 25': inGroups([{ kind: 'seatKind', seatKind: 'window' }], { carryOnLimit: 25 }), // quick and unpopular
  'early arrivals first, sizer, limit 30': { cards: [early], bags: { sizer: true, carryOnLimit: 30, ownRowOnly: false } },
  'sizer only': { cards: [], bags: { ...emptyRulebook().bags, sizer: true } },
  'families and extra time first': { cards: [first('withKids'), first('needsTime')], bags: emptyRulebook().bags },
  'back to front': inGroups([rows(9, 13), rows(6, 8), rows(1, 5)]),
  'front to back': inGroups([rows(1, 4), rows(5, 8), rows(9, 13)]),
  'front to back, strict bags': inGroups([rows(1, 5), rows(6, 8), rows(9, 13)], { ownRowOnly: true, carryOnLimit: 30 }),
};

const PHASES: Record<Phase, true> = {
  away: true, entering: true, waiting: true, roaming: true, hovering: true, lining: true, inLine: true, atDesk: true, walking: true, stowing: true,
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

/** Clear of every threshold by this much, so that a small change elsewhere does not flip a result. */
const CLEAR = { seconds: 0.3 * 6, mood: 0.7 };

test('the rules decide how it goes, and no example is on a knife-edge', () => {
  const { moodFloor, starMood, starSpareSeconds } = regionalFlight();
  const noRules = recaps['no rules'];
  expect(noRules.spareSeconds).toBeLessThan(-CLEAR.seconds);
  expect(noRules.spareSeconds).toBeGreaterThan(-6); // less than one airline minute late

  const backToFront = recaps['back to front'];
  expect(backToFront.spareSeconds).toBeLessThan(noRules.spareSeconds - CLEAR.seconds); // sounds sensible, slower than no plan at all

  const windowsFirst = recaps['windows first'];
  expect(windowsFirst.spareSeconds).toBeGreaterThan(starSpareSeconds + CLEAR.seconds);
  expect(windowsFirst.averageMood).toBeGreaterThan(moodFloor + CLEAR.mood);
  expect(windowsFirst.averageMood).toBeLessThan(starMood - CLEAR.mood);

  // Kind, but no quicker than having no rules.
  const families = recaps['families and extra time first'];
  expect(families.averageMood).toBeGreaterThan(noRules.averageMood + CLEAR.mood);
  expect(families.spareSeconds).toBeLessThan(-CLEAR.seconds);

  // Measuring bags passes, but one kind of rule alone is not enough for every star.
  const sizer = recaps['sizer only'];
  expect(sizer.spareSeconds).toBeGreaterThan(starSpareSeconds + CLEAR.seconds);
  expect(sizer.averageMood).toBeGreaterThan(moodFloor + CLEAR.mood);
  expect(sizer.averageMood).toBeLessThan(starMood - CLEAR.mood);

  for (const name of ['early arrivals first, sizer, limit 30', 'early arrivals by the window first, sizer']) {
    expect(recaps[name].spareSeconds).toBeGreaterThan(starSpareSeconds + CLEAR.seconds);
    expect(recaps[name].averageMood).toBeGreaterThan(starMood + CLEAR.mood);
  }

  const others = Object.entries(recaps).filter(([name]) => !name.startsWith('front to back')).map(([, r]) => r);
  expect(recaps['front to back'].spareSeconds).toBeLessThan(Math.min(...others.map((r) => r.spareSeconds)) - 6);
  expect(recaps['front to back'].averageMood).toBeLessThan(Math.min(...others.map((r) => r.averageMood)) - 2);
  const fastest = others.reduce((a, b) => (b.spareSeconds > a.spareSeconds ? b : a));
  expect(fastest.averageMood).toBeLessThan(Math.max(...others.map((r) => r.averageMood)) - 5);
});

test('the ranking is not luck: it holds on average across other crowds', () => {
  const average = (name: string) => {
    const all = [1, 2, 3, 4, 5, 6].map((seed) => buildRecap(runToEnd(createSim(regionalFlight(seed), BOOKS[name]))));
    const mean = (of: (r: Recap) => number) => all.reduce((sum, r) => sum + of(r), 0) / all.length;
    return { spare: mean((r) => r.spareSeconds), mood: mean((r) => r.averageMood) };
  };
  const none = average('no rules');
  const frontToBack = average('front to back');
  expect(frontToBack.spare).toBeLessThan(none.spare - 10);
  expect(frontToBack.mood).toBeLessThan(none.mood - 4);
  expect(average('windows first').spare).toBeGreaterThan(frontToBack.spare + 15);
  expect(average('early arrivals by the window first, sizer').mood).toBeGreaterThan(average('sizer only').mood + 2);
  expect(average('sizer only').mood).toBeGreaterThan(none.mood + 5);
});

test('the 402-seat flight can finish before it departs', () => {
  expect(buildRecap(runToEnd(createSim(stressFlight(), emptyRulebook())))).toMatchObject({ onTime: true, seatedCount: 402 });
});
