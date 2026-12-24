import { Container, Graphics, GraphicsContext, Text, autoDetectRenderer, type Sprite } from 'pixi.js';
import { BOOSTS, BUBBLE, SECONDS, TICK, moodLevel } from '../sim/tuning.ts';
import type { Flight, Look, Passenger, PassengerState, Point, Rect, Seat, Sim } from '../sim/types.ts';
import { seatOf } from '../sim/world.ts';
import { COLORS, INK, SHOULDER, U, bakeArt, sprite, type Art, type Part } from './art.ts';
import { chairPosition, clampCamera, fitCamera, layoutBubbles, panToShow, pickNearest, pinch, rowPosition, steppedOut, tickProgress, timerProgress, turnToward, zoomAt, type Camera } from './layout.ts';
import { binSlot, buildBoard, buildScenery } from './scenery.ts';

export interface Renderer {
  setSim(sim: Sim): void;
  /** Draws the current sim. `dt` is real seconds since the last frame, `alpha` 0..1 is progress to the next tick. */
  render(dt: number, alpha: number): void;
  /** Highlights a passenger, or none. */
  select(id: number | null): void;
  /** Highlights seats while a rule card is hovered in the editor. */
  highlightPassengerSeats(ids: number[] | null): void;
}

const MAX_ZOOM = 240; // px per metre
/** On a small screen, px. Fewer bubbles fit there, and fewer still when people are drawn smaller than `tiny` px per metre. */
const SMALL = { side: 450, tiny: 16, bubbles: 3, bubblesWhenTiny: 2 };
const LINGER = 2; // real seconds that a bubble or an offended face stays at least, whatever the game speed
const HEAD_TURN = 1.2; // radians, about 70 degrees
const FACES_NOSE = Math.PI;

interface Figure {
  /** Position only. */
  root: Container;
  /** Turned toward the heading. */
  body: Container;
  head: Container;
  hands: [Sprite, Sprite];
  coat: Sprite | null;
  phone: Sprite;
  cup: Sprite;
  sweat: Sprite[];
  scale: number;
  reach: number;
}

function makeFigure(art: Art, look: Look, props: { coat?: boolean; sweat?: boolean } = {}): Figure {
  const head = new Container({ scale: 0.86 });
  head.addChild(sprite(art.head, look.skin));
  if (look.hairStyle !== 'bald') head.addChild(sprite(art[look.hairStyle], look.hair));
  const hands: [Sprite, Sprite] = [sprite(art.hand, look.skin), sprite(art.hand, look.skin)];
  const coat = props.coat ? sprite(art.coat, 0xd9b27c) : null;
  const phone = sprite(art.phone);
  const cup = sprite(art.cup);
  phone.visible = cup.visible = false;
  const body = new Container();
  body.addChild(sprite(art[look.body], look.top));
  if (coat) body.addChild(coat);
  body.addChild(phone, ...hands, cup, head);
  const sweat = props.sweat ? [sprite(art.sweat), sprite(art.sweat), sprite(art.sweat)] : [];
  const root = new Container({ children: [body, ...sweat] });
  return { root, body, head, hands, coat, phone, cup, sweat, scale: look.body === 'small' ? 0.74 : 1, reach: SHOULDER[look.body] };
}

interface View extends Figure {
  p: Passenger;
  seat: Seat;
  /** Sim positions at the last two ticks we saw, and what is drawn between them. */
  from: Point;
  to: Point;
  at: Point;
  shown: boolean;
  heading: number;
  /** Metres walked, drives the steps. */
  walked: number;
  /** 0 standing, 1 walking, more when running. */
  gait: number;
  bag: Sprite | null;
  bagAt: Point;
  bagSlot: Point | null;
  /** The bag has been held up to a bin, so its true size is out. */
  unmasked: boolean;
  /** Standing in the aisle, this many metres behind their row, to let someone in. */
  standing: boolean;
  timerId: number | null;
  standBack: number;
  /** 0 in the seat, 1 out in the aisle. */
  out: number;
  jamSince: number | null;
  /** How many people wait because of them. */
  waiting: number;
  /** Someone who just boarded ahead of them, and the real seconds left to glare. */
  grudge: { jumper: number; left: number } | null;
  /** Real seconds left to smile about something that went their way. */
  smile: number;
  /** How much of their mood log we have seen. */
  moodsRead: number;
  badge: Sprite;
  tag: Container | null;
  pin: Sprite;
  pinSize: number;
  /** Space reserved for the wheel and jam pin when placing speech bubbles. */
  markBox: Rect | null;
  /** The last line that got a bubble. */
  spoke: PassengerState['bubble'];
}

interface Bubble {
  root: Container;
  tails: [Graphics, Graphics];
  /** Sim time. */
  until: number;
  /** Real seconds on screen while the game was running. */
  shownFor: number;
  w: number;
  h: number;
  slot: number;
  /** Top left on screen, null until first placed. */
  at: Point | null;
}

// A bubble is one ink shape under one white shape, so the tail joins the box without a line across it.
const tailInk = new GraphicsContext().poly([0, -11, 100, 0, 0, 11]).fill(INK);
const tailWhite = new GraphicsContext().poly([0, -7, 100, 0, 0, 7]).fill('#ffffff');

function makeBubble({ text, until }: { text: string; until: number }, resolution: number): Bubble {
  const label = new Text({
    text,
    resolution,
    style: { fontFamily: ['B612', 'sans-serif'], fontWeight: '700', fontSize: 14, lineHeight: 18, fill: INK, wordWrap: true, wordWrapWidth: 200 },
  });
  const w = Math.ceil(label.width) + 22;
  const h = Math.ceil(label.height) + 14;
  label.position.set(11, 7);
  const tails: [Graphics, Graphics] = [new Graphics(tailInk), new Graphics(tailWhite)];
  const root = new Container({
    children: [
      tails[0],
      new Graphics().roundRect(0, 0, w, h, 12).fill(INK),
      tails[1],
      new Graphics().roundRect(3, 3, w - 6, h - 6, 9).fill('#ffffff'),
      label,
    ],
  });
  return { root, tails, until, shownFor: 0, w, h, slot: -1, at: null };
}

const TAG_SIZE = 28; // px at its largest
const tagDisc = new GraphicsContext().circle(0, 0, TAG_SIZE / 2).fill(INK).circle(0, 0, TAG_SIZE / 2 - 2.5).fill('#ffffff');

/** "Group 3" becomes 3, any other group its first letter. */
function makeTag(label: string, resolution: number): Container {
  const text = new Text({
    text: label.replace('Group ', '')[0],
    resolution,
    anchor: 0.5,
    style: { fontFamily: ['B612', 'sans-serif'], fontWeight: '700', fontSize: 19, fill: INK },
  });
  return new Container({ children: [new Graphics(tagDisc), text] });
}

export async function createRenderer(host: HTMLElement, onPick: (passengerId: number | null) => void, covers: () => Rect[]): Promise<Renderer> {
  const deviceResolution = () => Math.min(2, Math.max(1, window.devicePixelRatio));
  // Canvas text does not wait for web fonts by itself. A missing font only costs looks, so failures are ignored.
  await Promise.allSettled([document.fonts.load('700 14px B612'), document.fonts.load('700 14px "B612 Mono"'), document.fonts.load('400 50px "Bowlby One"')]);
  const pixi = await autoDetectRenderer({
    width: Math.max(1, host.clientWidth),
    height: Math.max(1, host.clientHeight),
    resolution: deviceResolution(),
    autoDensity: true,
    antialias: true,
    backgroundColor: COLORS.apron,
    // Clicks are matched to passengers below, which allows a forgiving hit area.
    eventFeatures: { move: false, globalMove: false, click: false, wheel: false },
    accessibilityOptions: { activateOnTab: false },
  });
  const canvas = pixi.canvas;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'The gate area and the plane, seen from above.');
  host.append(canvas);
  const art = bakeArt();
  const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- Layers ----------
  const stage = new Container();
  const world = new Container({ isRenderGroup: true });
  const screen = new Container({ isRenderGroup: true });
  stage.addChild(world, screen);
  const layer = (parent: Container) => parent.addChild(new Container());
  const groundLayer = layer(world);
  const propLayer = layer(world);
  const seatLayer = layer(world);
  const floorBags = layer(world);
  const figures = layer(world);
  const overheadLayer = layer(world);
  const upperBags = layer(world);
  const marks = layer(screen);
  const wheels = screen.addChild(new Graphics());
  const bubbleLayer = layer(screen);
  bubbleLayer.sortableChildren = true;

  const ring = sprite(art.ring);
  let lamps: Sprite[] = [];
  const sizer = sprite(art.sizer);
  propLayer.addChild(sizer);
  const agent = makeFigure(art, { body: 'average', skin: 0xc68a5e, hair: 0x3b2a20, hairStyle: 'bun', top: 0x3f62a8 });

  let sim: Sim | null = null;
  let flight: Flight | null = null;
  let views: View[] = [];
  let seats = new Map<string, Sprite>();
  let fitLabels = (_scale: number) => {};
  let board: ReturnType<typeof buildBoard> | null = null;
  const bubbles = new Map<number, Bubble>();
  let selected: number | null = null;
  let highlighted: number[] | null = null;

  let lastTick = 0;
  let ticks = 1;
  let eventsRead = 0;
  /** Sim time drawn last frame. */
  let lastNow = 0;
  /** Bag units already drawn in each bin. */
  let binDrawn: number[] = [];

  // ---------- Camera ----------
  let camera: Camera = { x: 0, y: 0, scale: 60 };
  let fitScale = 60;
  let inset = { left: 0, top: 0 };
  let needsFit = true;
  /** Whether the player has zoomed or moved the view since it was last fitted. */
  let moved = false;
  /** What is left of the move that brings a picked passenger into view. */
  let pan: Point = { x: 0, y: 0 };
  let reveal = false;
  /** What the panels cover. The HUD's strip counts even while it is hidden, so the view does not jump when it appears. */
  const readInset = () => {
    const style = getComputedStyle(host);
    const px = (name: string) => parseFloat(style.getPropertyValue(name)) || 0;
    return { left: px('--stage-inset-left'), top: px('--hud-height') };
  };
  const freeArea = (pad: number) => ({
    x: inset.left + pad,
    y: inset.top + pad,
    w: Math.max(1, pixi.screen.width - inset.left - pad * 2),
    h: Math.max(1, pixi.screen.height - inset.top - pad * 2),
  });
  const setCamera = (next: Camera) => {
    if (flight) camera = clampCamera(next, flight.world, freeArea(0));
  };
  const resizeObserver = new ResizeObserver(() => {
    // Opening a card on a phone only changes the height. Keep a zoomed view then, with the passenger in it.
    if (moved && host.clientWidth === pixi.screen.width) reveal = selected !== null;
    else needsFit = true;
    pixi.resize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), deviceResolution());
  });
  resizeObserver.observe(host);

  // ---------- Input ----------
  /** Where each pressed finger or mouse button was last seen. */
  const pressed = new Map<number, Point>();
  /** Whether the press has become a drag or a pinch, so that letting go picks nobody. */
  let dragging = false;
  const local = (e: MouseEvent): Point => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toScreen = (p: Point): Point => ({ x: camera.x + p.x * camera.scale, y: camera.y + (flight!.world.height - p.y) * camera.scale });
  const passengerAt = (p: Point, radius = 14) =>
    pickNearest(
      views.filter((v) => v.shown).map((v) => ({ id: v.p.id, ...toScreen(v.at) })),
      p,
      Math.max(radius, 0.32 * camera.scale),
    );
  const idleCursor = (p: Point) => (canvas.style.cursor = passengerAt(p) === null ? 'grab' : 'pointer');
  const zoomLimits = () => [fitScale * 0.8, Math.max(MAX_ZOOM, fitScale)] as const;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pan = { x: 0, y: 0 };
    dragging = pressed.size > 0;
    pressed.set(e.pointerId, local(e));
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    const from = pressed.get(e.pointerId);
    if (!from) return idleCursor(local(e));
    const to = local(e);
    // A fingertip rolls a little during a tap.
    if (!dragging && Math.hypot(to.x - from.x, to.y - from.y) < (e.pointerType === 'touch' ? 10 : 5)) return;
    dragging = moved = true;
    canvas.style.cursor = 'grabbing';
    const before = [...pressed.values()];
    pressed.set(e.pointerId, to);
    const [a, b] = pressed.values();
    if (b) setCamera(pinch(camera, [before[0], before[1]], [a, b], ...zoomLimits()));
    else setCamera({ ...camera, x: camera.x + to.x - from.x, y: camera.y + to.y - from.y });
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!pressed.delete(e.pointerId)) return;
    if (!dragging) onPick(passengerAt(local(e), e.pointerType === 'touch' ? 24 : undefined));
    idleCursor(local(e));
  });
  canvas.addEventListener('pointercancel', (e) => pressed.delete(e.pointerId));
  canvas.addEventListener('dblclick', () => (needsFit = true));
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      moved = true;
      const pixels = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 33 : e.deltaY;
      setCamera(zoomAt(camera, local(e), Math.exp(-pixels * 0.0015), ...zoomLimits()));
    },
    { passive: false },
  );

  // ---------- Building ----------
  function buildFlight(next: Flight) {
    flight = next;
    needsFit = true;
    for (const l of [groundLayer, seatLayer]) l.removeChildren().forEach((c) => c.destroy({ children: true }));
    const scenery = buildScenery(next.world);
    fitLabels = scenery.fitLabels;
    groundLayer.addChild(scenery.ground);

    seats = new Map(
      next.world.seats.map((seat) => {
        const s = sprite(art.seat);
        if (seat.aisle.direction === -1) s.scale.set(1.45, 1.65);
        s.position.set(seat.x * U, seat.y * U);
        seatLayer.addChild(s);
        return [`${seat.row}${seat.letter}`, s];
      }),
    );

    const { desk, restrooms } = next.world;
    lamps.forEach((lamp) => lamp.destroy());
    lamps = restrooms.map(({ area }) => {
      const lamp = sprite(art.lampFree);
      lamp.position.set((area.x + area.w - 0.18) * U, (area.y + 0.18) * U);
      lamp.scale.set(0.9);
      return propLayer.addChild(lamp);
    });
    sizer.position.set((desk.x + desk.w - 0.3) * U, (desk.y - 0.3) * U);
    agent.root.position.set((desk.x - 0.2) * U, (desk.y + desk.h / 2) * U);
    overheadLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    board = null; // destroyed with the layer; setSim puts up the next one
    overheadLayer.addChild(scenery.overhead);
    canvas.setAttribute('aria-label', `${next.name}: the gate area and the plane, seen from above. ${next.crowd.length} passengers.`);
  }

  function buildPassengers({ flight: next, plan }: Sim) {
    for (const v of views) for (const c of [v.root, v.bag, v.badge, v.tag, v.pin]) c?.destroy({ children: true });
    figures.removeChildren();
    figures.addChild(ring, agent.root);
    views = next.crowd.map((p) => {
      const figure = makeFigure(art, p.look, {
        coat: p.traits.includes('folder'),
        sweat: p.traits.includes('sprinter'),
      });
      const bag = p.carryOn ? sprite(art.bag1, p.carryOn.color) : null;
      const badge = sprite(art.content);
      const tag = plan.groups.length > 1 ? makeTag(plan.groups[plan.groupIndexOf[p.id]].label, pixi.resolution) : null;
      const pin = sprite(art.pin);
      pin.anchor.set(0.5, 0.94);
      badge.visible = pin.visible = figure.root.visible = false;
      figures.addChild(figure.root);
      if (bag) {
        bag.visible = false;
        floorBags.addChild(bag);
      }
      marks.addChild(badge);
      if (tag) marks.addChild(tag);
      marks.addChild(pin);
      return {
        ...figure, p, bag, badge, tag, pin,
        seat: seatOf(next.world, p),
        from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, at: { x: 0, y: 0 }, shown: false,
        heading: 0, walked: 0, gait: 0, bagAt: { x: 0, y: 0 }, bagSlot: null, unmasked: false,
        standing: false, timerId: p.id, standBack: 0, out: 0, jamSince: null, waiting: 0, grudge: null, smile: 0, moodsRead: 0, pinSize: 0, markBox: null, spoke: null,
      };
    });
  }

  function paintSeats() {
    if (!flight) return;
    const key = (id: number) => `${flight!.crowd[id].seat.row}${flight!.crowd[id].seat.letter}`;
    const lit = new Set((highlighted ?? (selected === null ? [] : [selected])).map(key));
    for (const [k, s] of seats) {
      s.tint = lit.has(k) ? COLORS.sign : s.scale.y > 1 ? '#36b49b' : COLORS.seat;
      s.alpha = highlighted && !lit.has(k) ? 0.35 : 1;
    }
  }

  // ---------- Per tick ----------
  function readTick(s: Sim) {
    ticks = Math.max(1, Math.round((s.t - lastTick) / TICK));
    lastTick = s.t;
    board?.show(s);
    const waiting = new Map<number, number>();
    for (const { blockedBy } of s.passengers) if (blockedBy !== null) waiting.set(blockedBy, (waiting.get(blockedBy) ?? 0) + 1);
    const risers = steppedOut(s.passengers, views.map((v) => v.seat));
    for (; eventsRead < s.events.length; eventsRead++) {
      const { type, t, passengerId: jumper } = s.events[eventsRead];
      if (type !== 'lineJumped' || jumper === null) continue;
      for (const v of views) {
        // Jumps with an obvious reason cost next to nothing, and nobody glares at those.
        const resents = s.passengers[v.p.id].moodLog.some((e) => e.t === t && e.reason === 'lineJumped' && e.delta <= -1);
        if (resents) v.grudge = { jumper, left: LINGER };
      }
    }
    for (const v of views) {
      const ps = s.passengers[v.p.id];
      for (; v.moodsRead < ps.moodLog.length; v.moodsRead++) if (BOOSTS.includes(ps.moodLog[v.moodsRead].reason)) v.smile = LINGER;
      const to = ps.gateChair && ps.scannedAt === null ? chairPosition(ps.gateChair, ps) : { x: ps.x, y: ps.y };
      if (ps.phase === 'lining') {
        // Draw sidesteps toward the inside of the queue at the lounge walls.
        // Reflect the step so people keep moving without changing boarding order.
        const { gate, entrance } = s.flight.world;
        if (to.y > gate.y) to.y = 2 * gate.y - to.y;
        if (to.x > entrance.x) to.x = 2 * entrance.x - to.x;
      }
      const shown = ps.phase !== 'away';
      if (shown && !v.shown) {
        v.from = v.at = to;
        v.heading = ps.heading;
        v.bagAt = { x: to.x - Math.cos(ps.heading) * 0.35, y: to.y - Math.sin(ps.heading) * 0.35 };
        if (v.bag) v.bag.rotation = ps.heading;
      } else {
        v.from = v.to;
      }
      v.to = to;
      v.shown = shown;
      // Someone at the front of the line is waiting for their group, not holding anyone up.
      const causing = waiting.has(ps.id) && ps.phase !== 'inLine' && ps.phase !== 'seated';
      v.jamSince = causing ? (v.jamSince ?? s.t) : null;
      v.waiting = waiting.get(ps.id) ?? 0;
      const riser = risers.get(ps.id);
      v.standing = !!riser;
      v.standBack = riser?.back ?? v.standBack;
      v.timerId = riser?.forId ?? ps.id;
    }
    // The newcomer owns the timer, but their seatmates are the ones standing up.
    for (const { forId } of risers.values()) views[forId].timerId = null;
    lamps.forEach((lamp, index) => {
      const occupied = s.passengers.some((ps) => ps.phase === 'inRestroom' && ps.restroom === index);
      lamp.texture = occupied ? art.lampBusy : art.lampFree;
    });
    holdHands(agent, s.passengers.some((ps) => ps.phase === 'atDesk') ? 26 : 6, 10);
  }

  /** Hands `x` ahead of the body and `spread` to each side. */
  function holdHands(f: Figure, x: number, spread: number) {
    f.hands[0].position.set(x, -spread);
    f.hands[1].position.set(x, spread);
  }

  // ---------- Per frame ----------
  function drawPassenger(v: View, ps: PassengerState, dt: number, now: number, ran: number, progress: number, motion: number) {
    const { aisleY } = v.seat.aisle;
    const last = v.at;
    v.at = { x: v.from.x + (v.to.x - v.from.x) * progress, y: v.from.y + (v.to.y - v.from.y) * progress };
    const stepOut = motion && SECONDS.getUp > 0 ? ran / SECONDS.getUp : 1;
    v.out = Math.max(0, Math.min(1, v.out + (v.standing ? stepOut : -stepOut)));
    const out = v.out * v.out * (3 - 2 * v.out);
    if (out > 0) {
      v.at = rowPosition(v.seat, 1 - out, v.standBack);
    } else if (ps.phase === 'sitting' || ps.phase === 'seated' || ps.phase === 'toRestroom' && ps.x === v.seat.x) {
      const depth = (v.at.y - aisleY) / (v.seat.y - aisleY);
      if (depth > 0 && depth <= 1) v.at = rowPosition(v.seat, depth);
    }
    const step = Math.hypot(v.at.x - last.x, v.at.y - last.y);
    v.walked += step;
    if (dt > 0) v.gait += (Math.min(1.6, step / dt / 0.9) - v.gait) * (1 - Math.exp(-dt * 12));

    const { phase } = ps;
    const seated = phase === 'seated';
    const stowing = phase === 'stowing';
    const shuffling = phase === 'shuffling';
    const seatward = Math.sign(v.seat.y - aisleY) * (Math.PI / 2);
    // Bags go up sideways. Without a sideways heading from the sim, the passenger's own side is the best guess.
    const sideways = Math.abs(Math.sin(ps.heading)) > 0.7 ? ps.heading : seatward;
    const target = seated || (phase === 'sitting' && v.at.y === v.seat.y) ? FACES_NOSE : shuffling ? seatward : stowing ? sideways : ps.heading;
    v.heading = turnToward(v.heading, target, 1 - Math.exp(-dt * 14));

    const forcing = stowing && v.p.carryOn?.size === 3;
    const shake = stowing ? Math.sin(now * 34) * (forcing ? 1 : 0.4) * motion : 0;
    const stride = Math.sin(v.walked * 9);
    const gait = v.gait * motion;
    const { outing } = ps;
    const idle = phase === 'waiting' || phase === 'hovering' || phase === 'inLine';

    v.root.position.set(v.at.x * U, v.at.y * U);
    v.root.alpha = phase === 'inRestroom' ? 0.35 : 1;
    v.body.rotation = v.heading + stride * 0.09 * gait + shake * 0.08;
    v.body.scale.set(v.scale * (seated ? 0.88 + 0.12 * out : 1 + Math.abs(stride) * 0.06 * gait));
    let look = idle ? Math.sin(now * 0.7 + v.p.id * 2.1) * 0.35 * motion : 0;
    if (v.grudge) {
      const { at } = views[v.grudge.jumper];
      const toJumper = turnToward(0, Math.atan2(at.y - v.at.y, at.x - v.at.x) - v.heading, 1);
      look = Math.max(-HEAD_TURN, Math.min(HEAD_TURN, toJumper));
    }
    v.head.rotation = turnToward(v.head.rotation, look, motion ? 1 - Math.exp(-dt * 12) : 1);

    v.hands[0].visible = v.hands[1].visible = !seated || v.out > 0;
    const folding = phase === 'folding';
    if (v.coat) v.coat.visible = folding;
    const reading = (idle && v.p.id % 3 !== 0 && !ps.cup) || (outing === 'charge' && gait < 0.3);
    v.phone.visible = reading || outing === 'call';
    if (folding && v.coat) {
      // The coat opens right out, closes again, and is then given a second try.
      const open = motion ? 0.5 - 0.5 * Math.cos(now * 2.4) : 1;
      v.coat.position.set(32, 0);
      v.coat.scale.set(0.7 + 0.3 * open, 0.3 + 0.7 * open);
      holdHands(v, 24, 8 + 22 * open);
    } else if (stowing || shuffling || phase === 'handingBag' || phase === 'bagToDoor') {
      holdHands(v, 23 + shake * 4, 13);
    } else if (reading) {
      v.phone.position.set(26, 0);
      holdHands(v, 24, 8);
    } else {
      v.hands[0].position.set(3 + stride * 13 * gait, -v.reach);
      v.hands[1].position.set(3 - stride * 13 * gait, v.reach);
      if (outing === 'call') {
        // Held to the ear, while the other hand does the talking.
        v.phone.position.set(4, 19);
        v.hands[1].position.set(4, 22);
        v.hands[0].position.set(16 + 7 * Math.sin(now * 5 + v.p.id) * motion, -v.reach);
      }
    }
    v.cup.visible = ps.cup && !seated && !stowing && !folding && !shuffling && phase !== 'handingBag' && phase !== 'bagToDoor';
    if (v.cup.visible) {
      v.hands[1].position.set(20, 12);
      v.cup.position.set(25, 12);
    }

    v.sweat.forEach((drop, i) => {
      drop.visible = !seated;
      const life = motion ? (now * 1.5 + i / 3) % 1 : 0.3;
      const x = [-1, 1, -0.4][i];
      drop.position.set(x * (20 + 16 * life), -20 - 14 * life);
      drop.rotation = x * 0.7;
      drop.scale.set(0.8);
      drop.alpha = 1 - life * life;
    });

    if (v.bag) drawBag(v, v.bag, ps, dt, shake);
  }

  function drawBag(v: View, bag: Sprite, ps: PassengerState, dt: number, shake: number) {
    const ease = 1 - Math.exp(-dt * 12);
    const { size, looksBig } = v.p.carryOn!;
    const { phase } = ps;
    const raised = phase === 'stowing' || phase === 'handingBag' || phase === 'bagToDoor';
    if (ps.bag === 'bin' && ps.bagBin) {
      if (!v.bagSlot) {
        const { bins } = flight!.world;
        const i = bins.findIndex((b) => b.aisle === v.seat.aisle.index && b.row === ps.bagBin!.row && b.side === ps.bagBin!.side);
        v.bagSlot = binSlot(bins[i], binDrawn[i], size);
        binDrawn[i] += size;
        upperBags.addChild(bag);
      }
      v.bagAt = { x: v.bagAt.x + (v.bagSlot.x - v.bagAt.x) * ease, y: v.bagAt.y + (v.bagSlot.y - v.bagAt.y) * ease };
      bag.rotation = turnToward(bag.rotation, ps.bagBin.side === 'left' ? Math.PI / 2 : -Math.PI / 2, ease); // handle to the aisle
      bag.scale.set(bag.scale.x + (1 - bag.scale.x) * ease);
      bag.alpha = 1;
    } else if (!ps.carrying) {
      bag.alpha = Math.max(0, bag.alpha - dt * 3);
    } else {
      bag.alpha = v.root.alpha;
      const parent = raised ? upperBags : floorBags;
      if (bag.parent !== parent) parent.addChild(bag);
      // An oversized bag that nobody spotted passes for a normal one, a little too full, until it meets the bin.
      if (raised) v.unmasked = true;
      const sneaky = size === 3 && !looksBig && !v.unmasked;
      bag.texture = art[sneaky ? 'bag2' : (`bag${size}` as Part)];
      if (raised) {
        const ahead = 0.4 + shake * 0.04;
        const x = v.at.x + Math.cos(v.heading) * ahead;
        const y = v.at.y + Math.sin(v.heading) * ahead;
        v.bagAt = { x: v.bagAt.x + (x - v.bagAt.x) * ease, y: v.bagAt.y + (y - v.bagAt.y) * ease };
        bag.rotation = v.heading + Math.PI + shake * 0.14;
        bag.scale.set(1.15);
      } else if (phase === 'waiting') {
        // Parked in front of them, where nobody behind has to climb over it.
        const x = v.at.x + Math.cos(v.heading) * 0.5;
        const y = v.at.y + Math.sin(v.heading) * 0.5;
        v.bagAt = { x: v.bagAt.x + (x - v.bagAt.x) * ease, y: v.bagAt.y + (y - v.bagAt.y) * ease };
        bag.rotation = v.heading + Math.PI;
        bag.scale.set(sneaky ? 1.14 : 1);
      } else {
        // Towed: it only moves once the arm is stretched.
        const dx = v.at.x - v.bagAt.x;
        const dy = v.at.y - v.bagAt.y;
        const d = Math.hypot(dx, dy);
        const arm = size === 1 ? 0.24 : 0.38;
        if (d > arm) {
          v.bagAt = { x: v.at.x - (dx / d) * arm, y: v.at.y - (dy / d) * arm };
          bag.rotation = turnToward(bag.rotation, Math.atan2(dy, dx), ease);
        }
        bag.scale.set(sneaky ? 1.14 : 1);
      }
    }
    bag.visible = bag.alpha > 0;
    bag.position.set(v.bagAt.x * U, v.bagAt.y * U);
  }

  function drawMarks(v: View, ps: PassengerState, dt: number, now: number, ran: number, motion: number) {
    const at = toScreen(v.at);
    const chosen = selected === ps.id;
    const level = moodLevel(ps.mood);
    if (v.grudge && ran > 0) {
      v.grudge.left -= dt;
      if (v.grudge.left <= 0) v.grudge = null;
    }
    if (ran > 0) v.smile = Math.max(0, v.smile - dt);
    // At cabin scale a full-size icon can cover two passengers in the line.
    const compact = camera.scale < 32 && !chosen;
    const smiling = v.smile > 0 && !v.grudge && !compact;
    v.badge.visible = v.shown && (chosen || smiling || v.grudge !== null || level === 'annoyed' || level === 'furious');
    if (v.badge.visible) {
      v.badge.texture = art[smiling ? 'content' : v.grudge && level !== 'furious' ? 'annoyed' : level]; // nobody smiles at being passed
      // The sheet cell is about 85 units wide.
      const pop = smiling ? 1 + 0.5 * Math.max(0, 1 - (LINGER - v.smile) / 0.4) * motion : 1;
      v.badge.scale.set((pop * Math.max(compact ? 11 : 18, 0.36 * camera.scale)) / 80);
      v.badge.position.set(at.x + 0.26 * camera.scale, at.y - 0.24 * camera.scale);
    }
    if (v.tag) {
      v.tag.visible = v.shown && ps.scannedAt === null;
      v.tag.scale.set(Math.min(1, Math.max(compact ? 10 : 16, 0.28 * camera.scale) / TAG_SIZE));
      v.tag.position.set(at.x - 0.26 * camera.scale, at.y + 0.24 * camera.scale);
    }
    // A normal scan at the desk also stops the line for a moment, so only slow ones there count.
    const pinned = v.shown && v.jamSince !== null && now - v.jamSince > (ps.phase === 'atDesk' ? 2 : 0.4);
    const fraction = v.shown && v.timerId !== null && sim && sim.finishedAt === null
      ? timerProgress(sim.passengers[v.timerId], sim.t, now) : null;
    v.pin.visible = pinned;
    v.markBox = null;
    if (!pinned && fraction === null) return;

    // Leave room for a bag held up toward the top of the screen.
    const lift = v.bag?.parent === upperBags && v.bagAt.y > v.at.y + 0.2 ? 0.62 : 0.2;
    const bottom = at.y - lift * camera.scale;
    let tip = bottom;
    let width = 0;
    if (fraction !== null) {
      const r = Math.max(7, Math.min(11, camera.scale * 0.16));
      const y = bottom - r - 2;
      wheels.circle(at.x, y, r).fill(INK);
      const radius = r * 0.68;
      wheels.circle(at.x, y, radius).stroke({ color: COLORS.seat, width: r * 0.36 });
      if (fraction > 0) {
        const start = -Math.PI / 2;
        wheels.moveTo(at.x, y - radius).arc(at.x, y, radius, start, start + fraction * 2 * Math.PI)
          .stroke({ color: COLORS.sign, width: r * 0.46 });
      }
      width = r * 2;
      tip = y - r - 2;
    }
    if (pinned) {
      const size = v.waiting >= 6 ? 52 : v.waiting >= 3 ? 42 : 34; // px
      v.pinSize += (size - v.pinSize) * (motion && v.pin.visible ? 1 - Math.exp(-dt * 8) : 1);
      v.pin.scale.set(v.pinSize / 80);
      v.pin.position.set(at.x, tip - Math.abs(Math.sin(now * 5)) * 5 * motion);
      width = Math.max(width, 0.74 * v.pinSize);
      tip -= v.pinSize;
    }
    v.markBox = { x: at.x - width / 2, y: tip, w: width, h: bottom - tip };
  }

  function drawBubbles(s: Sim, dt: number, now: number, ran: number) {
    const drop = (id: number) => {
      bubbles.get(id)?.root.destroy({ children: true });
      bubbles.delete(id);
    };
    for (const [id, b] of bubbles) {
      if (ran > 0) b.shownFor += dt;
      if ((now > b.until || s.finishedAt !== null) && b.shownFor >= LINGER) drop(id);
    }
    const area = freeArea(0);
    const most = Math.min(area.w, area.h) >= SMALL.side ? BUBBLE.atOnce : camera.scale < SMALL.tiny ? SMALL.bubblesWhenTiny : SMALL.bubbles;
    const covered = covers();
    const inView = (id: number) => {
      const { x, y } = toScreen(views[id].at);
      if (covered.some((c) => x > c.x && x < c.x + c.w && y > c.y && y < c.y + c.h)) return false;
      return x >= area.x && x <= area.x + area.w && y >= area.y && y <= area.y + area.h;
    };
    for (const v of views) {
      const { id } = v.p;
      const line = s.passengers[id].bubble;
      if (!line || line === v.spoke || !v.shown) continue;
      v.spoke = line;
      drop(id);
      // Real-time linger outlasts many sim lines at fast playback. Keep the
      // current speakers readable and skip excess lines instead of queuing them.
      if (now > line.until || !inView(id)) continue;
      if ([...bubbles.keys()].filter(inView).length >= most) continue;
      const b = makeBubble(line, pixi.resolution);
      bubbles.set(id, b);
      bubbleLayer.addChild(b.root);
    }

    let available = most;
    for (const [id, b] of bubbles) {
      b.root.visible = inView(id) && available > 0;
      if (b.root.visible) available--;
      if (!b.root.visible) b.at = null; // comes back in place instead of sliding in
    }
    const shown = [...bubbles].filter(([, b]) => b.root.visible);
    const mouths = shown.map(([id]) => {
      const { at, markBox } = views[id];
      const p = toScreen(at);
      return { x: p.x, y: markBox ? markBox.y : p.y - 0.2 * camera.scale };
    });
    const avoid = [...views.flatMap((v) => v.markBox ?? []), ...covered];
    if (board) {
      const { w, h } = board.area;
      avoid.push({ ...toScreen(board.area), w: w * camera.scale, h: h * camera.scale });
    }
    const spots = layoutBubbles(shown.map(([, b], i) => ({ ...mouths[i], w: b.w, h: b.h, slot: b.slot })), freeArea(8), avoid);
    const ease = motionQuery.matches ? 1 : 1 - Math.exp(-dt * 16);
    shown.forEach(([, b], i) => {
      const spot = spots[i];
      b.slot = spot.slot;
      b.root.zIndex = spot.y; // tails point down, so they pass behind the bubbles below
      b.at = b.at ? { x: b.at.x + (spot.x - b.at.x) * ease, y: b.at.y + (spot.y - b.at.y) * ease } : spot;
      b.root.position.set(b.at.x, b.at.y);
      // The tail starts inside the box, at the point nearest the speaker, and stops just short of them.
      const from = {
        x: Math.max(22, Math.min(b.w - 22, mouths[i].x - b.at.x)),
        y: Math.max(12, Math.min(b.h - 12, mouths[i].y - b.at.y)),
      };
      const dx = mouths[i].x - b.at.x - from.x;
      const dy = mouths[i].y - b.at.y - from.y;
      const length = Math.hypot(dx, dy);
      b.tails.forEach((tail, n) => {
        tail.position.set(from.x, from.y);
        tail.rotation = Math.atan2(dy, dx);
        tail.scale.x = Math.max(0.01, length - n * 9) / 100;
      });
    });
  }

  return {
    setSim(next) {
      sim = next;
      if (next.flight !== flight) buildFlight(next.flight);
      board?.view.destroy({ children: true });
      board = buildBoard(next.flight.world, next.rulebook.bags.carryOnLimit);
      overheadLayer.addChild(board.view);
      buildPassengers(next);
      eventsRead = 0;
      sizer.visible = next.rulebook.bags.sizer;
      binDrawn = next.flight.world.bins.map(() => 0);
      for (const b of bubbles.values()) b.root.destroy({ children: true });
      bubbles.clear();
      paintSeats();
      readTick(next);
    },

    render(dt, alpha) {
      if (sim && flight) {
        const nextInset = readInset();
        if (nextInset.left !== inset.left || nextInset.top !== inset.top || needsFit) {
          inset = nextInset;
          needsFit = moved = false;
          camera = fitCamera(flight.world, freeArea(8));
          fitScale = camera.scale;
          pan = { x: 0, y: 0 };
        }
        if (reveal && selected !== null) {
          const at = toScreen(views[selected].at);
          pan = panToShow(at, freeArea(0), covers().find((c) => c.x > pixi.screen.width / 2));
        }
        reveal = false;
        const step = motionQuery.matches ? 1 : 1 - Math.exp(-dt * 10);
        const move = { x: pan.x * step, y: pan.y * step };
        if (Math.hypot(pan.x, pan.y) > 0.5) setCamera({ ...camera, x: camera.x + move.x, y: camera.y + move.y });
        pan = { x: pan.x - move.x, y: pan.y - move.y };
        if (sim.t !== lastTick) readTick(sim);
        const now = sim.t - (1 - alpha) * TICK;
        // 0 while paused. Sim time stops at the end, but the last person standing still has to sit down.
        const ran = sim.finishedAt !== null ? dt : Math.max(0, now - lastNow);
        lastNow = now;
        const progress = tickProgress(alpha, ticks);
        const motion = motionQuery.matches ? 0 : 1;

        // Nose left, port side down. Keep the simulation coordinates unchanged.
        world.position.set(camera.x, camera.y + flight.world.height * camera.scale);
        world.scale.set(camera.scale / U, -camera.scale / U);
        wheels.clear();
        fitLabels(camera.scale);
        for (const v of views) {
          const ps = sim.passengers[v.p.id];
          v.root.visible = v.shown;
          if (v.shown) drawPassenger(v, ps, dt, now, ran, progress, motion);
          drawMarks(v, ps, dt, now, ran, motion);
        }
        ring.visible = selected !== null && views[selected].shown;
        if (selected !== null) {
          ring.position.copyFrom(views[selected].root.position);
          ring.scale.set(Math.max(1.1, (16 / camera.scale) * (U / 34)));
        }
        drawBubbles(sim, dt, now, ran);
      }
      pixi.render(stage);
    },

    select(id) {
      selected = id;
      reveal = id !== null;
      paintSeats();
    },

    highlightPassengerSeats(ids) {
      highlighted = ids;
      paintSeats();
    },
  };
}
