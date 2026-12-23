import type { BagRules, Rulebook, RuleCard } from '../sim/types.ts';

/** Best result per flight id. */
export type Stars = Record<string, number>;
/** The rulebook a player last boarded a flight with. `at` is when, by the browser's clock. */
export interface SavedRules { cards: Omit<RuleCard, 'id'>[]; bags: BagRules; at: number }
/** What a player keeps between visits, by flight id. */
export interface Progress { stars: Stars; rulebooks: Record<string, SavedRules> }

export const noProgress = (): Progress => ({ stars: {}, rulebooks: {} });

const KEYS = { stars: 'justsitdown.stars', rulebooks: 'justsitdown.rulebooks' };

/** Saved entries that pass the check. Storage can be blocked, or hold something the game did not write. */
function load<T>(key: string, check: (value: any) => boolean): Record<string, T> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return Object.fromEntries(Object.entries(saved ?? {}).filter(([, value]) => check(value)));
  } catch {
    return {};
  }
}

/** Reads what this browser saved. `fitRulebook` checks a rulebook further when its flight is opened. */
export const loadProgress = (): Progress => ({
  stars: load(KEYS.stars, (n) => [1, 2, 3].includes(n)),
  rulebooks: load(KEYS.rulebooks, (rules) => Number.isFinite(rules?.at)),
});

/** Still returns the progress for this visit when it cannot be saved. */
export function saveProgress(progress: Progress): Progress {
  try {
    localStorage.setItem(KEYS.stars, JSON.stringify(progress.stars));
    localStorage.setItem(KEYS.rulebooks, JSON.stringify(progress.rulebooks));
  } catch { /* Private windows can refuse. */ }
  return progress;
}

/** Keeps the best result. */
export const withResult = (progress: Progress, id: string, won: number): Progress =>
  won <= (progress.stars[id] ?? 0) ? progress : saveProgress({ ...progress, stars: { ...progress.stars, [id]: won } });

export function withRulebook(progress: Progress, id: string, { cards, bags }: Rulebook, at: number): Progress {
  const rules = { cards: cards.map(({ who, action }) => ({ who, action })), bags, at };
  return saveProgress({ ...progress, rulebooks: { ...progress.rulebooks, [id]: rules } });
}

function pick<T>(a: Record<string, T>, b: Record<string, T>, isBetter: (x: T, y: T) => boolean): Record<string, T> {
  const best = new Map(Object.entries(a));
  for (const [id, value] of Object.entries(b)) if (!best.has(id) || isBetter(value, best.get(id)!)) best.set(id, value);
  return Object.fromEntries(best);
}

/** The most stars and the latest rulebook of each flight. functions/progress.js does the same. */
export const merge = (a: Progress, b: Progress): Progress => ({
  stars: pick(a.stars, b.stars, (x, y) => x > y),
  rulebooks: pick(a.rulebooks, b.rulebooks, (x, y) => x.at > y.at),
});

/** A flight opens once the one before it is passed. */
export const isOpen = (ids: readonly string[], index: number, stars: Stars): boolean => index === 0 || (stars[ids[index - 1]] ?? 0) > 0;
