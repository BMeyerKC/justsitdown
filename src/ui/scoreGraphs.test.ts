import { expect, it } from 'vitest';
import { bars } from './scoreGraphs.ts';

const sum = (heights: number[]) => heights.reduce((a, b) => a + b, 0);

it('stays away until 20 visits are counted', () => {
  expect(bars({ 1: 19 }, 1)).toBeNull();
  expect(bars({}, null)).toBeNull();
  expect(bars({ 1: 20 }, 1)).toMatchObject({ from: [1], counts: [20], you: 0, percent: 0 });
});

it('gives small whole numbers a bar each, and fewer can be better', () => {
  const cards = { 0: 5, 1: 10, 2: 20, 3: 5 };
  expect(bars(cards, 1, { fewer: true })).toEqual({ from: [0, 1, 2, 3], counts: [5, 10, 20, 5], you: 1, star: null, percent: 62 });
  expect(bars(cards, null, { fewer: true })).toMatchObject({ you: null, percent: null });
});

it('starts a bar exactly at the star target, so that every bar is on one side of it', () => {
  const mood = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [50 + i, 1]));
  const graph = bars(mood, 72, { star: 79 })!;
  expect(graph.from[graph.star!]).toBe(79);
  expect(graph.from.length).toBeLessThanOrEqual(11);
  expect(sum(graph.counts)).toBe(40);
  expect(graph.percent).toBe(55);
});

it('keeps odd results from flattening the rest, and never drops them', () => {
  const graph = bars({ '-900': 1, 10: 60, 11: 60, 900: 1 }, 10)!;
  expect(graph.from).toEqual([10, 11]);
  expect(graph.counts).toEqual([61, 61]);
});

it('makes room for a player beyond everyone else, and for a target nobody reached', () => {
  expect(bars({ 5: 30 }, 40)).toMatchObject({ you: 8, percent: 99 }); // beating everyone is not beating yourself
  expect(bars({ 5: 30 }, -40)).toMatchObject({ you: 0, percent: 0 });
  const graph = bars({ 5: 30 }, 5, { star: 12 })!;
  expect(graph.from[graph.star!]).toBe(12);
});
