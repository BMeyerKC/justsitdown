import { describe, expect, it } from 'vitest';
import type { Passenger, PassengerState, Phase, Sim, Trait } from './types.ts';
import { announce, say, thoughtOf, type Line } from './voice.ts';

const LINES: Line[] = ['hovering', 'queueing', 'lineJumped', 'confused', 'blocked', 'blockedByBag', 'blockedByCoat',
  'blockedByShuffle', 'blockedByReturn', 'folding', 'stowing', 'tightFit', 'forcingBag', 'bagRejected',
  'bagTaken', 'binFull', 'binHog', 'restroom', 'squeeze', 'letMeIn', 'sprinting', 'seated', 'watching',
  'coffee', 'charge', 'call', 'laps', 'minding', 'fairTurn', 'lookedAfter', 'clearRun', 'easyStow'];
const PHASES: Phase[] = ['away', 'entering', 'waiting', 'roaming', 'hovering', 'lining', 'inLine', 'atDesk', 'walking', 'stowing', 'folding',
  'findingBin', 'bagToDoor', 'handingBag', 'toRestroom', 'inRestroom', 'shuffling', 'sitting', 'seated'];
const TRAITS: Trait[] = ['withKids', 'frequentFlyer', 'needsTime', 'folder', 'hoverer', 'binHog', 'sprinter', 'restroomRunner', 'sneakyBag'];

function fixture(count = 3) {
  const crowd = Array.from({ length: count }, (_, id) => ({
    id, name: `Name${id} X.`, seat: { row: id + 1, letter: 'C' }, arrivesAt: 0, walkSpeed: 1, traits: [] as Trait[],
  })) as Passenger[];
  const passengers = crowd.map(({ id }) => ({
    id, phase: 'walking', mood: 80, moodLog: [], blockedBy: null, scannedAt: null, bagBin: null,
  })) as unknown as PassengerState[];
  const sim = { t: 10, flight: { crowd, boardingOpensAt: 5 }, passengers, events: [] } as unknown as Sim;
  return { sim, crowd, passengers };
}

describe('say', () => {
  it.each(LINES)('%s fits a bubble and has enough variants for any n', (line) => {
    const seen = new Set<string>();
    for (const n of [-1_000_003, 1_000_003, 2 ** 40, ...Array.from({ length: 80 }, (_, i) => i - 40)]) {
      const text = say(line, n);
      expect(text.length).toBeGreaterThan(0);
      expect(text.length, text).toBeLessThanOrEqual(32);
      expect(text).not.toMatch(/\b(he|she|his|her|him|hers)\b/i);
      seen.add(text);
    }
    expect(seen.size).toBeGreaterThanOrEqual(line === 'blocked' || line === 'stowing' ? 12 : 6);
  });
});

it('announces a readable group label for any n', () => {
  for (const n of [-7, -1, 0, 5, 1e9]) expect(announce('Group 2', n)).toMatch(/\S GROUP 2 \S/);
});

describe('thoughtOf', () => {
  it('has one or two sentences for every phase, trait and mood, and does not change with time alone', () => {
    const { sim, crowd, passengers } = fixture(5);
    for (const phase of PHASES) for (const trait of TRAITS) for (const mood of [10, 90]) for (const p of crowd) {
      p.traits = [trait];
      Object.assign(passengers[p.id], { phase, mood, moodLog: [{ t: 1, delta: -9, reason: 'lineJumped' }] });
      sim.t = 10;
      const thought = thoughtOf(sim, p);
      expect(thought).not.toContain('undefined');
      expect(thought.match(/[.!?](\s|$)/g)!.length, thought).toBeLessThanOrEqual(2);
      sim.t = 11;
      expect(thoughtOf(sim, p)).toBe(thought);
    }
  });

  it('names the head of the jam', () => {
    const { sim, crowd, passengers } = fixture();
    passengers[0].blockedBy = 2;
    passengers[1].blockedBy = 2;
    passengers[2].phase = 'folding';
    expect(thoughtOf(sim, crowd[0])).toBe('3C Name2 is folding a coat.');
    expect(thoughtOf(sim, crowd[1])).toBe('Nobody is moving, because 3C Name2 is folding a coat.');
  });

  it('keeps a seated thought to a single line', () => {
    const { sim, crowd, passengers } = fixture();
    passengers[0].phase = 'seated';
    crowd[0].traits = ['frequentFlyer'];
    expect(thoughtOf(sim, crowd[0])).toBe('I have done this four times this week.');
  });

  it('stops hinting about a bag that is already in the hold', () => {
    const { sim, crowd, passengers } = fixture();
    for (const trait of ['sneakyBag', 'binHog'] as const) {
      crowd[0].traits = [];
      const plain = thoughtOf(sim, crowd[0]);
      crowd[0].traits = [trait];
      passengers[0].bag = 'withOwner';
      expect(thoughtOf(sim, crowd[0])).not.toBe(plain);
      passengers[0].bag = 'hold';
      expect(thoughtOf(sim, crowd[0])).toBe(plain);
    }
  });

  it('hints at a hidden trait first and admits it once shown', () => {
    const { sim, crowd } = fixture();
    crowd[1].traits = ['folder'];
    const before = thoughtOf(sim, crowd[1]);
    expect(before).toContain('coat');
    expect(before).not.toMatch(/fold/i);
    sim.events.push({ t: 1, type: 'folding', passengerId: 1 });
    expect(thoughtOf(sim, crowd[1])).toMatch(/Folding a coat/);
  });

  it('explains a bad mood by its biggest cause, and notices a long wait', () => {
    const { sim, crowd, passengers } = fixture();
    const calm = thoughtOf(sim, crowd[0]);
    sim.t = 500;
    expect(thoughtOf(sim, crowd[0])).not.toBe(calm);
    Object.assign(passengers[0], { mood: 20, moodLog: [{ t: 1, delta: -2, reason: 'blocked' }, { t: 1, delta: -30, reason: 'bagTaken' }] });
    expect(thoughtOf(sim, crowd[0])).toContain('Everything I needed was in that bag');
  });
});
