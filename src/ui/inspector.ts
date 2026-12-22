import { gateOrder } from '../sim/recap.ts';
import { TRAITS, hasShown, isHidden } from '../sim/traits.ts';
import { moodLevel } from '../sim/tuning.ts';
import type { MoodReason, Passenger, PassengerState, Sim } from '../sim/types.ts';
import { thoughtOf } from '../sim/voice.ts';
import { rowsAway, seatOf } from '../sim/world.ts';
import { el, setAttr, setText, setWidth } from './dom.ts';
import { MOODS, createFace } from './hud.ts';

export interface Inspector {
  /** Pass null to close. Safe to call every frame. */
  update(sim: Sim, passengerId: number | null): void;
}

/** Situations in the aisle change several times a second. Each thought stays up long enough to read. */
const THOUGHT_MS = 2000;

const REASONS: Record<MoodReason, string> = {
  lineJumped: 'Watched others go first',
  waiting: 'Waiting at the gate',
  blocked: 'Stuck behind people',
  confused: 'Sent back at the desk',
  bagTaken: 'Bag taken at the gate',
  bagRejected: 'Bag did not fit',
  squeezed: 'Squeezed past',
  climbedOver: 'Climbed over',
  holdingIt: 'Holding it until takeoff',
  rushed: 'Had to rush',
  seated: 'Finally sat down',
  fairTurn: 'Came early, and it counted',
  lookedAfter: 'Called ahead of the crowd',
  clearRun: 'Clear run to the seat',
  easyStow: 'Bag went straight in',
};

/** The three things that moved this mood most. */
export function moodReasons(log: PassengerState['moodLog']): { text: string; points: number }[] {
  const sums = new Map<MoodReason, number>();
  for (const { reason, delta } of log) sums.set(reason, (sums.get(reason) ?? 0) + delta);
  return [...sums]
    .map(([reason, sum]) => ({ text: REASONS[reason], points: Math.round(sum) }))
    .filter((r) => r.points !== 0)
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points))
    .slice(0, 3);
}

export function gateLine(sim: Sim, p: Passenger): string {
  const { label } = sim.plan.groups[sim.plan.groupIndexOf[p.id]];
  if (sim.passengers[p.id].phase === 'away') return `${label}. Not at the gate yet.`;
  const order = gateOrder(sim.flight, p);
  return `${label}. ${order[0].toUpperCase()}${order.slice(1)}.`;
}

export function bagStatus(p: Passenger, state: PassengerState): string {
  if (!p.carryOn) return p.personalItem ? 'No carry-on, just a personal item.' : 'No bags at all.';
  if (state.phase === 'bagToDoor') return 'Carrying it back to the door. It did not fit.';
  if (state.phase === 'handingBag') return 'Handing it over at the door.';
  if (state.bag === 'hold') {
    const atDoor = state.moodLog.some((m) => m.reason === 'bagRejected');
    return atDoor ? 'In the hold. Taken at the plane door.' : 'In the hold. Taken at the gate.';
  }
  if (state.bagBin) {
    const { row, lastRow } = state.bagBin;
    const away = rowsAway(state.bagBin, p.seat.row);
    if (away === 0) return 'In the bin above their own row.';
    const rows = away === 1 ? '1 row' : `${away} rows`;
    return `In the bin above ${row === lastRow ? `row ${row}` : `rows ${row}-${lastRow}`}, ${rows} from their seat.`;
  }
  return p.carryOn.looksBig ? 'With them. It looks too big.' : 'With them.';
}

export function createInspector(root: HTMLElement, opts: { onClose: () => void }): Inspector {
  const card = el('section', 'pass');
  card.hidden = true;
  card.setAttribute('aria-labelledby', 'pass-name');

  const name = el('h2', 'pass-name');
  name.id = 'pass-name';
  const close = el('button', 'pass-close', 'Close');
  close.type = 'button';
  close.title = 'Key: Escape';
  close.addEventListener('click', opts.onClose);
  const seat = el('div', 'pass-seat');
  const seatKind = el('div', 'pass-seat-kind');
  const stub = el('div', 'pass-stub');
  const seatBox = el('div');
  seatBox.append(seat, seatKind);
  const gate = el('p', 'pass-gate');
  const nameBox = el('div', 'pass-name-box');
  nameBox.append(name, gate, close);
  stub.append(nameBox, seatBox);

  const thought = el('p', 'pass-thought');

  const face = createFace();
  const moodNumber = el('b', 'pass-mood-number');
  const moodWord = el('span');
  const moodFill = el('div', 'bar-fill');
  const moodBar = el('div', 'bar');
  moodBar.append(moodFill);
  const moodHead = el('div', 'pass-mood');
  moodHead.append(face.node, moodNumber, moodWord, moodBar);
  const noReasons = el('p', 'pass-quiet', 'No complaints so far.');
  const reasonList = el('ul', 'pass-reasons');
  const reasonRows = [0, 1, 2].map(() => {
    const row = el('li');
    const points = el('b');
    const text = el('span');
    row.append(points, text);
    reasonList.append(row);
    return { row, points, text };
  });

  const bag = el('p');
  const traits = el('dl', 'pass-traits');

  const body = el('div', 'pass-body');
  body.append(
    thought,
    el('h3', '', 'Mood'), moodHead, reasonList, noReasons,
    el('h3', '', 'Carry-on'), bag,
    el('h3', '', 'Known for'), traits,
  );
  card.append(stub, body);
  root.append(card);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !card.hidden && !e.defaultPrevented) opts.onClose();
  });

  let current: Sim | null = null;
  let shownId: number | null = null;
  let traitKey: string | null = null;
  let nextThoughtAt = 0;

  return {
    update(sim, id) {
      if (sim !== current) {
        current = sim;
        shownId = null;
      }

      if (card.hidden !== (id === null)) card.hidden = id === null;
      if (id === null) return;
      const p = sim.flight.crowd[id];
      const state = sim.passengers[id];

      if (id !== shownId) {
        shownId = id;
        traitKey = null;
        nextThoughtAt = 0;
        setText(name, p.name);
        setText(seat, `${p.seat.row}${p.seat.letter}`);
        const { world } = sim.flight;
        const cabin = !world.firstClassRows ? '' : p.seat.row <= world.firstClassRows ? 'First class · ' : 'Economy · ';
        setText(seatKind, `${cabin}${seatOf(world, p).kind} seat`);
        body.scrollTop = 0;
      }

      setText(gate, gateLine(sim, p));

      const thinks = performance.now() >= nextThoughtAt ? thoughtOf(sim, p) : thought.textContent;
      if (thinks !== thought.textContent) {
        thought.textContent = thinks;
        nextThoughtAt = performance.now() + THOUGHT_MS;
      }

      face.set(state.mood);
      setText(moodNumber, String(Math.floor(state.mood)));
      setText(moodWord, MOODS[moodLevel(state.mood)].word);
      setAttr(moodHead, 'data-mood', moodLevel(state.mood));
      setWidth(moodFill, state.mood);
      const reasons = moodReasons(state.moodLog);
      noReasons.hidden = reasons.length > 0;
      reasonRows.forEach(({ row, points, text }, i) => {
        const r = reasons[i];
        row.hidden = !r;
        if (!r) return;
        setText(points, r.points > 0 ? `+${r.points}` : `−${-r.points}`);
        setText(text, r.text);
      });

      setText(bag, bagStatus(p, state));

      const known = p.traits.filter((t) => !isHidden(t) || hasShown(t, p, sim));
      if (known.join() !== traitKey) {
        traitKey = known.join();
        traits.replaceChildren(
          ...(known.length
            ? known.flatMap((t) => [el('dt', '', TRAITS[t].label), el('dd', '', TRAITS[t].blurb)])
            : [el('dd', '', 'Nothing yet.')]),
        );
      }
    },
  };
}
