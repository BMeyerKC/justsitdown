import type { Flight } from './types.ts';

/** The first playable flight: a 50-seat regional jet with a fixed crowd. */
export function regionalFlight(): Flight {
  throw new Error('not built');
}

/** A 402-seat plane used to prove that the browser can handle the biggest crowd. */
export function stressFlight(): Flight {
  throw new Error('not built');
}
