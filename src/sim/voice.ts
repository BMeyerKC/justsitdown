import type { Passenger, Sim } from './types.ts';

/** Moments when a passenger may speak. */
export type Line =
  | 'hovering' | 'lineJumped' | 'confused' | 'blocked' | 'folding' | 'stowing' | 'forcingBag'
  | 'bagRejected' | 'bagTaken' | 'binFull' | 'binHog' | 'restroom' | 'squeeze' | 'letMeIn'
  | 'sprinting' | 'seated';

/** A short bubble (max 32 characters). `n` picks the variant, so the caller stays deterministic. */
export function say(_line: Line, _n: number): string {
  throw new Error('not built');
}

/** Gate announcement, mostly mumbled: only the group label is clear. */
export function announce(_groupLabel: string, _n: number): string {
  throw new Error('not built');
}

/** What a passenger is thinking right now, for the inspector. First person, one or two sentences. */
export function thoughtOf(_sim: Sim, _p: Passenger): string {
  throw new Error('not built');
}
