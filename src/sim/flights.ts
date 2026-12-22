import type { Flight } from './types.ts';
import { makeCrowd, type CrowdMix } from './crowd.ts';
import { makeWorld } from './world.ts';

const BOARDING_OPENS_AT = 18;
const ALL_BAG_RULES = ['sizer', 'carryOnLimit', 'ownRowOnly'] as const;

type Details = Omit<Flight, 'planeName' | 'world' | 'crowd' | 'boardingOpensAt'>;

/** `arrivalsUntil` sets the pace at which the crowd turns up. It is apart from the departure time, so that tuning one leaves the other alone. */
function commuter(details: Details, arrivalsUntil: number, mix: Partial<CrowdMix>): Flight {
  const world = makeWorld({ rows: 7, left: ['A'], right: ['B', 'C'], lastRowLeftOnly: true });
  const crowd = makeCrowd(world, details.seed, BOARDING_OPENS_AT, arrivalsUntil, mix);
  return { ...details, planeName: 'Beechcrate 1900', world, crowd, boardingOpensAt: BOARDING_OPENS_AT };
}

function regional(details: Details, mix: Partial<CrowdMix> = {}): Flight {
  const world = makeWorld({ rows: 13, left: ['A', 'B'], right: ['C', 'D'], lastRowLeftOnly: true });
  const crowd = makeCrowd(world, details.seed, BOARDING_OPENS_AT, BOARDING_OPENS_AT + 180, mix);
  return { ...details, planeName: 'Bombastic SeeJay 200', world, crowd, boardingOpensAt: BOARDING_OPENS_AT };
}

// Every seed and target below comes from trying many crowds: boarding with no rules just misses, and each star needs a
// better plan. After changing how people behave, check them all with scripts/playtest.ts.

export const firstFlight = (seed = 267): Flight => commuter({
  id: 'first',
  name: 'Flight 19 to Duluth',
  brief: 'Nineteen seats and one aisle. Cards decide who boards when, and two are enough.',
  seed,
  departsAt: 98,
  moodFloor: 70,
  starSpareSeconds: 6,
  starMood: 85,
  maxCards: 2,
  bagRules: [],
}, 100, { sprinter: 0, restroomRunner: 0, sneakyBag: 0, obviouslyBigBag: 0, families: 0 });

export const familyFlight = (seed = 157): Flight => commuter({
  id: 'family',
  name: 'Flight 64 to Orlando',
  brief: 'Families, and people who need a little longer. New at this gate: you can limit how many carry-ons come aboard.',
  seed,
  departsAt: 107,
  moodFloor: 70,
  starSpareSeconds: 9,
  starMood: 79,
  maxCards: 3,
  bagRules: ['carryOnLimit'],
}, 100, { sprinter: 0, families: 6, needsTime: 6, frequentFlyer: 0, sneakyBag: 0, obviouslyBigBag: 0, carryOns: 44, largeBags: 32 });

/** The 50-seat flight that most tests use. */
export const regionalFlight = (seed = 11275): Flight => regional({
  id: 'regional',
  name: 'Flight 218 to Omaha',
  brief: 'A bigger plane with bins that fill up. New at this gate: a sizer for large bags, and a rule about whose bin is whose.',
  seed,
  departsAt: 189.5,
  moodFloor: 72,
  starSpareSeconds: 9,
  starMood: 79,
  maxCards: 5,
  bagRules: ALL_BAG_RULES,
});

export const mondayFlight = (seed = 22): Flight => regional({
  id: 'monday',
  name: 'Flight 6 to Newark',
  brief: 'Monday, 6 am. Frequent flyers everywhere, all of them in a hurry, and the sizer is out for repair.',
  seed,
  departsAt: 173,
  moodFloor: 68,
  starSpareSeconds: 12,
  starMood: 75,
  maxCards: 4,
  bagRules: ['carryOnLimit', 'ownRowOnly'],
}, { families: 0, couples: 1, frequentFlyer: 20, hoverer: 6, sprinter: 3, folder: 5, needsTime: 1 });

export const holidayFlight = (seed = 73): Flight => regional({
  id: 'holiday',
  name: 'Flight 1225 to Denver',
  brief: 'The last flight before the holidays. Everyone brought presents, and some of the presents are enormous.',
  seed,
  departsAt: 182.5,
  moodFloor: 69,
  starSpareSeconds: 9,
  starMood: 81,
  maxCards: 5,
  bagRules: ALL_BAG_RULES,
}, { families: 4, couples: 5, frequentFlyer: 3, binHog: 4, sneakyBag: 3, obviouslyBigBag: 2, carryOns: 46, largeBags: 26 });

/** In the order they are played. Each opens once the one before is passed. */
export const puzzles = [firstFlight, familyFlight, regionalFlight, mondayFlight, holidayFlight];

/** A 402-seat plane used to prove that the browser can handle the biggest crowd. */
export function stressFlight(): Flight {
  const world = makeWorld({ rows: 67, left: ['A', 'B', 'C'], right: ['D', 'E', 'F'] });
  const seed = 402;
  const boardingOpensAt = 18;
  const departsAt = 1360; // one aisle needs about 1020 with no rules
  return {
    id: 'stress',
    name: 'Flight 402 to Everywhere',
    planeName: 'Airbustle Corridor 402',
    brief: 'Everyone, going everywhere.',
    world,
    crowd: makeCrowd(world, seed, boardingOpensAt, departsAt),
    seed,
    boardingOpensAt,
    departsAt,
    moodFloor: 55,
    starSpareSeconds: 30,
    starMood: 68,
    maxCards: 5,
    bagRules: ALL_BAG_RULES,
  };
}
