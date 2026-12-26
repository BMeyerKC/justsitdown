import { afterEach, expect, it, vi } from 'vitest';
import { emptyRulebook } from '../sim/rules.ts';
import type { Rulebook } from '../sim/types.ts';
import { isOpen, loadProgress, merge, noProgress, saveProgress, savesOf, withResult, withRulebook, withSave, withSaveResults, type Save, type SavedRules, type SaveResult } from './progress.ts';

const store = (initial: Record<string, string> = {}) => {
  const saved = new Map(Object.entries(initial));
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) });
};
afterEach(() => void vi.unstubAllGlobals());

const rulebook: Rulebook = { ...emptyRulebook(), cards: [{ id: 'ui-7', who: [{ kind: 'early' }], action: { kind: 'group', group: 1 } }] };
const rules = (at: number, cards: SavedRules['cards'] = []): SavedRules => ({ ...emptyRulebook(), cards, at });
const result: SaveResult = { stars: 2, spareSeconds: 7.7, averageMood: 81 };
const save = (at: number, how: Save['result'] = null): Save => ({ ...rules(at), result: how });

it('remembers the best result between visits', () => {
  store();
  withResult(withResult(loadProgress(), 'a', 2), 'a', 1);
  expect(loadProgress().stars).toEqual({ a: 2 });
  expect(withResult(noProgress(), 'a', 0)).toEqual(noProgress()); // a failed boarding is not a result
});

it('keeps the stars that earlier versions saved', () => {
  store({ 'justsitdown.stars': '{"a":3}' });
  expect(loadProgress()).toEqual({ stars: { a: 3 }, rulebooks: {}, saves: {} });
});

it('remembers the last rulebook of each flight, without the ids of its cards', () => {
  store();
  withRulebook(withRulebook(loadProgress(), 'a', emptyRulebook(), 1), 'a', rulebook, 2);
  expect(loadProgress().rulebooks).toEqual({ a: rules(2, [{ who: [{ kind: 'early' }], action: { kind: 'group', group: 1 } }]) });
});

it.each(['nonsense', 'null', '[]', '7', '{"a":9,"b":"x","c":null}'])('ignores saved data it cannot use: %s', (text) => {
  store({ 'justsitdown.stars': text, 'justsitdown.rulebooks': text, 'justsitdown.saves': text });
  expect(loadProgress()).toEqual(noProgress());
});

it('plays on when storage is blocked', () => {
  const blocked = () => {
    throw new Error('blocked');
  };
  vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
  expect(withResult(loadProgress(), 'a', 3).stars).toEqual({ a: 3 });
  expect(withRulebook(loadProgress(), 'a', emptyRulebook(), 1).rulebooks).toEqual({ a: rules(1) });
});

it('merges the most stars and the latest rulebook of each flight', () => {
  const card: SavedRules['cards'] = [{ who: [{ kind: 'everyone' }], action: { kind: 'last' } }];
  const a = { stars: { x: 3, y: 1 }, rulebooks: { x: rules(1), y: rules(9), tie: rules(4, card) }, saves: {} };
  const b = { stars: { x: 2, y: 2, z: 1 }, rulebooks: { x: rules(2), y: rules(8), tie: rules(4) }, saves: {} };
  expect(merge(a, b)).toEqual({ stars: { x: 3, y: 2, z: 1 }, rulebooks: { x: rules(2), y: rules(9), tie: rules(4, card) }, saves: {} });
});

it('keeps three saves for each flight, apart from the last rulebook', () => {
  store();
  withSave(withSave(loadProgress(), 'a', 1, rulebook, result, 5), 'a', 3, emptyRulebook(), null, 6);
  const progress = loadProgress();
  expect(savesOf(progress, 'a')).toEqual([{ ...rules(5, [{ who: [{ kind: 'early' }], action: { kind: 'group', group: 1 } }]), result }, null, save(6)]);
  expect(savesOf(progress, 'b')).toEqual([null, null, null]);
  expect(progress.rulebooks).toEqual({});
});

it('gives a result to the saves that match and have none', () => {
  store();
  const other: SaveResult = { ...result, stars: 3 };
  let progress = withSave(loadProgress(), 'a', 1, rulebook, null, 1);
  progress = withSave(progress, 'a', 2, emptyRulebook(), null, 2);
  progress = withSave(progress, 'a', 3, rulebook, other, 3);
  progress = withSaveResults(progress, 'a', ({ cards }) => cards.length === 1, result);
  expect(savesOf(progress, 'a').map((s) => s!.result)).toEqual([result, null, other]);
  expect(savesOf(loadProgress(), 'a')[0]!.result).toEqual(result);
  expect(withSaveResults(progress, 'a', ({ cards }) => cards.length === 1, result)).toBe(progress);
});

it('merges the newer of two saves, and between equals the one with a result', () => {
  const of = (saves: Record<string, Save>) => ({ ...noProgress(), saves });
  const a = of({ 'x-1': save(1), 'x-2': save(9), 'x-3': save(4) });
  const b = of({ 'x-1': save(2), 'x-2': save(8, result), 'x-3': save(4, result) });
  const both = of({ 'x-1': save(2), 'x-2': save(9), 'x-3': save(4, result) });
  expect(merge(a, b)).toEqual(both);
  expect(merge(b, a)).toEqual(both);
});

it.each([{ stars: 2 }, 'x', undefined])('ignores a save with a damaged result: %j', (how) => {
  store({ 'justsitdown.saves': JSON.stringify({ 'a-1': { ...rules(1), result: how } }) });
  expect(savesOf(loadProgress(), 'a')).toEqual([null, null, null]);
});

it('forgets everything when told to', () => {
  store({ 'justsitdown.stars': '{"a":3}' });
  saveProgress(noProgress());
  expect(loadProgress()).toEqual(noProgress());
});

it('opens a flight once the one before it is passed', () => {
  const open = (stars: Record<string, number>) => ['a', 'b', 'c'].map((_, i) => isOpen(['a', 'b', 'c'], i, stars));
  expect(open({})).toEqual([true, false, false]);
  expect(open({ a: 1 })).toEqual([true, true, false]);
});
