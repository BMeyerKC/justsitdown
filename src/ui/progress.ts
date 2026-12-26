import type { BagRules, Recap, Rulebook, RuleCard } from '../sim/types.ts';

/** Best result per flight id. */
export type Stars = Record<string, number>;
/** The rulebook a player last boarded a flight with. `at` is when, by the browser's clock. */
export interface SavedRules { cards: Omit<RuleCard, 'id'>[]; bags: BagRules; at: number }
/** How a boarding with a saved rulebook went. */
export type SaveResult = Pick<Recap, 'stars' | 'spareSeconds' | 'averageMood'>;
/** A rulebook the player chose to keep. `result` is null until a boarding uses the same rules. */
export interface Save extends SavedRules { result: SaveResult | null }
/** What a player keeps between visits, by flight id. The key of a save is the flight id and its number, such as "first-1". */
export interface Progress { stars: Stars; rulebooks: Record<string, SavedRules>; saves: Record<string, Save> }

export const noProgress = (): Progress => ({ stars: {}, rulebooks: {}, saves: {} });

const KEYS = { stars: 'justsitdown.stars', rulebooks: 'justsitdown.rulebooks', saves: 'justsitdown.saves' };
/** The saves of each flight. functions/progress.js knows them too. */
const NUMBERS = [1, 2, 3];
const saveKey = (id: string, number: number) => `${id}-${number}`;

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
  saves: load(KEYS.saves, (save) => Number.isFinite(save?.at) && (save.result === null
    || [save.result?.stars, save.result?.spareSeconds, save.result?.averageMood].every(Number.isFinite))),
});

/** Still returns the progress for this visit when it cannot be saved. */
export function saveProgress(progress: Progress): Progress {
  try {
    localStorage.setItem(KEYS.stars, JSON.stringify(progress.stars));
    localStorage.setItem(KEYS.rulebooks, JSON.stringify(progress.rulebooks));
    localStorage.setItem(KEYS.saves, JSON.stringify(progress.saves));
  } catch { /* Private windows can refuse. */ }
  return progress;
}

/** Keeps the best result. */
export const withResult = (progress: Progress, id: string, won: number): Progress =>
  won <= (progress.stars[id] ?? 0) ? progress : saveProgress({ ...progress, stars: { ...progress.stars, [id]: won } });

const toKeep = ({ cards, bags }: Rulebook, at: number): SavedRules => ({ cards: cards.map(({ who, action }) => ({ who, action })), bags, at });

export const withRulebook = (progress: Progress, id: string, rulebook: Rulebook, at: number): Progress =>
  saveProgress({ ...progress, rulebooks: { ...progress.rulebooks, [id]: toKeep(rulebook, at) } });

/** The three saves of a flight, in order. Null is an empty one. */
export const savesOf = (progress: Progress, id: string): (Save | null)[] => NUMBERS.map((n) => progress.saves[saveKey(id, n)] ?? null);

export function withSave(progress: Progress, id: string, number: number, rulebook: Rulebook, result: SaveResult | null, at: number): Progress {
  const key = saveKey(id, number);
  // Always newer than what it replaces, even when another device's clock runs ahead.
  const newer = Math.max(at, (progress.saves[key]?.at ?? 0) + 1);
  return saveProgress({ ...progress, saves: { ...progress.saves, [key]: { ...toKeep(rulebook, newer), result } } });
}

/** Adds the result of a boarding to the saves with the same rules that have none. */
export function withSaveResults(progress: Progress, id: string, matches: (save: Save) => boolean, result: SaveResult): Progress {
  const keys = NUMBERS.map((n) => saveKey(id, n)).filter((key) => {
    const save = progress.saves[key];
    return save && !save.result && matches(save);
  });
  if (keys.length === 0) return progress;
  return saveProgress({ ...progress, saves: { ...progress.saves, ...Object.fromEntries(keys.map((key) => [key, { ...progress.saves[key], result }])) } });
}

function pick<T>(a: Record<string, T>, b: Record<string, T>, isBetter: (x: T, y: T) => boolean): Record<string, T> {
  const best = new Map(Object.entries(a));
  for (const [id, value] of Object.entries(b)) if (!best.has(id) || isBetter(value, best.get(id)!)) best.set(id, value);
  return Object.fromEntries(best);
}

/** The most stars, the latest rulebook and the latest saves of each flight. functions/progress.js does the same. */
export const merge = (a: Progress, b: Progress): Progress => ({
  stars: pick(a.stars, b.stars, (x, y) => x > y),
  rulebooks: pick(a.rulebooks, b.rulebooks, (x, y) => x.at > y.at),
  saves: pick(a.saves, b.saves, (x, y) => x.at > y.at || (x.at === y.at && !y.result && !!x.result)),
});

/** A flight opens once the one before it is passed. */
export const isOpen = (ids: readonly string[], index: number, stars: Stars): boolean => index === 0 || (stars[ids[index - 1]] ?? 0) > 0;
