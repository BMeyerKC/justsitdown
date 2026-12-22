import { describe, expect, test } from 'vitest';
import { createSim, runToEnd, stepSim } from './engine.ts';
import type { Internal } from './engine/state.ts';
import { makeCrowd } from './crowd.ts';
import { regionalFlight, stressFlight } from './flights.ts';
import { emptyRulebook } from './rules.ts';
import { BODY_GAP, LINE_JUMP, SECONDS, TICK } from './tuning.ts';
import type { BagRules, CarryOn, Flight, Passenger, RuleCard, Rulebook, Sim } from './types.ts';
import { makeWorld } from './world.ts';

const bag = (size: CarryOn['size'], looksBig = false): CarryOn => ({ size, looksBig, color: 0 });

/** A four-row plane with only the listed passengers, all at the gate from the start. */
function tinyFlight(people: (Partial<Omit<Passenger, 'seat'>> & { seat: string })[], seed = 1): Flight {
  const world = makeWorld({ rows: 4, left: ['A', 'B'], right: ['C', 'D'] });
  const crowd = people.map(({ seat, ...rest }, id): Passenger => ({
    id,
    name: `P${id}`,
    look: { body: 'average', skin: 0, hair: 0, hairStyle: 'short', top: 0 },
    seat: { row: Number(seat[0]), letter: seat[1] },
    partyId: null,
    arrivesAt: 0,
    walkSpeed: 1.3,
    fumble: 1,
    patience: 0.5,
    traits: [],
    carryOn: null,
    personalItem: false,
    ...rest,
  }));
  return {
    id: 'tiny', name: '', planeName: '', world, crowd, seed, boardingOpensAt: 2, departsAt: 400,
    moodFloor: 50, starSpareSeconds: 0, starMood: 0, maxCards: 5,
  };
}

const rules = (cards: Omit<RuleCard, 'id'>[], bags: Partial<BagRules> = {}): Rulebook => ({
  cards: cards.map((c, i) => ({ id: `${i}`, ...c })),
  bags: { ...emptyRulebook().bags, ...bags },
});
const rowFirst = (row: number) => rules([{ who: [{ kind: 'rows', from: row, to: row }], action: { kind: 'first' } }]);
const windowsFirst = rules([{ who: [{ kind: 'seatKind', seatKind: 'window' }], action: { kind: 'first' } }]);
const byRows = (order: number[]) => rules(order.map((from, i) => (
  { who: [{ kind: 'rows', from, to: from + 3 }], action: { kind: 'group', group: i + 1 } }
)));
const minds = (sim: Sim) => (sim.internal as Internal).minds;
const count = (sim: Sim, type: string) => sim.events.filter((e) => e.type === type).length;

/** Runs to the end, checking the laws of physics on every tick. */
function runWatched(sim: Sim, each: (sim: Sim) => void = () => {}): Sim {
  let closest = Infinity;
  let fastest = 0;
  let moodInRange = true;
  let mostBubbles = 0;
  while (sim.finishedAt === null) {
    const before = sim.passengers.map(({ x, y, phase }) => ({ x, y, phase }));
    stepSim(sim);
    for (const dir of [1, -1]) {
      const lane = sim.passengers.filter((p) => p.s !== null && minds(sim)[p.id].dir === dir).map((p) => p.s!).sort((a, b) => a - b);
      for (let i = 1; i < lane.length; i++) closest = Math.min(closest, lane[i] - lane[i - 1]);
    }
    const { line } = sim.internal as Internal;
    for (let i = 1; i < line.length; i++) closest = Math.min(closest, minds(sim)[line[i]].qs - minds(sim)[line[i - 1]].qs);
    sim.passengers.forEach((p, i) => {
      if (before[i].phase !== 'away') fastest = Math.max(fastest, Math.hypot(p.x - before[i].x, p.y - before[i].y) / TICK);
      moodInRange &&= p.mood >= 0 && p.mood <= 100;
    });
    mostBubbles = Math.max(mostBubbles, sim.passengers.filter((p) => p.bubble && p.bubble.until > sim.t).length);
    each(sim);
  }
  expect(closest).toBeGreaterThan(BODY_GAP * 0.99);
  expect(fastest).toBeLessThan(3.2);
  expect(moodInRange).toBe(true);
  expect(mostBubbles).toBeLessThanOrEqual(5);
  return sim;
}

test('the same flight and rulebook give an identical boarding', () => {
  expect(runToEnd(createSim(regionalFlight(), windowsFirst))).toEqual(runToEnd(createSim(regionalFlight(), windowsFirst)));
});

describe('everybody gets seated, with solid bodies and no teleporting', () => {
  const books: Record<string, Rulebook> = {
    'no rules': emptyRulebook(),
    'windows first, sizer': { ...windowsFirst, bags: { ...windowsFirst.bags, sizer: true } },
    'back to front': byRows([10, 7, 4, 1]),
    'front to back, own row only': { ...byRows([1, 4, 7, 10]), bags: { sizer: false, carryOnLimit: 20, ownRowOnly: true } },
  };
  test.each(Object.entries(books))('%s', (_, book) => {
    for (const seed of [1, 2, 3, 4]) {
      const base = regionalFlight();
      const flight = { ...base, seed, crowd: makeCrowd(base.world, seed, base.boardingOpensAt, base.departsAt) };
      const sim = runWatched(createSim(flight, book));
      expect(sim.seatedCount).toBe(50);
      expect(sim.passengers.every((p) => p.phase === 'seated' && p.seatedAt !== null)).toBe(true);
      expect(count(sim, 'allSeated')).toBe(1);
      for (const [i, used] of sim.binUsed.entries()) expect(used).toBeLessThanOrEqual(flight.world.bins[i].capacity);
      for (const p of sim.passengers) {
        const lost = p.moodLog.filter((e) => e.reason === 'lineJumped').reduce((sum, e) => sum - e.delta, 0);
        expect(lost).toBeLessThanOrEqual(25.001);
        expect(p.moodLog.filter((e) => e.reason === 'waiting').length).toBeLessThanOrEqual(1);
      }
    }
  });
});

test('people squeeze past each other in opposite directions', () => {
  const people = ['1A', '4A', '4B', '4C', '4D', '3A', '3B', '3C', '3D', '2A'].map((seat, i) => ({
    seat, carryOn: bag(i < 2 ? 3 : 1), traits: i > 7 ? ['restroomRunner' as const] : [],
  }));
  for (const seed of [1, 2, 3, 4, 5]) {
    let swaps = 0;
    let was = new Map<string, boolean>();
    const sim = runWatched(createSim(tinyFlight(people, seed), rowFirst(1)), (s) => {
      const now = new Map<string, boolean>();
      for (const a of s.passengers) for (const b of s.passengers) {
        if (a.s === null || b.s === null || minds(s)[a.id].dir !== -1 || minds(s)[b.id].dir !== 1) continue;
        const key = `${a.id}-${b.id}`;
        now.set(key, a.s > b.s);
        if (was.get(key) === true && a.s <= b.s) swaps++;
      }
      was = now;
    });
    expect(sim.seatedCount).toBe(people.length);
    expect(swaps).toBeGreaterThan(0);
    expect(sim.passengers.some((p) => p.moodLog.some((e) => e.reason === 'squeezed'))).toBe(true);
  }
});

describe('bags', () => {
  const fullRow = ['1A', '1B', '1C', '1D'].map((seat) => ({ seat, carryOn: bag(2) }));

  const crampedFlight = () => {
    const flight = tinyFlight(fullRow);
    for (const bin of flight.world.bins) bin.capacity = 2;
    return flight;
  };
  /** Time spent stowing by both people in 1A and 1B, whoever gets there first. */
  const stowSeconds = (a: 1 | 2, b: 1 | 2) => {
    let ticks = 0;
    const sim = runWatched(createSim(tinyFlight([{ seat: '1A', carryOn: bag(a) }, { seat: '1B', carryOn: bag(b) }]), emptyRulebook()), (s) => {
      ticks += s.passengers.filter((p) => p.phase === 'stowing').length;
    });
    expect(sim.passengers.map((p) => p.bagBin)).toEqual([{ row: 1, side: 'left' }, { row: 1, side: 'left' }]);
    return ticks * TICK;
  };

  test('only a large bag beside another large bag takes extra time', () => {
    const { stowSmall, stowLarge, tightFit } = SECONDS;
    expect(stowSmall).toBeLessThan(stowLarge);
    expect(Math.abs(stowSeconds(1, 1) - 2 * stowSmall)).toBeLessThan(0.15);
    expect(Math.abs(stowSeconds(1, 2) - (stowSmall + stowLarge))).toBeLessThan(0.15);
    expect(Math.abs(stowSeconds(2, 1) - (stowSmall + stowLarge))).toBeLessThan(0.15);
    expect(Math.abs(stowSeconds(2, 2) - (2 * stowLarge + tightFit))).toBeLessThan(0.15);
  });

  test('when the own row is full, a bag goes to the nearest row with space', () => {
    const sim = runWatched(createSim(crampedFlight(), emptyRulebook()));
    expect(sim.seatedCount).toBe(4);
    expect(sim.passengers.every((p) => p.bag === 'bin')).toBe(true);
    expect(sim.passengers.map((p) => p.bagBin!.row).sort()).toEqual([1, 1, 2, 2]);
    expect(count(sim, 'binFull')).toBe(2);
  });

  test('with own row only, those bags are carried back to the door instead', () => {
    const sim = runWatched(createSim(crampedFlight(), rules([], { ownRowOnly: true })));
    expect(sim.seatedCount).toBe(4);
    expect(sim.passengers.filter((p) => p.bag === 'hold')).toHaveLength(2);
    expect(count(sim, 'bagRejected')).toBe(2);
  });

  const sneaky = [{ seat: '3A', carryOn: bag(3), traits: ['sneakyBag' as const] }, { seat: '4A', carryOn: bag(1) }];

  test('the sizer catches an oversized bag at the desk', () => {
    const sim = runWatched(createSim(tinyFlight(sneaky), rules([], { sizer: true })));
    expect(sim.events.filter((e) => e.type === 'bagChecked').map((e) => e.passengerId)).toEqual([0]);
    expect(sim.passengers.map((p) => p.bag)).toEqual(['hold', 'bin']);
    expect(count(sim, 'bagRejected')).toBe(0);
    expect(sim.passengers[0].moodLog.some((e) => e.reason === 'bagTaken')).toBe(true);
  });

  test('without it, the bag is rejected at the row and walked back to the door', () => {
    let reachedDoor = false;
    const sim = runWatched(createSim(tinyFlight(sneaky), emptyRulebook()), (s) => {
      const p = s.passengers[0];
      if (p.phase === 'handingBag' && Math.abs(p.s! - s.flight.world.doorS) < 0.01) reachedDoor = true;
    });
    expect(reachedDoor).toBe(true);
    expect(sim.passengers[0].bag).toBe('hold');
    expect(count(sim, 'bagRejected')).toBe(1);
    expect(sim.seatedCount).toBe(2);
  });

  test('a carry-on limit sends the later bags to the hold', () => {
    const sim = runToEnd(createSim(tinyFlight(fullRow), rules([], { carryOnLimit: 1 })));
    expect(sim.passengers.filter((p) => p.bag === 'bin')).toHaveLength(1);
    expect(count(sim, 'bagChecked')).toBe(3);
  });

  test('a bin hog uses a bin near the front', () => {
    const sim = runToEnd(createSim(tinyFlight([{ seat: '4A', carryOn: bag(2), traits: ['binHog'] }]), emptyRulebook()));
    expect(sim.passengers[0].bagBin!.row).toBe(1);
  });
});

test('a jam is blamed on the folder, not on the people queued behind', () => {
  const people = [
    { seat: '1A', traits: ['folder', 'hoverer'] satisfies Passenger['traits'] },
    ...['4A', '4B', '4C', '4D', '3A', '3B', '3C', '3D'].map((seat) => ({ seat })),
  ];
  const sim = createSim(tinyFlight(people), emptyRulebook());
  let mostHeldUp = 0;
  runWatched(sim, (s) => {
    if (s.passengers[0].phase !== 'folding') return;
    const heldUp = s.passengers.filter((p) => minds(s)[p.id].lost > 0.5);
    mostHeldUp = Math.max(mostHeldUp, heldUp.length);
    for (const p of heldUp) expect(minds(s)[p.id].head).toBe(0);
  });
  expect(mostHeldUp).toBeGreaterThan(2);
  const worst = sim.jams.reduce((a, b) => (b.personSeconds > a.personSeconds ? b : a));
  expect(worst).toMatchObject({ passengerId: 0, cause: 'folding' });
  expect(worst.victims).not.toContain(0);
  expect(worst.victims.length).toBeGreaterThanOrEqual(mostHeldUp);
});

test('boarding ahead of someone who waited longer annoys them, less so with an obvious reason', () => {
  const loss = (traits: Passenger['traits'], arrivesAt: number = LINE_JUMP.noticedAfter) => {
    const people = [{ seat: '2A' }, { seat: '1A', arrivesAt, traits }];
    const sim = runToEnd(createSim({ ...tinyFlight(people), boardingOpensAt: 10 }, rowFirst(1)));
    expect(sim.passengers[0].scannedAt).toBeGreaterThan(sim.passengers[1].scannedAt!);
    return sim.passengers[0].moodLog.find((e) => e.reason === 'lineJumped')?.delta ?? 0;
  };
  expect(loss([])).toBeLessThan(loss(['needsTime']));
  expect(loss(['needsTime'])).toBeLessThan(0);
  expect(loss([], LINE_JUMP.noticedAfter - 1)).toBe(0); // practically arrived together
});

test('someone who answers the wrong call is sent back and still boards', () => {
  const seats = ['1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B'];
  let sentBack = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const sim = runWatched(createSim(tinyFlight(seats.map((seat) => ({ seat, traits: ['hoverer'] })), seed), rowFirst(1)));
    sentBack += count(sim, 'wrongGroup');
    expect(sim.seatedCount).toBe(8);
  }
  expect(sentBack).toBeGreaterThan(0);
});

test('a child walks directly behind their adult', () => {
  const kid: Passenger['look'] = { body: 'small', skin: 0, hair: 0, hairStyle: 'short', top: 0 };
  const people = ['1A', '2A', '2B', '3A', '3B', '4A'].map((seat) => ({ seat }));
  const flight = tinyFlight([...people, { seat: '4C', partyId: 1, traits: ['withKids'] }, { seat: '4D', partyId: 1, look: kid, traits: ['withKids'] }]);
  const sim = runWatched(createSim(flight, emptyRulebook()));
  const order = sim.events.filter((e) => e.type === 'scanned').map((e) => e.passengerId);
  expect(order.indexOf(7)).toBe(order.indexOf(6) + 1);
});

test('a missed departure is announced once and the sim gives up in the end', () => {
  const flight = { ...tinyFlight([{ seat: '1A' }, { seat: '1B', arrivesAt: 9999 }]), departsAt: 30 };
  const sim = runToEnd(createSim(flight, emptyRulebook()));
  expect(count(sim, 'departureMissed')).toBe(1);
  expect(sim.finishedAt).toBeCloseTo(120, 5);
  expect(sim.seatedCount).toBe(1);
});

test('402 passengers stay well under 2 ms a tick', () => {
  const sim = createSim(stressFlight(), emptyRulebook());
  const start = performance.now();
  for (let i = 0; i < 6000; i++) stepSim(sim);
  expect((performance.now() - start) / 6000).toBeLessThan(2);
});
