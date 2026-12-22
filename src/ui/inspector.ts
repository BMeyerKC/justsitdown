import type { Sim } from '../sim/types.ts';

export interface Inspector {
  /** Pass null to close. Safe to call every frame. */
  update(sim: Sim, passengerId: number | null): void;
}

export function createInspector(_root: HTMLElement, _opts: { onClose: () => void }): Inspector {
  throw new Error('not built');
}
