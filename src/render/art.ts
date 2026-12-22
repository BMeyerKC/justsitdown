// Every moving shape, drawn once into one texture sheet so the whole crowd costs a single draw call.
// People face +x. Shapes that get tinted are white; the ink survives the tint because it is nearly black.
import { CanvasSource, Rectangle, Sprite, Texture, type TextureSource } from 'pixi.js';
import type { Look } from '../sim/types.ts';

/** Art units per metre. Pixi picks curve detail from the untransformed size, so metres would look like polygons. */
export const U = 100;

export const INK = '#1c2b4a';
export const COLORS = {
  apron: '#bcc6cb',
  carpet: '#2f7f86',
  floor: '#f6f1e4',
  sign: '#ffc72c',
  vest: '#e8481f',
  go: '#57c785',
  glass: '#5fb7d4',
  metal: '#c9d5dd',
  seat: '#7f9fd6',
} as const;

const LINE = 4;
const CELL = 256;
const RESOLUTION = 3; // texture pixels per art unit
const COLUMNS = 8;

type Draw = (c: CanvasRenderingContext2D) => void;
const TAU = Math.PI * 2;

/** Fills and inks one path. */
function shape(c: CanvasRenderingContext2D, fill: string, path: () => void) {
  c.beginPath();
  path();
  c.fillStyle = fill;
  c.fill();
  c.stroke();
}
function inked(c: CanvasRenderingContext2D, path: () => void) {
  c.beginPath();
  path();
  c.stroke();
}
function dot(c: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string = INK) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = fill;
  c.fill();
}

const torso = (rx: number, ry: number): Draw => (c) => shape(c, '#fff', () => c.ellipse(0, 0, rx, ry, 0, 0, TAU));

/** Hair over the back of the head, leaving the face free. */
const shortHair: Draw = (c) =>
  shape(c, '#fff', () => {
    const from = 1.15;
    c.arc(2, 0, 15.5, from, TAU - from);
    c.quadraticCurveTo(3, 0, 2 + 15.5 * Math.cos(from), 15.5 * Math.sin(from));
    c.closePath();
  });

function face(c: CanvasRenderingContext2D, mouth: () => void) {
  dot(c, -9, -6, 4);
  dot(c, 9, -6, 4);
  c.lineWidth = 5;
  inked(c, mouth);
}

const PARTS = {
  slim: torso(15, 23),
  average: torso(18, 26),
  wide: torso(22, 30),
  small: torso(17, 24),
  hand: (c) => shape(c, '#fff', () => c.arc(0, 0, 5.5, 0, TAU)),
  head: (c) => {
    shape(c, '#fff', () => c.arc(17, 0, 3.5, 0, TAU));
    shape(c, '#fff', () => c.arc(2, 0, 15, 0, TAU));
    dot(c, 12, -5.5, 2.2);
    dot(c, 12, 5.5, 2.2);
  },
  short: shortHair,
  long: (c) => {
    shape(c, '#fff', () => c.ellipse(-11, 0, 13, 17, 0, 0, TAU));
    shortHair(c);
  },
  bun: (c) => {
    shape(c, '#fff', () => c.arc(-17, 0, 8, 0, TAU));
    shortHair(c);
  },
  curly: (c) => {
    const bumps = [1.2, 1.85, 2.5, Math.PI, 3.78, 4.43, 5.08];
    for (const a of bumps) shape(c, '#fff', () => c.arc(1 + 13 * Math.cos(a), 13.5 * Math.sin(a), 6.5, 0, TAU));
    dot(c, -2, 0, 11, '#fff');
  },
  cap: (c) => {
    shape(c, '#fff', () => c.roundRect(8, -11, 17, 22, 8));
    shape(c, '#fff', () => c.arc(0, 0, 16, 0, TAU));
    dot(c, 0, 0, 2.5);
  },
  sweat: (c) =>
    shape(c, '#8fe0ff', () => {
      c.moveTo(0, -11);
      c.bezierCurveTo(3, -4, 8, 0, 8, 5);
      c.arc(0, 5, 8, 0, Math.PI);
      c.bezierCurveTo(-8, 0, -3, -4, 0, -11);
    }),
  phone: (c) => {
    shape(c, INK, () => c.roundRect(-5, -7, 10, 14, 2));
    c.fillStyle = '#b9f1ff';
    c.fillRect(-3, -5, 6, 10);
  },
  cup: (c) => {
    shape(c, '#fff', () => c.arc(0, 0, 8, 0, TAU));
    dot(c, 0, 0, 4.5);
  },
  /** Held out in front, shoulders across the body. */
  coat: (c) => {
    shape(c, '#fff', () => {
      const half = [[-13, 0], [-13, 12], [-15, 36], [-3, 37], [1, 17], [21, 19]];
      half.forEach(([x, y]) => c.lineTo(x, y));
      half.reverse().forEach(([x, y]) => c.lineTo(x, -y));
      c.closePath();
    });
    inked(c, () => {
      c.moveTo(-13, 0);
      c.lineTo(21, 0);
    });
    for (const x of [-4, 4, 12]) dot(c, x, 5, 1.8);
  },
  // Bags point their handle at +x, towards the owner.
  bag1: (c) => {
    shape(c, '#fff', () => c.roundRect(-11, -14, 21, 28, 8));
    inked(c, () => c.roundRect(-6, -8, 7, 16, 3));
  },
  bag2: (c) => {
    inked(c, () => c.roundRect(8, -8, 13, 16, 3));
    shape(c, '#fff', () => c.roundRect(-14, -19, 27, 38, 5));
    inked(c, () => {
      c.moveTo(-5, -18);
      c.lineTo(-5, 18);
      c.moveTo(4, -18);
      c.lineTo(4, 18);
    });
  },
  bag3: (c) => {
    inked(c, () => c.roundRect(16, -9, 13, 18, 3));
    shape(c, '#fff', () => {
      c.moveTo(-20, -24);
      c.quadraticCurveTo(0, -31, 20, -24);
      c.quadraticCurveTo(26, 0, 20, 24);
      c.quadraticCurveTo(0, 31, -20, 24);
      c.quadraticCurveTo(-26, 0, -20, -24);
    });
    inked(c, () => {
      c.moveTo(-22, -11);
      c.lineTo(22, -11);
      c.moveTo(-22, 11);
      c.lineTo(22, 11);
    });
  },
  /** Faces the nose of the plane, so its back is on the right. */
  seat: (c) => {
    shape(c, '#fff', () => c.roundRect(-27, -26, 44, 52, 9));
    shape(c, '#dcdcdc', () => c.roundRect(-15, -31, 28, 8, 3));
    shape(c, '#dcdcdc', () => c.roundRect(-15, 23, 28, 8, 3));
    shape(c, '#fff', () => c.roundRect(13, -28, 14, 56, 6));
  },
  ring: (c) => {
    c.lineWidth = 13;
    inked(c, () => c.arc(0, 0, 34, 0, TAU));
    c.lineWidth = 7;
    c.strokeStyle = COLORS.sign;
    inked(c, () => c.arc(0, 0, 34, 0, TAU));
  },
  lampFree: (c) => shape(c, COLORS.go, () => c.arc(0, 0, 10, 0, TAU)),
  lampBusy: (c) => {
    shape(c, COLORS.vest, () => c.roundRect(-13, -13, 26, 26, 4));
    c.fillStyle = '#fff';
    c.fillRect(-8, -3, 16, 6);
  },
  sizer: (c) => {
    shape(c, COLORS.metal, () => c.roundRect(-26, -21, 52, 42, 4));
    shape(c, INK, () => c.roundRect(-17, -12, 34, 24, 2));
  },
  // Mood marks and the jam pin are sized in screen pixels. Each mood has its own outline as well as its own colour.
  content: (c) => {
    shape(c, COLORS.go, () => c.arc(0, 0, 32, 0, TAU));
    face(c, () => c.arc(0, 1, 15, 0.4, Math.PI - 0.4));
  },
  coping: (c) => {
    shape(c, '#fff', () => c.roundRect(-30, -30, 60, 60, 12));
    face(c, () => {
      c.moveTo(-11, 11);
      c.lineTo(11, 11);
    });
  },
  annoyed: (c) => {
    shape(c, COLORS.sign, () => {
      c.moveTo(0, -39);
      c.lineTo(39, 0);
      c.lineTo(0, 39);
      c.lineTo(-39, 0);
      c.closePath();
    });
    face(c, () => c.arc(0, 21, 13, Math.PI + 0.5, TAU - 0.5));
  },
  furious: (c) => {
    shape(c, '#ff7a52', () => {
      for (let i = 0; i < 20; i++) {
        const r = i % 2 ? 29 : 40;
        c.lineTo(r * Math.sin((i / 20) * TAU), -r * Math.cos((i / 20) * TAU));
      }
      c.closePath();
    });
    face(c, () => {
      c.arc(0, 21, 12, Math.PI + 0.5, TAU - 0.5);
      c.moveTo(-17, -18);
      c.lineTo(-4, -11);
      c.moveTo(17, -18);
      c.lineTo(4, -11);
    });
  },
  /** Its tip is at the bottom centre. */
  pin: (c) => {
    shape(c, COLORS.vest, () => {
      c.arc(0, -10, 27, 0.75, Math.PI - 0.75, true);
      c.lineTo(0, 38);
      c.closePath();
    });
    c.fillStyle = '#fff';
    c.beginPath();
    c.roundRect(-5, -29, 10, 24, 4);
    c.fill();
    dot(c, 0, 5, 5.5, '#fff');
  },
} satisfies Record<string, Draw>;

export type Part = keyof typeof PARTS;
export type Art = Record<Part, Texture>;

export function bakeArt(): Art {
  const names = Object.keys(PARTS) as Part[];
  const canvas = document.createElement('canvas');
  canvas.width = CELL * COLUMNS;
  canvas.height = CELL * COLUMNS; // square and a power of two, so every graphics card can shrink it smoothly
  const c = canvas.getContext('2d')!;
  names.forEach((name, i) => {
    c.save();
    c.translate((i % COLUMNS + 0.5) * CELL, (Math.floor(i / COLUMNS) + 0.5) * CELL);
    c.scale(RESOLUTION, RESOLUTION);
    c.lineWidth = LINE;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.strokeStyle = INK;
    PARTS[name](c);
    c.restore();
  });
  const source = new CanvasSource({ resource: canvas, resolution: RESOLUTION, autoGenerateMipmaps: true });
  const size = CELL / RESOLUTION;
  const art = {} as Art;
  names.forEach((name, i) => {
    const frame = new Rectangle((i % COLUMNS) * size, Math.floor(i / COLUMNS) * size, size, size);
    art[name] = new Texture<TextureSource>({ source, frame });
  });
  return art;
}

export function sprite(texture: Texture, tint = 0xffffff): Sprite {
  const s = new Sprite({ texture, anchor: 0.5 });
  s.tint = tint;
  return s;
}

/** Half the shoulder width in art units, where the hands hang. */
export const SHOULDER: Record<Look['body'], number> = { slim: 22, average: 25, wide: 29, small: 23 };
