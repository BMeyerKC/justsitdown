/** Best result per flight id. */
export type Stars = Record<string, number>;

const KEY = 'justsitdown.stars';

/** Reads the saved stars. Storage can be blocked, or hold something the game did not write. */
export function loadStars(): Stars {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return Object.fromEntries(Object.entries(saved ?? {}).filter(([, n]) => [1, 2, 3].includes(n)));
  } catch {
    return {};
  }
}

/** Keeps the best result, and still returns it for this visit when it cannot be saved. */
export function withResult(stars: Stars, id: string, won: number): Stars {
  if (won <= (stars[id] ?? 0)) return stars;
  const next = { ...stars, [id]: won };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* Private windows can refuse. */ }
  return next;
}

/** A flight opens once the one before it is passed. */
export const isOpen = (ids: readonly string[], index: number, stars: Stars): boolean => index === 0 || (stars[ids[index - 1]] ?? 0) > 0;
