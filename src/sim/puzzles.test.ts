// Every puzzle can be lost, passed and won, with room to spare so that a small change elsewhere does not flip a result.
import { describe, expect, it } from 'vitest';
import { boardingMinutes } from './clock.ts';
import { createSim, runToEnd, stepSim } from './engine.ts';
import { puzzles } from './flights.ts';
import { buildRecap } from './recap.ts';
import { emptyRulebook, matches } from './rules.ts';
import { seatOf } from './world.ts';
import type { BagRules, CardAction, Rulebook, Selector } from './types.ts';

const CLEAR = { seconds: 1.5, mood: 0.6 };
const group = (n: number): CardAction => ({ kind: 'group', group: n });
const early: Selector = { kind: 'early' };
const window: Selector = { kind: 'seatKind', seatKind: 'window' };
const middle: Selector = { kind: 'seatKind', seatKind: 'middle' };
const aisle: Selector = { kind: 'seatKind', seatKind: 'aisle' };
const rows = (from: number, to: number): Selector => ({ kind: 'rows', from, to });
const trait = (name: 'withKids' | 'needsTime' | 'frequentFlyer'): Selector => ({ kind: 'trait', trait: name });
const book = (cards: [Selector[], CardAction][], bags: Partial<BagRules> = {}): Rulebook => ({
  cards: cards.map(([who, action], i) => ({ id: `${i}`, who, action })),
  bags: { ...emptyRulebook().bags, ...bags },
});

/** One rulebook that passes without every star, and one that wins them all. */
const ANSWERS: Record<string, { passes: Rulebook; wins: Rulebook }> = {
  first: { passes: book([[[rows(5, 7)], group(1)]]), wins: book([[[window, early], group(1)], [[early], group(2)]]) },
  family: { passes: book([], { carryOnLimit: 13 }), wins: book([[[trait('withKids'), early], group(1)], [[early], group(2)]], { carryOnLimit: 13 }) },
  regional: { passes: book([[[window], group(1)]]), wins: book([[[window, early], group(1)], [[early], group(2)]], { sizer: true }) },
  monday: { passes: book([[[early], group(1)]]), wins: book([[[early], group(1)]], { carryOnLimit: 30 }) },
  holiday: {
    passes: book([[[early], group(1)]], { sizer: true }),
    wins: book([[[early, rows(8, 13)], group(1)], [[early], group(2)]], { sizer: true, carryOnLimit: 40 }),
  },
  shuttle: {
    passes: book([[[early], group(1)]]),
    wins: book([[[window, early], group(1)], [[early], group(2)]], { sizer: true }),
  },
  coast: {
    passes: book([[[window], group(1)], [[middle], group(2)]]),
    wins: book([[[window, early], group(1)], [[early], group(2)]], { sizer: true }),
  },
  island: {
    passes: book([[[middle], group(1)]]),
    wins: book([[[early, window], group(1)], [[early, middle], group(2)]]),
  },
  atlantic: {
    passes: book([[[early], group(1)]]),
    wins: book([[[early], group(1)], [[aisle], group(2)]]),
  },
  pacific: {
    passes: book([[[early], group(1)]]),
    wins: book([[[early], group(1)], [[rows(18, 36)], group(2)]], { ownRowOnly: true }),
  },
};

describe.each(puzzles.map((build) => [build().name, build()] as const))('%s', (_, flight) => {
  const board = (rulebook: Rulebook) => buildRecap(runToEnd(createSim(flight, rulebook)));
  const { passes, wins } = ANSWERS[flight.id];

  it('offers every rule its answers need', () => {
    for (const { cards, bags } of [passes, wins]) {
      expect(cards.length).toBeLessThanOrEqual(flight.maxCards);
      cards.forEach((card, i) => expect(card.action).toEqual(group(i + 1)));
      for (const [rule, on] of Object.entries(bags)) if (on) expect(flight.bagRules).toContain(rule);
    }
  });

  it('just misses with no rules', () => {
    const { spareSeconds, stars, averageMood } = board(emptyRulebook());
    expect(stars).toBe(0);
    if (flight.id === 'shuttle' || flight.id === 'atlantic') {
      // The restroom cutoff gets these flights out on time, but the crowd is still unhappy.
      expect(spareSeconds).toBeGreaterThan(CLEAR.seconds);
      expect(averageMood).toBeLessThan(flight.moodFloor);
      expect(averageMood).toBeGreaterThan(flight.moodFloor - 2);
      return;
    }
    expect(spareSeconds).toBeLessThan(-CLEAR.seconds);
    expect(spareSeconds).toBeGreaterThan(-12); // under one airline minute
  });

  it('can be passed without every star', () => {
    const r = board(passes);
    expect([1, 2]).toContain(r.stars);
    // The old one-card solution should still pass both widebodies.
    if (flight.world.aisles.length === 2) expect(r.stars).toBe(2);
    expect(r.spareSeconds).toBeGreaterThan(CLEAR.seconds);
    expect(r.averageMood).toBeGreaterThan(flight.moodFloor + CLEAR.mood);
  });

  it('can be won with every star', () => {
    const r = board(wins);
    expect(r.stars).toBe(3);
    expect(r.spareSeconds).toBeGreaterThan(flight.starSpareSeconds + CLEAR.seconds);
    expect(r.averageMood).toBeGreaterThan(flight.starMood + CLEAR.mood);
  });
});

const starsFor = (id: string, rulebook: Rulebook) => buildRecap(runToEnd(createSim(puzzles.find((b) => b().id === id)!(), rulebook))).stars;

it('sets a boarding window for each cabin size', () => {
  expect(puzzles.map((build) => {
    const flight = build();
    return [flight.crowd.length, flight.world.aisles.length, boardingMinutes(flight)];
  })).toEqual([
    [19, 1, 5], [19, 1, 6], [50, 1, 12], [50, 1, 10], [50, 1, 11],
    [80, 1, 13], [120, 1, 21], [174, 1, 27], [240, 2, 25], [330, 2, 33],
  ]);
});

it('boards both halves of the 777 at once and stores bags in the correct aisle', () => {
  const flight = puzzles.at(-1)!();
  const sim = createSim(flight, ANSWERS.pacific.wins);
  const seats = flight.crowd.map((p) => seatOf(flight.world, p));
  const { world } = flight;
  const first = world.seats.filter((s) => s.row <= world.firstClassRows);
  const economy = world.seats.filter((s) => s.row > world.firstClassRows);
  const door = world.route[2].x;
  expect(first).toHaveLength(20);
  expect(first.filter((s) => s.row === 1).map((s) => s.letter)).toEqual(['A', 'D', 'G', 'K']);
  expect(first.every((s) => s.x < door && s.aisle.direction === -1)).toBe(true);
  expect(economy).toHaveLength(310);
  expect(economy.every((s) => s.x > door && s.aisle.direction === 1)).toBe(true);
  const row = economy.filter((s) => s.row === 6);
  expect(row.map((s) => s.kind)).toEqual([
    'window', 'middle', 'aisle', 'aisle', 'middle', 'middle', 'aisle', 'aisle', 'middle', 'window',
  ]);
  const left = flight.crowd.filter((p) => matches({ kind: 'side', side: 'left' }, p, flight));
  expect(left).toHaveLength(165);
  expect(left.every((p) => seats[p.id].aisle.lane === 0)).toBe(true);
  const traveled = new Set<number>();
  let parallel = false;
  while (sim.finishedAt === null) {
    stepSim(sim);
    if (traveled.size < world.paths.length) {
      for (const p of sim.passengers) {
        const { aisle } = seats[p.id];
        if (p.phase === 'walking' && (p.x - door) * aisle.direction > 1 && Math.abs(p.y - aisle.aisleY) < 0.4) {
          traveled.add(aisle.index);
        }
      }
    }
    if (!parallel) parallel = flight.world.aisles.every((aisle) => sim.passengers.some((p) =>
      seats[p.id].aisle === aisle && p.phase === 'stowing' && Math.abs(p.y - aisle.aisleY) < 0.4));
  }
  expect(traveled.size).toBe(4);
  expect(parallel).toBe(true);
  expect(sim.passengers.every((p) => p.phase === 'seated' && Math.hypot(p.x - seats[p.id].x, p.y - seats[p.id].y) < 0.01)).toBe(true);
  const used = flight.world.bins.map(() => 0);
  for (const { id, bagBin } of sim.passengers) {
    if (!bagBin) continue;
    const bin = flight.world.bins.findIndex((b) => b.aisle === seats[id].aisle.index && b.row === bagBin.row && b.side === bagBin.side);
    used[bin] += flight.crowd[id].carryOn!.size;
  }
  expect(sim.binUsed).toEqual(used);
});

it('does not let measuring bags alone win the holiday flight', () => {
  expect(starsFor('holiday', book([], { sizer: true }))).toBe(0);
});

it('punishes calling every frequent flyer first on a Monday', () => {
  expect(starsFor('monday', book([[[trait('frequentFlyer')], { kind: 'first' }]]))).toBe(0);
});
