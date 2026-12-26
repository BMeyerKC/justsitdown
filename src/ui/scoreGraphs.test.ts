import { expect, it } from 'vitest';
import { bars } from './scoreGraphs.ts';

const sum = (heights: number[]) => heights.reduce((a, b) => a + b, 0);

it('shows from the first visit, and counts visits until a percentage means something', () => {
  expect(bars({}, 5, 7)).toMatchObject({ from: [5, 6, 7], counts: [0, 0, 0], you: 0, star: 2, standing: 'No other visits yet' });
  expect(bars({ 4: 1 }, 5, 4)).toMatchObject({ counts: [1, 0], you: 1, standing: 'Better than 1 of 1' });
  expect(bars({ 1: 3, 5: 16 }, 5, 5).standing).toBe('Better than 3 of 19');
  expect(bars({ 1: 5, 5: 15 }, 5, 5).standing).toBe('Better than 25%');
});

it('starts a bar exactly at the star target, so that every bar is on one side of it', () => {
  const mood = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [50 + i, 1]));
  const graph = bars(mood, 72, 79);
  expect(graph.from[graph.star]).toBe(79);
  expect(graph.from.length).toBeLessThanOrEqual(11);
  expect(sum(graph.counts)).toBe(40);
  expect(graph.standing).toBe('Better than 55%');
});

it('keeps odd results from flattening the rest, and never drops them', () => {
  const graph = bars({ '-900': 1, 10: 60, 11: 60, 900: 1 }, 10, 11);
  expect(graph.from).toEqual([10, 11]);
  expect(graph.counts).toEqual([61, 61]);
});

it('makes room for a player beyond everyone else, and for a target nobody reached', () => {
  expect(bars({ 5: 30 }, 40, 5)).toMatchObject({ you: 8, standing: 'Better than 99%' }); // beating everyone is not beating yourself
  expect(bars({ 5: 30 }, -40, 5)).toMatchObject({ you: 0, standing: 'Better than 0%' });
  const graph = bars({ 5: 30 }, 5, 12);
  expect(graph.from[graph.star]).toBe(12);
});
