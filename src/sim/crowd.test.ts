import { describe, expect, it } from 'vitest';
import { makeCrowd } from './crowd.ts';
import { puzzles, regionalFlight, stressFlight } from './flights.ts';
import { isHidden } from './traits.ts';
import { SECONDS } from './tuning.ts';
import type { Flight, Trait } from './types.ts';

const count = (f: Flight, trait: Trait) => f.crowd.filter((p) => p.traits.includes(trait)).length;
const bags = (f: Flight) => f.crowd.flatMap((p) => p.carryOn ?? []);
const seatKey = (s: { row: number; letter: string }) => `${s.row}${s.letter}`;

describe('regional flight', () => {
  const f = regionalFlight();

  it('has the agreed mix of characters', () => {
    const traits: Trait[] = ['folder', 'hoverer', 'binHog', 'sprinter', 'restroomRunner', 'sneakyBag', 'frequentFlyer', 'needsTime', 'withKids'];
    expect(traits.map((t) => count(f, t))).toEqual([2, 3, 3, 2, 2, 1, 7, 3, 5]);
  });

  it('has enough luggage to fill the bins', () => {
    const all = bags(f);
    expect(all).toHaveLength(40);
    expect(all.reduce((sum, b) => sum + b.size, 0) / 40).toBeCloseTo(1.65);
    expect(all.filter((b) => b.size === 3 && b.looksBig)).toHaveLength(1);
    expect(all.filter((b) => b.looksBig && b.size !== 3)).toHaveLength(0);
    for (const p of f.crowd) expect(p.traits.includes('sneakyBag')).toBe(p.carryOn?.size === 3 && !p.carryOn.looksBig);
  });

  it('fills the lounge early and leaves a tail', () => {
    const at = f.crowd.map((p) => p.arrivesAt);
    const early = at.filter((t) => t <= 14).length;
    expect(early).toBeGreaterThanOrEqual(31);
    expect(early).toBeLessThanOrEqual(35);
    expect(at.filter((t) => t === 0).length).toBeGreaterThan(3);
    for (const p of f.crowd) {
      if (p.traits.includes('sprinter')) expect(p.arrivesAt).toBeGreaterThan(114);
      else expect(p.arrivesAt).toBeLessThan(114);
      if (p.traits.includes('hoverer')) expect(p.arrivesAt).toBeLessThan(5);
    }
  });

  it('gives an unobstructed latecomer time to earn the spare-time star', () => {
    for (const p of f.crowd) {
      const { entrance, gate, rowS } = f.world;
      const metres = Math.hypot(entrance.x - gate.x, entrance.y - gate.y) + rowS[p.seat.row - 1];
      const chores = SECONDS.scan + SECONDS.sizer + SECONDS.getUp + SECONDS.stowLarge * p.fumble + SECONDS.personalItem + SECONDS.sitDown;
      expect(p.arrivesAt + metres / p.walkSpeed + chores).toBeLessThan(f.departsAt - f.starSpareSeconds);
    }
  });
});

describe.each([
  ...puzzles.map((build) => [build().name, build] as const),
  ['stress', stressFlight] as const,
])('any crowd: %s', (name, build) => {
  const f = build();

  it('puts one uniquely named passenger in every seat', () => {
    expect(f.crowd.map((p) => p.id)).toEqual(f.crowd.map((_, i) => i));
    expect(new Set(f.crowd.map((p) => p.name)).size).toBe(f.crowd.length);
    expect(f.crowd.map((p) => seatKey(p.seat)).sort()).toEqual(f.world.seats.map(seatKey).sort());
  });

  it('gives nobody two hidden traits', () => {
    for (const p of f.crowd) expect(p.traits.filter(isHidden).length).toBeLessThanOrEqual(1);
  });

  it('keeps parties together in the cabin and on arrival', () => {
    const partyIds = [...new Set(f.crowd.flatMap((p) => p.partyId ?? []))];
    const parties = partyIds.map((id) => f.crowd.filter((p) => p.partyId === id));
    const seatIndex = new Map(f.world.seats.map((s, i) => [seatKey(s), i]));
    for (const party of parties) {
      const at = party.map((p) => seatIndex.get(seatKey(p.seat))!).sort((a, b) => a - b);
      expect(at).toEqual(at.map((_, i) => at[0] + i));
      expect(new Set(party.map((p) => p.seat.row)).size).toBe(1);
      expect(Math.max(...party.map((p) => p.arrivesAt)) - Math.min(...party.map((p) => p.arrivesAt))).toBeLessThan(2);

      const children = party.filter((p) => p.look.body === 'small');
      const withKids = party.filter((p) => p.traits.includes('withKids')).length;
      expect(children).toHaveLength(withKids ? 1 : 0);
      expect(withKids === 0 || withKids === party.length).toBe(true);
      for (const child of children) expect(child.carryOn).toBeNull();
    }
    const families = parties.filter((party) => party[0].traits.includes('withKids'));
    if (name === 'stress') expect(families).toHaveLength(Math.round(f.crowd.length / 25));
  });

  it('is identical every time, and different for another seed', () => {
    expect(build()).toEqual(f);
    expect(makeCrowd(f.world, f.seed + 1, f.boardingOpensAt, f.departsAt)).not.toEqual(f.crowd);
  });
});
