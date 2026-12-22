import type { Recap, Sim } from './types.ts';

/** Call once sim.finishedAt is set. */
export function buildRecap(_sim: Sim): Recap {
  throw new Error('not built');
}
