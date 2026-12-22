import { describe, expect, it } from 'vitest';
import { regionalFlight } from '../sim/flights.ts';
import { emptyRulebook, rulebookWarnings } from '../sim/rules.ts';
import type { Flight, Recap, RuleCard, Selector } from '../sim/types.ts';
import { makeWorld } from '../sim/world.ts';
import { bagsText, clampInt, confusionText, exampleCards, lastTimeText, nextCard, ownRowHint } from './rulebookEditor.ts';

const flightWith = (left: string[], rows = 13) =>
  ({ world: makeWorld({ rows, left, right: ['X', 'Y'] }), maxCards: 5 }) as unknown as Flight;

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

  it('offers examples that work on the first flight without warnings', () => {
    const flight = regionalFlight();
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

  it('warns about full bins only on planes where a row can fill its own', () => {
    expect(ownRowHint(flightWith(['A', 'B']))).toContain('room for its own');
    expect(ownRowHint(flightWith(['A', 'B', 'C']))).toContain('back to the door');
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

  it('repeats the last result, and never calls a near miss 0 min late', () => {
    const last = (spareSeconds: number, averageMood: number, stars: Recap['stars']) =>
      lastTimeText({ spareSeconds, averageMood, stars } as Recap);
    expect(last(13.2, 61.9, 0)).toBe('Last time: 2.2 min to spare, mood 61, 0 stars.');
    expect(last(-0.1, 70, 1)).toBe('Last time: 0.1 min late, mood 70, 1 star.');
  });
});
