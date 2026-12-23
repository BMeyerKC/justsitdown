import { describe, expect, test } from 'vitest';
import { createSim, runToEnd, stepSim } from './engine.ts';
import { hoverPoint } from './engine/gate.ts';
import type { Internal } from './engine/state.ts';
import { puzzles, regionalFlight, stressFlight } from './flights.ts';
import { emptyRulebook } from './rules.ts';
import { BODY_GAP, BOOSTS, BUBBLE, CLOCK_RATE, GATHER, LINE_JUMP, SECONDS, TICK } from './tuning.ts';
import type { BagRules, CarryOn, Flight, Passenger, RuleCard, Rulebook, Sim } from './types.ts';
import { makeWorld, type PlaneConfig } from './world.ts';

const bag = (size: CarryOn['size'], looksBig = false): CarryOn => ({ size, looksBig, color: 0 });

/** A four-row plane with only the listed passengers, all at the gate from the start. */
function tinyFlight(people: (Partial<Omit<Passenger, 'seat'>> & { seat: string })[], seed = 1, restrooms?: PlaneConfig['restrooms']): Flight {
  const world = makeWorld({ rows: 4, left: ['A', 'B'], right: ['C', 'D'], restrooms });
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
    moodFloor: 50, starSpareSeconds: 0, starMood: 0, maxCards: 5, brief: '', bagRules: [],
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
  expect(mostBubbles).toBeLessThanOrEqual(BUBBLE.atOnce + 2); // coat folders and rejected bags always get their line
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
    'frequent flyers first': rules([{ who: [{ kind: 'trait', trait: 'frequentFlyer' }], action: { kind: 'first' } }]),
    'families and extra time first, strict bags': rules([
      { who: [{ kind: 'trait', trait: 'withKids' }], action: { kind: 'first' } },
      { who: [{ kind: 'trait', trait: 'needsTime' }], action: { kind: 'first' } },
    ], { sizer: true, carryOnLimit: 25, ownRowOnly: true }),
    'front to back, own row only': { ...byRows([1, 4, 7, 10]), bags: { sizer: false, carryOnLimit: 20, ownRowOnly: true } },
  };
  test.each(Object.entries(books))('%s', (name, book) => {
    let cutIns = 0;
    for (const seed of [1, 2, 3, 4]) {
      const flight = regionalFlight(seed);
      const strays = new Set<string>();
      let read = 0;
      const sim = runWatched(createSim(flight, book), (s) => {
        const { line } = s.internal as Internal;
        for (; read < s.events.length; read++) {
          const { type, passengerId } = s.events[read];
          if (type !== 'cutIn') continue;
          cutIns++;
          const upset = line.slice(0, line.indexOf(passengerId!))
            .filter((i) => s.passengers[i].moodLog.some((e) => e.reason === 'lineJumped' && e.t === s.t));
          expect(upset).toEqual([]); // still ahead, so nobody passed them
        }
        line.forEach((i, k) => {
          const { adult } = minds(s)[i];
          if (adult === null || !line.includes(adult)) return;
          const between = line.slice(line.indexOf(adult) + 1, k);
          if (k < line.indexOf(adult) || between.some((j) => minds(s)[j].adult !== adult)) strays.add(`${i} is not behind ${adult}`);
        });
      });
      expect([...strays]).toEqual([]);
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
    if (name === 'frequent flyers first') expect(cutIns).toBeGreaterThan(0);
  });
});

test.each([true, false])('restroom cutoff is checked at the moment of leaving (before sitting: %s)', (goesFirst) => {
  const board = (departsAt = 400) => {
    const flight = tinyFlight([{ seat: '1A', traits: ['restroomRunner'] }, { seat: '4D', arrivesAt: 65 }]);
    flight.departsAt = departsAt;
    const sim = createSim(flight, emptyRulebook());
    minds(sim)[0].goesFirst = goesFirst;
    return runToEnd(sim);
  };
  const decision = board().events.find((event) => event.type === 'restroom')!.t;
  const departure = decision + 5 * 60 / CLOCK_RATE;
  expect(count(board(departure), 'restroom')).toBe(1);

  const late = board(departure - TICK);
  expect(count(late, 'restroom')).toBe(0);
  expect(late.seatedCount).toBe(2);
  expect(count(late, 'seated')).toBe(2);
  expect(late.passengers.flatMap((p) => p.moodLog.filter((e) => e.reason === 'holdingIt'))).toEqual([
    { t: decision, reason: 'holdingIt', delta: -1 },
  ]);
});

describe('restrooms', () => {
  const runner = (seat: string) => ({ seat, traits: ['restroomRunner' as const] });
  const latecomer = { seat: '2D', arrivesAt: 65 }; // keeps the boarding going until the runners are back
  /** Which restroom each passenger went to. */
  const visits = (sim: Sim) => {
    const used = new Map<number, number>();
    runWatched(sim, (s) => s.passengers.forEach((p) => p.phase === 'inRestroom' && used.set(p.id, p.restroom!)));
    expect(sim.seatedCount).toBe(sim.passengers.length);
    return used;
  };

  test.each([true, false])('runners take the closest one, in front of them or behind (before sitting: %s)', (goesFirst) => {
    const sim = createSim(tinyFlight([runner('1A'), runner('4D'), latecomer], 1, { 0: ['left'], 4: ['right'] }), emptyRulebook());
    for (const mind of minds(sim)) mind.goesFirst = goesFirst;
    expect([...visits(sim)].sort()).toEqual([[0, 0], [1, 1]]);
  });

  test('runners take a free one when the closest is busy', () => {
    const sim = createSim(tinyFlight([runner('4B'), runner('4C'), latecomer], 1, { 4: ['left', 'right'] }), emptyRulebook());
    for (const mind of minds(sim)) Object.assign(mind, { goesFirst: false, restroomDelay: 12 });
    expect(new Set(visits(sim).values()).size).toBe(2);
  });

  test('a queue for the one by the door does not stop the boarding', () => {
    const seats = [1, 2, 3, 4].flatMap((row) => ['A', 'B', 'C', 'D'].map((letter) => `${row}${letter}`));
    for (const seed of [1, 2, 3]) {
      const flight = tinyFlight(seats.map((seat, i) => (i < 6 ? runner(seat) : { seat, arrivesAt: 2 * i })), seed, { 0: ['left'] });
      const sim = createSim(flight, emptyRulebook());
      let passed = 0;
      let before: (number | null)[] = [];
      const door = flight.world.restrooms[0];
      const watched = runWatched(sim, (s) => {
        const waiting = s.passengers.some((p) => p.phase === 'toRestroom' && minds(s)[p.id].dir === 0 && !minds(s)[p.id].inSeat);
        for (const { id, s: now } of s.passengers) if (waiting && now !== null && before[id] !== null && before[id]! <= door.s && now > door.s) passed++;
        before = s.passengers.map((p) => p.s);
      });
      expect(watched.seatedCount).toBe(seats.length);
      expect(passed).toBeGreaterThan(0);
    }
  });

  test('nobody leaves their seat on a plane without one', () => {
    const sim = runWatched(createSim(tinyFlight([runner('1A'), latecomer], 1, {}), emptyRulebook()));
    expect(count(sim, 'restroom')).toBe(0);
    expect(sim.passengers[0].moodLog.map((e) => e.reason)).toContain('holdingIt');
  });

  test.each(puzzles.map((build) => [build().name, build().world] as const))('%s has room for each of them', (_, world) => {
    const inside = [...world.restrooms.map((r) => r.area), ...world.galleys];
    for (const { x, y, w, h } of inside) {
      for (const seat of world.seats) expect(seat.x + 0.45 <= x || seat.x - 0.45 >= x + w || seat.y <= y || seat.y >= y + h).toBe(true);
      for (const bin of world.bins) expect(bin.x + bin.length / 2 <= x || bin.x - bin.length / 2 >= x + w || bin.y <= y || bin.y >= y + h).toBe(true);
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
    expect(sim.passengers.map((p) => p.bagBin)).toMatchObject([{ row: 1, side: 'left' }, { row: 1, side: 'left' }]);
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

  test('four neighbours share six spaces: three large bags or six small ones', () => {
    const large = (seats: string[]) => runToEnd(createSim(tinyFlight(seats.map((seat) => ({ seat, carryOn: bag(2) }))), emptyRulebook()));
    const sides = (seats: string[]) => large(seats).passengers.map((p) => p.bagBin!.side).sort();
    expect(sides(['1A', '1B', '2A'])).toEqual(['left', 'left', 'left']);
    expect(sides(['1A', '1B', '2A', '2B'])).toEqual(['left', 'left', 'left', 'right']); // the last one tries across the aisle
    const { bins } = makeWorld({ rows: 13, left: ['A', 'B'], right: ['C', 'D'], lastRowLeftOnly: true });
    const spans = (side: string) => bins.filter((b) => b.side === side).map((b) => `${b.row}-${b.lastRow}:${b.capacity}`).slice(0, 3);
    expect(spans('left')).toEqual(['1-1:3', '2-3:6', '4-5:6']);
    expect(spans('right')).toEqual(['1-2:6', '3-4:6', '5-6:6']);
  });

  test('a large bag that is still on its way to a bin does not slow down the one going in', () => {
    const { stowLarge, tightFit } = SECONDS;
    for (let seed = 1; seed <= 20; seed++) {
      const flight = tinyFlight([{ seat: '3A', carryOn: bag(2) }, { seat: '1A', carryOn: bag(2) }], seed);
      for (const bin of flight.world.bins) if (bin.row < 3) bin.capacity = 0;
      let ticks = 0;
      const sim = runWatched(createSim(flight, emptyRulebook()), (s) => {
        ticks += s.passengers.filter((p) => p.phase === 'stowing').length;
      });
      expect(sim.passengers.map((p) => p.bagBin)).toMatchObject([{ row: 3, side: 'left' }, { row: 3, side: 'left' }]);
      expect(Math.abs(ticks * TICK - (2 * stowLarge + tightFit))).toBeLessThan(0.15);
    }
  });

  test('when the own row is full, a bag goes to the nearest row with space', () => {
    const sim = runWatched(createSim(crampedFlight(), emptyRulebook()));
    expect(sim.seatedCount).toBe(4);
    expect(sim.passengers.every((p) => p.bag === 'bin')).toBe(true);
    expect(sim.passengers.map((p) => p.bagBin!.row).sort()).toEqual([1, 1, 3, 3]);
    expect(count(sim, 'binFull')).toBe(2);
  });

  test('with own row only, those bags are carried back to the door instead', () => {
    const sim = runWatched(createSim(crampedFlight(), rules([], { ownRowOnly: true })));
    expect(sim.seatedCount).toBe(4);
    expect(sim.passengers.filter((p) => p.bag === 'hold')).toHaveLength(2);
    expect(count(sim, 'bagRejected')).toBe(2);
  });

  const sneaky = [{ seat: '3A', carryOn: bag(3), traits: ['sneakyBag' as const] }, { seat: '4A', carryOn: bag(1) }];

  test('the sizer takes time only for bags that look large', () => {
    const deskSeconds = (size: CarryOn['size'], sizer: boolean) => {
      let ticks = 0;
      runWatched(createSim(tinyFlight([{ seat: '1A', carryOn: bag(size) }]), rules([], { sizer })), (s) => {
        if (s.passengers[0].phase === 'atDesk' && s.passengers[0].carrying) ticks++;
      });
      return ticks * TICK;
    };
    expect(deskSeconds(1, true)).toBeCloseTo(deskSeconds(1, false));
    for (const size of [2, 3] as const) expect(deskSeconds(size, true) - deskSeconds(size, false)).toBeCloseTo(SECONDS.sizer);
  });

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

test('a window passenger goes in as soon as the seatmate is up, without a further wait', () => {
  let ticks = 0;
  const sim = runWatched(createSim(tinyFlight([{ seat: '1B' }, { seat: '1A', arrivesAt: 15 }]), emptyRulebook()), (s) => {
    ticks += s.passengers[1].phase === 'shuffling' ? 1 : 0;
  });
  expect(sim.events.filter((e) => e.type === 'seatShuffle')).toHaveLength(1);
  expect(Math.abs(ticks * TICK - SECONDS.getUp)).toBeLessThan(0.15);
});

test('a jam is blamed on the folder, not on the people queued behind', () => {
  const people = [
    { seat: '1A', walkSpeed: 1.6, carryOn: bag(2), traits: ['folder', 'hoverer'] satisfies Passenger['traits'] }, // first in line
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

test('a jam keeps time lost on the route apart from time lost in the gate line', () => {
  const heldUp = new Set<string>();
  const sim = runWatched(createSim(regionalFlight(), byRows([1, 4, 7, 10])), (s) => {
    for (const { id, s: along } of s.passengers) {
      const { lost, head } = minds(s)[id];
      if (along !== null && lost > 0) heldUp.add(`${head} held up ${id}`);
    }
  });
  const charged = sim.jams.flatMap((j) => Object.keys(j.aisleSeconds).map((id) => `${j.passengerId} held up ${id}`));
  expect(new Set(charged)).toEqual(heldUp);
  for (const jam of sim.jams) {
    expect(Object.values(jam.delaySeconds).reduce((sum, delay) => sum + delay, 0)).toBeCloseTo(jam.personSeconds);
    for (const id of jam.victims) expect(jam.delaySeconds[id]).toBeGreaterThanOrEqual(jam.aisleSeconds[id] ?? 0);
  }
  expect(sim.jams.some((j) => j.cause !== 'desk' && j.victims.some((id) => !(id in j.aisleSeconds)))).toBe(true);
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
  // Enough people in the first group to keep the second one waiting for its call.
  const people = [1, 2, 3, 4].flatMap((row) => ['A', 'B', 'C', 'D'].map((letter) => (
    { seat: `${row}${letter}`, traits: row === 4 ? ['hoverer' as const] : [] })));
  const order = rules([{ who: [{ kind: 'rows', from: 1, to: 3 }], action: { kind: 'first' } }]);
  let sentBack = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const sim = runWatched(createSim(tinyFlight(people, seed), order));
    sentBack += count(sim, 'wrongGroup');
    expect(sim.seatedCount).toBe(people.length);
  }
  expect(sentBack).toBeGreaterThan(0);
});

describe('the next group', () => {
  /** Who stood by the desk without being a Hoverer, and which group had been called when they first did. */
  const gathered = (rulebook: Rulebook, seed?: number) => {
    const seen = new Map<number, number>();
    const sim = runWatched(createSim(regionalFlight(seed), rulebook), ({ passengers, flight, calledGroup }) => {
      for (const { id, phase } of passengers) {
        if (phase === 'hovering' && !flight.crowd[id].traits.includes('hoverer') && !seen.has(id)) seen.set(id, calledGroup);
      }
    });
    return { sim, seen };
  };

  test.each([undefined, 5, 18])('gathers by the desk once the group before it is called (crowd %s)', (seed) => {
    const { sim, seen } = gathered(byRows([10, 7, 4, 1]), seed);
    expect(seen.size).toBeGreaterThan(3);
    for (const [id, called] of seen) {
      expect(sim.plan.groupIndexOf[id]).toBe(called + 1);
      expect(sim.flight.crowd[id].traits).not.toContain('withKids');
      expect(sim.flight.crowd[id].traits).not.toContain('needsTime');
    }
    expect(sim.seatedCount).toBe(sim.passengers.length);
  });

  test('is about half standing when its call comes', () => {
    let standing = 0;
    let everyone = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { sim, seen } = gathered(byRows([10, 7, 4, 1]), seed);
      standing += seen.size;
      everyone += sim.plan.groupIndexOf.filter((g) => g > 0).length;
    }
    expect(standing / everyone).toBeGreaterThan(0.4);
    expect(standing / everyone).toBeLessThan(0.6);
  });

  test('goes to the desk without sitting down first when it gets to the gate late', () => {
    const sim = createSim(regionalFlight(), byRows([10, 7, 4, 1]));
    let straight = 0;
    let before: string[] = [];
    runWatched(sim, ({ passengers }) => {
      straight += passengers.filter((p, i) => p.phase === 'hovering' && before[i] === 'entering').length;
      before = passengers.map((p) => p.phase);
    });
    expect(straight).toBeGreaterThan(0);
  });

  test('does not exist when everyone boards together', () => {
    expect(gathered(emptyRulebook()).seen.size).toBe(0);
  });

  test('sets off as soon as it is called', () => {
    const sim = createSim(regionalFlight(), windowsFirst);
    let standing: number[] = [];
    while (sim.calledGroup < 1) {
      standing = sim.passengers.filter((p) => p.phase === 'hovering' && !sim.flight.crowd[p.id].traits.includes('hoverer')).map((p) => p.id);
      stepSim(sim);
    }
    expect(standing.length).toBeGreaterThan(0);
    const { callDoneAt } = sim.internal as Internal;
    while (sim.t < callDoneAt + 2 * TICK) stepSim(sim);
    for (const id of standing) expect(sim.passengers[id].phase).not.toBe('hovering');
  });

  test('keeps to its own space, off the desk and out of the line', () => {
    const { lounge, desk } = regionalFlight().world;
    for (let slot = 0; slot < 6 + GATHER.max; slot++) {
      const sim = createSim(regionalFlight(), emptyRulebook());
      sim.t = sim.flight.boardingOpensAt;
      const { x, y } = hoverPoint(sim, slot);
      expect(x > lounge.x + 0.3 && x < desk.x - 0.2 && y < lounge.y + lounge.h).toBe(true);
    }
  });
});

test.each(puzzles.map((build) => [build().name, build()] as const))('the crowd by the desk stays inside the lounge on %s', (_, flight) => {
  const sim = createSim(flight, emptyRulebook());
  const { lounge, desk, spots } = flight.world;
  const people = flight.crowd.filter((p) => p.traits.includes('hoverer')).length + GATHER.max;
  for (const t of [0, flight.boardingOpensAt]) {
    sim.t = t;
    // Before boarding opens only the Hoverers are there.
    for (let slot = 0; slot < (t ? people : people - GATHER.max); slot++) {
      const { x, y } = hoverPoint(sim, slot);
      expect(x).toBeGreaterThan(lounge.x + 0.3);
      expect(x).toBeLessThan(desk.x - 0.2);
      expect(y).toBeLessThan(lounge.y + lounge.h);
      expect(Math.min(...spots.map((s) => Math.hypot(s.x - x, s.y - y)))).toBeGreaterThan(BODY_GAP);
    }
  }
});

test('a child walks directly behind their adult', () => {
  const kid: Passenger['look'] = { body: 'small', skin: 0, hair: 0, hairStyle: 'short', top: 0 };
  const people = ['1A', '2A', '2B', '3A', '3B', '4A'].map((seat) => ({ seat }));
  const flight = tinyFlight([...people, { seat: '4C', partyId: 1, traits: ['withKids'] }, { seat: '4D', partyId: 1, look: kid, traits: ['withKids'] }]);
  const sim = runWatched(createSim(flight, emptyRulebook()));
  const order = sim.events.filter((e) => e.type === 'scanned').map((e) => e.passengerId);
  expect(order.indexOf(7)).toBe(order.indexOf(6) + 1);
});

test('an adult who gets up first waits for their child before joining the line', () => {
  for (const seed of [1660, 1710]) {
    const sim = runToEnd(createSim(regionalFlight(seed), emptyRulebook()));
    const order = sim.events.filter((e) => e.type === 'scanned').map((e) => e.passengerId!);
    const children = minds(sim).flatMap(({ adult }, child) => (adult === null ? [] : [{ child, adult }]));
    expect(children.length).toBeGreaterThan(0);
    for (const { child, adult } of children) expect(order.indexOf(child)).toBe(order.indexOf(adult) + 1);
  }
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

describe('boosts', () => {
  const got = (sim: Sim, id: number) => sim.passengers[id].moodLog.map((e) => e.reason).filter((r) => BOOSTS.includes(r));
  const board = (people: Parameters<typeof tinyFlight>[0], rulebook: Rulebook) =>
    runToEnd(createSim({ ...tinyFlight(people), boardingOpensAt: 20 }, rulebook));
  const latecomer = { arrivesAt: LINE_JUMP.noticedAfter };

  test('a fair turn goes to people who came early and board before latecomers', () => {
    const people = [{ seat: '1A' }, { seat: '2A', ...latecomer }];
    expect(got(board(people, rowFirst(1)), 0)).toContain('fairTurn');
    expect(got(board(people, rowFirst(2)), 0)).not.toContain('fairTurn');
    expect(got(board(people, emptyRulebook()), 0)).not.toContain('fairTurn'); // nobody chose that order
  });

  test('watching a latecomer go first spoils a fair turn, unless they had an obvious reason', () => {
    const order = byRows([1, 2, 3]);
    order.cards.forEach((c, i) => (c.who = [{ kind: 'rows', from: i + 1, to: i + 1 }]));
    const middle = (traits: Passenger['traits']) =>
      got(board([{ seat: '1A', ...latecomer, traits }, { seat: '2A' }, { seat: '3A', ...latecomer }], order), 1);
    expect(middle([])).not.toContain('fairTurn');
    expect(middle(['needsTime'])).toContain('fairTurn');
  });

  test('those with an obvious reason like to be called ahead of the crowd', () => {
    const people = [{ seat: '1A', traits: ['needsTime' as const] }, { seat: '2A' }, { seat: '3A' }];
    expect(got(board(people, rowFirst(1)), 0)).toContain('lookedAfter');
    expect(got(board(people, rowFirst(1)), 1)).not.toContain('lookedAfter');
    expect(got(board(people, rowFirst(2)), 0)).not.toContain('lookedAfter');
    expect(got(board(people, emptyRulebook()), 0)).not.toContain('lookedAfter');
  });

  test('a clear run is for people whom nobody held up', () => {
    const sim = board([{ seat: '1A', traits: ['folder', 'hoverer'] }, { seat: '4A', walkSpeed: 2 }], emptyRulebook());
    expect(got(sim, 0)).toContain('clearRun');
    expect(got(sim, 1)).not.toContain('clearRun');
  });

  test('an easy stow is above the own row, and not beside another large bag', () => {
    const stows = (people: Parameters<typeof tinyFlight>[0]) => {
      const sim = board(people, emptyRulebook());
      return people.filter((_, i) => got(sim, i).includes('easyStow')).length;
    };
    expect(stows([{ seat: '1A', carryOn: bag(1) }, { seat: '1B', carryOn: bag(2) }])).toBe(2);
    expect(stows([{ seat: '1A', carryOn: bag(2) }, { seat: '1B', carryOn: bag(2) }])).toBeLessThan(2);
    expect(stows([{ seat: '4A', carryOn: bag(2), traits: ['binHog'] }])).toBe(0);
    expect(stows([{ seat: '1A' }])).toBe(0);
  });
});

test('there is a place for everyone, and no two are on top of each other', () => {
  for (const { world } of [regionalFlight(), stressFlight()]) {
    const { spots, lounge } = world;
    expect(spots).toHaveLength(world.seats.length);
    spots.forEach((a, i) => {
      expect(a.x > lounge.x && a.x < lounge.x + lounge.w && a.y > lounge.y && a.y < lounge.y + lounge.h).toBe(true);
      for (const b of spots.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.5);
    });
  }
});

test.each([undefined, 5, 9, 18, 35, 40])('people walk around the chairs and the desk, not over them (crowd %s)', (seed) => {
  const { desk, spots } = regionalFlight(seed).world;
  const chairs = spots.filter((s) => s.kind === 'chair');
  const onBack = (x: number, y: number) => chairs.some((c) => {
    const [cos, sin] = [Math.cos(c.heading), Math.sin(c.heading)];
    const ahead = (x - c.x) * cos + (y - c.y) * sin;
    return Math.abs(ahead + 0.36) < 0.1 && Math.abs((y - c.y) * cos - (x - c.x) * sin) < 0.3;
  });
  let climbed = 0;
  for (const book of [byRows([10, 7, 4, 1]), emptyRulebook()]) {
    runWatched(createSim(regionalFlight(seed), book), ({ passengers }) => {
      for (const { phase, x, y } of passengers) {
        if (phase !== 'entering' && phase !== 'lining' && phase !== 'roaming') continue;
        if (onBack(x, y)) climbed++;
        if (x > desk.x && x < desk.x + desk.w && y > desk.y && y < desk.y + desk.h) climbed++;
      }
    });
  }
  expect(climbed).toBe(0);
});

test('people do things while they wait, and still make their flight', () => {
  const seen = new Set<string>();
  for (const seed of [3, 7, 11]) {
    const sim = createSim(regionalFlight(seed), byRows([10, 7, 4, 1]));
    const cups = sim.passengers.filter((p) => p.cup).map((p) => p.id);
    expect(cups).toEqual(sim.flight.crowd.filter((p) => p.traits.includes('restroomRunner')).map((p) => p.id));
    runWatched(sim, ({ passengers }) => {
      for (const { phase, outing } of passengers) {
        expect(outing !== null).toBe(phase === 'roaming');
        if (outing) seen.add(outing);
      }
      expect(passengers.filter((p) => p.outing === 'charge').length).toBeLessThanOrEqual(2);
    });
    expect(sim.seatedCount).toBe(50);
    expect(sim.passengers.filter((p) => p.cup).length).toBeGreaterThan(cups.length);
  }
  expect([...seen].sort()).toEqual(['call', 'charge', 'coffee', 'laps']);
});
