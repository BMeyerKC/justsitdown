import './watch.css';
import { airlineMinutes, countdown } from '../sim/clock.ts';
import { moodLevel, type MoodLevel } from '../sim/tuning.ts';
import type { Flight, Jam, JamCause, Phase, Sim, SimEvent } from '../sim/types.ts';
import { BLOCKER, nameOf } from '../sim/voice.ts';
import { el, setAttr, setText, setWidth, svg } from './dom.ts';

export interface Hud {
  show(): void;
  hide(): void;
  update(sim: Sim, playback: { paused: boolean; speed: number }): void;
}

const SPEEDS = [1, 2, 4, 8, 16] as const;
/** Long enough to read an announcement at 4x. */
const ANNOUNCEMENT_MS = 2500;
/** Combined seconds a jam must cost others before the ticker names its cause. */
const NOTABLE_JAM = 60;

// ---------- Shared by the three watching panels ----------

export const MOODS: Record<MoodLevel, { word: string; mouth: string }> = {
  content: { word: 'Content', mouth: 'M7 14 Q12 19 17 14' },
  coping: { word: 'Coping', mouth: 'M7.5 15.5 H16.5' },
  annoyed: { word: 'Annoyed', mouth: 'M7 17 Q12 12.5 17 17' },
  furious: { word: 'Furious', mouth: 'M7 18 Q12 12.5 17 18 M5.5 5.5 L10 8 M18.5 5.5 L14 8' },
};

/** Decorative: always put the mood in words or numbers beside it. */
export function createFace(): { node: SVGElement; set(mood: number): void } {
  const mouth = svg('path', { class: 'face-mouth' });
  const node = svg(
    'svg',
    { class: 'face', viewBox: '0 0 24 24', 'aria-hidden': 'true' },
    svg('circle', { class: 'face-head', cx: '12', cy: '12', r: '10.5' }),
    svg('circle', { cx: '8.5', cy: '10', r: '1.4' }),
    svg('circle', { cx: '15.5', cy: '10', r: '1.4' }),
    mouth,
  );
  return {
    node,
    set(mood) {
      const level = moodLevel(mood);
      setAttr(node, 'data-mood', level);
      setAttr(mouth, 'd', MOODS[level].mouth);
    },
  };
}

// ---------- What the HUD says ----------

/** The last fifth of the boarding is the time to hurry. */
export function clockState(flight: Flight, t: number): 'normal' | 'final' | 'late' {
  const left = flight.departsAt - t;
  return left < 0 ? 'late' : left <= (flight.departsAt - flight.boardingOpensAt) / 5 ? 'final' : 'normal';
}

const CLOCK_CAPTION = { normal: 'until departure', final: 'leaving soon', late: 'late' };

/** The ticker's wording for an event, or null for routine ones. */
export function tickerLine(sim: Sim, event: SimEvent): string | null {
  if (event.type === 'departureMissed') return 'Departure time has left. The plane has not.';
  if (event.type === 'allSeated') return 'Everyone is seated. It can be done.';
  if (event.passengerId === null) return null;
  const p = sim.flight.crowd[event.passengerId];
  const name = nameOf(p);
  switch (event.type) {
    case 'arrived':
      return p.traits.includes('sprinter') ? `${name} has arrived, at a run.` : null;
    case 'wrongGroup':
      return `${name} lined up with the wrong group.`;
    case 'bagChecked':
      return `${name}'s bag is going in the hold.`;
    case 'cutIn':
      return `${name} walked past ${event.detail === '1' ? '1 person' : `${event.detail} people`} in the line.`;
    case 'binFull':
      return `${name} found a full bin. Still looking.`;
    case 'bagRejected':
      return `${name}'s bag does not fit. Back it comes.`;
    case 'folding':
      return `${name} is folding a coat. Carefully.`;
    case 'restroom':
      return `${name} needs the restroom. Now, it turns out.`;
    default:
      return null;
  }
}

/** What someone is doing while they cause each jam. The other causes already got a ticker line when they started. */
const DOING: Partial<Record<JamCause, Phase>> = {
  stowing: 'stowing',
  forcingBag: 'stowing',
  findingBin: 'findingBin',
  seatShuffle: 'shuffling',
  sittingDown: 'sitting',
};

/** What this jam's culprit is doing to hold others up, or null when they have moved on or it is no news. */
export function jamLine(sim: Sim, { passengerId, cause }: Pick<Jam, 'passengerId' | 'cause'>): string | null {
  const { phase } = sim.passengers[passengerId];
  if (phase !== DOING[cause]) return null;
  const waiting = sim.passengers.filter((p) => p.blockedBy === passengerId).length;
  if (waiting === 0) return null; // the jam is over, whatever they are doing now
  return `${nameOf(sim.flight.crowd[passengerId])} ${BLOCKER[phase]}.${waiting > 1 ? ` ${waiting} people are waiting.` : ''}`;
}

// ---------- The HUD ----------

export function createHud(
  root: HTMLElement,
  opts: { onPauseToggle: () => void; onSpeed: (speed: number) => void; onRestart: () => void; onEditRules: () => void },
): Hud {
  const bar = el('header', 'hud');

  const clock = el('div', 'hud-clock');
  clock.setAttribute('role', 'timer');
  const flaps = el('div', 'hud-flaps');
  flaps.setAttribute('aria-hidden', 'true');
  const digits = Array.from('T-00:00', (c) => el('span', '', c));
  flaps.append(...digits);
  const clockCaption = el('div', 'hud-caption');
  clockCaption.setAttribute('aria-hidden', 'true');
  clock.append(flaps, clockCaption);

  const sign = el('div', 'hud-sign');
  const signCaption = el('div', 'hud-caption');
  const signGroup = el('div', 'hud-group');
  sign.append(signCaption, signGroup);

  const seated = el('div', 'hud-seated');
  const seatedCount = el('b', 'hud-number');
  const seatedLine = el('div', 'hud-line');
  seatedLine.append(seatedCount, ' seated');
  const seatedFill = el('div', 'bar-fill');
  const seatedBar = el('div', 'bar');
  seatedBar.append(seatedFill);
  seated.append(seatedLine, seatedBar);

  const mood = el('div', 'hud-mood');
  const face = createFace();
  const moodNumber = el('b', 'hud-number');
  const moodNote = el('span', 'hud-note');
  const moodLine = el('div', 'hud-line');
  moodLine.append('Mood ', moodNumber, ' ', moodNote);
  const moodFill = el('div', 'bar-fill');
  const floorMark = el('div', 'bar-floor');
  const moodBar = el('div', 'bar');
  moodBar.append(moodFill, floorMark);
  const moodText = el('div', 'hud-mood-text');
  moodText.append(moodLine, moodBar);
  mood.append(face.node, moodText);

  function button(label: string, key: string, onClick: () => void): HTMLButtonElement {
    const b = el('button', '', label);
    b.type = 'button';
    b.title = `Key: ${key}`;
    b.setAttribute('aria-keyshortcuts', key);
    b.addEventListener('click', (e) => {
      // After a mouse click, let go of the button so that Space means pause again.
      if (e.detail > 0) b.blur();
      onClick();
    });
    return b;
  }

  const controls = el('div', 'hud-controls');
  const pause = button('Pause', 'Space', opts.onPauseToggle);
  pause.classList.add('hud-pause');
  const speeds = el('div', 'hud-speeds');
  speeds.setAttribute('role', 'group');
  speeds.setAttribute('aria-label', 'Speed');
  const speedButtons = SPEEDS.map((s, i) => button(`${s}x`, String(i + 1), () => opts.onSpeed(s)));
  speeds.append(...speedButtons);
  const editRules = el('button', '', 'Edit rules');
  editRules.type = 'button';
  editRules.addEventListener('click', opts.onEditRules);
  controls.append(pause, speeds, button('Restart', 'R', opts.onRestart), editRules);

  bar.append(clock, sign, seated, mood, controls);

  const flightName = el('div', 'hud-flight');

  const announcement = el('div', 'hud-announcement');
  announcement.setAttribute('aria-hidden', 'true'); // mumbling; the status says it plainly
  const status = el('div', 'hud-status');
  status.setAttribute('role', 'status');

  const ticker = el('ul', 'hud-ticker');
  ticker.setAttribute('aria-label', 'Latest events');
  const tickerRows = [el('li'), el('li'), el('li')];
  ticker.append(...tickerRows);

  const parts = [bar, flightName, announcement, status, ticker];
  for (const part of parts) part.hidden = true;
  root.append(...parts);

  document.addEventListener('keydown', (e) => {
    if (bar.hidden || e.repeat || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('input, textarea, select, [contenteditable]')) return;
    if (e.key === ' ') {
      if (target?.closest('button, a, summary')) return;
      e.preventDefault();
      opts.onPauseToggle();
    } else if (/^[1-5]$/.test(e.key) && !pause.disabled) {
      opts.onSpeed(SPEEDS[Number(e.key) - 1]);
    } else if (e.key.toLowerCase() === 'r') {
      opts.onRestart();
    }
  });

  let current: Sim | null = null;
  let eventsRead = 0;
  let lines: string[] = [];
  let jamsTold = new Set<number>();
  let heard: Sim['announcement'] = null;
  let heardAt = 0;

  const addLine = (line: string) => (lines = [...lines, line].slice(-tickerRows.length));

  return {
    show() {
      for (const part of parts) part.hidden = false;
      pause.disabled = false; // it was off if the last boarding ended, and cannot take focus until then
      // The button that started the boarding is gone, and focus with it.
      if (!bar.contains(document.activeElement)) pause.focus();
    },
    hide() {
      for (const part of parts) part.hidden = true;
    },
    update(sim, { paused, speed }) {
      if (bar.hidden) return;
      const { flight, plan } = sim;
      if (sim !== current) {
        current = sim;
        setText(flightName, flight.name);
        eventsRead = 0;
        lines = ['Click anyone to see what they are thinking.'];
        jamsTold = new Set();
        floorMark.style.left = `${flight.moodFloor}%`;
      }

      const state = clockState(flight, sim.t);
      const time = countdown(flight, sim.t);
      digits.forEach((d, i) => setText(d, time[i]));
      setAttr(clock, 'data-state', state);
      setText(clockCaption, CLOCK_CAPTION[state]);
      const minutes = Math.floor(Math.abs(airlineMinutes(flight.departsAt - sim.t)));
      const duration = `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
      setAttr(clock, 'aria-label', state === 'late' ? `${duration} late` : `${duration} until departure`);

      const group = plan.groups[sim.calledGroup];
      const over = sim.finishedAt !== null;
      setText(signCaption, group && !over ? `Now boarding, ${sim.calledGroup + 1} of ${plan.groups.length}` : 'Boarding');
      setText(signGroup, over ? 'Complete' : group ? group.label : 'Not open yet');
      // "General boarding" and "Final call" are announcements already.
      setText(status, !group ? '' : group.label.startsWith('Group') ? `Now boarding ${group.label}` : group.label);

      const total = flight.crowd.length;
      setText(seatedCount, `${sim.seatedCount} / ${total}`);
      setWidth(seatedFill, (100 * sim.seatedCount) / total);

      const average = sim.passengers.reduce((sum, p) => sum + p.mood, 0) / total;
      face.set(average);
      setText(moodNumber, String(Math.floor(average)));
      const low = average < flight.moodFloor;
      setText(moodNote, low ? `too low, needs ${flight.moodFloor}` : `needs ${flight.moodFloor}`);
      setAttr(mood, 'data-low', String(low));
      setWidth(moodFill, average);

      for (const b of [pause, ...speedButtons]) b.disabled = over;
      setText(pause, paused ? 'Resume' : 'Pause');
      speedButtons.forEach((b, i) => setAttr(b, 'aria-pressed', String(SPEEDS[i] === speed)));

      const said = sim.announcement;
      if (said !== heard) {
        heard = said;
        heardAt = performance.now();
      }
      const quiet = !said || (sim.t > said.until && performance.now() - heardAt >= ANNOUNCEMENT_MS);
      setText(announcement, quiet ? '' : said.text);

      for (; eventsRead < sim.events.length; eventsRead++) {
        const line = tickerLine(sim, sim.events[eventsRead]);
        if (line) addLine(line);
      }
      for (const jam of sim.jams) {
        if (jam.personSeconds < NOTABLE_JAM || jamsTold.has(jam.passengerId)) continue;
        const line = jamLine(sim, jam);
        if (!line) continue;
        jamsTold.add(jam.passengerId);
        addLine(line);
      }
      tickerRows.forEach((row, i) => setText(row, lines[i] ?? ''));
    },
  };
}
