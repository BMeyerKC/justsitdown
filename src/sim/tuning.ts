// Every number that shapes the feel of the game. Change these by playing, not by theory.

/** Fixed simulation step, in watch seconds. */
export const TICK = 1 / 20;
/** Airline seconds shown on the clock per watch second. */
export const CLOCK_RATE = 10;
/** Stop the boarding this long after a missed departure. */
export const GIVE_UP_AFTER = 90;

export const MAX_GROUPS = 6;
export const BIN_CAPACITY = 3;

/** Personal space along a line or aisle, centre to centre, in metres. */
export const BODY_GAP = 0.62;
/** Speed multiplier while squeezing past someone. */
export const SQUEEZE_SPEED = 0.3;

export const SECONDS = {
  scan: 0.7,
  sizer: 1.1, // added per carry-on when the sizer is on
  gateCheckTag: 1.6, // tagging a bag at the desk
  stow: 3, // times fumble and a bag-size factor
  personalItem: 0.8,
  fold: 6,
  forceBag: 5, // trying to jam in a bag that will not fit
  handBag: 2,
  restroom: 9,
  shufflePerSeatmate: 2.6,
  sitDown: 0.9,
} as const;

export const MOOD = {
  start: 80,
  lineJumped: -3, // per jump
  lineJumpedExcused: -0.6, // passed by someone with an obvious reason
  waitingPerSecond: -0.04, // at the gate after boarding opens
  blockedPerSecond: -0.35, // stuck on the route
  confused: -6,
  bagTaken: -10,
  bagRejected: -14,
  squeezed: -2,
  climbedOver: -2,
  rushed: -4,
  seated: 6,
} as const;

/** Chance per extra boarding group and per card that someone gets it wrong. */
export const CONFUSION = { perGroup: 0.025, perCard: 0.01, freeGroups: 2, freeCards: 2, max: 0.35 } as const;
export const CALL_SECONDS = { base: 1.5, perExtraGroup: 0.4 } as const;
