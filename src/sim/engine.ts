import { stepAisle } from './engine/aisle.ts';
import { findPlace, hoverPoint, stepGate } from './engine/gate.ts';
import { emit, type Internal, type Mind } from './engine/state.ts';
import { makeRng } from './rng.ts';
import { adultOf, compileRulebook } from './rules.ts';
import { GATHER, GIVE_UP_AFTER, HOVERER_JUMP_CHANCE, MOOD, OUTINGS, RESTROOM_DELAY, CALL, TICK } from './tuning.ts';
import type { Flight, Outing, Passenger, Rulebook, Sim } from './types.ts';
import { seatOf } from './world.ts';

function habitOf(p: Passenger, adult: number | null, roll: number): Outing | null {
  if (adult !== null) return 'laps';
  if (p.traits.some((t) => t === 'needsTime' || t === 'restroomRunner' || t === 'hoverer')) return null;
  const { coffeeChance, chargeChance, callChance } = OUTINGS;
  if (roll < coffeeChance) return 'coffee';
  if (roll < coffeeChance + chargeChance) return 'charge';
  return roll < coffeeChance + chargeChance + callChance ? 'call' : null;
}

export function createSim(flight: Flight, rulebook: Rulebook): Sim {
  const { world, crowd } = flight;
  const plan = compileRulebook(rulebook, flight);
  const rng = makeRng(flight.seed);
  const adults = crowd.map((p) => adultOf(p, crowd));
  const gatherRng = makeRng(flight.seed + 310); // apart, so that crowds stay the same people. The offset was picked along with the seeds in flights.ts.
  let hoverers = 0;

  const seats = crowd.map((p) => seatOf(world, p));
  const minds = crowd.map((p, i): Mind => {
    // Always the same draws per passenger, so a rule change never changes who people are.
    const rolls = { jump: rng.next(), jumpTo: rng.next(), rise: rng.next(), spot: rng.next(), first: rng.next(), delay: rng.next(), habit: rng.next(), out: rng.next() };
    const gather = { roll: gatherRng.next(), delay: gatherRng.next() };
    const hoverer = p.traits.includes('hoverer');
    const staysSeated = hoverer || p.traits.includes('withKids') || p.traits.includes('needsTime');
    const adult = adults[i];
    const group = plan.groupIndexOf[i];
    const family = crowd.filter((_, j) => (adults[j] ?? j) === (adult ?? i));
    const jumps = family.length === 1 && group > 0
      && rolls.jump < Math.max(plan.confusion, hoverer ? HOVERER_JUMP_CHANCE : 0);
    return {
      group,
      speed: Math.min(...family.map((q) => q.walkSpeed)),
      adult,
      jumpAt: jumps ? Math.floor(rolls.jumpTo * group) : -1,
      riseDelay: hoverer ? 0 : CALL.riseDelayMax * rolls.rise,
      riseAt: null,
      late: false,
      cut: false,
      wronged: false,
      spotRoll: rolls.spot,
      spot: -1,
      way: [],
      hoverSlot: hoverer ? hoverers++ : -1,
      gatherDelay: !staysSeated && gather.roll < GATHER.chance ? gather.delay * GATHER.within : null,
      gatherAt: null,
      habit: world.services && habitOf(p, adult, rolls.habit),
      outAt: p.arrivesAt + rolls.out * OUTINGS.startWithin,
      leg: 0,
      qs: 0,
      desk: 'scan',
      dir: 1,
      want: 1,
      goal: 0,
      lat: 0,
      hogRow: p.traits.includes('binHog') && !rulebook.bags.ownRowOnly && p.carryOn !== null && p.carryOn.size < 3 ? seats[i].aisle.entryRow : 0,
      bin: -1,
      forcing: false,
      personal: p.personalItem,
      fold: p.traits.includes('folder'),
      goesFirst: rolls.first < 0.5,
      needsRestroom: p.traits.includes('restroomRunner'),
      restroomDelay: RESTROOM_DELAY.min + rolls.delay * (RESTROOM_DELAY.max - RESTROOM_DELAY.min),
      restroomAt: null,
      inSeat: false,
      errand: 'findingBin',
      squeezedBy: -1,
      lost: 0,
      head: -1,
      blockedFor: 0,
      jumpLoss: 0,
      spokeAt: -Infinity,
      running: {},
    };
  });

  const internal: Internal = {
    tick: 0,
    minds,
    seatOf: seats,
    binAt: world.paths.map(() => []),
    spotTaken: world.spots.map(() => false),
    line: [],
    coffeeLine: [],
    charging: [-1, -1],
    pacers: 0,
    cutAt: -1,
    cutRoom: 0,
    callDoneAt: 0,
    lane: [],
    tailS: Infinity,
    restroomUser: world.restrooms.map(() => -1),
    jamIndex: new Map(),
    bubbleEnds: [],
    said: {},
    rolls: 0,
    missed: false,
  };
  world.bins.forEach((bin, i) => {
    for (let row = bin.row; row <= bin.lastRow; row++) (internal.binAt[bin.aisle][row] ??= { left: -1, right: -1 })[bin.side] = i;
  });

  const sim: Sim = {
    flight,
    rulebook,
    plan,
    t: 0,
    carryOnsAboard: 0,
    passengers: crowd.map((p) => ({
      id: p.id,
      phase: 'away',
      busySince: 0,
      busyUntil: 0,
      x: world.entrance.x,
      y: world.entrance.y,
      heading: Math.PI,
      mood: MOOD.start,
      moodLog: [],
      carrying: p.carryOn !== null,
      bag: p.carryOn ? 'withOwner' : 'none',
      bagBin: null,
      s: null,
      blockedBy: null,
      restroom: null,
      outing: null,
      cup: p.traits.includes('restroomRunner'), // a clue for whoever pays attention
      bubble: null,
      scannedAt: null,
      seatedAt: null,
    })),
    binUsed: world.bins.map(() => 0),
    calledGroup: -1,
    announcement: null,
    seatedCount: 0,
    events: [],
    jams: [],
    finishedAt: null,
    internal,
  };

  for (const p of crowd) {
    if (p.arrivesAt > 0) continue;
    findPlace(sim, internal, p.id);
    const st = sim.passengers[p.id];
    const { spot, hoverSlot } = minds[p.id];
    const { x, y } = hoverSlot >= 0 ? hoverPoint(sim, hoverSlot) : world.spots[spot];
    st.x = x;
    st.y = y;
    st.heading = hoverSlot >= 0 ? Math.PI / 2 : world.spots[spot].heading;
    minds[p.id].way = []; // already there
    if (hoverSlot < 0) {
      st.phase = 'waiting';
      if (world.spots[spot].kind === 'chair') st.gateChair = world.spots[spot];
    }
  }
  return sim;
}

/** Advances the sim by exactly one TICK. Does nothing once finishedAt is set. */
export function stepSim(sim: Sim): void {
  if (sim.finishedAt !== null) return;
  const w = sim.internal as Internal;
  sim.t = ++w.tick * TICK;
  stepAisle(sim, w);
  stepGate(sim, w);

  if (sim.seatedCount === sim.passengers.length) {
    emit(sim, 'allSeated', null);
    sim.finishedAt = sim.t;
    return;
  }
  if (!w.missed && sim.t >= sim.flight.departsAt) {
    w.missed = true;
    emit(sim, 'departureMissed', null);
  }
  if (sim.t >= sim.flight.departsAt + GIVE_UP_AFTER) sim.finishedAt = sim.t;
}

/** Steps until the sim finishes. */
export function runToEnd(sim: Sim): Sim {
  while (sim.finishedAt === null) stepSim(sim);
  return sim;
}
