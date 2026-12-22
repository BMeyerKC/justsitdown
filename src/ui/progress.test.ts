import { afterEach, expect, it, vi } from 'vitest';
import { isOpen, loadStars, withResult } from './progress.ts';

const store = (initial?: string) => {
  let value = initial ?? null;
  vi.stubGlobal('localStorage', { getItem: () => value, setItem: (_: string, v: string) => void (value = v) });
};
afterEach(() => void vi.unstubAllGlobals());

it('remembers the best result between visits', () => {
  store();
  withResult(withResult(loadStars(), 'a', 2), 'a', 1);
  expect(loadStars()).toEqual({ a: 2 });
  expect(withResult({}, 'a', 0)).toEqual({}); // a failed boarding is not a result
});

it.each(['nonsense', 'null', '[]', '{"a":9,"b":"x"}'])('ignores saved data it cannot use: %s', (text) => {
  store(text);
  expect(loadStars()).toEqual({});
});

it('plays on when storage is blocked', () => {
  const blocked = () => {
    throw new Error('blocked');
  };
  vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
  expect(withResult(loadStars(), 'a', 3)).toEqual({ a: 3 });
});

it('opens a flight once the one before it is passed', () => {
  const open = (stars: Record<string, number>) => ['a', 'b', 'c'].map((_, i) => isOpen(['a', 'b', 'c'], i, stars));
  expect(open({})).toEqual([true, false, false]);
  expect(open({ a: 1 })).toEqual([true, true, false]);
});
