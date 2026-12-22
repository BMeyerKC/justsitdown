import type { Flight } from './types.ts';
import { makeCrowd } from './crowd.ts';
import { makeWorld } from './world.ts';

/** The first playable flight: a 50-seat regional jet with a fixed crowd. The default seed was picked out of thousands because rules rank clearly on it. */
export function regionalFlight(seed = 6418): Flight {
  const world = makeWorld({ rows: 13, left: ['A', 'B'], right: ['C', 'D'], lastRowLeftOnly: true });
  const boardingOpensAt = 18;
  const departsAt = boardingOpensAt + 180; // 30 airline minutes
  return {
    id: 'regional',
    name: 'Flight 218 to Omaha',
    planeName: 'Bombastic SeeJay 200',
    world,
    crowd: makeCrowd(world, seed, boardingOpensAt, departsAt),
    seed,
    boardingOpensAt,
    departsAt: departsAt - 20.5, // arrivals stay tied to the round 30 minutes
    // Boarding with no rules just misses. Each star needs a better plan, see scripts/playtest.ts.
    moodFloor: 65,
    starSpareSeconds: 6,
    starMood: 82,
    maxCards: 5,
  };
}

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
    world,
    crowd: makeCrowd(world, seed, boardingOpensAt, departsAt),
    seed,
    boardingOpensAt,
    departsAt,
    moodFloor: 55,
    starSpareSeconds: 30,
    starMood: 68,
    maxCards: 5,
  };
}
