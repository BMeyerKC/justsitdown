// Every puzzle can be lost, passed and won, with room to spare so that a small change elsewhere does not flip a result.
import { describe, expect, it } from 'vitest';
import { createSim, runToEnd } from './engine.ts';
import { puzzles } from './flights.ts';
import { buildRecap } from './recap.ts';
import { emptyRulebook } from './rules.ts';
import type { BagRules, CardAction, Rulebook, Selector } from './types.ts';

const CLEAR = { seconds: 1.5, mood: 0.6 };
const group = (n: number): CardAction => ({ kind: 'group', group: n });
const early: Selector = { kind: 'early' };
const window: Selector = { kind: 'seatKind', seatKind: 'window' };
const rows = (from: number, to: number): Selector => ({ kind: 'rows', from, to });
const trait = (name: 'withKids' | 'needsTime' | 'frequentFlyer'): Selector => ({ kind: 'trait', trait: name });
const book = (cards: [Selector[], CardAction][], bags: Partial<BagRules> = {}): Rulebook => ({
  cards: cards.map(([who, action], i) => ({ id: `${i}`, who, action })),
  bags: { ...emptyRulebook().bags, ...bags },
});
const kindFirst: [Selector[], CardAction][] = [[[trait('withKids')], { kind: 'first' }], [[trait('needsTime')], { kind: 'first' }]];

/** One rulebook that passes without every star, and one that wins them all. */
const ANSWERS: Record<string, { passes: Rulebook; wins: Rulebook }> = {
  first: { passes: book([[[rows(5, 7)], group(1)]]), wins: book([[[window, early], group(1)], [[early], group(2)]]) },
  family: { passes: book([], { carryOnLimit: 13 }), wins: book([...kindFirst, [[early], group(1)]], { carryOnLimit: 13 }) },
  regional: { passes: book([[[window], group(1)]]), wins: book([[[window, early], group(1)], [[early], group(2)]], { sizer: true }) },
  monday: { passes: book([[[early], group(1)]]), wins: book([[[early], group(1)]], { carryOnLimit: 30 }) },
  holiday: {
    passes: book([[[early], group(1)]], { sizer: true }),
    wins: book([[[early, rows(8, 13)], group(1)], [[early], group(2)]], { sizer: true, carryOnLimit: 40 }),
  },
};

describe.each(puzzles.map((build) => [build().name, build()] as const))('%s', (_, flight) => {
  const board = (rulebook: Rulebook) => buildRecap(runToEnd(createSim(flight, rulebook)));
  const { passes, wins } = ANSWERS[flight.id];

  it('offers every rule its answers need', () => {
    for (const { cards, bags } of [passes, wins]) {
      expect(cards.length).toBeLessThanOrEqual(flight.maxCards);
      for (const [rule, on] of Object.entries(bags)) if (on) expect(flight.bagRules).toContain(rule);
    }
  });

  it('just misses with no rules', () => {
    const { spareSeconds, stars } = board(emptyRulebook());
    expect(stars).toBe(0);
    expect(spareSeconds).toBeLessThan(-CLEAR.seconds);
    expect(spareSeconds).toBeGreaterThan(-12); // two airline minutes
  });

  it('can be passed without every star', () => {
    const r = board(passes);
    expect([1, 2]).toContain(r.stars);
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

it('does not let measuring bags alone win the last flight', () => {
  expect(starsFor('holiday', book([], { sizer: true }))).toBe(0);
});

it('punishes calling every frequent flyer first on a Monday', () => {
  expect(starsFor('monday', book([[[trait('frequentFlyer')], { kind: 'first' }]]))).toBe(0);
});
