// Shared contracts. Vocabulary follows GLOSSARY.md.
// Units: metres, and "watch seconds" (what the player sits through at 1x speed).
// The airline clock is only a display conversion, see CLOCK_RATE in tuning.ts.

export interface Point { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

// ---------- World ----------

export type SeatKind = 'window' | 'middle' | 'aisle';
export type Side = 'left' | 'right';

export interface Restroom {
  /** Index in world.restrooms. */
  index: number;
  /** Where its door is along the route of its aisle. */
  s: number;
  area: Rect;
}

/** A route from the shared bridge into one direction of a physical aisle. */
export interface Aisle {
  /** Physical aisle, shared by both directions. */
  lane: number;
  direction: 1 | -1;
  entryRow: number;
  turnS: number;
  index: number;
  aisleY: number;
  route: Point[];
  rowS: number[];
  /** The ones that open onto this route. */
  restrooms: Restroom[];
}

export interface Seat {
  aisle: Aisle;
  row: number; // 1-based
  letter: string;
  kind: SeatKind;
  /** Side relative to this aisle. */
  side: Side;
  x: number;
  y: number;
}

export interface Bin {
  aisle: number;
  row: number;
  lastRow: number; // a bin covers one or two rows
  side: Side;
  stripY: number;
  capacity: number; // in bag-size units
  x: number;
  y: number;
  length: number;
}

/** A place to wait in the gate area. */
export interface Spot extends Point {
  kind: 'chair' | 'stand';
  /** Which way someone here faces, in radians. */
  heading: number;
  /** Points to pass on the way in from the walkway, so nobody climbs over the chairs. The way out is the same, reversed. */
  way: Point[];
}

export interface World {
  width: number;
  height: number;
  lounge: Rect;
  entrance: Point;
  /** Where the front of the line stands to be scanned. Equals queue[0] and route[0]. */
  gate: Point;
  desk: Rect;
  spots: Spot[];
  /** Small tables between the chairs. */
  tables: Point[];
  /** Things to do in the open part of the lounge, or null where there is no room for them. */
  services: {
    /** Where the front customer stands. Others line up to the right. */
    coffee: Point;
    /** Users stand on either side. */
    charger: Point;
    /** Children run in circles around this. */
    play: Point;
    /** Between these two points people pace on the phone. */
    pacing: [Point, Point];
    /** The way from the chairs to the coffee, the charger and the play rug. */
    corner: Point;
  } | null;
  /** Centre of the area where hoverers loiter. */
  hover: Point;
  /** The line, as a polyline. Index 0 is the front. */
  queue: Point[];
  /** gate -> jet bridge -> plane door -> aisle -> end of the cabin, as one polyline. Positions on it are arc lengths `s`. */
  route: Point[];
  /** One aft route per physical aisle, plus forward routes in paths for door 2L. */
  aisles: Aisle[];
  paths: Aisle[];
  restrooms: Restroom[];
  galleys: Rect[];
  firstClassRows: number;
  bridgeWidth: number;
  /** Arc length on `route` at the plane door, where a gate agent takes bags. */
  doorS: number;
  /** Arc length on `route` of each row; rowS[0] is row 1. */
  rowS: number[];
  fuselage: Rect;
  cabin: Rect;
  aisleWidth: number;
  seats: Seat[];
  bins: Bin[];
}

// ---------- Crowd ----------

/** Visible traits can be used by rules. Hidden traits cannot. */
export type VisibleTrait = 'withKids' | 'frequentFlyer' | 'needsTime';
export type HiddenTrait = 'folder' | 'hoverer' | 'binHog' | 'sprinter' | 'restroomRunner' | 'sneakyBag';
export type Trait = VisibleTrait | HiddenTrait;

export interface Look {
  body: 'slim' | 'average' | 'wide' | 'small'; // small = child, who follows an adult of the same party
  skin: number; // 0xRRGGBB
  hair: number;
  hairStyle: 'short' | 'long' | 'bun' | 'bald' | 'curly' | 'cap';
  top: number;
}

export interface CarryOn {
  size: 1 | 2 | 3; // 3 never fits in a bin
  /** True when anyone can see that it is too large. A sneaky oversized bag has size 3 and looksBig false. */
  looksBig: boolean;
  color: number;
}

export interface Passenger {
  id: number; // index in crowd
  name: string;
  look: Look;
  seat: { row: number; letter: string };
  partyId: number | null;
  arrivesAt: number; // watch seconds from the start of the sim; 0 = already at the gate, in no known order
  walkSpeed: number; // m/s
  /** Multiplier on stowing time. 1 is typical, higher is slower. */
  fumble: number;
  /** 0 (short fuse) to 1 (saint). Scales mood losses. */
  patience: number;
  traits: Trait[];
  carryOn: CarryOn | null;
  personalItem: boolean;
}

export interface Flight {
  id: string;
  name: string; // e.g. "Flight 218 to Omaha"
  planeName: string;
  /** A sentence or two that sets the scene, shown before the player writes the rules. */
  brief: string;
  /** What is new or different on this flight. It gets its own sign, so that nobody misses it. */
  notice?: string;
  world: World;
  crowd: Passenger[];
  seed: number;
  boardingOpensAt: number;
  departsAt: number;
  /** Average mood (0-100) needed to pass. */
  moodFloor: number;
  /** Extra stars: seated by this many watch seconds before departure / average mood at least this. */
  starSpareSeconds: number;
  starMood: number;
  maxCards: number;
  /** The bag rules this gate can offer. */
  bagRules: readonly (keyof BagRules)[];
}

// ---------- Rulebook ----------

export type Selector =
  | { kind: 'everyone' }
  | { kind: 'rows'; from: number; to: number }
  | { kind: 'cabin'; cabin: 'first' | 'economy' }
  | { kind: 'seatKind'; seatKind: SeatKind }
  | { kind: 'rowParity'; parity: 'odd' | 'even' }
  | { kind: 'side'; side: Side }
  | { kind: 'trait'; trait: VisibleTrait }
  | { kind: 'bag'; bag: 'none' | 'any' | 'big' } // big = looksBig
  | { kind: 'early' }; // at the gate before boarding opened

export type CardAction =
  | { kind: 'first' }
  | { kind: 'group'; group: number } // 1..MAX_GROUPS
  | { kind: 'last' };

export interface RuleCard {
  id: string;
  /** All selectors must match. 1 or 2 of them; for all passengers use 'everyone', not an empty list. */
  who: Selector[];
  action: CardAction;
}

export interface BagRules {
  /** Put every carry-on that looks large in the sizer at the desk. Catches all oversized bags, slows the desk. Small bags pass. */
  sizer: boolean;
  /** Only this many carry-ons may board; later ones are gate checked. null = no limit. */
  carryOnLimit: number | null;
  /** Bags may only go above the passenger's own row. */
  ownRowOnly: boolean;
}

export interface Rulebook {
  /** Top card wins when several match a passenger. */
  cards: RuleCard[];
  bags: BagRules;
}

export interface BoardingGroup {
  label: string; // "Pre-boarding", "Group 1", "General boarding", "Final call"
  passengerIds: number[];
}

export interface BoardingPlan {
  /** Only non-empty groups, in the order they are called. */
  groups: BoardingGroup[];
  /** groupIndexOf[passengerId] -> index into groups */
  groupIndexOf: number[];
  /** 0..1 chance that a passenger lines up with the wrong group or has to ask. */
  confusion: number;
  /** Watch seconds the agent needs to announce one group. */
  callSeconds: number;
}

// ---------- Running sim ----------

export type Phase =
  | 'away' // not at the gate yet
  | 'entering'
  | 'waiting' // settled at a spot
  | 'roaming' // up from their spot for an outing
  | 'hovering'
  | 'lining' // walking to the line
  | 'inLine'
  | 'atDesk'
  | 'walking' // on the route, heading for own row
  | 'stowing'
  | 'folding'
  | 'findingBin' // walking to another row's bin
  | 'bagToDoor' // carrying a rejected bag back to the plane door
  | 'handingBag'
  | 'toRestroom'
  | 'inRestroom'
  | 'shuffling' // waiting for seatmates to let them in
  | 'sitting' // moving from the aisle into the seat
  | 'seated';

/** What cheers a passenger up. Each one is earned by the rulebook. */
export type Boost =
  | 'fairTurn' // came early and was not made to watch latecomers go first
  | 'lookedAfter' // has an obvious reason to go first, and did
  | 'clearRun' // got to their seat without being stuck
  | 'easyStow'; // bag went straight in above their own row

export type MoodReason =
  | Boost
  | 'lineJumped' | 'waiting' | 'blocked' | 'confused' | 'bagTaken' | 'bagRejected'
  | 'squeezed' | 'climbedOver' | 'holdingIt' | 'rushed' | 'seated';

/** What people get up for while they wait. */
export type Outing = 'coffee' | 'charge' | 'call' | 'laps';

export type JamCause =
  | 'stowing' | 'folding' | 'forcingBag' | 'findingBin' | 'bagToDoor'
  | 'restroom'
  | 'seatShuffle' // charged to the passenger who needs to get in
  | 'sittingDown' | 'slowWalking'
  | 'desk'; // tagging a bag or sending someone back; plain scans and the sizer are nobody's fault

export interface PassengerState {
  /** Chair whose final approach is being animated, in either direction. */
  gateChair?: Spot;
  id: number;
  phase: Phase;
  /** Current or most recent timed action, in simulation seconds. */
  busySince: number;
  busyUntil: number;
  x: number;
  y: number;
  /** Radians, 0 = facing +x. */
  heading: number;
  mood: number; // 0-100
  moodLog: { t: number; delta: number; reason: MoodReason }[];
  /** Carry-on is visibly with them. */
  carrying: boolean;
  /** Where the carry-on ended up. */
  bag: 'none' | 'withOwner' | 'bin' | 'hold';
  bagBin: { row: number; lastRow: number; side: Side } | null;
  /** Arc length on world.route while on the jet bridge or in the aisle, else null. */
  s: number | null;
  /** The person at the head of the jam holding them up on the route, or null. Waiting in the line or for a seatmate does not count. */
  blockedBy: number | null;
  /** Index of the restroom they last set out for, or null. */
  restroom: number | null;
  /** What they are up to while roaming, else null. */
  outing: Outing | null;
  /** Has a coffee in hand. */
  cup: boolean;
  /** Speech bubble; hide once sim.t > until. */
  bubble: { text: string; until: number } | null;
  scannedAt: number | null;
  seatedAt: number | null;
}

export type SimEventType =
  | 'arrived' // only for people who were not at the gate from the start
  | 'hovering' | 'groupCalled' | 'wrongGroup' | 'scanned'
  | 'bagChecked' // detail is 'oversized' or 'limit'
  | 'stowed' | 'binFull' | 'bagRejected' | 'folding' | 'restroom' | 'seatShuffle'
  | 'cutIn' // by passengerId; detail is how many people in the line they walked past
  | 'lineJumped' // passengerId boarded ahead of, or walked past, people who had waited longer
  | 'seated' // again after a restroom trip
  | 'allSeated' | 'departureMissed';

export interface SimEvent {
  t: number;
  type: SimEventType;
  passengerId: number | null;
  detail?: string;
}

/** Delay charged to the passenger at the head of a jam. One record per passenger and cause. */
export interface Jam {
  passengerId: number;
  cause: JamCause;
  startedAt: number;
  /** Total seconds other people lost. */
  personSeconds: number;
  /** Distinct passengers held up. */
  victims: number[];
  /** Time lost by each passenger, including delays back at the gate. */
  delaySeconds: Record<number, number>;
  /** Seconds each victim lost to this person on the route, by passenger id. Delay in the gate line is left out. */
  aisleSeconds: Record<number, number>;
}

export interface Sim {
  flight: Flight;
  rulebook: Rulebook;
  plan: BoardingPlan;
  t: number;
  passengers: PassengerState[]; // index = passenger id
  /** Carry-ons let past the desk, which is what the carry-on limit counts. */
  carryOnsAboard: number;
  /** Used capacity per world.bins index. Space is claimed when a bin is chosen, a moment before the bag is in it. */
  binUsed: number[];
  /** Index into plan.groups of the latest group called, -1 before boarding opens. */
  calledGroup: number;
  announcement: { text: string; until: number } | null;
  seatedCount: number;
  events: SimEvent[];
  jams: Jam[];
  /** Set when everyone is seated or the sim gives up (see GIVE_UP_AFTER). */
  finishedAt: number | null;
  /** Private to the engine. Nothing else may read it. */
  internal: unknown;
}

// ---------- Recap ----------

export interface Recap {
  passed: boolean;
  stars: 0 | 1 | 2 | 3;
  onTime: boolean;
  allSeated: boolean;
  seatedCount: number;
  total: number;
  /** Negative when late. Watch seconds. */
  spareSeconds: number;
  averageMood: number;
  moodFloor: number;
  /** The flight's targets for the extra stars. */
  starSpareSeconds: number;
  starMood: number;
  /** Worst first, at most 3. text always starts with name. */
  jams: { passengerId: number; name: string; text: string; personSeconds: number }[];
  /** text always starts with name. */
  angriest: { passengerId: number; name: string; mood: number; text: string };
  /** One deadpan sentence for the headline. */
  headline: string;
  /** One concrete nudge drawn from what happened, never the full answer. */
  hint: string;
}
