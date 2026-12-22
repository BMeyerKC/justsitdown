import type { Sim } from '../sim/types.ts';

export interface Renderer {
  setSim(sim: Sim): void;
  /** Draws the current sim. `dt` is real seconds since the last frame, `alpha` 0..1 is progress to the next tick. */
  render(dt: number, alpha: number): void;
  /** Highlights a passenger, or none. */
  select(id: number | null): void;
  /** Highlights seats while a rule card is hovered in the editor. */
  highlightPassengerSeats(ids: number[] | null): void;
  destroy(): void;
}

export async function createRenderer(_host: HTMLElement, _onPick: (passengerId: number | null) => void): Promise<Renderer> {
  throw new Error('not built');
}
