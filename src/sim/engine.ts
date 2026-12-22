import type { Flight, Rulebook, Sim } from './types.ts';

export function createSim(_flight: Flight, _rulebook: Rulebook): Sim {
  throw new Error('not built');
}

/** Advances the sim by exactly one TICK. Does nothing once finishedAt is set. */
export function stepSim(_sim: Sim): void {
  throw new Error('not built');
}

/** Steps until the sim finishes. */
export function runToEnd(_sim: Sim): Sim {
  throw new Error('not built');
}
