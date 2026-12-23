import { describe, expect, it } from 'vitest';
import { makeCrowd } from '../sim/crowd.ts';
import { puzzles } from '../sim/flights.ts';
import { bagsText, compileRulebook, emptyRulebook, rulebookWarnings } from '../sim/rules.ts';
import type { Flight, Recap, RuleCard, Selector } from '../sim/types.ts';
import { makeWorld } from '../sim/world.ts';
import { clampInt, confusionText, exampleCards, fitRulebook, lastTimeText, nextCard, numberStack } from './rulebookEditor.ts';

const flightWith = (left: string[], rows = 13) => {
  const world = makeWorld({ rows, left, right: ['X', 'Y'] });
  return { world, crowd: makeCrowd(world, 1, 18, 198), maxCards: 5 } as unknown as Flight;
};

const rowsOf = (who: Selector[]) => {
  const s = who[0];
  if (s.kind !== 'rows') throw new Error('expected rows');
  return Array.from({ length: s.to - s.from + 1 }, (_, i) => s.from + i);
};

describe('rulebook editor helpers', () => {
  it('clamps numbers and keeps the old value when the box is empty', () => {
    expect([clampInt(0, 1, 13, 5), clampInt(99, 1, 13, 5), clampInt(2.4, 1, 13, 5), clampInt(NaN, 1, 13, 5)]).toEqual([
      1, 13, 2, 5,
    ]);
  });

  it.each([13, 12, 11, 7])('covers each of %i rows exactly once, from the back', (rows) => {
    const cards = exampleCards(flightWith(['A', 'B'], rows))[0].cards;
    const covered = cards.flatMap((c) => rowsOf(c.who));
    expect([...covered].sort((a, b) => a - b)).toEqual(Array.from({ length: rows }, (_, i) => i + 1));
    expect(rowsOf(cards[0].who)).toContain(rows);
  });

  it.each(puzzles.map((build) => [build().name, build()] as const))('offers examples that work without warnings: %s', (_, flight) => {
    expect(exampleCards(flight).length).toBeGreaterThan(1);
    for (const example of exampleCards(flight)) {
      const cards = example.cards.map((c, i) => ({ ...c, id: String(i) }));
      expect(rulebookWarnings({ ...emptyRulebook(), cards }, flight)).toEqual([]);
    }
  });

  it('mentions middle seats only on planes that have them', () => {
    expect(JSON.stringify(exampleCards(flightWith(['A', 'B'])))).not.toContain('middle');
    expect(JSON.stringify(exampleCards(flightWith(['A', 'B', 'C'])))).toContain('middle');
  });

  it('starts each new card on fresh rows and the next group, always inside the plane', () => {
    const flight = flightWith(['A', 'B']);
    const cards: RuleCard[] = [];
    for (let i = 0; i < flight.maxCards; i++) cards.push({ ...nextCard(cards, flight), id: String(i) });
    const covered = cards.flatMap((c) => rowsOf(c.who));
    expect(new Set(covered).size).toBe(covered.length);
    expect(Math.max(...covered)).toBe(13);
    expect(cards.map((c) => c.action)).toEqual([1, 2, 3, 4, 5].map((group) => ({ kind: 'group', group })));
  });

  it('calls passengers in stack order after moving and removing cards', () => {
    const flight = flightWith(['A', 'B']);
    const cards = exampleCards(flight)[0].cards.map((card, i) => ({ ...card, id: String(i) }));
    const plan = () => compileRulebook({ ...emptyRulebook(), cards }, flight).groups;
    const [back, middle, front] = plan();
    cards.unshift(cards.pop()!);
    numberStack(cards);
    expect(plan()).toEqual([
      { ...front, label: 'Group 1' },
      { ...back, label: 'Group 2' },
      { ...middle, label: 'Group 3' },
    ]);
    cards.splice(1, 1);
    numberStack(cards);
    expect(plan()).toEqual([
      { ...front, label: 'Group 1' },
      { ...middle, label: 'Group 2' },
      { ...back, label: 'General boarding' },
    ]);
  });

  it('puts confusion in words with a head count', () => {
    expect(confusionText(0, 50)).toMatch(/^Easy/);
    expect(confusionText(0.01, 50)).toContain('About 1 passenger may');
    expect(confusionText(0.12, 50)).toMatch(/^Very confusing\. About 6 passengers/);
  });

  it('sums up the bag rules in one line', () => {
    expect(bagsText(emptyRulebook().bags)).toBe('Bags: no rules set');
    expect(bagsText({ sizer: true, carryOnLimit: 28, ownRowOnly: true })).toBe('Bags: measured, limit 28, own row only');
    expect(bagsText({ sizer: false, carryOnLimit: 0, ownRowOnly: false })).toBe('Bags: limit 0');
  });

  it('repeats the last result, and never calls a near miss 0:00 late', () => {
    const last = (spareSeconds: number, averageMood: number, stars: Recap['stars']) =>
      lastTimeText({ spareSeconds, averageMood, stars } as Recap);
    expect(last(33, 61.9, 0)).toBe('Last time: 2:12 to spare, mood 61, 0 stars.');
    expect(last(-0.1, 70, 1)).toBe('Last time: 0:01 late, mood 70, 1 star.');
  });
});

describe('a saved rulebook', () => {
  const flight = puzzles[2](); // Omaha: five cards and every bag rule
  const bags = emptyRulebook().bags;
  const card = (...who: unknown[]) => ({ who, action: { kind: 'group', group: 1 } });
  const saved = (cards: unknown[], more = {}) => ({ cards, bags: { ...bags, ...more }, at: 1 });

  it.each(puzzles.map((build) => [build().name, build()] as const))('comes back on %s', (_, each) => {
    for (const example of exampleCards(each)) {
      const cards = example.cards.slice(0, each.maxCards); // as the editor does
      const back = fitRulebook({ cards, bags, at: 1 }, each)!;
      expect(back.cards.map(({ who, action }) => ({ who, action }))).toEqual(cards);
      expect(new Set(back.cards.map((c) => c.id)).size).toBe(cards.length);
    }
  });

  it('keeps the bag rules, two conditions on a card, and a rulebook without cards', () => {
    const both = saved([card({ kind: 'early' }, { kind: 'rows', from: 2, to: 5 })], { sizer: true, carryOnLimit: 12 });
    expect(fitRulebook(both, flight)).toMatchObject({ cards: [{ who: both.cards.flatMap((c) => (c as { who: unknown[] }).who) }], bags: both.bags });
    expect(fitRulebook(saved([]), flight)).toEqual(emptyRulebook());
  });

  it('does not care in what order the server returns the parts of a card', () => {
    const { cards } = exampleCards(flight).find((e) => e.name === 'Windows first')!;
    const turned = cards.map(({ who, action }) => ({ who: who.map((s) => Object.fromEntries(Object.entries(s).reverse())), action }));
    expect(JSON.stringify(fitRulebook(saved(turned), flight)!.cards[0].who)).toBe(JSON.stringify(cards[0].who));
  });

  it.each([
    ['nothing', undefined],
    ['nonsense', 'text'],
    ['no bag rules', { cards: [], at: 1 }],
    ['too many cards', saved(Array(6).fill(card({ kind: 'early' })))],
    ['a card for nobody', saved([card()])],
    ['a broken card', saved([null])],
    ['three conditions', saved([card({ kind: 'early' }, { kind: 'early' }, { kind: 'early' })])],
    ['a row past the last one', saved([card({ kind: 'rows', from: 1, to: 99 })])],
    ['rows the wrong way round', saved([card({ kind: 'rows', from: 5, to: 2 })])],
    ['blank rows', saved([card({ kind: 'rows', from: null, to: 2 })])],
    ['a choice this plane does not have', saved([card({ kind: 'seatKind', seatKind: 'middle' })])],
    ['a choice the game does not know', saved([card({ kind: 'shoeSize' })])],
    ['a limit that is not a number', saved([], { carryOnLimit: 'many' })],
    ['a negative limit', saved([], { carryOnLimit: -1 })],
    ['a switch that is not one', saved([], { sizer: 'yes' })],
  ])('starts over with %s', (_, broken) => expect(fitRulebook(broken, flight)).toBeNull());

  it('starts over with a bag rule the flight does not offer', () => {
    expect(fitRulebook(saved([], { sizer: true }), puzzles[3]())).toBeNull(); // Newark has no sizer
    expect(fitRulebook(saved([], { carryOnLimit: 5 }), puzzles[0]())).toBeNull();
  });
});
