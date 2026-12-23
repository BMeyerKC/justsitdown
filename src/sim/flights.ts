import type { Flight } from './types.ts';
import { makeCrowd, type CrowdMix } from './crowd.ts';
import { makeWorld, type PlaneConfig } from './world.ts';

const BOARDING_OPENS_AT = 18;
const ALL_BAG_RULES = ['sizer', 'carryOnLimit', 'ownRowOnly'] as const;

type Details = Omit<Flight, 'planeName' | 'world' | 'crowd' | 'boardingOpensAt'>;

/** `arrivalsUntil` sets the pace at which the crowd turns up. It is apart from the departure time, so that tuning one leaves the other alone. */
function makeFlight(planeName: string, config: PlaneConfig, arrivalsUntil: number, details: Details, mix: Partial<CrowdMix> = {}): Flight {
  const world = makeWorld(config);
  const crowd = makeCrowd(world, details.seed, BOARDING_OPENS_AT, arrivalsUntil, mix);
  return { ...details, planeName, world, crowd, boardingOpensAt: BOARDING_OPENS_AT };
}

function commuter(details: Details, arrivalsUntil: number, mix: Partial<CrowdMix>): Flight {
  return makeFlight('Beechcrate 1900', {
    rows: 7, left: ['A'], right: ['B', 'C'], lastRowLeftOnly: true, restrooms: {},
  }, arrivalsUntil, details, mix);
}

function regional(details: Details, mix: Partial<CrowdMix> = {}): Flight {
  return makeFlight('Bombastic SeeJay 200', {
    rows: 13, left: ['A', 'B'], right: ['C', 'D'], lastRowLeftOnly: true,
  }, BOARDING_OPENS_AT + 180, details, mix);
}

// Every seed and target below comes from trying many crowds: boarding with no rules just misses, and each star needs a
// better plan. After changing how people behave, check them all with scripts/playtest.ts.

export const firstFlight = (seed = 267): Flight => commuter({
  id: 'first',
  name: 'Flight 19 to Duluth',
  brief: 'Nineteen seats and one aisle.',
  notice: 'Cards decide who boards when. Two are enough.',
  seed,
  departsAt: 100,
  moodFloor: 70,
  starSpareSeconds: 6,
  starMood: 85,
  maxCards: 2,
  bagRules: [],
}, 100, { sprinter: 0, restroomRunner: 0, sneakyBag: 0, obviouslyBigBag: 0, families: 0 });

export const familyFlight = (seed = 157): Flight => commuter({
  id: 'family',
  name: 'Flight 64 to Orlando',
  brief: 'Families, and people who need a little longer.',
  notice: 'New: you can limit how many carry-ons come aboard.',
  seed,
  departsAt: 110.5,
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
  brief: 'A bigger plane with bins that fill up.',
  notice: 'New: a sizer for large bags, and a rule about whose bin is whose.',
  seed,
  departsAt: 187.5,
  moodFloor: 72,
  starSpareSeconds: 8,
  starMood: 79,
  maxCards: 5,
  bagRules: ALL_BAG_RULES,
});

export const mondayFlight = (seed = 406): Flight => regional({
  id: 'monday',
  name: 'Flight 6 to Newark',
  brief: 'Monday, 6 am. Frequent flyers everywhere, all of them in a hurry.',
  notice: 'The sizer is out for repair.',
  seed,
  departsAt: 174,
  moodFloor: 68,
  starSpareSeconds: 12,
  starMood: 75,
  maxCards: 4,
  bagRules: ['carryOnLimit', 'ownRowOnly'],
}, { families: 0, couples: 1, frequentFlyer: 20, hoverer: 6, sprinter: 3, folder: 5, needsTime: 1 });

export const holidayFlight = (seed = 73): Flight => regional({
  id: 'holiday',
  name: 'Flight 1225 to Denver',
  brief: 'The last flight before the holidays. Everyone brought presents.',
  notice: 'Some of the presents are enormous.',
  seed,
  departsAt: 184.5,
  moodFloor: 69,
  starSpareSeconds: 9,
  starMood: 81,
  maxCards: 5,
  bagRules: ALL_BAG_RULES,
}, { families: 4, couples: 5, frequentFlyer: 3, binHog: 4, sneakyBag: 3, obviouslyBigBag: 2, carryOns: 46, largeBags: 26 });

const shuttleFlight = (seed = 194) => makeFlight('Embraer E175', {
  rows: 20, left: ['A', 'B'], right: ['C', 'D'], restrooms: { 0: ['left'], 20: ['left'] },
}, 240, {
  id: 'shuttle', name: 'Flight 80 to Chicago', seed,
  brief: 'Twenty rows of commuters.',
  notice: 'The early birds have already claimed every chair near the gate.',
  departsAt: 208.5, moodFloor: 71, starSpareSeconds: 6, starMood: 80,
  maxCards: 5, bagRules: ALL_BAG_RULES,
}, { frequentFlyer: 14, families: 1 });

const coastFlight = (seed = 220) => makeFlight('Airbus A220', {
  rows: 24, left: ['A', 'B'], right: ['C', 'D', 'E'], restrooms: { 0: ['left'], 24: ['left', 'right'] },
}, 340, {
  id: 'coast', name: 'Flight 220 to Seattle', seed,
  brief: 'Two seats on the left, three on the right.',
  notice: 'Middle seats can get in the way, too.',
  departsAt: 336, moodFloor: 64, starSpareSeconds: 12, starMood: 72,
  maxCards: 5, bagRules: ALL_BAG_RULES,
}, { couples: 6, folder: 4 });

const islandFlight = (seed = 1) => makeFlight('Boeing 737-800', {
  rows: 29, left: ['A', 'B', 'C'], right: ['D', 'E', 'F'], restrooms: { 0: ['left'], 29: ['left', 'right'] },
}, 460, {
  id: 'island', name: 'Flight 737 to Honolulu', seed,
  brief: 'Six across and one narrow aisle.',
  notice: 'Half the beach is coming along as carry-on luggage.',
  departsAt: 425.5, moodFloor: 61, starSpareSeconds: 12, starMood: 66,
  maxCards: 5, bagRules: ALL_BAG_RULES,
}, { families: 4, carryOns: 44, largeBags: 25 });

const atlanticFlight = (seed = 21) => makeFlight('Airbus A330', {
  rows: 30, left: ['A', 'B'], center: ['C', 'D', 'E', 'F'], right: ['G', 'H'],
  restrooms: { 0: ['left', 'right'], 6: ['left', 'right'], 20: ['centerLeft', 'centerRight'], 30: ['left', 'right'] },
}, 450, {
  id: 'atlantic', name: 'Flight 330 to Dublin', seed,
  brief: 'Keep both sides moving.',
  notice: 'Two aisles share one door. Each half of the plane has its own bins.',
  departsAt: 393, moodFloor: 74, starSpareSeconds: 17, starMood: 75,
  maxCards: 5, bagRules: ALL_BAG_RULES,
}, { couples: 3, families: 1, frequentFlyer: 12 });

const pacificFlight = (seed = 3) => makeFlight('Boeing 777-300ER', {
  rows: 36, firstClassRows: 5, left: ['A', 'B', 'C'], center: ['D', 'E', 'F', 'G'], right: ['H', 'J', 'K'],
  restrooms: { 16: ['left', 'centerLeft', 'centerRight', 'right'], 26: ['left', 'right'], 36: ['left', 'right'] },
}, 620, {
  id: 'pacific', name: 'Flight 777 to Tokyo', seed,
  brief: 'Board at door 2L.',
  notice: 'First class turns toward the nose (rows 1–5), economy toward the tail (rows 6–36). You decide who goes first.',
  departsAt: 518, moodFloor: 68, starSpareSeconds: 21, starMood: 74,
  maxCards: 5, bagRules: ALL_BAG_RULES,
}, { couples: 2, families: 2, largeBags: 24 });

/** In the order they are played. Each opens once the one before is passed. */
export const puzzles = [
  firstFlight, familyFlight, regionalFlight, mondayFlight, holidayFlight,
  shuttleFlight, coastFlight, islandFlight, atlanticFlight, pacificFlight,
];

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
