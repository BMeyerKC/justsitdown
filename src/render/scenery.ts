// Everything that never moves, drawn once per flight. World metres in, art units out.
import { Container, Graphics, Text } from 'pixi.js';
import type { Bin, Point, Rect, Sim, World } from '../sim/types.ts';
import { carryOnsLeft, stowedText } from '../sim/rules.ts';
import { COLORS, INK, U } from './art.ts';

const WALL = { width: 6, color: INK, join: 'round' } as const;
const LINE = { width: 4, color: INK, join: 'round', cap: 'round' } as const;

/** Where a bag of `size` lies in its bin when `used` units were filled before it. */
export function binSlot(bin: Bin, used: number, size: number): Point {
  const unit = (bin.length - 0.06) / bin.capacity;
  return { x: bin.x + (Math.min(used + size / 2, bin.capacity - size / 2) - bin.capacity / 2) * unit, y: bin.stripY };
}

export function buildScenery(world: World): { ground: Container; overhead: Graphics; fitLabels(scale: number): void } {
  const g = new Graphics();
  const box = (x: number, y: number, w: number, h: number, r = 0) => g.roundRect(x * U, y * U, w * U, h * U, r * U);
  const disc = (x: number, y: number, r: number) => g.circle(x * U, y * U, r * U);
  const poly = (...points: [number, number][]) => g.poly(points.flatMap(([x, y]) => [x * U, y * U]));
  const path = (points: Point[]) => {
    points.forEach((p, i) => (i ? g.lineTo(p.x * U, p.y * U) : g.moveTo(p.x * U, p.y * U)));
    return g;
  };

  const { width, height, fuselage: hull, cabin, lounge, desk, gate, bridgeWidth } = world;
  const top = hull.y;
  const bottom = hull.y + hull.h;
  const mid = hull.y + hull.h / 2;
  const right = hull.x + hull.w;
  const cabinRight = cabin.x + cabin.w;
  const loungeBottom = lounge.y + lounge.h;

  // ---------- Airport ----------
  // Reaches FAR metres past the flight, so dragging the view on a big screen does not run out of airport.
  const FAR = 60;
  const strip = (y: number, h: number) => box(-FAR, y, width + FAR * 2, h);
  const dashes = (y: number, h: number) => {
    for (let x = -FAR; x < width + FAR; x += 1.6) box(x, y - h / 2, 0.8, h);
    return g;
  };

  // Joints between the concrete slabs of the apron, then the line the plane rolled in on.
  for (let x = -FAR; x <= width + FAR; x += 3) path([{ x, y: loungeBottom }, { x, y: height + 4 }]);
  for (let y = loungeBottom + 1.5; y < height + 4; y += 3) path([{ x: -FAR, y }, { x: width + FAR, y }]);
  g.stroke({ width: 3, color: '#a9b4ba' });
  strip(mid - 0.07, 0.14).fill(COLORS.sign);
  box(hull.x - 0.5, mid - 0.7, 0.14, 1.4).fill(COLORS.sign);

  // Service road, then grass with a taxiway through it.
  const roadY = height + 2.4;
  strip(roadY - 0.8, 1.6).fill('#87939c');
  for (const y of [roadY - 0.8, roadY + 0.74]) strip(y, 0.06);
  dashes(roadY, 0.06).fill('#ffffff');
  strip(height + 4, FAR).fill('#93bf7c');
  strip(height + 7, 3.6).fill('#87939c');
  strip(height + 8.73, 0.14).fill(COLORS.sign);

  // A tug pulling bags along the road.
  const tugX = width * 0.22;
  for (const x of [tugX + 1.2, tugX + 2.6]) {
    box(x - 0.35, roadY + 0.37, 0.4, 0.06).fill(INK);
    box(x, roadY + 0.1, 1.1, 0.6, 0.06).fill(COLORS.metal).stroke(LINE);
    ['#d8472b', '#3f62a8', '#8a5a3c'].forEach((color, i) => box(x + 0.1 + i * 0.31, roadY + 0.19, 0.27, 0.42, 0.05).fill(color).stroke({ ...LINE, width: 2 }));
  }
  box(tugX, roadY + 0.12, 0.9, 0.56, 0.1).fill(COLORS.sign).stroke(LINE);
  box(tugX + 0.35, roadY + 0.18, 0.3, 0.44, 0.05).fill(INK);

  // The rest of the terminal: a flat roof around the lounge, with skylights and air conditioning.
  box(-FAR, -FAR, width + FAR * 2, FAR + loungeBottom - 0.5).fill('#dde4e7').stroke(WALL);
  for (let x = -FAR + 1; x < width + FAR; x += 4) {
    for (let y = -2.2; y > -FAR; y -= 4) box(x, y, 2.4, 0.9, 0.08);
  }
  g.fill('#a5cfdd').stroke({ ...LINE, alpha: 0.35 });
  for (const x of [-3, width + 1.8]) {
    for (const y of [1.2, 3.6]) {
      box(x, y, 1.2, 1.2, 0.1).fill(COLORS.metal).stroke({ ...LINE, alpha: 0.5 });
      disc(x + 0.6, y + 0.6, 0.4).fill('#aebfcb').stroke({ ...LINE, alpha: 0.5 });
    }
  }

  // ---------- Plane, outside ----------
  const root = cabin.x + cabin.w * 0.42;
  for (const [edge, out] of [[top, -1], [bottom, 1]]) {
    poly([root, edge - out * 0.3], [root + 2.5, edge + out * 1.55], [root + 4, edge + out * 1.55], [root + 4.5, edge - out * 0.3]);
    g.fill(COLORS.metal).stroke(WALL);
    poly([root + 2.2, edge + out * 1.3], [root + 2.5, edge + out * 1.6], [root + 4, edge + out * 1.6], [root + 4.05, edge + out * 1.3]);
    g.fill(COLORS.sign).stroke(LINE);
    disc(root + 1.9, edge + out * 1.45, 0.13).fill(COLORS.vest).stroke({ ...LINE, width: 2 });
    disc(root + 1.9, edge + out * 1.45, 0.05).fill('#ffffff');
    path([{ x: root + 3.5, y: edge + out * 0.12 }, { x: root + 3.45, y: edge + out * 1.05 }]).stroke({ ...LINE, alpha: 0.4 });

    box(cabinRight - 1.7, edge + (out < 0 ? -0.5 : -0.3), 2.1, 0.8, 0.3).fill(COLORS.metal).stroke(WALL);
    box(cabinRight - 1.7, edge + (out < 0 ? -0.5 : -0.3), 0.35, 0.8, 0.15).fill(INK);

    poly([right - 1.4, mid + out * 0.9], [right + 0.5, mid + out * 2.5], [right + 1.4, mid + out * 2.5], [right + 0.8, mid + out * 0.2]);
    g.fill(COLORS.sign).stroke(WALL);
  }

  const noseX = cabin.x + 0.3;
  g.moveTo(noseX * U, top * U)
    .lineTo(cabinRight * U, top * U)
    .bezierCurveTo((cabinRight + 1.2) * U, top * U, right * U, (mid - 0.6) * U, (right + 0.9) * U, (mid - 0.3) * U)
    .lineTo((right + 0.9) * U, (mid + 0.3) * U)
    .bezierCurveTo(right * U, (mid + 0.6) * U, (cabinRight + 1.2) * U, bottom * U, cabinRight * U, bottom * U)
    .lineTo(noseX * U, bottom * U)
    .bezierCurveTo((hull.x + 0.9) * U, bottom * U, hull.x * U, (mid + 1) * U, hull.x * U, mid * U)
    .bezierCurveTo(hull.x * U, (mid - 1) * U, (hull.x + 0.9) * U, top * U, noseX * U, top * U)
    .closePath()
    .fill('#ffffff')
    .stroke(WALL);

  for (const out of [-1, 1]) {
    poly([hull.x + 0.42, mid + out * 0.06], [hull.x + 0.62, mid + out * 0.85], [hull.x + 1.15, mid + out * 1.05], [hull.x + 0.95, mid + out * 0.06]);
    g.fill(COLORS.glass).stroke(LINE);
  }

  // ---------- Cabin ----------
  box(cabin.x, cabin.y, cabin.w, cabin.h, 0.2).fill(COLORS.floor).stroke(LINE);
  const doorX = world.route[2].x;
  const aisleX = world.firstClassRows ? cabin.x + 0.4 : doorX - 0.5;
  if (world.firstClassRows) {
    box(cabin.x, cabin.y, doorX - cabin.x - 0.63, cabin.h, 0.2).fill('#def2e9').stroke(LINE);
    box(doorX - 0.65, cabin.y, 1.3, world.aisles[1].aisleY - cabin.y, 0).fill('#d3e2e4');
  }
  for (const { aisleY, route } of world.aisles) {
    const end = route[route.length - 1].x;
    box(aisleX, aisleY - 0.32, end + 0.6 - aisleX, 0.64, 0.1).fill('#d3e2e4');
    for (let x = aisleX + 0.2; x < end - 0.5; x += 0.5) {
      box(x, aisleY - 0.35, 0.16, 0.05);
      box(x, aisleY + 0.3, 0.16, 0.05);
    }
    g.fill(COLORS.sign);

    if (world.firstClassRows) {
      for (const dir of [-1, 1]) {
        const x = doorX + dir * 0.85;
        poly([x + dir * 0.3, aisleY], [x - dir * 0.1, aisleY - 0.22], [x - dir * 0.1, aisleY + 0.22]).fill(INK);
      }
    }
  }
  for (const { x, y, w, h } of world.galleys) {
    box(x, y, w, h, 0.08).fill('#aebfcb').stroke(LINE);
    for (const shelf of [0.3, 0.72]) box(x + 0.2, y + h * shelf - 0.12, w - 0.4, 0.24, 0.05);
    g.fill('#8fa3b2');
  }
  for (const { area } of world.restrooms) {
    box(area.x, area.y, area.w, area.h, 0.08).fill('#d9eff3').stroke(LINE);
    const loo = { x: area.x + area.w / 2, y: area.y + area.h - 0.32 };
    box(loo.x - 0.24, loo.y + 0.1, 0.48, 0.18, 0.05).fill('#ffffff').stroke(LINE);
    g.ellipse(loo.x * U, loo.y * U, 19, 23).fill('#ffffff').stroke(LINE);
    g.ellipse(loo.x * U, loo.y * U, 9, 12).fill(COLORS.glass);
  }

  // ---------- Lounge ----------
  box(lounge.x, lounge.y, lounge.w, lounge.h, 0.25).fill(COLORS.carpet).stroke(WALL);
  for (let row = 0, y = lounge.y + 0.5; y < loungeBottom - 0.3; y += 0.65, row++) {
    for (let x = lounge.x + (row % 2 ? 0.95 : 0.45); x < lounge.x + lounge.w - 0.3; x += 1) {
      poly([x, y - 0.11], [x + 0.11, y], [x, y + 0.11], [x - 0.11, y]);
    }
  }
  g.fill({ color: '#ffffff', alpha: 0.09 });

  const door = world.entrance;
  box(lounge.x + lounge.w - 0.75, door.y - 0.65, 0.55, 1.3, 0.08).fill({ color: INK, alpha: 0.35 });
  box(lounge.x + lounge.w - 0.1, door.y - 0.7, 0.2, 1.4, 0.05).fill(COLORS.glass).stroke(LINE);

  for (const s of world.spots) {
    if (s.kind !== 'chair') continue;
    const [ax, ay] = [Math.round(Math.cos(s.heading)), Math.round(Math.sin(s.heading))]; // chairs face along a wall
    /** A part of the chair, measured ahead of its middle and to the side. */
    const part = (from: number, to: number, side: number, width: number, r: number) => {
      const ahead = (from + to) / 2;
      const [w, h] = ax === 0 ? [width, to - from] : [to - from, width];
      return box(s.x + ahead * ax - side * ay - w / 2, s.y + ahead * ay + side * ax - h / 2, w, h, r);
    };
    part(-0.2, 0.3, 0, 0.56, 0.1).fill('#e9a15b').stroke(LINE);
    part(-0.34, -0.17, 0, 0.6, 0.06).fill('#c97f3c').stroke(LINE);
    for (const side of [-0.31, 0.31]) part(-0.2, 0.16, side, 0.06, 0.03).fill(INK);
  }
  world.tables.forEach(({ x, y }, i) => {
    box(x - 0.23, y - 0.23, 0.46, 0.46, 0.07).fill('#f4f8fa').stroke(LINE);
    if (i % 2 === 0) {
      for (let n = 0; n < 5; n++) disc(x + 0.1 * Math.cos(n * 1.257), y + 0.1 * Math.sin(n * 1.257), 0.09);
      g.fill('#3f9b63').stroke({ ...LINE, width: 2 });
    } else {
      box(x - 0.15, y - 0.13, 0.17, 0.24, 0.02).fill(COLORS.sign).stroke({ ...LINE, width: 2 });
      disc(x + 0.12, y + 0.07, 0.06).fill('#ffffff').stroke({ ...LINE, width: 2 });
    }
  });

  if (world.services) {
    const { coffee, charger, play } = world.services;
    // A play rug: a track to run on, around a small plane.
    box(play.x - 1.35, play.y - 0.95, 2.7, 1.9, 0.18).fill('#7cc48a').stroke(LINE);
    g.ellipse(play.x * U, play.y * U, 0.85 * U, 0.6 * U).stroke({ width: 30, color: '#5b6b7f' });
    for (let n = 0; n < 16; n += 1) disc(play.x + 0.85 * Math.cos(n * 0.3927), play.y + 0.6 * Math.sin(n * 0.3927), 0.035);
    g.fill('#ffffff');
    box(play.x - 0.32, play.y - 0.07, 0.64, 0.14, 0.07).fill('#ffffff').stroke({ ...LINE, width: 2 });
    box(play.x - 0.06, play.y - 0.26, 0.14, 0.52, 0.05).fill('#ffffff').stroke({ ...LINE, width: 2 });

    // The coffee cart, with a striped awning on the wall side.
    box(coffee.x - 0.75, 0.5, 1.5, 0.62, 0.08).fill('#8a5a3c').stroke(LINE);
    for (let n = 0; n < 6; n++) box(coffee.x - 0.75 + n * 0.25, 0.42, 0.25, 0.3).fill(n % 2 ? '#ffffff' : '#d8472b');
    box(coffee.x - 0.75, 0.42, 1.5, 0.3, 0.04).stroke(LINE);
    box(coffee.x - 0.55, 0.78, 0.34, 0.24, 0.03).fill('#c4d0d8').stroke({ ...LINE, width: 2 });
    for (const x of [0.05, 0.27, 0.49]) disc(coffee.x + x, 0.92, 0.08).fill('#ffffff').stroke({ ...LINE, width: 2 });

    // The charging post. There is only the one.
    box(charger.x - 0.17, charger.y - 0.5, 0.34, 0.34, 0.06).fill(COLORS.sign).stroke(LINE);
    poly([charger.x + 0.03, charger.y - 0.45], [charger.x - 0.08, charger.y - 0.31], [charger.x, charger.y - 0.31],
      [charger.x - 0.03, charger.y - 0.2], [charger.x + 0.08, charger.y - 0.35], [charger.x, charger.y - 0.35]).fill(INK);
  }

  // Ropes run between neighbouring lanes of the line, open at the end where people turn.
  const lanes = world.queue.filter((_, i) => i % 2 === 0).map((p, i) => ({ y: p.y, to: world.queue[i * 2 + 1]?.x ?? p.x }));
  const laneRight = Math.max(...world.queue.map((p) => p.x));
  lanes.slice(1).forEach((lane, i) => {
    const y = (lane.y + lanes[i].y) / 2;
    const from = i % 2 === 0 ? gate.x - 0.3 : gate.x + 0.5;
    const to = i % 2 === 0 ? laneRight - 0.5 : laneRight + 0.4;
    path([{ x: from, y }, { x: to, y }]).stroke({ width: 5, color: '#8c2f4b' });
    const posts = Math.max(1, Math.round((to - from) / 2.2));
    for (let n = 0; n <= posts; n++) disc(from + ((to - from) * n) / posts, y, 0.08);
    g.fill('#f4f8fa').stroke(LINE);
  });

  box(gate.x - 0.42, gate.y - 0.36, 0.84, 0.72, 0.12).stroke({ width: 7, color: COLORS.sign });
  box(desk.x, desk.y, desk.w, desk.h, 0.12).fill(COLORS.sign).stroke(WALL);
  box(desk.x + 0.12, desk.y + 0.14, 0.2, desk.h - 0.28, 0.04).fill(INK);
  box(desk.x + 0.62, desk.y + 0.16, 0.36, 0.26, 0.03).fill('#ffffff').stroke({ ...LINE, width: 2.5 });

  // ---------- Jet bridge ----------
  // Drawn over both walls, which cuts the two doorways.
  const bridge = [{ x: gate.x, y: loungeBottom - 0.05 }, world.route[1], world.route[2], { x: doorX, y: cabin.y + 0.03 }];
  path(bridge).stroke({ width: (bridgeWidth + 0.12) * U, color: INK, join: 'miter' });
  path(bridge).stroke({ width: bridgeWidth * U, color: '#dbe4e9', join: 'miter' });
  const bridgeY = world.route[1].y;
  for (let x = Math.min(doorX, gate.x) + bridgeWidth / 2 + 0.3; x < Math.max(doorX, gate.x) - bridgeWidth / 2; x += 0.5) {
    path([{ x, y: bridgeY - bridgeWidth / 2 }, { x, y: bridgeY + bridgeWidth / 2 }]).stroke({ width: 3, color: '#b7c6cf' });
  }

  // ---------- Overhead ----------
  const over = new Graphics();
  for (const { x, kind, side } of world.seats) {
    if (kind === 'window') over.roundRect((x - 0.16) * U, (side === 'left' ? top + 0.04 : bottom - 0.13) * U, 32, 9, 4).fill(COLORS.glass);
  }
  for (const bin of world.bins) {
    const y = bin.stripY;
    over.roundRect((bin.x - bin.length / 2) * U, y * U - 18, bin.length * U, 36, 6)
      .fill({ color: '#dfeaf2', alpha: 0.6 })
      .stroke({ width: 3, color: INK, alpha: 0.75 });
  }

  // ---------- Labels ----------
  const ground: Container = new Container({ children: [g] });
  const label = (parent: Container, text: string, x: number, y: number, fontSize: number) => {
    const t = new Text({
      text,
      anchor: 0.5,
      resolution: 3,
      style: { fontFamily: ['B612', 'sans-serif'], fontWeight: '700', fontSize, fill: INK },
    });
    t.scale.y = -1; // counter the vertical flip of the map
    t.position.set(x * U, y * U);
    return parent.addChild(t);
  };
  const rowNumbers = world.rowS.flatMap((_, i) => {
    const seat = world.seats.find((s) => s.row === i + 1);
    if (!seat) return [];
    // The wing passes behind some numbers, so each has its own piece of apron.
    const node = new Container({ children: [new Graphics().roundRect(-17, -13, 34, 26, 6).fill(COLORS.apron)] });
    label(node, String(i + 1), 0, 0, 26);
    node.x = seat.x * U;
    ground.addChild(node);
    return { row: i + 1, x: seat.x, node };
  });
  const letters = world.seats
    .filter((seat) => seat.row === 1 || seat.row === world.firstClassRows + 1)
    .map((seat) => ({ seat, node: label(ground, seat.letter, 0, seat.y, 24) }));
  if (world.firstClassRows) {
    // Signs stay legible at the overview zoom, clear of the moving passengers.
    const sign = (x: number, y: number, w: number, text: string, color: string) => {
      box(x - w / 2, y - 0.38, w, 0.76, 0.13).fill(color).stroke(LINE);
      label(ground, text, x, y, 52);
    };
    sign(doorX - 7.1, bridgeY, 4.5, '← FIRST', '#82dfbf');
    sign(doorX + 15, bridgeY, 5.6, 'ECONOMY →', '#b6d4ff');
    sign(doorX, mid, 1.35, '2L', COLORS.sign);
  }

  const rowPitch = Math.min(...rowNumbers.slice(1).map(({ x }, i) => x - rowNumbers[i].x));
  const seatPitch = Math.min(...letters.flatMap((a) => letters.filter((b) => b.seat.row === a.seat.row && b.seat.y > a.seat.y).map((b) => b.seat.y - a.seat.y)));
  /** Keeps row numbers and seat letters readable at `scale` px per metre, and leaves out those without room. */
  function fitLabels(scale: number) {
    const grow = Math.max(1, LABEL_PX / (0.26 * scale));
    for (const { row, node } of rowNumbers) {
      node.visible = rowPitch * scale >= LABEL_PX * 2 || row === 1 || row % 5 === 0;
      node.scale.set(grow);
      node.y = (bottom + 0.1 + 0.14 * grow) * U;
    }
    for (const { seat, node } of letters) {
      node.visible = seatPitch * scale >= LABEL_PX;
      node.scale.set(grow, -grow);
      node.x = (seat.x - (seat.aisle.direction === -1 ? 0.8 : 0.5) - 0.1 * (grow - 1)) * U;
    }
  }

  return { ground, overhead: over, fitLabels };
}

const LABEL_PX = 11;
/** Planes longer than this are drawn so small that the board needs bigger text. */
const LONG_WORLD = 35;

/** The display beside the jet bridge, outside where nobody walks, that names the group being called, counts the bags in the bins and counts down the `limit` on carry-ons. */
export function buildBoard(world: World, limit: number | null): { view: Container; area: Rect; show(sim: Sim): void } {
  const long = world.width > LONG_WORLD;
  const { w, h, pad, bar } = long ? { w: 10, pad: 0.2, bar: 0.68, h: 2.25 } : { w: 4.6, pad: 0.16, bar: 0.42, h: limit === null ? 1.97 : 2.29 };
  const { gate, lounge, bridgeWidth } = world;
  const frame = new Graphics()
    .roundRect(0, 0, w * U, h * U, 0.12 * U).fill(INK).stroke({ ...WALL, color: COLORS.metal })
    .roundRect(0.08 * U, 0.08 * U, (w - 0.16) * U, bar * U, 0.06 * U).fill(COLORS.sign);
  const text = (fontFamily: string, fontWeight: '400' | '700', size: number, fill: string, x: number, y: number, anchorX = 0) => {
    const t = new Text({ text: '', anchor: { x: anchorX, y: 0.5 }, resolution: 3, style: { fontFamily: [fontFamily, 'monospace'], fontWeight, fontSize: size * U, fill } });
    t.position.set(x * U, y * U);
    return t;
  };
  const title = text('Bowlby One', '400', 0.32, INK, pad, 0.29);
  const status = long ? text('B612', '700', 0.5, INK, pad, 0.42) : text('B612', '700', 0.26, INK, w - pad, 0.29, 1);
  // The wide board already reaches down to the plane, so there a second line about bags makes the others smaller.
  const tight = long && limit !== null;
  const group = text('B612 Mono', '700', long ? (tight ? 0.6 : 0.75) : 0.4, '#ffc72c', w / 2, long ? (tight ? 1.06 : 1.18) : 0.86, 0.5);
  const next = long ? text('B612', '700', 0.5, INK, w - pad, 0.42, 1) : text('B612 Mono', '700', 0.25, '#ffffff', w / 2, 1.35, 0.5);
  const bags = text('B612 Mono', '700', long ? 0.42 : 0.25, '#ffffff', w / 2, long ? 1.55 : 1.67, 0.5);
  const stowed = text('B612 Mono', '700', long ? (tight ? 0.42 : 0.5) : 0.25, '#ffffff', w / 2, long ? (tight ? 1.98 : 1.88) : limit === null ? 1.67 : 1.99, 0.5);
  title.text = long ? '' : 'GATE 4';
  const view = new Container({ children: [frame, title, status, group, next, bags, stowed] });
  view.scale.y = -1;
  const boardX = Math.max(gate.x, world.route[2].x) + bridgeWidth / 2 + 0.3;
  const boardTop = lounge.y + lounge.h + 0.22 + h;
  view.position.set(boardX * U, boardTop * U);
  return {
    view,
    area: { x: boardX, y: boardTop, w, h },
    show(sim) {
      const { plan: { groups }, calledGroup: called, carryOnsAboard } = sim;
      status.text = called < 0 ? 'Opens soon' : 'Now boarding';
      group.text = called < 0 ? 'PLEASE WAIT' : groups[called].label.toUpperCase();
      const after = groups[called + 1];
      // With one group there is no order to show yet. On the rules screen there is always one, whatever the cards say.
      next.text = after && groups.length > 1 ? `Next: ${after.label}` : called < 0 ? '' : 'Last group';
      stowed.text = stowedText(sim);
      if (limit === null) return;
      bags.text = carryOnsLeft(limit, carryOnsAboard);
      bags.style.fill = carryOnsAboard < limit ? '#ffffff' : '#ffc72c';
    },
  };
}
