// The jet bridge and the aisle: one lane each way along world.route.
//
// Why this cannot deadlock: people only wait for someone ahead in their own lane or for a gap in the lane they want.
// The backward lane holds only people walking to a goal, plus whoever is handing over a bag, so it always drains.
// The forward lane is held up only by timers or by those waits for the backward lane. People waiting for a restroom
// stand aside in neither lane, and whoever comes out never has to wait for them.
import { airlineMinutes } from '../clock.ts';
import { pointAt } from '../geometry.ts';
import { BODY_GAP, CLEAR_OF_AISLE, CLEAR_RUN_LOSS, MOOD, SECONDS, SIDE_BY_SIDE, SIDE_STEP, SQUEEZE_SPEED, TICK } from '../tuning.ts';
import type { Aisle, JamCause, Restroom, Sim } from '../types.ts';
import type { Line } from '../voice.ts';
import { rowsAway } from '../world.ts';
import { charge, cheer, emit, EPS, feel, type Internal, type Mind, moveBody, roll, speak, startTimer } from './state.ts';

export function stepAisle(sim: Sim, w: Internal): void {
  for (const st of sim.passengers) {
    if (st.phase === 'sitting') stepSitting(sim, w, st.id);
    else if (st.phase === 'seated') stepSeated(sim, w, st.id);
    else if (st.phase === 'inRestroom') stepRestroom(sim, w, st.id);
  }
  w.lane = sim.passengers.filter((st) => st.s !== null).map((st) => st.id);
  // Seated people pass comment, so the walk of one last person is never silent.
  const critic = sim.passengers[Math.floor(roll(sim, w) * sim.passengers.length)];
  if (critic.phase === 'seated' && w.lane.length > 0 && roll(sim, w) < 0.3 * TICK) speak(sim, w, critic.id, 'watching');
  for (const i of w.lane) act(sim, w, i);

  w.lane.sort((a, b) => at(sim, b) - at(sim, a) || a - b); // front first
  const forward = w.lane.filter((i) => w.minds[i].dir === 1);
  const back = w.lane.filter((i) => w.minds[i].dir === -1).reverse();
  const tucked = w.lane.filter((i) => w.minds[i].dir === 0);
  for (const i of w.lane) {
    w.minds[i].lost = 0;
    w.minds[i].head = -1;
    sim.passengers[i].blockedBy = null;
  }
  moveLane(sim, w, back, [...forward, ...tucked], []);
  moveLane(sim, w, forward, [...back, ...tucked], tucked.filter((i) => w.minds[i].want === 1));
  for (const i of tucked) if (atRestroomDoor(sim, w, i)) blame(w, w.minds[i], w.restroomUser[sim.passengers[i].restroom!], 1);
  settleBlame(sim, w, forward);
  for (const i of w.lane) {
    // People waiting to step out at the same place are drawn in a row, not in a pile.
    const k = tucked.indexOf(i);
    const ahead = k < 1 ? 0 : tucked.slice(0, k).filter((j) => sharesLane(sim, w, i, j) && at(sim, j) - at(sim, i) < BODY_GAP).length;
    drawOnRoute(sim, w, i, at(sim, i) - ahead * SIDE_BY_SIDE);
  }
}

const at = (sim: Sim, i: number) => sim.passengers[i].s!;

function ownRowS(sim: Sim, w: Internal, i: number): number {
  return w.seatOf[i].aisle.rowS[sim.flight.crowd[i].seat.row - 1];
}

function travel(sim: Sim, m: Mind, i: number, goal: number): void {
  m.goal = goal;
  if (Math.abs(goal - at(sim, i)) > EPS) m.want = goal > at(sim, i) ? 1 : -1;
}

function atRestroomDoor(sim: Sim, w: Internal, i: number): boolean {
  const m = w.minds[i];
  return sim.passengers[i].phase === 'toRestroom' && !m.inSeat && Math.abs(at(sim, i) - m.goal) <= EPS;
}

// Routes share the bridge and the cross-aisle until the first of their turns.
function sharesLane(sim: Sim, w: Internal, i: number, j: number) {
  const a = w.seatOf[i].aisle;
  const b = w.seatOf[j].aisle;
  return a === b || Math.min(at(sim, i), at(sim, j)) <= Math.min(a.turnS, b.turnS);
}

function hasGap(sim: Sim, w: Internal, i: number, dir: number, s: number): boolean {
  return w.lane.every((j) => w.minds[j].dir !== dir || !sharesLane(sim, w, i, j) || Math.abs(at(sim, j) - s) >= BODY_GAP - EPS);
}

// ---------- What a passenger does when they are where they wanted to be ----------

function act(sim: Sim, w: Internal, i: number): void {
  const m = w.minds[i];
  const st = sim.passengers[i];
  if (sim.t < st.busyUntil || st.phase === 'sitting') return;
  if (atRestroomDoor(sim, w, i)) {
    if (w.restroomUser[st.restroom!] >= 0) {
      m.dir = 0; // let others by
      m.want = -1;
      return;
    }
    w.restroomUser[st.restroom!] = i;
    st.phase = 'inRestroom';
    st.s = null;
    st.blockedBy = null;
    startTimer(st, sim.t, SECONDS.restroom);
    return;
  }
  if (m.dir !== m.want) {
    if (!hasGap(sim, w, i, m.want, at(sim, i))) return;
    m.dir = m.want;
    if (st.phase === 'handingBag') st.phase = 'walking';
  }
  if (Math.abs(at(sim, i) - m.goal) > EPS) return;
  if (m.dir === -1 && st.phase !== 'bagToDoor' && st.phase !== 'handingBag' && st.phase !== 'toRestroom') {
    m.dir = 0; // step aside until there is room to stand in the aisle
    m.want = 1;
    return;
  }

  switch (st.phase) {
    case 'walking':
      if (Math.abs(m.goal - ownRowS(sim, w, i)) > EPS) tryHogBin(sim, w, i);
      else settleIn(sim, w, i);
      break;
    case 'findingBin':
      startStowing(sim, w, i);
      break;
    case 'stowing':
      finishStowing(sim, w, i);
      break;
    case 'folding':
      settleIn(sim, w, i);
      break;
    case 'bagToDoor':
      st.phase = 'handingBag';
      startTimer(st, sim.t, SECONDS.handBag);
      break;
    case 'handingBag':
      st.carrying = false;
      st.bag = 'hold';
      m.dir = 0;
      travel(sim, m, i, ownRowS(sim, w, i));
      break;
    case 'toRestroom':
      // Within SIDE_STEP is enough: someone squeezing past pushes them off the centre line.
      if (Math.abs(st.y - w.seatOf[i].aisle.aisleY) > SIDE_STEP + 0.05) return;
      m.inSeat = false;
      travel(sim, m, i, sim.flight.world.restrooms[st.restroom!].s);
      break;
    case 'shuffling':
      st.phase = 'sitting';
      break;
  }
}

/** Bags, then coat, then restroom, then seat. Called again after each of them. */
function settleIn(sim: Sim, w: Internal, i: number): void {
  const m = w.minds[i];
  const st = sim.passengers[i];
  if (st.carrying) {
    dealWithBag(sim, w, i);
  } else if (m.personal) {
    m.personal = false;
    st.phase = 'stowing';
    startTimer(st, sim.t, SECONDS.personalItem);
  } else if (m.fold) {
    m.fold = false;
    st.phase = 'folding';
    startTimer(st, sim.t, SECONDS.fold);
    emit(sim, 'folding', i);
    speak(sim, w, i, 'folding');
  } else if (m.needsRestroom && m.goesFirst && tryStartRestroomTrip(sim, w, i)) {
    travel(sim, m, i, sim.flight.world.restrooms[st.restroom!].s);
  } else {
    const blockers = seatmatesInTheWay(sim, w, i);
    if (blockers.length === 0) {
      st.phase = 'sitting';
      return;
    }
    st.phase = 'shuffling';
    startTimer(st, sim.t, SECONDS.getUp);
    emit(sim, 'seatShuffle', i);
    speak(sim, w, i, 'letMeIn');
    for (const j of blockers) feel(sim, w, j, 'climbedOver', MOOD.climbedOver);
  }
}

function seatmatesInTheWay(sim: Sim, w: Internal, i: number): number[] {
  const mine = w.seatOf[i];
  const { aisleY } = mine.aisle;
  return sim.passengers
    .filter(({ id, phase }) => {
      const seat = w.seatOf[id];
      return id !== i && id !== w.minds[i].adult && (phase === 'seated' || phase === 'sitting') && seat.row === mine.row && seat.aisle === mine.aisle && seat.side === mine.side
        && Math.abs(seat.y - aisleY) < Math.abs(mine.y - aisleY);
    })
    .map(({ id }) => id);
}

// ---------- Bags ----------

function binWithSpace(sim: Sim, w: Internal, i: number, row: number): number {
  const { side } = w.seatOf[i];
  const { size } = sim.flight.crowd[i].carryOn!;
  const pair = w.binAt[w.seatOf[i].aisle.index][row];
  if (!pair) return -1; // the row is across the door in the other cabin
  const fits = (b: number) => b >= 0 && sim.binUsed[b] + size <= sim.flight.world.bins[b].capacity;
  return [pair[side], pair[side === 'left' ? 'right' : 'left']].find(fits) ?? -1;
}

/** Space is claimed when a bin is chosen, so nobody arrives to find it gone. */
function claimBin(sim: Sim, w: Internal, i: number, bin: number): void {
  w.minds[i].bin = bin;
  sim.binUsed[bin] += sim.flight.crowd[i].carryOn!.size;
}

function tryHogBin(sim: Sim, w: Internal, i: number): void {
  const m = w.minds[i];
  const bin = binWithSpace(sim, w, i, m.hogRow);
  if (bin >= 0) {
    claimBin(sim, w, i, bin);
    speak(sim, w, i, 'binHog');
    startStowing(sim, w, i);
  } else {
    m.hogRow += w.seatOf[i].aisle.direction;
    m.goal = w.seatOf[i].aisle.rowS[m.hogRow - 1];
  }
}

function dealWithBag(sim: Sim, w: Internal, i: number): void {
  const m = w.minds[i];
  const st = sim.passengers[i];
  const { row } = sim.flight.crowd[i].seat;
  if (sim.flight.crowd[i].carryOn!.size === 3) {
    m.forcing = true;
    st.phase = 'stowing';
    startTimer(st, sim.t, SECONDS.forceBag);
    speak(sim, w, i, 'forcingBag');
    return;
  }
  const own = binWithSpace(sim, w, i, row);
  if (own >= 0) {
    claimBin(sim, w, i, own);
    startStowing(sim, w, i);
    return;
  }
  emit(sim, 'binFull', i);
  speak(sim, w, i, 'binFull');
  if (!sim.rulebook.bags.ownRowOnly) {
    const rows = w.seatOf[i].aisle.rowS.length;
    for (let d = 1; d < rows; d++) {
      for (const r of [row + d, row - d]) {
        const bin = r >= 1 && r <= rows ? binWithSpace(sim, w, i, r) : -1;
        if (bin < 0) continue;
        claimBin(sim, w, i, bin);
        st.phase = 'findingBin';
        m.errand = 'findingBin';
        travel(sim, m, i, w.seatOf[i].aisle.rowS[r - 1]);
        return;
      }
    }
  }
  rejectBag(sim, w, i);
}

/** Large bags share a bin, but every one after the first takes some persuading. A bag still on its way there is not in the way yet. */
function isTightFit(sim: Sim, w: Internal, i: number): boolean {
  const large = (id: number) => sim.flight.crowd[id].carryOn?.size === 2;
  const { bin } = w.minds[i];
  const { row, side } = sim.flight.world.bins[bin];
  return large(i) && sim.passengers.some(({ id, phase, bagBin }) =>
    id !== i && large(id) && ((phase === 'stowing' && w.minds[id].bin === bin) || (w.seatOf[id].aisle === w.seatOf[i].aisle && bagBin?.row === row && bagBin.side === side)));
}

function startStowing(sim: Sim, w: Internal, i: number): void {
  const m = w.minds[i];
  const p = sim.flight.crowd[i];
  let seconds = p.carryOn!.size === 1 ? SECONDS.stowSmall : SECONDS.stowLarge;
  const tight = isTightFit(sim, w, i);
  if (tight) seconds += SECONDS.tightFit;
  seconds *= p.fumble;
  if (m.personal && Math.abs(at(sim, i) - ownRowS(sim, w, i)) <= EPS) {
    m.personal = false;
    seconds += SECONDS.personalItem;
  }
  sim.passengers[i].phase = 'stowing';
  startTimer(sim.passengers[i], sim.t, seconds);
  if (tight) speak(sim, w, i, 'tightFit');
  else if (i % 2 === 0) speak(sim, w, i, 'stowing');
}

function finishStowing(sim: Sim, w: Internal, i: number): void {
  const m = w.minds[i];
  const st = sim.passengers[i];
  if (m.forcing) {
    m.forcing = false;
    rejectBag(sim, w, i);
    return;
  }
  if (m.bin >= 0) {
    const { row, lastRow, side } = sim.flight.world.bins[m.bin];
    if (rowsAway({ row, lastRow }, sim.flight.crowd[i].seat.row) === 0 && !isTightFit(sim, w, i)) cheer(sim, w, i, 'easyStow');
    m.bin = -1;
    st.carrying = false;
    st.bag = 'bin';
    st.bagBin = { row, lastRow, side };
    emit(sim, 'stowed', i);
  }
  st.phase = 'walking';
  m.errand = 'findingBin';
  travel(sim, m, i, ownRowS(sim, w, i));
  if (Math.abs(at(sim, i) - m.goal) <= EPS) settleIn(sim, w, i);
}

function rejectBag(sim: Sim, w: Internal, i: number): void {
  emit(sim, 'bagRejected', i);
  feel(sim, w, i, 'bagRejected', MOOD.bagRejected);
  speak(sim, w, i, 'bagRejected');
  sim.passengers[i].phase = 'bagToDoor';
  travel(sim, w.minds[i], i, sim.flight.world.doorS);
}

// ---------- Seat and restroom ----------

function stepSitting(sim: Sim, w: Internal, i: number): void {
  const st = sim.passengers[i];
  const m = w.minds[i];
  const seat = w.seatOf[i];
  const { aisleY } = seat.aisle;
  const { aisleWidth } = sim.flight.world;
  const there = moveBody(st, seat.x, seat.y, seatSpeed(w, i));
  if (st.s !== null && Math.abs(st.y - aisleY) > aisleWidth / 2 + CLEAR_OF_AISLE) {
    st.s = null;
    st.blockedBy = null;
  }
  if (!there) return;
  st.phase = 'seated';
  st.heading = Math.PI; // the nose of the plane
  sim.seatedCount++;
  emit(sim, 'seated', i);
  if (!st.moodLog.some((e) => e.reason === 'seated')) {
    feel(sim, w, i, 'seated', MOOD.seated);
    if ((m.running.blocked?.delta ?? 0) > -CLEAR_RUN_LOSS) cheer(sim, w, i, 'clearRun');
  }
  if (m.needsRestroom) m.restroomAt = sim.t + m.restroomDelay;
  st.seatedAt = sim.t;
  if (i % 2 === 0) speak(sim, w, i, 'seated');
}

function seatSpeed(w: Internal, i: number): number {
  return Math.abs(w.seatOf[i].y - w.seatOf[i].aisle.aisleY) / SECONDS.sitDown;
}

function stepSeated(sim: Sim, w: Internal, i: number): void {
  const m = w.minds[i];
  if (m.restroomAt === null || sim.t < m.restroomAt) return;
  const st = sim.passengers[i];
  m.restroomAt = null;
  if (!tryStartRestroomTrip(sim, w, i)) return;
  m.inSeat = true;
  sim.seatedCount--;
  st.seatedAt = null;
  st.s = ownRowS(sim, w, i);
  m.goal = st.s;
  m.dir = 0;
  m.want = sim.flight.world.restrooms[st.restroom!].s > st.s ? 1 : -1;
  for (const j of seatmatesInTheWay(sim, w, i)) feel(sim, w, j, 'climbedOver', MOOD.climbedOver);
}

/** The restroom on their own aisle, in their own cabin, that they can use soonest, or null when the plane has none. */
function pickRestroom(sim: Sim, w: Internal, i: number): number | null {
  const own = ownRowS(sim, w, i);
  const wait = ({ index, s }: Restroom) => {
    const ahead = sim.passengers.filter((o) => o.restroom === index && (o.phase === 'toRestroom' || o.phase === 'inRestroom')).length;
    return Math.abs(s - own) / w.minds[i].speed + ahead * SECONDS.restroom;
  };
  return [...w.seatOf[i].aisle.restrooms].sort((a, b) => wait(a) - wait(b))[0]?.index ?? null;
}

function tryStartRestroomTrip(sim: Sim, w: Internal, i: number): boolean {
  w.minds[i].needsRestroom = false;
  const restroom = pickRestroom(sim, w, i);
  if (restroom === null || airlineMinutes(sim.flight.departsAt - sim.t) + EPS < 5) {
    feel(sim, w, i, 'holdingIt', MOOD.holdingIt);
    return false;
  }
  sim.passengers[i].phase = 'toRestroom';
  sim.passengers[i].restroom = restroom;
  emit(sim, 'restroom', i);
  speak(sim, w, i, 'restroom');
  return true;
}

function stepRestroom(sim: Sim, w: Internal, i: number): void {
  const m = w.minds[i];
  const st = sim.passengers[i];
  const { index, s, area } = sim.flight.world.restrooms[st.restroom!];
  moveBody(st, area.x + area.w / 2, area.y + area.h / 2, m.speed);
  const behind = s > ownRowS(sim, w, i);
  if (sim.t < st.busyUntil || (behind && !hasGap(sim, w, i, -1, s))) return;
  w.restroomUser[index] = -1;
  st.phase = 'walking';
  st.s = s;
  m.errand = 'restroom';
  m.dir = behind ? -1 : 0; // going with the flow, they stand aside until it leaves a gap
  travel(sim, m, i, ownRowS(sim, w, i));
}

// ---------- Movement ----------

/** Moves one lane, front first, so followers close up in the same tick. */
function moveLane(sim: Sim, w: Internal, lane: number[], toSqueezePast: number[], tucked: number[]): void {
  const leaders = new Map<Aisle, number>();
  for (const i of lane) {
    const m = w.minds[i];
    const st = sim.passengers[i];
    const pos = at(sim, i) * m.dir;
    const passing = toSqueezePast.find((j) => sharesLane(sim, w, i, j) && Math.abs(at(sim, j) - at(sim, i)) < BODY_GAP) ?? -1;
    if (m.dir === 1 && passing >= 0 && passing !== m.squeezedBy && w.minds[passing].dir === -1) {
      feel(sim, w, i, 'squeezed', MOOD.squeezed);
      speak(sim, w, passing, 'squeeze');
    }
    m.squeezedBy = passing;

    const free = sim.t < st.busyUntil || m.dir !== m.want ? 0 : Math.min(m.speed * TICK, Math.abs(m.goal - at(sim, i)));
    if (free > EPS) {
      let ahead = -1;
      for (const j of leaders.values()) {
        if (sharesLane(sim, w, i, j) && (ahead < 0 || at(sim, j) * m.dir < at(sim, ahead) * m.dir)) ahead = j;
      }
      let limit = ahead >= 0 ? at(sim, ahead) * m.dir - BODY_GAP : Infinity;
      let holder = ahead;
      for (const j of tucked) {
        if (!sharesLane(sim, w, i, j)) continue;
        // Someone waiting to step out holds back those a full body behind; anyone closer slips past first.
        const behind = at(sim, j) - BODY_GAP;
        if (behind >= pos - EPS && behind < limit) {
          limit = behind;
          holder = j;
        }
      }
      const wish = free * (passing >= 0 ? SQUEEZE_SPEED : 1);
      const step = Math.max(0, Math.min(wish, limit - pos));
      st.s = (pos + step) * m.dir;
      // Pushing against the flow is nobody else's fault.
      if (limit - pos >= wish) holder = m.dir === 1 ? passing : -1;
      if (holder >= 0) blame(w, m, holder, 1 - step / free);
      if (m.lost > 0.5) st.blockedBy = m.head;
    }
    leaders.set(w.seatOf[i].aisle, i);
  }
}

function blame(w: Internal, m: Mind, holder: number, lost: number): void {
  if (lost < 0.1) return;
  m.lost = lost;
  m.head = w.minds[holder].head >= 0 ? w.minds[holder].head : holder;
}

function causeOf(sim: Sim, w: Internal, i: number): JamCause {
  const m = w.minds[i];
  switch (sim.passengers[i].phase) {
    case 'stowing': return m.forcing ? 'forcingBag' : 'stowing';
    case 'folding': return 'folding';
    case 'findingBin': return 'findingBin';
    case 'bagToDoor':
    case 'handingBag': return 'bagToDoor';
    case 'toRestroom':
    case 'inRestroom': return 'restroom';
    case 'shuffling': return 'seatShuffle';
    case 'sitting': return 'sittingDown';
    default: return m.dir === 1 && m.want === 1 ? 'slowWalking' : m.errand;
  }
}

/** What people stuck behind each cause say about it. */
const COMPLAINTS: Partial<Record<JamCause, Line>> = {
  stowing: 'blockedByBag',
  forcingBag: 'blockedByBag',
  folding: 'blockedByCoat',
  seatShuffle: 'blockedByShuffle',
  bagToDoor: 'blockedByReturn',
};

function settleBlame(sim: Sim, w: Internal, forward: number[]): void {
  for (const i of w.lane) {
    const m = w.minds[i];
    if (m.head < 0) {
      m.blockedFor = 0;
      continue;
    }
    const cause = causeOf(sim, w, m.head);
    charge(sim, w, m.head, cause, i, m.lost * TICK, true);
    feel(sim, w, i, 'blocked', MOOD.blockedPerSecond * m.lost * TICK);
    m.blockedFor += m.lost * TICK;
    if (m.blockedFor > SECONDS.complainAfter) {
      m.blockedFor = -SECONDS.complainAfter;
      speak(sim, w, i, COMPLAINTS[cause] ?? 'blocked');
    }
  }
  const tail = forward[forward.length - 1];
  w.tailS = tail === undefined ? Infinity : at(sim, tail);
  if (tail === undefined || w.tailS >= BODY_GAP - EPS || w.minds[tail].lost < 0.5) return;
  // The bridge is full, so the desk stands idle and the whole line pays for it.
  const { head } = w.minds[tail];
  for (const i of w.line) charge(sim, w, head, causeOf(sim, w, head), i, TICK);
}

function drawOnRoute(sim: Sim, w: Internal, i: number, s: number): void {
  const m = w.minds[i];
  const st = sim.passengers[i];
  if (st.phase === 'sitting' || (m.inSeat && m.dir === 0)) return;
  // Each direction keeps to its own side while passing.
  const side = m.dir === 0 ? -SIDE_STEP : m.squeezedBy >= 0 ? SIDE_STEP * m.dir : 0;
  m.lat += Math.max(-0.6 * TICK, Math.min(0.6 * TICK, side - m.lat));
  const { x, y, heading } = pointAt(w.seatOf[i].aisle.route, s);
  moveBody(st, x - Math.sin(heading) * m.lat, y + Math.cos(heading) * m.lat, m.inSeat ? seatSpeed(w, i) : undefined);
  if (st.phase === 'stowing') {
    const side = m.bin >= 0 ? sim.flight.world.bins[m.bin].side : w.seatOf[i].side;
    st.heading = side === 'left' ? -Math.PI / 2 : Math.PI / 2;
  } else {
    st.heading = m.want === 1 ? heading : heading + Math.PI;
  }
}
