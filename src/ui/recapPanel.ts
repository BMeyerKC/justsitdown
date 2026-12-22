import type { Recap, Sim } from '../sim/types.ts';

export interface RecapPanel {
  show(recap: Recap, sim: Sim): void;
  hide(): void;
}

export function createRecapPanel(
  _root: HTMLElement,
  _opts: { onEditRules: () => void; onWatchAgain: () => void },
): RecapPanel {
  throw new Error('not built');
}
