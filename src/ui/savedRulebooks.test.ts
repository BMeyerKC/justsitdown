import { expect, it } from 'vitest';
import { puzzles } from '../sim/flights.ts';
import { emptyRulebook } from '../sim/rules.ts';
import type { Rulebook } from '../sim/types.ts';
import type { Save } from './progress.ts';
import { exampleCards, fitRulebook, rulesKey } from './rulebookEditor.ts';
import { saveText } from './savedRulebooks.ts';

const flight = puzzles[1]();
const at = new Date(2026, 11, 26, 12).getTime();
const save = (extra: Partial<Save> = {}): Save => ({ ...emptyRulebook(), at, result: null, ...extra });
const day = new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

it('says what a save holds and how it went', () => {
  const cards = exampleCards(flight)[0].cards.slice(0, 1);
  expect(saveText(save(), 9)).toBe(`0 cards · not boarded yet · ${day}`);
  expect(saveText(save({ cards, result: { stars: 1, spareSeconds: 7.75, averageMood: 81.9 } }), 9)).toBe(`1 card · 0:31 to spare, mood 81 · ${day}`);
  expect(saveText(save({ result: { stars: 0, spareSeconds: -3.3, averageMood: 60 } }), 9)).toBe(`0 cards · 0:13 late, mood 60 · ${day}`);
  expect(saveText(save({ bags: { sizer: true, carryOnLimit: 12, ownRowOnly: false } }), 9)).toBe(`0 cards · Bags: measured, limit 12 · not boarded yet · ${day}`);
});

it('knows the same rules after a trip through the server, which can reorder them', () => {
  const rulebook: Rulebook = { bags: { sizer: false, carryOnLimit: null, ownRowOnly: false }, cards: exampleCards(flight)[0].cards.map((card, i) => ({ ...card, id: `ui-${i}` })) };
  const backwards = (value: unknown): unknown => Array.isArray(value) ? value.map(backwards)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, backwards(v)])) : value;
  expect(rulesKey(fitRulebook(backwards(rulebook), flight)!)).toBe(rulesKey(rulebook));
  expect(rulesKey({ ...rulebook, cards: rulebook.cards.toReversed() })).not.toBe(rulesKey(rulebook));
  expect(rulesKey({ ...rulebook, bags: { ...rulebook.bags, carryOnLimit: 3 } })).not.toBe(rulesKey(rulebook));
});
