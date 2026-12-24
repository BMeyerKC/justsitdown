// Pure helpers for the renderer: camera, interpolation, stepping out of a row, picking and bubble placement.
import type { PassengerState, Phase, Point, Rect, Seat, Spot } from '../sim/types.ts';

/** Bend the last leg through the space in front of the chair without changing queue timing. */
export function chairPosition(chair: Spot, at: Point): Point {
  const start = chair.way.at(-1);
  const distance = Math.hypot(at.x - chair.x, at.y - chair.y);
  const length = start ? Math.hypot(start.x - chair.x, start.y - chair.y) : 1.5;
  if (distance >= length) return { x: at.x, y: at.y };
  const reach = Math.min(0.7, length / 2);
  const front = { x: chair.x + reach * Math.cos(chair.heading), y: chair.y + reach * Math.sin(chair.heading) };
  if (distance <= reach) {
    return { x: chair.x + (front.x - chair.x) * distance / reach, y: chair.y + (front.y - chair.y) * distance / reach };
  }
  // Use the actual walking direction since the crowd can round the previous corner.
  const scale = length / distance;
  const t = (distance - reach) / (length - reach);
  return {
    x: front.x + (chair.x + (at.x - chair.x) * scale - front.x) * t,
    y: front.y + (chair.y + (at.y - chair.y) * scale - front.y) * t,
  };
}

/** Map the existing sit timer onto the gap in front of the row, then back into the seat. */
export function rowPosition(seat: Seat, progress: number, standBack = 0): Point {
  const front = seat.x - (seat.aisle.direction === -1 ? 0.85 : 0.525); // halfway between rows
  const aisleX = seat.x + standBack;
  const approach = Math.min(1, progress / 0.2);
  const across = Math.max(0, Math.min(1, (progress - 0.2) / 0.6));
  const sit = Math.max(0, (progress - 0.8) / 0.2);
  return {
    x: aisleX + (front - aisleX) * approach + (seat.x - front) * sit,
    y: seat.aisle.aisleY + (seat.y - seat.aisle.aisleY) * across,
  };
}

/** screen = world * scale + (x, y) */
export interface Camera { x: number; y: number; scale: number }

/** Shows the whole world, centred in `view`. */
export function fitCamera(world: { width: number; height: number }, view: Rect): Camera {
  const scale = Math.max(1, Math.min(view.w / world.width, view.h / world.height));
  return {
    scale,
    x: view.x + (view.w - world.width * scale) / 2,
    y: view.y + (view.h - world.height * scale) / 2,
  };
}

/** Zooms while keeping the world point under the cursor still. */
export function zoomAt(cam: Camera, cursor: Point, factor: number, min: number, max: number): Camera {
  const scale = Math.min(max, Math.max(min, cam.scale * factor));
  const k = scale / cam.scale;
  return { scale, x: cursor.x - (cursor.x - cam.x) * k, y: cursor.y - (cursor.y - cam.y) * k };
}

/** Zooms and moves with two fingers, so that each stays on the same spot of the world. */
export function pinch(cam: Camera, from: [Point, Point], to: [Point, Point], min: number, max: number): Camera {
  const apart = ([a, b]: [Point, Point]) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  const middle = ([a, b]: [Point, Point]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const start = middle(from);
  const end = middle(to);
  const next = zoomAt(cam, start, apart(to) / apart(from), min, max);
  return { ...next, x: next.x + end.x - start.x, y: next.y + end.y - start.y };
}

/** Keeps at least `margin` px of the world inside the view, so it cannot be dragged out of sight. */
export function clampCamera(cam: Camera, world: { width: number; height: number }, view: Rect, margin = 120): Camera {
  const clamp = (at: number, size: number, start: number, length: number) =>
    Math.min(start + length - margin, Math.max(start + margin - size, at));
  return {
    scale: cam.scale,
    x: clamp(cam.x, world.width * cam.scale, view.x, view.w),
    y: clamp(cam.y, world.height * cam.scale, view.y, view.h),
  };
}

/** How far to move the view so that `p` is on screen and not behind the card on the right. */
export function panToShow(p: Point, view: Rect, card?: Rect, margin = 40): Point {
  const right = card && p.y < card.y + card.h + margin ? card.x : view.x + view.w;
  return {
    x: Math.max(view.x + margin, Math.min(right - margin, p.x)) - p.x,
    y: Math.max(view.y + margin, Math.min(view.y + view.h - margin, p.y)) - p.y,
  };
}

/** How far to go from the last position we saw to the current one, when `ticks` sim steps lie between them. */
export function tickProgress(alpha: number, ticks: number): number {
  return Math.max(0, 1 - (1 - alpha) / Math.max(1, ticks));
}

/** Moves `k` of the way to angle `to`, the short way round. */
export function turnToward(from: number, to: number, k: number): number {
  const diff = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + diff * k;
}

/** Interpolate within a tick, but drop the wheel as soon as the sim releases the passenger. */
export function timerProgress({ busySince, busyUntil }: Pick<PassengerState, 'busySince' | 'busyUntil'>, tick: number, now: number): number | null {
  if (busyUntil <= tick || busyUntil <= busySince) return null;
  return Math.max(0, Math.min(1, (now - busySince) / (busyUntil - busySince)));
}

interface Riser { back: number; forId: number }

/** Seated people who must stand in the aisle so a newcomer can pass, and how many metres behind their row each one waits. */
export function steppedOut(passengers: readonly { id: number; phase: Phase }[], seats: readonly Seat[]): Map<number, Riser> {
  const out = new Map<number, Riser>();
  const depth = (id: number) => Math.abs(seats[id].y - seats[id].aisle.aisleY);
  for (const { id, phase } of passengers) {
    if (phase !== 'shuffling' && phase !== 'sitting') continue;
    passengers
      .filter((o) => o.phase === 'seated' && seats[o.id].row === seats[id].row && seats[o.id].aisle === seats[id].aisle && seats[o.id].side === seats[id].side && depth(o.id) < depth(id))
      .sort((a, b) => depth(b.id) - depth(a.id)) // the aisle seat gets up first, so it ends up furthest back
      .forEach((o, k) => out.set(o.id, { back: 0.55 * (k + 1), forId: id }));
  }
  return out;
}

export function pickNearest(items: Iterable<Point & { id: number }>, at: Point, radius: number): number | null {
  let best: number | null = null;
  let bestD = radius;
  for (const item of items) {
    const d = Math.hypot(item.x - at.x, item.y - at.y);
    if (d <= bestD) {
      bestD = d;
      best = item.id;
    }
  }
  return best;
}

export interface BubbleBox {
  /** Point on screen that the bubble talks from. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Slot used last frame, -1 for a new bubble. */
  slot: number;
}

const BUBBLE_GAP = 16; // px between the speaker and the bubble, room for the tail

/** Places bubbles in order; each takes the first slot around its speaker that overlaps earlier ones and `avoid` least. */
export function layoutBubbles(boxes: readonly BubbleBox[], view: Rect, avoid: readonly Rect[] = []): { x: number; y: number; slot: number }[] {
  const placed = [...avoid];
  return boxes.map((b) => {
    let best = { x: 0, y: 0, slot: 0 };
    let bestCost = Infinity;
    for (let slot = 0; slot < 15; slot++) {
      const level = Math.floor(slot / 3);
      const shift = [0, -0.42, 0.42][slot % 3];
      const top = level < 4 ? b.y - BUBBLE_GAP - b.h - level * (b.h + 6) : b.y + BUBBLE_GAP * 2.5;
      const x = Math.max(view.x, Math.min(view.x + view.w - b.w, b.x + (shift - 0.5) * b.w));
      const y = Math.max(view.y, Math.min(view.y + view.h - b.h, top));
      let overlap = 0;
      for (const p of placed) {
        overlap += Math.max(0, Math.min(x + b.w, p.x + p.w) - Math.max(x, p.x)) * Math.max(0, Math.min(y + b.h, p.y + p.h) - Math.max(y, p.y));
      }
      // Staying put is worth a few slots, otherwise bubbles flicker between places as people walk.
      const cost = overlap + slot * 4 - (slot === b.slot ? 30 : 0);
      if (cost < bestCost) {
        bestCost = cost;
        best = { x, y, slot };
      }
    }
    placed.push({ x: best.x, y: best.y, w: b.w, h: b.h });
    return best;
  });
}
