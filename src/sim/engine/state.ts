import { makeRng } from '../rng.ts';
import { BODY_SPEED, BUBBLE, MOOD, TICK } from '../tuning.ts';
import type { Boost, JamCause, MoodReason, Outing, PassengerState, Point, Seat, Sim, SimEventType, Trait } from '../types.ts';
import { say, type Line } from '../voice.ts';

export const EPS = 1e-6;

export function startTimer(st: PassengerState, now: number, seconds: number): void {
  st.busySince = now;
  st.busyUntil = now + seconds;
}

type LogEntry = PassengerState['moodLog'][number];

/** What the engine knows about a passenger beyond the public state. */
export interface Mind {
  group: number;
  /** m/s. Families share the pace of their slowest member. */
  speed: number;
  /** The adult this child stays behind. */
  adult: number | null;
  /** Earlier group whose call this passenger wrongly answers, or -1. */
  jumpAt: number;
  riseDelay: number;
  riseAt: number | null;
  /** Arrived after their group was called. */
  late: boolean;
  /** Walked past part of the line, and has been resented for it already. */
  cut: boolean;
  /** Watched someone who came later board first, for no obvious reason. */
  wronged: boolean;
  spotRoll: number;
  spot: number;
  /** Where to pass first on the way to or from a chair. */
  way: Point[]; // points still to pass before the real target
  /** Place in the cluster by the desk, or -1. Hoverers keep theirs. */
  hoverSlot: number;
  /** How long after the call before theirs they go and stand by the desk, or null if they stay seated. */
  gatherDelay: number | null;
  gatherAt: number | null;
  /** What they will get up for once `outAt` has come, or null. */
  habit: Outing | null;
  outAt: number;
  /** Which end of the pacing track they are walking to. */
  leg: 0 | 1;
  /** Distance from the front along world.queue. */
  qs: number;
  desk: 'scan' | 'tag' | 'refuse';

  /** Lane on the route: 1 with the flow, -1 against it, 0 tucked aside waiting for a gap. */
  dir: -1 | 0 | 1;
  want: -1 | 1;
  goal: number;
  lat: number;
  hogRow: number; // 0 when not hogging
  bin: number;
  forcing: boolean;
  personal: boolean;
  fold: boolean;
  goesFirst: boolean; // restroom on reaching the row rather than after sitting
  needsRestroom: boolean;
  restroomDelay: number;
  restroomAt: number | null;
  inSeat: boolean;
  /** Why they are walking against the flow, for blame. */
  errand: JamCause;
  /** Who they are squeezing past right now, or -1. */
  squeezedBy: number;
  /** Share of this tick lost to someone else, and the head of that jam. */
  lost: number;
  head: number;
  blockedFor: number;

  jumpLoss: number;
  spokeAt: number;
  running: { waiting?: LogEntry; blocked?: LogEntry };
}

/** Plain data only, so two runs can be compared deeply. */
export interface Internal {
  tick: number;
  minds: Mind[];
  seatOf: Seat[];
  /** Index in world.bins by aisle, row, then side. Neighbouring rows share a bin. -1 when that row has no such bin. */
  binAt: { left: number; right: number }[][];
  spotTaken: boolean[];
  line: number[];
  coffeeLine: number[];
  /** Who stands on each side of the charger, or -1. */
  charging: [number, number];
  /** How many people have paced so far, so each gets a track of their own. */
  pacers: number;
  /** Who in the line is holding back to let someone in ahead of them, or -1, and how big a gap they leave. */
  cutAt: number;
  cutRoom: number;
  callDoneAt: number;
  carryOnsAboard: number;
  /** Everyone on the route this tick. */
  lane: number[];
  /** How far the last person has got into the bridge. The desk waits for them to clear it. */
  tailS: number;
  /** Who is in each restroom, or -1. */
  restroomUser: number[];
  jamIndex: Map<string, number>;
  bubbleEnds: number[];
  /** How often each kind of line was spoken, so its variants are used up before any repeats. */
  said: Partial<Record<Line, number>>;
  rolls: number;
  missed: boolean;
}

export const has = (sim: Sim, i: number, trait: Trait) => sim.flight.crowd[i].traits.includes(trait);

/** Cosmetic randomness only: what is said and by whom. Behaviour is rolled once, in createSim. */
export function roll(sim: Sim, w: Internal): number {
  return makeRng(sim.flight.seed + 7919 * ++w.rolls).next();
}

export function emit(sim: Sim, type: SimEventType, passengerId: number | null, detail?: string): void {
  sim.events.push(detail === undefined ? { t: sim.t, type, passengerId } : { t: sim.t, type, passengerId, detail });
}

export function speak(sim: Sim, w: Internal, i: number, line: Line): void {
  const m = w.minds[i];
  w.bubbleEnds = w.bubbleEnds.filter((end) => end > sim.t);
  // The people causing a scene always get their line. Those complaining about it wait for some quiet.
  if (line !== 'folding' && line !== 'bagRejected') {
    const limit = line.startsWith('blocked') ? BUBBLE.complaintsBelow : BUBBLE.atOnce;
    if (w.bubbleEnds.length >= limit || sim.t - m.spokeAt < BUBBLE.perPassenger) return;
  }
  const count = w.said[line] ?? 0;
  w.said[line] = count + 1;
  const until = sim.t + BUBBLE.seconds;
  m.spokeAt = sim.t;
  w.bubbleEnds.push(until);
  sim.passengers[i].bubble = { text: say(line, sim.flight.seed + count), until };
}

/** Changes mood and returns the change that was applied. Losses are bigger for the impatient. */
export function feel(sim: Sim, w: Internal, i: number, reason: MoodReason, amount: number, most = Infinity): number {
  const st = sim.passengers[i];
  const scaled = amount < 0 ? Math.max(-most, amount * (1.5 - sim.flight.crowd[i].patience)) : amount;
  if (scaled === 0) return 0;
  // Logged even when mood cannot go any lower: the inspector and recap read what happened from here.
  const mood = Math.min(100, Math.max(0, st.mood + scaled));
  const delta = mood - st.mood;
  st.mood = mood;
  if (reason === 'waiting' || reason === 'blocked') {
    const { running } = w.minds[i];
    const entry = running[reason];
    if (entry) entry.delta += delta;
    else st.moodLog.push((running[reason] = { t: sim.t, delta, reason }));
  } else {
    st.moodLog.push({ t: sim.t, delta, reason });
  }
  return delta;
}

/** Something went their way. Now and then they say so. */
export function cheer(sim: Sim, w: Internal, i: number, boost: Boost): void {
  feel(sim, w, i, boost, MOOD[boost]);
  if (i % 3 === 0) speak(sim, w, i, boost);
}

export function charge(sim: Sim, w: Internal, head: number, cause: JamCause, victim: number, seconds: number, onRoute = false): void {
  const key = `${head}:${cause}`;
  let index = w.jamIndex.get(key);
  if (index === undefined) {
    index = sim.jams.length;
    w.jamIndex.set(key, index);
    sim.jams.push({ passengerId: head, cause, startedAt: sim.t, personSeconds: 0, victims: [], delaySeconds: {}, aisleSeconds: {} });
  }
  const jam = sim.jams[index];
  jam.personSeconds += seconds;
  if (!(victim in jam.delaySeconds)) jam.victims.push(victim);
  jam.delaySeconds[victim] = (jam.delaySeconds[victim] ?? 0) + seconds;
  if (onRoute) jam.aisleSeconds[victim] = (jam.aisleSeconds[victim] ?? 0) + seconds;
}

/** Moves the drawn body towards a point at a limited speed. True on arrival. */
export function moveBody(st: PassengerState, x: number, y: number, speed = BODY_SPEED): boolean {
  const dx = x - st.x;
  const dy = y - st.y;
  const d = Math.hypot(dx, dy);
  const step = speed * TICK;
  const k = d <= step ? 1 : step / d;
  st.x += dx * k;
  st.y += dy * k;
  return k === 1;
}
