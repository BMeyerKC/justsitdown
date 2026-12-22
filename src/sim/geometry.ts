import type { Point } from './types.ts';

export function pathLength(path: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  return total;
}

/** Point and heading at arc length `s`. Clamps to both ends. */
export function pointAt(path: readonly Point[], s: number): Point & { heading: number } {
  let left = Math.max(0, s);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const heading = Math.atan2(b.y - a.y, b.x - a.x);
    if (left <= len || i === path.length - 1) {
      const k = len === 0 ? 0 : Math.min(1, left / len);
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, heading };
    }
    left -= len;
  }
  return { ...path[0], heading: 0 };
}
