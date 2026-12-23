// Every number that shapes the feel of the game. Change these by playing, not by theory.
// The objects below can also be changed live from the browser console, see ui/dials.ts.

import type { Boost, MoodReason } from './types.ts';

/** Fixed simulation step, in watch seconds. */
export const TICK = 1 / 20;
/** Airline seconds shown on the clock per watch second. */
export const CLOCK_RATE = 4;
/** Stop the boarding this long after a missed departure. */
export const GIVE_UP_AFTER = 90;

export const MAX_GROUPS = 6;
/** A small bag takes one space and a large one two. A bin over two rows of two seats has six: not enough for four large bags. */
export const BIN_SPACES_PER_SEAT = 1.5;

/** Personal space along a line or aisle, centre to centre, in metres. */
export const BODY_GAP = 0.62;
/** Speed multiplier while squeezing past someone. */
export const SQUEEZE_SPEED = 0.3;
/** Speed multiplier for sprinters in the lounge. */
export const RUN_FACTOR = 1.8;
/** Hard limit on how fast a drawn body moves (m/s), so nobody ever teleports. */
export const BODY_SPEED = 3;
/** Distance at which people in the lounge side-step each other. */
export const ELBOW_ROOM = 0.55;
/** Close enough to a place in the line to have joined it. */
export const ARRIVED_AT_LINE = 0.12;
/** Someone let into the line stands this far to its side, and the person behind the gap holds back once they are this near. */
export const CUT_IN = { beside: 0.55, noticedWithin: 2 } as const;
/** Sideways step when squeezing past in the aisle. */
export const SIDE_STEP = 0.2;
/** Spacing of people drawn waiting side by side for a gap in the aisle. */
export const SIDE_BY_SIDE = 0.5;
/** How far beyond the edge of the aisle someone must be to stop blocking it. */
export const CLEAR_OF_AISLE = 0.08;

export const SECONDS = {
  scan: 0.6,
  sizer: 1, // added per large carry-on when the sizer is on
  gateCheckTag: 3.5, // tagging a bag at the desk
  stowSmall: 2.4, // stowing times are multiplied by fumble
  stowLarge: 3,
  tightFit: 1.2, // added when a large bag goes in beside another large one
  personalItem: 0.8,
  fold: 6,
  forceBag: 5, // trying to jam in a bag that will not fit
  handBag: 2,
  restroom: 9,
  getUp: 0.6, // seatmates stepping into the aisle, all at once; the newcomer goes in as soon as they are out
  sitDown: 0.9,
  complainAfter: 5, // of standing still on the route
} as const;
/** Seconds a restroom runner lasts after sitting down. */
export const RESTROOM_DELAY = { min: 3, max: 20 } as const;
export const BUBBLE = { seconds: 2.5, atOnce: 5, complaintsBelow: 2, perPassenger: 6 } as const;

export const MOOD = {
  start: 78,
  lineJumped: -2, // per jump
  lineJumpedExcused: -0.3, // passed by someone with an obvious reason
  waitingPerSecond: -0.04, // at the gate after boarding opens
  blockedPerSecond: -0.35, // stuck on the route
  confused: -6,
  bagTaken: -10, // too big, and they knew it
  goodBagTaken: -26, // its owner was sure it would fit
  bagRejected: -14,
  squeezed: -2,
  climbedOver: -2,
  holdingIt: -1,
  rushed: -4,
  seated: 6,
  fairTurn: 8,
  lookedAfter: 10,
  clearRun: 6,
  easyStow: 3,
} as const;
/** Good things, which the renderer greets with a smile. */
export const BOOSTS: readonly MoodReason[] = ['fairTurn', 'lookedAfter', 'clearRun', 'easyStow'] satisfies Boost[];
/** Being stuck for longer than this many points of mood spoils a clear run. */
export const CLEAR_RUN_LOSS = 0.5;
/** People only mind being passed by someone who came this many seconds after them, and only up to a total loss. */
export const LINE_JUMP = { noticedAfter: 10, maxLoss: 8 } as const;

export type MoodLevel = 'content' | 'coping' | 'annoyed' | 'furious';
export const moodLevel = (mood: number): MoodLevel =>
  mood >= 70 ? 'content' : mood >= 50 ? 'coping' : mood >= 30 ? 'annoyed' : 'furious';

/** Chance per extra boarding group and per card that someone gets it wrong. */
export const CONFUSION = { perGroup: 0.025, perCard: 0.01, freeGroups: 2, freeCards: 2, max: 0.35 } as const;
/** Groups beyond CONFUSION.freeGroups make every announcement longer. */
export const CALL = {
  base: 1.5, // seconds to announce one group
  perExtraGroup: 0.4,
  nextAt: 8, // the next group is called when this many of the earlier ones are left to scan
  riseDelayMax: 4, // longest time someone takes to get up after their group is called
} as const;
/** Some of the next group stand by the desk before it is their turn, and so set off at once when it is. */
export const GATHER = {
  chance: 0.8, // families and latecomers do not gather, so this makes about half the group
  within: 6, // seconds after the call before theirs
  max: 12, // as many as fit beside the desk
} as const;
/** What people do while they wait. Children always run. */
export const OUTINGS = {
  coffeeChance: 0.25,
  chargeChance: 0.1,
  callChance: 0.15,
  startWithin: 8, // seconds after getting to the gate
  coffee: 2.5, // seconds to pour one
  charge: 20,
  call: 14,
} as const;
/** Chance that a hoverer answers an earlier group's call, whatever the rulebook. */
export const HOVERER_JUMP_CHANCE = 1 / 3;
