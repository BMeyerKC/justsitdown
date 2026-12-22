import type { Bin, Passenger, Point, Seat, SeatKind, Side, Spot, World } from './types.ts';
import { pathLength } from './geometry.ts';
import { BIN_CAPACITY, BODY_GAP } from './tuning.ts';

export interface PlaneConfig {
  rows: number;
  /** Seat letters from window to aisle, e.g. ['A', 'B']. */
  left: string[];
  /** Seat letters from aisle to window, e.g. ['C', 'D']. */
  right: string[];
  /** The last row can be missing its right-hand seats. */
  lastRowLeftOnly?: boolean;
}

const PITCH = 1.05;
const SEAT_W = 0.66;
const AISLE_W = 0.74;
const DOOR_X = 3.4;
const FIRST_ROW_X = 5.6;
const QUEUE_STEP = 0.85;
const GATE_X = 9.2;
// Gate seating as in real lounges: units of four, back to back, each side facing the next unit across a gap.
const UNIT = 4;
const CHAIR_PITCH = 0.62;
const BACK_TO_BACK = 0.72;
const FACING = 2.6;
const WALKWAY = 1.2;
const STAND_PITCH = 0.75;

export function seatOf(world: World, p: Passenger): Seat {
  const seat = world.seats.find((s) => s.row === p.seat.row && s.letter === p.seat.letter);
  if (!seat) throw new Error(`${p.name} has no seat ${p.seat.row}${p.seat.letter} on this plane`);
  return seat;
}

/** A place for everyone: chairs for four in five, and room to stand beside or below them. */
function makeSpots(total: number, width: number): Spot[] {
  const left = 1.7;
  const right = width - 1.7;
  const rowDepth = UNIT * CHAIR_PITCH + WALKWAY;
  // Columns come in facing pairs, so that every chair looks across a gap at another one.
  const pairs = Math.round((total * 0.8) / (2 * UNIT));
  const pairsPerRow = Math.floor((right - left + BACK_TO_BACK) / (FACING + BACK_TO_BACK));
  const spots: Spot[] = [];
  for (let k = 0; k < pairs; k++) {
    const x = left + (k % pairsPerRow) * (FACING + BACK_TO_BACK);
    const top = 0.95 + Math.floor(k / pairsPerRow) * rowDepth;
    const via = { x: x + FACING / 2, y: top + UNIT * CHAIR_PITCH + 0.3 };
    for (let n = 0; n < UNIT; n++) {
      const y = top + n * CHAIR_PITCH;
      spots.push({ kind: 'chair', x, y, heading: 0, via }, { kind: 'chair', x: x + FACING, y, heading: Math.PI, via });
    }
  }
  let y = 0.95 + Math.floor((pairs - 1) / pairsPerRow) * rowDepth;
  let from = left + (((pairs - 1) % pairsPerRow) + 1) * (FACING + BACK_TO_BACK) + 0.6;
  const besideUntil = y + UNIT * CHAIR_PITCH - 0.3;
  while (spots.length < total) {
    if (y > besideUntil) from = left;
    for (let x = from; x <= right && spots.length < total; x += STAND_PITCH) spots.push({ kind: 'stand', x, y, heading: Math.PI / 2, via: null });
    y += STAND_PITCH;
  }
  return spots;
}

/** Lounge on top, plane along the bottom with its nose to the left, jet bridge between them. */
export function makeWorld(cfg: PlaneConfig): World {
  const seatTotal = cfg.rows * (cfg.left.length + cfg.right.length) - (cfg.lastRowLeftOnly ? cfg.right.length : 0);
  const cabinH = (cfg.left.length + cfg.right.length) * SEAT_W + AISLE_W;
  const cabinEnd = FIRST_ROW_X + (cfg.rows - 1) * PITCH + 0.9;
  const width = cabinEnd + 4.2;

  // The lounge, top to bottom: chairs, a walkway, then the lanes of the line. A big crowd makes it deeper.
  const spots = makeSpots(seatTotal, width);
  const spotsBottom = Math.max(...spots.map((s) => s.y));
  const right = width - 1.2;
  const lanes = Math.ceil((seatTotal * BODY_GAP) / (right - GATE_X + QUEUE_STEP));
  const gate: Point = { x: GATE_X, y: Math.max(6.6, spotsBottom + 2 + (lanes - 1) * QUEUE_STEP) };
  const bridgeY = gate.y + 1.55;

  const wallH = 0.35;
  const fuselage = { x: 0.4, y: gate.y + 3.15, w: width - 0.8, h: cabinH + wallH * 2 };
  const cabin = { x: 2.4, y: fuselage.y + wallH, w: cabinEnd - 2.4 + 1.7, h: cabinH };
  // "left" is the window side nearest the lounge, since the nose points to -x and y grows downwards.
  const aisleY = cabin.y + cfg.left.length * SEAT_W + AISLE_W / 2;

  const seats: Seat[] = [];
  const bins: Bin[] = [];
  for (let row = 1; row <= cfg.rows; row++) {
    const x = FIRST_ROW_X + (row - 1) * PITCH;
    const sides: [Side, string[]][] = [['left', cfg.left]];
    if (!(cfg.lastRowLeftOnly && row === cfg.rows)) sides.push(['right', cfg.right]);
    for (const [side, letters] of sides) {
      letters.forEach((letter, i) => {
        const fromAisle = side === 'left' ? letters.length - 1 - i : i;
        const offset = AISLE_W / 2 + SEAT_W * (fromAisle + 0.5);
        const kind: SeatKind = fromAisle === 0 ? 'aisle' : fromAisle === letters.length - 1 ? 'window' : 'middle';
        seats.push({ row, letter, kind, side, x, y: aisleY + (side === 'left' ? -offset : offset) });
      });
      const binOffset = AISLE_W / 2 + SEAT_W * 0.5;
      bins.push({ row, side, capacity: BIN_CAPACITY, x, y: aisleY + (side === 'left' ? -binOffset : binOffset) });
    }
  }

  const route: Point[] = [
    gate,
    { x: gate.x, y: bridgeY },
    { x: DOOR_X, y: bridgeY },
    { x: DOOR_X, y: aisleY },
    { x: cabinEnd + 0.9, y: aisleY },
  ];
  const aisleStartS = pathLength(route.slice(0, 4));

  // The line runs right from the gate, then snakes upwards.
  const queue: Point[] = [gate];
  const needed = seatTotal * BODY_GAP;
  for (let i = 0; pathLength(queue) < needed; i++) {
    const last = queue[queue.length - 1];
    queue.push({ x: i % 2 === 0 ? right : gate.x, y: last.y });
    if (pathLength(queue) < needed) queue.push({ x: queue[queue.length - 1].x, y: last.y - QUEUE_STEP });
  }

  return {
    width,
    height: fuselage.y + fuselage.h + 0.6,
    lounge: { x: 0.4, y: 0.4, w: width - 0.8, h: gate.y + 0.2 },
    entrance: { x: width - 0.8, y: 4.3 },
    gate,
    desk: { x: gate.x - 1.9, y: gate.y - 0.45, w: 1.2, h: 0.7 },
    spots,
    hover: { x: gate.x - 2.4, y: gate.y - 0.35 }, // left of the desk, clear of the board above it
    queue,
    route,
    bridgeWidth: 1.3,
    doorS: pathLength(route.slice(0, 3)) + (fuselage.y - bridgeY),
    rowS: Array.from({ length: cfg.rows }, (_, i) => aisleStartS + (FIRST_ROW_X + i * PITCH - DOOR_X)),
    restroomS: pathLength(route),
    restroom: { x: cabinEnd + 0.4, y: aisleY + AISLE_W / 2, w: 1.1, h: cabin.y + cabin.h - (aisleY + AISLE_W / 2) },
    fuselage,
    cabin,
    aisleY,
    aisleWidth: AISLE_W,
    seats,
    bins,
  };
}
