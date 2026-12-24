import { describe, expect, it } from 'vitest';
import { chairPosition, clampCamera, fitCamera, layoutBubbles, panToShow, pickNearest, pinch, rowPosition, steppedOut, tickProgress, timerProgress, turnToward, zoomAt } from './layout.ts';
import type { Phase, Point, Seat } from '../sim/types.ts';

const world = { width: 23.3, height: 14.4 };

it.each([0, Math.PI / 2, Math.PI, -Math.PI / 2])('approaches gate chairs from the front at heading %i', (heading) => {
  const start = { x: 3, y: 0 };
  const chair = { kind: 'chair' as const, x: 0, y: 0, heading, way: [start] };
  expect(chairPosition(chair, start)).toEqual(start);
  const near = chairPosition(chair, { x: 0.5, y: 0 });
  expect(near.x).toBeCloseTo(0.5 * Math.cos(heading));
  expect(near.y).toBeCloseTo(0.5 * Math.sin(heading));
});

it.each([-1, 1])('uses the gap before sitting on side %i', (side) => {
  const seat = { x: 6, y: 4 + side * 2, aisle: { aisleY: 4 } } as Seat;
  expect(rowPosition(seat, 0)).toEqual({ x: 6, y: 4 });
  expect(rowPosition(seat, 0.5).x).toBeCloseTo(5.475);
  expect(rowPosition(seat, 0.8).y).toBe(seat.y);
  expect(rowPosition(seat, 1)).toEqual({ x: 6, y: seat.y });
});

describe('camera', () => {
  it('fits the whole world inside the free part of the view', () => {
    const view = { x: 460, y: 60, w: 1140, h: 840 };
    const cam = fitCamera(world, view);
    expect(cam.x).toBeGreaterThanOrEqual(view.x - 1e-6);
    expect(cam.y).toBeGreaterThanOrEqual(view.y - 1e-6);
    expect(cam.x + world.width * cam.scale).toBeLessThanOrEqual(1600 + 1e-6);
    expect(cam.y + world.height * cam.scale).toBeLessThanOrEqual(900 + 1e-6);
    expect(cam.scale).toBeCloseTo(1140 / 23.3);
  });

  it('keeps the world point under the cursor while zooming, within limits', () => {
    const cam = { x: 100, y: 50, scale: 60 };
    const cursor = { x: 700, y: 400 };
    const next = zoomAt(cam, cursor, 1.5, 10, 240);
    expect(next.scale).toBe(90);
    expect((cursor.x - next.x) / next.scale).toBeCloseTo((cursor.x - cam.x) / cam.scale);
    expect((cursor.y - next.y) / next.scale).toBeCloseTo((cursor.y - cam.y) / cam.scale);
    expect(zoomAt(cam, cursor, 100, 10, 240).scale).toBe(240);
  });

  it('keeps the same spots under both fingers while pinching', () => {
    const cam = { x: 100, y: 50, scale: 20 };
    const from: [Point, Point] = [{ x: 100, y: 300 }, { x: 200, y: 300 }];
    const to: [Point, Point] = [{ x: 80, y: 340 }, { x: 280, y: 340 }];
    const next = pinch(cam, from, to, 10, 240);
    expect(next.scale).toBe(40);
    from.forEach((p, i) => {
      expect((to[i].x - next.x) / next.scale).toBeCloseTo((p.x - cam.x) / cam.scale);
      expect((to[i].y - next.y) / next.scale).toBeCloseTo((p.y - cam.y) / cam.scale);
    });
    expect(pinch(cam, from, to, 10, 30).scale).toBe(30);
  });

  it('survives two fingers on one spot', () => {
    const spot = { x: 50, y: 50 };
    const next = pinch({ x: 0, y: 0, scale: 20 }, [spot, spot], [spot, { x: 60, y: 50 }], 10, 240);
    expect(Object.values(next).every(Number.isFinite)).toBe(true);
  });

  it('cannot be dragged out of sight', () => {
    const view = { x: 0, y: 0, w: 1600, h: 900 };
    const away = clampCamera({ x: -99999, y: 99999, scale: 60 }, world, view);
    expect(away.x + world.width * 60).toBeCloseTo(120);
    expect(away.y).toBeCloseTo(780);
  });
});

describe('interpolation', () => {
  it('stays inside the last tick when several ticks ran in one frame', () => {
    expect(tickProgress(0.25, 1)).toBe(0.25);
    expect(tickProgress(0, 4)).toBe(0.75);
    expect(tickProgress(1, 4)).toBe(1);
  });

  it('turns the short way round', () => {
    expect(turnToward(3, -3, 1)).toBeCloseTo(3 + (2 * Math.PI - 6));
  });
});

it('fills the wheel on the sim clock and hides it on the release tick', () => {
  const timer = { busySince: 5, busyUntil: 9 };
  expect(timerProgress(timer, 5, 4.98)).toBe(0);
  expect(timerProgress(timer, 7.05, 7)).toBe(0.5);
  expect(timerProgress(timer, 9, 8.98)).toBeNull();
  expect(timerProgress({ busySince: 0, busyUntil: 0 }, 0, -0.05)).toBeNull();
});

it('sends seated people nearer the aisle out for a newcomer, one behind the other', () => {
  const aisle = { aisleY: 4 };
  const seat = (row: number, side: Seat['side'], y: number) => ({ row, side, y, aisle }) as Seat;
  const seats = [seat(4, 'left', 1), seat(4, 'left', 2), seat(4, 'left', 3), seat(4, 'right', 5), seat(5, 'left', 3)];
  const out = (...phases: Phase[]) => [...steppedOut(phases.map((phase, id) => ({ id, phase })), seats)];
  expect(out('shuffling', 'seated', 'seated', 'seated', 'seated')).toEqual([[1, { back: 0.55, forId: 0 }], [2, { back: 1.1, forId: 0 }]]);
  expect(out('sitting', 'away', 'seated', 'seated', 'seated')).toEqual([[2, { back: 0.55, forId: 0 }]]);
  expect(out('seated', 'seated', 'shuffling', 'seated', 'seated')).toEqual([]);
});

it('picks the closest passenger within reach', () => {
  const people = [{ id: 3, x: 10, y: 0 }, { id: 8, x: 4, y: 0 }];
  expect(pickNearest(people, { x: 0, y: 0 }, 14)).toBe(8);
  expect(pickNearest(people, { x: 100, y: 0 }, 14)).toBeNull();
});

describe('panToShow', () => {
  const view = { x: 460, y: 60, w: 820, h: 660 };
  const card = { x: 982, y: 72, w: 286, h: 400 };
  it('leaves the view alone when the passenger can be seen', () => {
    expect(panToShow({ x: 700, y: 300 }, view, card)).toEqual({ x: 0, y: 0 });
    expect(panToShow({ x: 1100, y: 600 }, view, card)).toEqual({ x: 0, y: 0 });
  });
  it('brings the passenger out from behind the card, or in from outside', () => {
    expect(panToShow({ x: 1100, y: 300 }, view, card)).toEqual({ x: -158, y: 0 });
    expect(panToShow({ x: 400, y: 800 }, view, card)).toEqual({ x: 100, y: -120 });
  });
});

describe('layoutBubbles', () => {
  const view = { x: 0, y: 0, w: 800, h: 600 };
  const box = (x: number, y: number, slot = -1) => ({ x, y, w: 150, h: 36, slot });

  it('keeps bubbles on screen', () => {
    for (const p of layoutBubbles([box(5, 5), box(795, 595), box(-50, 300)], view)) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x + 150).toBeLessThanOrEqual(800);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y + 36).toBeLessThanOrEqual(600);
    }
  });

  it('does not overlap bubbles of people standing together', () => {
    const spots = layoutBubbles([0, 1, 2, 3, 4].map((i) => box(400 + i * 30, 400)), view);
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => {
      expect(Math.abs(a.x - b.x) >= 150 || Math.abs(a.y - b.y) >= 36).toBe(true);
    }));
  });

  it('does not cover an avoided rectangle when there is room elsewhere', () => {
    const pin = { x: 390, y: 340, w: 25, h: 34 };
    const [free] = layoutBubbles([box(400, 400)], view);
    const [moved] = layoutBubbles([box(400, 400)], view, [pin]);
    const covers = (b: { x: number; y: number }) => b.x < pin.x + pin.w && b.x + 150 > pin.x && b.y < pin.y + pin.h && b.y + 36 > pin.y;
    expect(covers(free)).toBe(true);
    expect(covers(moved)).toBe(false);
  });

  it('keeps its slot while that still works', () => {
    expect(layoutBubbles([box(400, 400, 4)], view)[0].slot).toBe(4);
  });
});
