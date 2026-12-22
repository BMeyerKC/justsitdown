import type { Sim } from '../sim/types.ts';

export interface Hud {
  show(): void;
  hide(): void;
  update(sim: Sim, playback: { paused: boolean; speed: number }): void;
}

export const SPEEDS = [1, 2, 4] as const;

export function createHud(
  _root: HTMLElement,
  _opts: { onPauseToggle: () => void; onSpeed: (speed: number) => void; onRestart: () => void; onEditRules: () => void },
): Hud {
  throw new Error('not built');
}
