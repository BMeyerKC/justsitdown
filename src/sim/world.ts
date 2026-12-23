import type { Aisle, Bin, Passenger, Point, Rect, Restroom, Seat, SeatKind, Side, Spot, World } from './types.ts';
import { pathLength } from './geometry.ts';
import { BIN_SPACES_PER_SEAT, BODY_GAP } from './tuning.ts';

/** A block of seats, seen from the back. A plane with one aisle has only left and right. */
type Block = 'left' | 'centerLeft' | 'centerRight' | 'right';

export interface PlaneConfig {
  rows: number;
  /** Seat letters from window to aisle, e.g. ['A', 'B']. */
  left: string[];
  /** Seat letters from aisle to window, e.g. ['C', 'D']. */
  right: string[];
  /** Forward 1-2-1 rows included in rows, served from door 2L. */
  firstClassRows?: number;
  center?: [string, string, string, string];
  /** The last row can be missing its right-hand seats. */
  lastRowLeftOnly?: boolean;
  /** Which blocks have a restroom behind each of these rows. Row 0 is the front door. By default there is one at the back on the right. */
  restrooms?: Record<number, Block[]>;
}

const PITCH = 1.05;
const FIRST_PITCH = 1.7;
const SEAT_W = 0.66;
const AISLE_W = 0.74;
const CENTER_GAP = 0.84;
const DOOR_X = 3.4;
const FIRST_ROW_X = 5.6;
/** Extra room between two rows with restrooms in between. */
const RESTROOM_GAP = 1.2;
const QUEUE_STEP = 0.85;
const GATE_X = 9.2;
// Gate seating, after a floor plan in FAA AC 150/5360-13: a nook along the walls, units back to back, and rows across.
const UNIT = 4;
const CHAIR_PITCH = 0.62;
const BACK_TO_BACK = 0.72;
const FACING = 2.6;
const WALKWAY = 1.6;
const STAND_PITCH = 0.75;

export function seatOf(world: World, p: Passenger): Seat {
  const seat = world.seats.find((s) => s.row === p.seat.row && s.letter === p.seat.letter);
  if (!seat) throw new Error(`${p.name} has no seat ${p.seat.row}${p.seat.letter} on this plane`);
  return seat;
}

/** How many rows a bin is from a row it does not cover, or 0. */
export const rowsAway = (bin: { row: number; lastRow: number }, row: number): number => Math.max(0, bin.row - row, row - bin.lastRow);

/** A place for everyone: chairs for four in five, and room to stand beside or below them. `bottom` is where the walkway may start. */
function makeSpots(total: number, width: number): { spots: Spot[]; tables: Point[]; bottom: number; services: World['services'] } {
  const [right, down, left, up] = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
  const wall = 0.75;
  const end = width - 1.7;
  const chairs = Math.round(total * 0.8);
  const bandDepth = UNIT * CHAIR_PITCH + WALKWAY;
  const spots: Spot[] = [];
  const tables: Point[] = [];
  const chair = (x: number, y: number, heading: number, way: Point[]) => {
    if (spots.length < chairs) spots.push({ kind: 'chair', x, y, heading, way });
  };
  let top = 0.95;
  const mouth = (x: number): Point => ({ x, y: top + UNIT * CHAIR_PITCH + 0.45 });
  const column = (x: number, heading: number, gapX: number) => {
    for (let n = 0; n < UNIT; n++) chair(x, top + n * CHAIR_PITCH, heading, [mouth(gapX)]);
  };
  const facingColumns = (x: number) => {
    column(x, right, x + FACING / 2);
    column(x + FACING, left, x + FACING / 2);
    return x + FACING;
  };

  // The corner nook: chairs along two walls, closed off by a column. In a small lounge the wall seats run on past it.
  tables.push({ x: wall, y: top });
  for (let n = 1; n <= (total > 60 ? UNIT - 1 : 2 * UNIT - 1); n++) {
    chair(wall, top + n * CHAIR_PITCH, right, n <= UNIT ? [mouth(wall + 2.1)] : []);
  }
  for (let n = 0; n < 5; n++) chair(wall + 0.75 + n * CHAIR_PITCH, wall, down, [mouth(wall + 2.1)]);
  let x = wall + 4.2;
  column(x, left, wall + 2.1);

  const rowsWidth = 6 * CHAIR_PITCH;
  for (let across = false; spots.length < chairs; across = !across) {
    if (x + BACK_TO_BACK + (across ? 1.7 + rowsWidth + 1.7 : FACING) > end) {
      top += bandDepth;
      x = facingColumns(wall + 0.95);
      across = true; // flips to columns next
      continue;
    }
    x += BACK_TO_BACK;
    if (!across) {
      x = facingColumns(x);
      continue;
    }
    column(x, right, x + 0.9);
    // Two rows across, facing each other over a gap that opens at the far end, with a table in the middle of each.
    x += 1.7;
    const open = x + rowsWidth + 0.85;
    const way = [mouth(open), { x: open, y: top + 0.95 }];
    for (const [y, heading] of [[top - 0.2, down], [top + 2.05, up]]) {
      tables.push({ x: x + 3 * CHAIR_PITCH, y });
      for (const n of [0, 1, 2, 4, 5, 6]) chair(x + n * CHAIR_PITCH, y, heading, way);
    }
    x += rowsWidth + 1.7;
    if (spots.length < chairs) column(x, left, open);
  }

  // shortcut: only a lounge with one band of chairs has services, each band needs its own corner once bigger planes are playable.
  const { x: corner, y: lane } = mouth(x - 0.8);
  const services: World['services'] = top > 1 || end - x < 4.5 ? null : {
    coffee: { x: end - 2.2, y: 1.6 },
    charger: { x: end - 4.6, y: 1.3 },
    play: { x: end - 3, y: 3 },
    pacing: [{ x: 2.4, y: lane + 0.8 }, { x: 6, y: lane + 0.8 }],
    corner: { x: corner, y: lane },
  };

  let y = services ? top + 1.25 : top;
  let from = x + 0.8;
  while (spots.length < total) {
    if (from !== 1.7 && y > top + UNIT * CHAIR_PITCH - 0.3) [from, y] = [1.7, mouth(0).y];
    for (let sx = from; sx <= end && spots.length < total; sx += STAND_PITCH) spots.push({ kind: 'stand', x: sx, y, heading: down, way: [] });
    y += STAND_PITCH;
  }
  return { spots, tables, bottom: Math.max(top + (UNIT - 1) * CHAIR_PITCH, y - STAND_PITCH), services };
}

/** Lounge on top, plane along the bottom with its nose to the left, jet bridge between them. */
export function makeWorld(cfg: PlaneConfig): World {
  const across = cfg.left.length + cfg.right.length + (cfg.center?.length ?? 0);
  const firstClassRows = cfg.firstClassRows ?? 0;
  if (firstClassRows && (!cfg.center || firstClassRows >= cfg.rows)) throw new Error('Door 2L needs two aisles and an aft cabin');
  const seatTotal = firstClassRows * 4 + (cfg.rows - firstClassRows) * across - (cfg.lastRowLeftOnly ? cfg.right.length : 0);
  // Space for two overhead strips between the halves of the centre block.
  const cabinH = across * SEAT_W + AISLE_W + (cfg.center ? AISLE_W + CENTER_GAP : 0);
  const doorX = firstClassRows ? FIRST_ROW_X + firstClassRows * FIRST_PITCH + 0.7 : DOOR_X;
  const restroomsAfter = cfg.restrooms ?? { [cfg.rows]: ['right'] };
  const gaps = Object.keys(restroomsAfter).map(Number).filter((row) => row > 0 && row < cfg.rows);
  const rowX = (row: number) => row <= firstClassRows
    ? FIRST_ROW_X + (row - 1) * FIRST_PITCH
    : (firstClassRows ? doorX + 1.4 : FIRST_ROW_X) + (row - firstClassRows - 1) * PITCH + gaps.filter((after) => after < row).length * RESTROOM_GAP;
  const cabinEnd = rowX(cfg.rows) + 0.9;
  const width = cabinEnd + 4.2;

  // The lounge, top to bottom: chairs, a walkway, then the lanes of the line. A big crowd makes it deeper.
  const { spots, tables, bottom: spotsBottom, services } = makeSpots(seatTotal, width);
  const right = width - 1.2;
  const lanes = Math.ceil((seatTotal * BODY_GAP) / (right - GATE_X + QUEUE_STEP));
  const gate: Point = { x: GATE_X, y: Math.max(6.6, spotsBottom + 2 + (lanes - 1) * QUEUE_STEP) };
  const bridgeY = gate.y + 1.55;

  const wallH = 0.35;
  const fuselage = { x: 0.4, y: gate.y + 3.15, w: width - 0.8, h: cabinH + wallH * 2 };
  const cabin = { x: 2.4, y: fuselage.y + wallH, w: cabinEnd - 2.4 + 1.7, h: cabinH };
  // The renderer puts the A side nearest the lounge, below the nose-left plane.
  const aisleY = cabin.y + cfg.left.length * SEAT_W + AISLE_W / 2;

  const seats: Seat[] = [];
  const bins: Bin[] = [];
  const aisles: Aisle[] = [];
  const paths: Aisle[] = [];
  const restrooms: Restroom[] = [];
  const galleys: Rect[] = [];
  function addAisle(aisleY: number, left: string[], right: string[], short: boolean, forwardLane?: number) {
    const forward = forwardLane !== undefined;
    const lane = forwardLane ?? aisles.length;
    const start = forward ? 1 : firstClassRows + 1;
    const end = forward ? firstClassRows : cfg.rows;
    const pitch = forward ? FIRST_PITCH : PITCH;
    const route: Point[] = [
      gate,
      { x: gate.x, y: bridgeY },
      { x: doorX, y: bridgeY },
      { x: doorX, y: aisleY },
      { x: forward ? cabin.x + 0.9 : cabinEnd + 0.9, y: aisleY },
    ];
    const aisleStartS = pathLength(route.slice(0, 4));
    const aisle: Aisle = {
      index: paths.length, lane, aisleY, route, turnS: aisleStartS,
      direction: forward ? -1 : 1, entryRow: forward ? end : start,
      rowS: Array.from({ length: cfg.rows }, (_, i) => aisleStartS + Math.abs(rowX(i + 1) - doorX)),
      restrooms: [],
    };
    paths.push(aisle);
    if (!forward) aisles.push(aisle);
    const outer = (side: Side) => !cfg.center || (side === 'left' ? lane === 0 : lane === 1);
    const blockWidth = (side: Side, count: number) => forward ? (outer(side) ? 3 : 2) * SEAT_W : count * SEAT_W;
    for (let row = start; row <= end; row++) {
      const x = rowX(row);
      const sides: [Side, string[]][] = [['left', left]];
      if (!(short && row === cfg.rows)) sides.push(['right', right]);
      for (const [side, letters] of sides) {
        letters.forEach((letter, i) => {
          const fromAisle = side === 'left' ? letters.length - 1 - i : i;
          const offset = AISLE_W / 2 + blockWidth(side, letters.length) * (fromAisle + 0.5) / letters.length;
          // A seat on its own has both; people think of it as a window seat.
          const kind: SeatKind = outer(side) && fromAisle === letters.length - 1 ? 'window' : fromAisle === 0 ? 'aisle' : 'middle';
          seats.push({ aisle, row, letter, kind, side, x, y: aisleY + (side === 'left' ? -offset : offset) });
        });
      }
    }

    // Restrooms, and galleys in the blocks beside them.
    const beside = (side: Side, x: number, w: number): Rect => {
      const h = blockWidth(side, (side === 'left' ? left : right).length);
      return { x, y: aisleY + (side === 'left' ? -AISLE_W / 2 - h : AISLE_W / 2), w, h };
    };
    const addRestroom = (area: Rect) => {
      const restroom = { index: restrooms.length, s: aisleStartS + Math.abs(area.x + 0.5 - doorX), area };
      restrooms.push(restroom);
      aisle.restrooms.push(restroom);
    };
    if (forward) addRestroom(beside('right', cabin.x + 0.4, 1.1));
    else {
      const blocks: [Side, Block][] = [['left', lane === 0 ? 'left' : 'centerRight'], ['right', cfg.center && lane === 0 ? 'centerLeft' : 'right']];
      for (const after of new Set([0, ...gaps, cfg.rows])) {
        for (const [side, block] of blocks) {
          const area = after === 0 ? beside(side, doorX + 0.68, 0.7) : after === cfg.rows ? beside(side, cabinEnd + 0.4, 1.1) : beside(side, rowX(after) + 0.62, 1);
          if (restroomsAfter[after]?.includes(block)) addRestroom(area);
          else if (after > 0) galleys.push(area);
        }
      }
    }

    // Each bin stretches over two rows. A side with an odd number of rows starts with a short one.
    for (const [side, letters, rows] of [['left', left, end], ['right', right, end - (short ? 1 : 0)]] as const) {
      const offset = AISLE_W / 2 + SEAT_W * 0.5;
      const edge = aisleY + (side === 'left' ? -1 : 1) * (AISLE_W / 2 + blockWidth(side, letters.length));
      const stripY = edge + (side === 'left' ? -1 : 1) * (outer(side) ? 0.02 : CENTER_GAP / 4);
      for (let row = start; row <= rows; ) {
        const span = row === start && (rows - start + 1) % 2 === 1 ? 1 : 2;
        bins.push({
          aisle: aisle.index, stripY,
          row,
          lastRow: row + span - 1,
          side,
          capacity: forward ? 2 * span : Math.floor(BIN_SPACES_PER_SEAT * span * letters.length),
          x: rowX(row) + (span - 1) * pitch / 2,
          y: aisleY + (side === 'left' ? -offset : offset),
          length: span * pitch - 0.07,
        });
        row += span;
      }
    }
  }
  if (cfg.center) {
    addAisle(aisleY, cfg.left, cfg.center.slice(0, 2), false);
    addAisle(cabin.y + cabinH - cfg.right.length * SEAT_W - AISLE_W / 2, cfg.center.slice(2), cfg.right, !!cfg.lastRowLeftOnly);
    if (firstClassRows) {
      addAisle(aisles[0].aisleY, [cfg.left[0]], [cfg.center[0]], false, 0);
      addAisle(aisles[1].aisleY, [cfg.center[3]], [cfg.right[cfg.right.length - 1]], false, 1);
    }
    seats.sort((a, b) => a.row - b.row || a.y - b.y);
  } else addAisle(aisleY, cfg.left, cfg.right, !!cfg.lastRowLeftOnly);
  const { route, rowS } = aisles[0];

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
    tables,
    services,
    hover: { x: gate.x - 2.4, y: gate.y - 0.35 }, // left of the desk
    queue,
    route,
    bridgeWidth: 1.3,
    doorS: pathLength(route.slice(0, 3)) + (fuselage.y - bridgeY),
    aisles, paths, restrooms, galleys, firstClassRows,
    rowS,
    fuselage,
    cabin,
    aisleWidth: AISLE_W,
    seats,
    bins,
  };
}
