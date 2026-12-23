import { afterEach, expect, it, vi } from 'vitest';
import type { SimEvent, SimEventType } from '../sim/types.ts';
import { createMusic } from './music.ts';
import { effectsDue, loadOn, saveOn } from './sound.ts';

const events = (...types: SimEventType[]): SimEvent[] => types.map((type) => ({ t: 0, type, passengerId: 0 }));
afterEach(() => void vi.unstubAllGlobals());

it('plays each effect once however many events a frame brings, and stays quiet about the rest', () => {
  expect(effectsDue(events('scanned', 'scanned', 'seated', 'scanned', 'hovering'), 0, new Map())).toEqual(['scan', 'seat']);
});

it('leaves a gap before the same effect plays again', () => {
  const played = new Map();
  const scan = (now: number) => effectsDue(events('scanned'), now, played);
  expect([scan(1), scan(1.05), scan(1.5)]).toEqual([['scan'], [], ['scan']]);
});

it('uses one effect for both kinds of bag trouble', () => {
  expect(effectsDue(events('binFull', 'bagRejected'), 0, new Map())).toEqual(['clunk']);
});

it('remembers what was turned off, and starts with everything on', () => {
  const saved = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) });
  expect([loadOn('music'), loadOn('sounds')]).toEqual([true, true]);
  saveOn('music', false);
  expect([loadOn('music'), loadOn('sounds')]).toEqual([false, true]);
  saveOn('music', true);
  expect(loadOn('music')).toBe(true);
});

it('works when storage is blocked', () => {
  const blocked = () => {
    throw new Error('blocked');
  };
  vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
  saveOn('music', false);
  expect(loadOn('music')).toBe(true);
});

it('queues every beat of the tune once, a little ahead, and does not catch up on lost time', () => {
  const beats: number[] = [];
  const music = createMusic((_, at) => beats.push(at));
  for (let now = 0; now < 10; now += 1 / 60) music.queue(now, false);
  const gaps = beats.slice(1).map((at, i) => at - beats[i]);
  expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1e-9);
  expect(beats.length).toBeGreaterThan(35);

  const before = beats.length;
  music.queue(100, false); // the tab was hidden or the game paused
  expect(beats.length - before).toBeLessThan(3);
  expect(beats[before]).toBeGreaterThanOrEqual(100);
});

it('hurries the tune when time is short', () => {
  const count = (hurry: boolean) => {
    let n = 0;
    const music = createMusic(() => n++);
    for (let now = 0; now < 20; now += 1 / 60) music.queue(now, hurry);
    return n;
  };
  expect(count(true)).toBeGreaterThan(count(false) * 1.1);
});
