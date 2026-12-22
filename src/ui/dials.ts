// The view behind the scenes, for the browser console: every timing, what each passenger goes through, and dials to turn.
import { airlineMinutes } from '../sim/clock.ts';
import { BUBBLE, CALL, CLOCK_RATE, CONFUSION, LINE_JUMP, MOOD, OUTINGS, RESTROOM_DELAY, SECONDS } from '../sim/tuning.ts';
import type { Flight, Phase, Sim } from '../sim/types.ts';

type Notes<T> = Record<keyof T, string>;
type Goals = Pick<Flight, 'departsAt' | 'moodFloor' | 'starSpareSeconds' | 'starMood'>;

const NOTES: {
  SECONDS: Notes<typeof SECONDS>; MOOD: Notes<typeof MOOD>; CALL: Notes<typeof CALL>; CONFUSION: Notes<typeof CONFUSION>;
  LINE_JUMP: Notes<typeof LINE_JUMP>; RESTROOM_DELAY: Notes<typeof RESTROOM_DELAY>; OUTINGS: Notes<typeof OUTINGS>; BUBBLE: Notes<typeof BUBBLE>; GOALS: Notes<Goals>;
} = {
  SECONDS: {
    scan: 'Scan one boarding pass at the desk',
    sizer: 'Extra to measure a bag that looks large',
    gateCheckTag: 'Tag a bag for the hold at the desk',
    stowSmall: 'Put a small bag in a bin (times fumble)',
    stowLarge: 'Put a large bag in a bin (times fumble)',
    tightFit: 'Extra to stow a large bag beside another large one (times fumble)',
    personalItem: 'Push the small item under the seat',
    fold: 'Fold a coat in the aisle',
    forceBag: 'Try to jam in a bag that will never fit',
    handBag: 'Hand a rejected bag over at the plane door',
    restroom: 'Time in the restroom',
    getUp: 'Seatmates get up and step into the aisle',
    sitDown: 'Move from the aisle into the seat',
    complainAfter: 'Standing still this long brings a complaint',
  },
  MOOD: {
    start: 'Everyone starts here (next boarding)',
    lineJumped: 'Watched a latecomer go first',
    lineJumpedExcused: 'The same, but they had an obvious reason',
    waitingPerSecond: 'Each second at the gate once boarding is open',
    blockedPerSecond: 'Each second stuck behind someone',
    confused: 'Sent back at the desk',
    bagTaken: 'Oversized bag taken at the desk',
    goodBagTaken: 'Good bag taken because of the carry-on limit',
    bagRejected: 'Bag did not fit in the plane',
    squeezed: 'Someone squeezed past',
    climbedOver: 'Had to get up again for a seatmate',
    holdingIt: 'Had to wait until takeoff to use the restroom',
    rushed: 'Had to run for the flight',
    seated: 'Finally sat down',
    fairTurn: 'Boost: came early, and it counted',
    lookedAfter: 'Boost: called ahead of the crowd',
    clearRun: 'Boost: never got stuck',
    easyStow: 'Boost: bag went straight in above their own row',
  },
  CALL: {
    base: 'Seconds to announce a group',
    perExtraGroup: 'Extra seconds for each group past the second',
    nextAt: 'Call the next group when this many people are left to scan',
    riseDelayMax: 'Slowest person takes this long to stand up (next boarding)',
  },
  CONFUSION: {
    perGroup: 'Chance of a mix-up for each group past the free ones (next boarding)',
    perCard: 'The same for each card past the free ones (next boarding)',
    freeGroups: 'Groups that confuse nobody',
    freeCards: 'Cards that confuse nobody',
    max: 'The chance never goes above this',
  },
  LINE_JUMP: {
    noticedAfter: 'People mind only if the other person came this many seconds later',
    maxLoss: 'Most mood that line-jumps can cost one person',
  },
  RESTROOM_DELAY: { min: 'Earliest a restroom runner gets up again (next boarding)', max: 'Latest (next boarding)' },
  OUTINGS: {
    coffeeChance: 'Share of people who get a coffee (next boarding)',
    chargeChance: 'Share who charge a phone (next boarding)',
    callChance: 'Share who pace on a call (next boarding)',
    startWithin: 'Slowest person gets up this long after arriving, if settled by then (next boarding)',
    coffee: 'Seconds to pour one coffee',
    charge: 'Seconds at the charger',
    call: 'Seconds on the phone',
  },
  BUBBLE: {
    seconds: 'How long a speech bubble stays',
    atOnce: 'Most bubbles at once',
    complaintsBelow: 'Complaints wait until fewer bubbles than this are up',
    perPassenger: 'Seconds before the same person speaks again',
  },
  GOALS: {
    departsAt: 'Departure, in seconds from the start',
    moodFloor: 'Average mood needed to pass',
    starSpareSeconds: 'Seconds to spare for the time star',
    starMood: 'Average mood for the mood star',
  },
};

type Step = Exclude<Phase, 'stowing'> | 'small' | 'large' | 'oversized' | 'personal' | 'stuck';
/** The loop every passenger goes through, in order. */
const STEPS: Record<Step, [what: string, dial: string]> = {
  away: ['Not at the airport gate yet', 'arrival time'],
  entering: ['Walks in and finds a place', 'walking speed'],
  waiting: ['Waits for their group', 'CALL.nextAt, CALL.riseDelayMax'],
  roaming: ['Gets a coffee, charges, calls or runs laps', 'OUTINGS'],
  hovering: ['Hovers near the desk', ''],
  lining: ['Walks to the line', 'walking speed'],
  inLine: ['Stands in line', 'SECONDS.scan, SECONDS.sizer'],
  atDesk: ['At the desk', 'SECONDS.scan, sizer, gateCheckTag'],
  walking: ['On the jet bridge and in the aisle, moving or stuck', 'walking speed'],
  stuck: ['   part of the above: stuck behind someone', 'whatever that person is doing'],
  small: ['Stows a small bag', 'SECONDS.stowSmall'],
  large: ['Stows a large bag', 'SECONDS.stowLarge, tightFit'],
  oversized: ['Fights with an oversized bag', 'SECONDS.forceBag'],
  personal: ['Stows only a personal item', 'SECONDS.personalItem'],
  findingBin: ['Looks for space over another row', 'walking speed'],
  bagToDoor: ['Carries the bag back to the door', 'walking speed'],
  handingBag: ['Hands it over', 'SECONDS.handBag'],
  folding: ['Folds a coat', 'SECONDS.fold'],
  toRestroom: ['Walks to the restroom', 'walking speed'],
  inRestroom: ['In the restroom', 'SECONDS.restroom'],
  shuffling: ['Waits for seatmates to get up', 'SECONDS.getUp'],
  sitting: ['Sits down', 'SECONDS.sitDown'],
  seated: ['Seated, waiting for everyone else', ''],
};

const tenth = (n: number) => Math.round(n * 10) / 10;

/** Adds up how long everyone spends on each step. Call `watch` after every sim step. */
export function createStopwatch() {
  let watched: Sim | null = null;
  let from = 0;
  let spent = new Map<Step, Map<number, number>>();
  return {
    watch(sim: Sim) {
      if (sim !== watched) {
        watched = sim;
        from = 0;
        spent = new Map();
      }
      const dt = sim.t - from;
      from = sim.t;
      for (const { id, phase, carrying, blockedBy } of sim.passengers) {
        const size = sim.flight.crowd[id].carryOn?.size;
        const step: Step = phase !== 'stowing' ? phase : !carrying ? 'personal' : size === 1 ? 'small' : size === 2 ? 'large' : 'oversized';
        for (const s of (blockedBy === null ? [step] : [step, 'stuck']) satisfies Step[]) {
          const people = spent.get(s) ?? new Map<number, number>();
          spent.set(s, people.set(id, (people.get(id) ?? 0) + dt));
        }
      }
    },
    table() {
      return (Object.keys(STEPS) as Step[]).map((s) => {
        const times = [...(spent.get(s)?.values() ?? [])];
        const total = times.reduce((a, b) => a + b, 0);
        return {
          step: STEPS[s][0], dial: STEPS[s][1], people: times.length,
          'average s': times.length ? tenth(total / times.length) : 0, 'longest s': tenth(Math.max(0, ...times)), 'total s': tenth(total),
        };
      });
    },
  };
}

export function createDials(flight: Flight, stopwatch: ReturnType<typeof createStopwatch>) {
  const groups = { SECONDS, MOOD, CALL, CONFUSION, LINE_JUMP, RESTROOM_DELAY, OUTINGS, BUBBLE, GOALS: flight } as unknown as Record<string, Record<string, number>>;
  const all = Object.entries(NOTES).flatMap(([group, notes]) =>
    Object.entries(notes).map(([key, note]) => ({ dial: `${group}.${key}`, values: groups[group], key, original: groups[group][key], note })));
  const rows = (some = all) => some.map(({ dial, values, key, original, note }) => ({ dial, value: values[key], original, 'what it does': note }));

  return {
    help() {
      console.log(
        [
          'dials.show()                   every dial, its value and what it does',
          "dials.show('stow')             only the dials that mention a word",
          "dials.set('stowSmall', 1.5)    turn one dial, even while people are boarding",
          'dials.reset()                  put every dial back',
          'dials.steps()                  what passengers go through, and how long each step took this time',
          'dials.people()                 the crowd: walking speed, fumble, bags and hidden traits (spoilers)',
          '',
          `Times are game seconds at 1x speed. One game second is ${CLOCK_RATE} seconds on the airline clock.`,
          'Changes last until you reload the page.',
        ].join('\n'),
      );
    },
    show(word = '') {
      const has = (text: string) => text.toLowerCase().includes(word.toLowerCase());
      console.table(rows(all.filter((d) => has(d.dial) || has(d.note))));
    },
    set(name: string, value: number) {
      const found = all.filter((d) => d.dial === name || d.key === name);
      if (found.length !== 1) {
        return found.length ? `Which one? ${found.map((d) => d.dial).join(' or ')}` : `There is no dial called ${name}. Try dials.show().`;
      }
      if (!Number.isFinite(value)) return 'The new value has to be a number.';
      const [{ dial, values, key, original }] = found;
      const before = values[key];
      values[key] = value;
      return `${dial}: ${before} -> ${value} (original ${original})`;
    },
    reset() {
      for (const { values, key, original } of all) values[key] = original;
      return 'All dials are back to their original values.';
    },
    /** Whether any dial is away from its original value. */
    changed() {
      return all.some(({ values, key, original }) => values[key] !== original);
    },
    steps() {
      console.table(stopwatch.table());
    },
    people() {
      console.table(flight.crowd.map((p) => ({
        seat: `${p.seat.row}${p.seat.letter}`, name: p.name, 'walks m/s': tenth(p.walkSpeed), fumble: Math.round(p.fumble * 100) / 100,
        bag: p.carryOn ? ['small', 'large', 'oversized'][p.carryOn.size - 1] : 'none', 'arrives s': tenth(p.arrivesAt), traits: p.traits.join(', '),
      })));
    },
    /** Printed after every boarding, folded up. */
    report(sim: Sim) {
      console.groupCollapsed(`Boarding took ${tenth(sim.t)} game seconds (${tenth(airlineMinutes(sim.t))} airline minutes). Open for the time per step.`);
      console.table(stopwatch.table());
      console.groupEnd();
    },
  };
}
