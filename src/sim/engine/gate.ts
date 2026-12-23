// Everything before the jet bridge: waiting, calls, the line and the desk.
import { pointAt } from '../geometry.ts';
import { ARRIVED_AT_LINE, BODY_GAP, CALL, CUT_IN, ELBOW_ROOM, GATHER, LINE_JUMP, MOOD, OUTINGS, RUN_FACTOR, SECONDS, TICK } from '../tuning.ts';
import type { Point, Sim } from '../types.ts';
import { announce } from '../voice.ts';
import { charge, cheer, emit, EPS, feel, has, type Internal, moveBody, roll, speak, startTimer } from './state.ts';

export function stepGate(sim: Sim, w: Internal): void {
  const { flight, t } = sim;
  stepCalls(sim, w);

  const lining: number[] = [];
  const crowdAt = bucketCrowd(sim);
  for (const st of sim.passengers) {
    const m = w.minds[st.id];
    if (st.phase === 'away') {
      if (t >= flight.crowd[st.id].arrivesAt) arrive(sim, w, st.id);
      continue;
    }
    if (st.scannedAt !== null) continue;
    if (t >= flight.boardingOpensAt) feel(sim, w, st.id, 'waiting', MOOD.waitingPerSecond * TICK);
    if (st.phase === 'entering' || st.phase === 'waiting' || st.phase === 'roaming' || st.phase === 'hovering') {
      const pouring = st.outing === 'coffee' && st.busyUntil > t; // nobody leaves without it
      if (m.riseAt !== null && t >= m.riseAt && !pouring) {
        joinCall(sim, w, st.id);
      } else if (st.phase === 'roaming') {
        stepOuting(sim, w, crowdAt, st.id);
      } else if ((st.phase === 'waiting' || st.phase === 'entering') && m.gatherAt !== null && t >= m.gatherAt) {
        gather(sim, w, st.id);
      } else if (st.phase === 'waiting' && m.habit && m.riseAt === null && t >= m.outAt) {
        startOuting(sim, w, st.id, flight.world.spots[m.spot].way.toReversed());
      } else if (st.phase === 'hovering') {
        const spot = hoverPoint(sim, m.hoverSlot);
        walk(sim, w, crowdAt, st.id, spot);
        if (roll(sim, w) < 0.25 * TICK) speak(sim, w, st.id, 'hovering');
      } else if (st.phase === 'entering' && walk(sim, w, crowdAt, st.id, flight.world.spots[m.spot])) {
        st.phase = 'waiting';
        st.heading = flight.world.spots[m.spot].heading;
      }
    }
    if (st.phase === 'lining') lining.push(st.id);
  }
  const queueing = [...lining, ...w.line];
  if (queueing.length > 0 && roll(sim, w) < 0.4 * TICK) {
    speak(sim, w, queueing[Math.floor(roll(sim, w) * queueing.length)], 'queueing');
  }
  stepLine(sim, w);
  stepDesk(sim, w);
  stepLining(sim, w, crowdAt, lining);
}

function arrive(sim: Sim, w: Internal, i: number): void {
  const m = w.minds[i];
  emit(sim, 'arrived', i);
  if (has(sim, i, 'sprinter')) {
    feel(sim, w, i, 'rushed', MOOD.rushed);
    speak(sim, w, i, 'sprinting');
  }
  if (m.group <= sim.calledGroup || (m.jumpAt >= 0 && m.jumpAt === sim.calledGroup)) {
    m.late = true;
    sim.passengers[i].phase = 'lining';
  } else {
    findPlace(sim, w, i);
    // Coffee and running about come before sitting down. The rest waits until they have a chair.
    if (m.habit === 'coffee' || m.habit === 'laps') startOuting(sim, w, i, []);
  }
}

/** Where people pass the desk, so that nobody walks over it. */
const roundDesk = ({ flight: { world: { desk } } }: Sim): Point => ({ x: desk.x + desk.w / 2, y: desk.y - 1 });

/** Heads for a free spot, or for the desk area if this passenger hovers. */
export function findPlace(sim: Sim, w: Internal, i: number): void {
  const m = w.minds[i];
  const st = sim.passengers[i];
  if (m.hoverSlot >= 0) {
    st.phase = 'hovering';
    emit(sim, 'hovering', i);
    return;
  }
  st.phase = 'entering';
  const { spots } = sim.flight.world;
  const free = spots.map((_, k) => k).filter((k) => !w.spotTaken[k]);
  const chairs = free.filter((k) => spots[k].kind === 'chair');
  const options = chairs.length > 0 ? chairs : free;
  const { partyId } = sim.flight.crowd[i];
  const friend = partyId === null ? undefined
    : sim.flight.crowd.find((p) => p.id !== i && p.partyId === partyId && w.minds[p.id].spot >= 0);
  if (friend) {
    const near = spots[w.minds[friend.id].spot];
    const far = (k: number) => Math.hypot(spots[k].x - near.x, spots[k].y - near.y);
    m.spot = options.reduce((best, k) => (far(k) < far(best) ? k : best), options[0]);
  } else {
    m.spot = options[Math.floor(m.spotRoll * options.length)];
  }
  w.spotTaken[m.spot] = true;
  m.way = [...spots[m.spot].way];
  if (st.y > roundDesk(sim).y) m.way.unshift(roundDesk(sim)); // sent back from the line
}

const hoverers = ({ flight: { crowd } }: Sim): number => crowd.filter((p) => p.traits.includes('hoverer')).length;

/** Stands by the desk instead of in a chair or on the way to one, if there is still room. */
function gather(sim: Sim, w: Internal, i: number): void {
  const m = w.minds[i];
  m.gatherAt = null;
  const slot = Array.from({ length: GATHER.max }, (_, k) => hoverers(sim) + k).find((k) => w.minds.every((o) => o.hoverSlot !== k));
  if (slot === undefined) return;
  w.spotTaken[m.spot] = false;
  const { way } = sim.flight.world.spots[m.spot];
  const before = m.way.length - way.length; // points still to pass before the way to the chair begins
  m.way = before > 0 ? m.way.slice(0, before) : way.slice(0, -before).reverse();
  if (sim.passengers[i].x > roundDesk(sim).x) m.way.push(roundDesk(sim)); // and not through the line
  m.spot = -1;
  m.hoverSlot = slot;
  sim.passengers[i].phase = 'hovering';
}

/** Hoverers clump beside the head of the line and creep closer until boarding opens. The next group gathers behind them. */
export function hoverPoint(sim: Sim, slot: number): Point {
  const { hover } = sim.flight.world;
  const deep = Math.max(3, Math.ceil((hoverers(sim) + GATHER.max) / 6)); // six columns fit between the wall and the desk
  const uneven = slot < hoverers(sim) ? 0 : 0.1; // the next group does not stand in neat rows
  const back = 1 - Math.min(1, sim.t / Math.max(TICK, sim.flight.boardingOpensAt));
  return {
    x: hover.x - 0.3 - Math.floor(slot / deep) * BODY_GAP - 1.6 * back + uneven * Math.sin(7 * slot),
    y: hover.y + ((slot % deep) - (deep - 2)) * BODY_GAP - 0.9 * back + uneven * Math.sin(11 * slot),
  };
}

function joinCall(sim: Sim, w: Internal, i: number): void {
  const m = w.minds[i];
  m.riseAt = null;
  if (!has(sim, i, 'hoverer')) m.hoverSlot = -1; // if sent back, they sit down again
  if (m.spot >= 0) {
    w.spotTaken[m.spot] = false;
    const { way } = sim.flight.world.spots[m.spot];
    if (sim.passengers[i].phase === 'roaming') m.way = leaveOuting(sim, w, i);
    else m.way = way.slice(0, Math.max(0, way.length - m.way.length)).reverse(); // back out past the points already passed
  }
  if (sim.passengers[i].x < roundDesk(sim).x) m.way.push(roundDesk(sim));
  m.spot = -1;
  sim.passengers[i].phase = 'lining';
}

// ---------- Outings ----------

/** As many as fit between the cart and the wall. */
const COFFEE_LINE_MAX = 5;

function startOuting(sim: Sim, w: Internal, i: number, out: Point[]): void {
  const m = w.minds[i];
  const st = sim.passengers[i];
  const { corner, pacing } = sim.flight.world.services!;
  if (m.habit === 'charge') {
    const side = w.charging.indexOf(-1);
    if (side < 0) return; // taken, so they keep an eye on it from their chair
    w.charging[side] = i;
  }
  if (m.habit === 'coffee') {
    if (w.coffeeLine.length >= COFFEE_LINE_MAX) return; // they may try again later
    w.coffeeLine.push(i);
  }
  if (m.habit === 'call') w.pacers++;
  st.phase = 'roaming';
  st.outing = m.habit;
  m.leg = (w.pacers % 2) as 0 | 1;
  st.busyUntil = 0; // set once they get there
  m.way = [...out, st.outing === 'call' ? pacing[m.leg] : corner];
  m.habit = null;
}

function stepOuting(sim: Sim, w: Internal, crowdAt: Map<number, number[]>, i: number): void {
  const m = w.minds[i];
  const st = sim.passengers[i];
  const { coffee, charger, play, pacing, corner } = sim.flight.world.services!;
  const place = w.coffeeLine.indexOf(i);
  const angle = Math.atan2(st.y - play.y, st.x - play.x) + 0.7;
  const to: Point = st.outing === 'coffee' ? { x: coffee.x + place * BODY_GAP, y: coffee.y }
    : st.outing === 'charge' ? { x: charger.x + (w.charging[0] === i ? -0.4 : 0.4), y: charger.y }
    : st.outing === 'laps' ? { x: play.x + 0.85 * Math.cos(angle), y: play.y + 0.6 * Math.sin(angle) }
    : pacing[m.leg];
  const there = walk(sim, w, crowdAt, i, to);

  if (st.outing === 'laps') {
    if (roll(sim, w) < 0.12 * TICK) speak(sim, w, i, 'laps');
    const { adult } = m;
    if (adult !== null && sim.passengers[adult].phase === 'waiting' && roll(sim, w) < 0.08 * TICK) speak(sim, w, adult, 'minding');
    return;
  }
  if (st.outing === 'call') {
    if (st.busyUntil === 0 && m.way.length === 0) startTimer(st, sim.t, OUTINGS.call);
    if (there) m.leg = m.leg === 0 ? 1 : 0;
    if (roll(sim, w) < 0.2 * TICK) speak(sim, w, i, 'call');
  } else if (there && (st.outing === 'charge' || place === 0)) {
    st.heading = -Math.PI / 2;
    if (st.busyUntil === 0) {
      startTimer(st, sim.t, OUTINGS[st.outing!]);
      if (st.outing === 'charge') speak(sim, w, i, 'charge');
    }
  }
  if (st.busyUntil === 0 || sim.t < st.busyUntil) return;
  if (st.outing === 'coffee') {
    st.cup = true;
    speak(sim, w, i, 'coffee');
  }
  const back = st.outing === 'call' ? [] : [corner];
  leaveOuting(sim, w, i);
  st.phase = 'entering';
  m.way = [...back, ...sim.flight.world.spots[m.spot].way];
}

/** Frees their place, and returns the way from there to the walkway. */
function leaveOuting(sim: Sim, w: Internal, i: number): Point[] {
  const m = w.minds[i];
  const st = sim.passengers[i];
  const { corner } = sim.flight.world.services!;
  w.coffeeLine = w.coffeeLine.filter((j) => j !== i);
  w.charging = w.charging.map((j) => (j === i ? -1 : j)) as [number, number];
  st.outing = null;
  st.busyUntil = 0;
  if (m.way.length > 0) return m.way.slice(0, -1); // had not got there yet
  return st.y < corner.y ? [{ x: Math.max(corner.x, st.x), y: corner.y }] : [];
}

function stepCalls(sim: Sim, w: Internal): void {
  const next = sim.calledGroup + 1;
  if (sim.t < sim.flight.boardingOpensAt || next >= sim.plan.groups.length || sim.t < w.callDoneAt) return;
  let left = 0;
  for (const st of sim.passengers) {
    const m = w.minds[st.id];
    if (m.group >= next || st.phase === 'away' || st.scannedAt !== null) continue;
    if (m.riseAt !== null || (st.phase === 'lining' && !m.late) || ++left > CALL.nextAt) return;
  }
  const { label } = sim.plan.groups[next];
  sim.calledGroup = next;
  w.callDoneAt = sim.t + sim.plan.callSeconds;
  sim.announcement = { text: announce(label, next), until: w.callDoneAt };
  emit(sim, 'groupCalled', null);
  for (const st of sim.passengers) {
    const m = w.minds[st.id];
    const waiting = st.phase === 'entering' || st.phase === 'waiting' || st.phase === 'roaming' || st.phase === 'hovering';
    if (waiting && (m.group === next || m.jumpAt === next)) {
      m.riseAt = w.callDoneAt + (st.phase === 'hovering' ? 0 : m.riseDelay);
      m.gatherAt = null; // too late for that now
    } else if (m.group === next + 1 && m.gatherDelay !== null) m.gatherAt = w.callDoneAt + m.gatherDelay;
  }
}

// ---------- Walking in the lounge ----------

const cell = (x: number, y: number) => Math.floor(x) * 1000 + Math.floor(y);

function bucketCrowd(sim: Sim): Map<number, number[]> {
  const buckets = new Map<number, number[]>();
  for (const st of sim.passengers) {
    if (st.phase === 'away' || st.scannedAt !== null) continue;
    const key = cell(st.x, st.y);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(st.id);
    else buckets.set(key, [st.id]);
  }
  return buckets;
}

function pace(sim: Sim, w: Internal, i: number): number {
  return w.minds[i].speed * (has(sim, i, 'sprinter') || sim.passengers[i].outing === 'laps' ? RUN_FACTOR : 1);
}

/** Walks straight at the target, side-stepping bodies in the way. Never loses forward progress, so it always arrives. */
function walk(sim: Sim, w: Internal, crowdAt: Map<number, number[]>, i: number, to: Point): boolean {
  const st = sim.passengers[i];
  const m = w.minds[i];
  if (m.way.length > 0 && Math.hypot(m.way[0].x - st.x, m.way[0].y - st.y) < 0.4) m.way.shift();
  const passing = m.way.length > 0;
  if (passing) to = m.way[0];
  const dx = to.x - st.x;
  const dy = to.y - st.y;
  const d = Math.hypot(dx, dy);
  const step = pace(sim, w, i) * TICK;
  if (d > 0.01) st.heading = Math.atan2(dy, dx);
  const there = d <= step;
  const ux = there ? 0 : dx / d;
  const uy = there ? 0 : dy / d;
  // Between two facing rows there is no room to dodge.
  const { desk, spots } = sim.flight.world;
  // Keep the chair through the reverse trip to its last waypoint, even after releasing the spot.
  if (st.phase === 'entering') {
    const spot = spots[m.spot];
    st.gateChair = !passing && spot?.kind === 'chair' ? spot : undefined;
  } else if (st.gateChair && m.way[0] !== st.gateChair.way.at(-1)) {
    st.gateChair = undefined;
  }
  const amongChairs = st.phase === 'entering' ? m.spot >= 0 && m.way.length < spots[m.spot].way.length : passing && m.way[0].y < roundDesk(sim).y;
  let side = 0;
  if (d > 0.9 && !amongChairs) {
    for (let cx = -1; cx <= 1; cx++) {
      for (let cy = -1; cy <= 1; cy++) {
        for (const j of crowdAt.get(cell(st.x + cx, st.y + cy)) ?? []) {
          if (j === i) continue;
          const ox = sim.passengers[j].x - st.x;
          const oy = sim.passengers[j].y - st.y;
          if (ox * ox + oy * oy > ELBOW_ROOM * ELBOW_ROOM || ox * ux + oy * uy < 0) continue;
          const cross = ux * oy - uy * ox;
          side += cross > 0 || (cross === 0 && i < j) ? -1 : 1;
        }
      }
    }
  }
  side = Math.sign(side);
  const forward = side === 0 ? 1 : 0.8;
  const from = { x: st.x, y: st.y };
  st.x = there ? to.x : st.x + (ux * forward - uy * 0.6 * side) * step;
  st.y = there ? to.y : Math.max(st.y + (uy * forward + ux * 0.6 * side) * step, Math.min(st.y, to.y)); // side-stepping never pushes anyone up into the chairs
  // Nor down into the line, unless that is where they are going.
  if (st.phase !== 'lining') st.y = Math.min(st.y, Math.max(from.y, to.y, roundDesk(sim).y));
  // Nor onto the desk: go along its top, or up its side to get there.
  if (st.x > desk.x && st.x < desk.x + desk.w && st.y > desk.y && st.y < desk.y + desk.h) {
    if (from.y <= desk.y) st.y = from.y;
    else {
      st.x = from.x;
      st.y = from.y - step;
    }
  }
  return there;
}

// ---------- The line ----------

/** Where the next person at the desk can stand, given how far the last one has got into the bridge. */
const frontPlace = (w: Internal) => Math.max(0, BODY_GAP - w.tailS);

function nextPlace(w: Internal): number {
  return w.line.length === 0 ? frontPlace(w) : w.minds[w.line[w.line.length - 1]].qs + BODY_GAP;
}

function joinLine(sim: Sim, w: Internal, i: number): void {
  w.minds[i].qs = nextPlace(w);
  w.line.push(i);
  sim.passengers[i].phase = 'inLine';
}

/** An adult holds their place at the end of the line, or beside it, until their child has got up. */
const awaitsChild = (w: Internal, i: number) => w.minds.some((c) => c.adult === i && c.riseAt !== null);

const preBoards = (sim: Sim, w: Internal, i: number) => sim.plan.groups[w.minds[i].group].label === 'Pre-boarding';

/** Pre-boarders walk past the line and are let in ahead of the first person from a later group, one family at a time. */
function stepCutIns(sim: Sim, w: Internal, crowdAt: Map<number, number[]>, k: number, cutters: number[], children: number[]): void {
  const ahead = w.minds[w.line[k - 1]].qs;
  const beside = (n: number) => {
    const { x, y, heading } = pointAt(sim.flight.world.queue, ahead + n * BODY_GAP);
    return { x: x + Math.sin(heading) * CUT_IN.beside, y: y - Math.cos(heading) * CUT_IN.beside };
  };
  const away = (i: number, to: Point) => Math.hypot(sim.passengers[i].x - to.x, sim.passengers[i].y - to.y);
  const next = beside(1);
  let n = 1;
  // Nearest first. The rest wait behind that one, beside the line.
  for (const i of cutters.toSorted((a, b) => away(a, next) - away(b, next) || a - b)) {
    const kids = children.filter((c) => w.minds[c].adult === i);
    const there = walk(sim, w, crowdAt, i, beside(n));
    for (const c of kids) walk(sim, w, crowdAt, c, besideAdult(sim, w, i));
    if (n === 1 && away(i, next) < CUT_IN.noticedWithin) {
      w.cutAt = w.line[k];
      w.cutRoom = (kids.length + 2) * BODY_GAP;
      if (there && !awaitsChild(w, i) && w.minds[w.cutAt].qs - ahead >= w.cutRoom - EPS) {
        emit(sim, 'cutIn', i, `${w.line.length - k}`);
        w.line.splice(k, 0, i, ...kids);
        annoyPassedOver(sim, w, i);
        [i, ...kids].forEach((j, place) => {
          w.minds[j].qs = ahead + BODY_GAP * (place + 1);
          w.minds[j].cut = true;
          sim.passengers[j].phase = 'inLine';
        });
      }
    }
    n += 1 + kids.length;
  }
}

/** Where a child walks: next to its adult, or to the end of the row that the adult is still coming out of. */
function besideAdult(sim: Sim, w: Internal, adult: number): Point {
  const { x, y } = w.minds[adult].way.at(-1) ?? sim.passengers[adult];
  return { x: x + 0.5, y };
}

function stepLining(sim: Sim, w: Internal, crowdAt: Map<number, number[]>, lining: number[]): void {
  w.cutAt = -1;
  if (lining.length === 0) return;
  const { queue } = sim.flight.world;
  const follows = (i: number) => {
    const { adult } = w.minds[i];
    return adult !== null && sim.passengers[adult].phase === 'lining';
  };
  const children = lining.filter(follows);
  let joiners = lining.filter((i) => !follows(i));
  const k = w.line.findIndex((j, n) => n > 0 && !preBoards(sim, w, j) && w.minds[j].adult === null);
  if (k > 0) {
    stepCutIns(sim, w, crowdAt, k, joiners.filter((i) => preBoards(sim, w, i)), children);
    joiners = joiners.filter((i) => !preBoards(sim, w, i));
  }

  const end = pointAt(queue, nextPlace(w));
  const order = joiners
    .map((i) => ({ i, d: Math.hypot(sim.passengers[i].x - end.x, sim.passengers[i].y - end.y) }))
    .sort((a, b) => a.d - b.d || a.i - b.i);

  // Everyone aims for the place they expect to get, nearest first.
  let place = nextPlace(w);
  let open = true;
  for (const { i } of order) {
    const st = sim.passengers[i];
    const to = pointAt(queue, place);
    walk(sim, w, crowdAt, i, to);
    open &&= Math.hypot(st.x - to.x, st.y - to.y) < ARRIVED_AT_LINE && !awaitsChild(w, i);
    if (open) joinLine(sim, w, i);
    place += BODY_GAP;
    for (const c of children) {
      if (w.minds[c].adult !== i) continue;
      place += BODY_GAP;
      if (open) joinLine(sim, w, c);
      else walk(sim, w, crowdAt, c, besideAdult(sim, w, i));
    }
  }
}

function stepLine(sim: Sim, w: Internal): void {
  let front = frontPlace(w);
  for (const i of w.line) {
    const m = w.minds[i];
    const st = sim.passengers[i];
    if (i === w.cutAt) front += w.cutRoom - BODY_GAP;
    if (m.qs > front) m.qs = Math.max(front, m.qs - pace(sim, w, i) * TICK);
    const to = pointAt(sim.flight.world.queue, m.qs);
    moveBody(st, to.x, to.y);
    st.heading = to.heading + Math.PI;
    front = m.qs + BODY_GAP;
  }
}

// ---------- The desk ----------

function stepDesk(sim: Sim, w: Internal): void {
  const { rulebook, t } = sim;
  const { gate } = sim.flight.world;
  const i = w.line[0];
  if (i === undefined) return;
  const m = w.minds[i];
  const st = sim.passengers[i];
  const bag = st.carrying ? sim.flight.crowd[i].carryOn : null;

  if (st.phase === 'inLine') {
    if (m.qs > EPS || Math.hypot(st.x - gate.x, st.y - gate.y) > 0.3) return;
    st.phase = 'atDesk';
    m.desk = m.group > sim.calledGroup ? 'refuse' : 'scan';
    // Small bags pass at a glance. A sneaky bag still looks large, just not too large.
    const measured = m.desk === 'scan' && rulebook.bags.sizer && bag !== null && bag.size > 1;
    startTimer(st, t, SECONDS.scan + (measured ? SECONDS.sizer : 0));
    return;
  }
  if (t < st.busyUntil) {
    // Plain scanning and the sizer are the airline's doing. Only a passenger's own trouble is blamed on them.
    if (m.desk !== 'scan') for (const j of w.line) if (j !== i) charge(sim, w, i, 'desk', j, TICK);
    return;
  }
  if (m.desk === 'refuse') {
    if (m.group <= sim.calledGroup) { // their group was called while they argued
      st.phase = 'inLine';
      return;
    }
    emit(sim, 'wrongGroup', i);
    feel(sim, w, i, 'confused', MOOD.confused);
    speak(sim, w, i, has(sim, i, 'hoverer') ? 'hovering' : 'confused');
    m.jumpAt = -1;
    w.line.shift();
    findPlace(sim, w, i);
    return;
  }
  const { carryOnLimit, sizer } = rulebook.bags;
  if (bag && ((sizer && bag.size === 3) || (carryOnLimit !== null && sim.carryOnsAboard >= carryOnLimit))) {
    st.carrying = false;
    st.bag = 'hold';
    m.desk = 'tag';
    startTimer(st, t, SECONDS.gateCheckTag);
    const oversized = sizer && bag.size === 3;
    emit(sim, 'bagChecked', i, oversized ? 'oversized' : 'limit');
    feel(sim, w, i, 'bagTaken', oversized ? MOOD.bagTaken : MOOD.goodBagTaken);
    speak(sim, w, i, 'bagTaken');
    return;
  }

  if (bag) sim.carryOnsAboard++;
  st.scannedAt = t;
  emit(sim, 'scanned', i);
  if (!m.cut) annoyPassedOver(sim, w, i);
  cheerForOrder(sim, w, i);
  w.line.shift();
  st.phase = 'walking';
  st.s = 0;
  m.dir = 1;
  m.want = 1;
  m.goal = w.seatOf[i].aisle.rowS[(st.carrying && m.hogRow > 0 ? m.hogRow : sim.flight.crowd[i].seat.row) - 1];
  w.tailS = 0;
}

/** For a jumper who is in the line. Nobody resents their own group: only a rule can put another group first. */
function annoyPassedOver(sim: Sim, w: Internal, jumper: number): void {
  const { crowd } = sim.flight;
  const me = crowd[jumper];
  const excused = has(sim, jumper, 'withKids') || has(sim, jumper, 'needsTime');
  const stillAhead = w.line.slice(0, w.line.indexOf(jumper));
  const passed: number[] = [];
  for (const st of sim.passengers) {
    const p = crowd[st.id];
    if (st.scannedAt !== null || st.phase === 'away' || me.arrivesAt - p.arrivesAt < LINE_JUMP.noticedAfter) continue;
    if (w.minds[st.id].group === w.minds[jumper].group || stillAhead.includes(st.id)) continue;
    passed.push(st.id);
    const m = w.minds[st.id];
    if (!excused) m.wronged = true;
    const loss = excused ? MOOD.lineJumpedExcused : MOOD.lineJumped;
    m.jumpLoss -= feel(sim, w, st.id, 'lineJumped', loss, LINE_JUMP.maxLoss - m.jumpLoss);
  }
  if (passed.length === 0) return;
  emit(sim, 'lineJumped', jumper);
  if (!excused) speak(sim, w, passed[Math.floor(roll(sim, w) * passed.length)], 'lineJumped');
}

/** The boarding order can please people too, but only when there is an order: with everyone in one group nobody was chosen. */
function cheerForOrder(sim: Sim, w: Internal, i: number): void {
  const { flight, passengers } = sim;
  const me = flight.crowd[i];
  const m = w.minds[i];
  const later = passengers.filter((o) => w.minds[o.id].group > m.group);
  const chosen = (['withKids', 'needsTime', 'frequentFlyer'] as const).some((t) => has(sim, i, t));
  if (chosen && !m.late && later.length >= passengers.length / 2) cheer(sim, w, i, 'lookedAfter');
  const passedLatecomers = later.some((o) => flight.crowd[o.id].arrivesAt - me.arrivesAt >= LINE_JUMP.noticedAfter);
  if (me.arrivesAt < flight.boardingOpensAt && !m.wronged && passedLatecomers) cheer(sim, w, i, 'fairTurn');
}
