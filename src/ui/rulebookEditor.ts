import type { Flight, Rulebook } from '../sim/types.ts';

export interface RulebookEditor {
  show(): void;
  hide(): void;
}

export function createRulebookEditor(
  _root: HTMLElement,
  _opts: {
    flight: Flight;
    initial: Rulebook;
    onStart: (rulebook: Rulebook) => void;
    /** Passenger ids a hovered or focused card reaches, or null. */
    onPreview: (ids: number[] | null) => void;
  },
): RulebookEditor {
  throw new Error('not built');
}
