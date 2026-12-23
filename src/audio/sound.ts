import './sound.css';
import type { Sim, SimEvent, SimEventType } from '../sim/types.ts';
import { el } from '../ui/dom.ts';
import { clockState } from '../ui/hud.ts';
import { createMusic, playStep } from './music.ts';
import { hiss, pitch, tone } from './synth.ts';

export interface Sound {
  /** Call every frame. */
  update(sim: Sim, playback: { watching: boolean; paused: boolean }): void;
  /** The jingle for the recap. */
  recap(passed: boolean): void;
}

// ---------- Effects ----------

interface Effect {
  /** Shortest time in seconds before it plays again. At 16x a big plane scans about ten people a second. */
  gap: number;
  play(out: AudioNode, at: number): void;
}

const EFFECTS = {
  announcement: {
    gap: 2.5,
    play(out, at) {
      tone(out, at, pitch(76), { length: 0.9, gain: 0.25 });
      tone(out, at + 0.35, pitch(72), { length: 1.1, gain: 0.25 });
      // Someone speaks, but not in words.
      for (let i = 0, start = at + 1.1; i < 9; i++) {
        const length = 0.09 + Math.random() * 0.1;
        const hz = 120 + Math.random() * 50;
        tone(out, start, hz, { type: 'sawtooth', to: hz * 0.9, length, attack: 0.02, gain: 0.5, filter: { type: 'bandpass', hz: 400 + Math.random() * 700 } });
        start += length + (i === 4 ? 0.15 : 0.01);
      }
    },
  },
  scan: { gap: 0.12, play: (out, at) => tone(out, at, 1250, { length: 0.09, gain: 0.16 }) },
  stow: {
    gap: 0.16,
    play(out, at) {
      tone(out, at, 170, { to: 60, length: 0.16, gain: 0.4 });
      hiss(out, at, { length: 0.08, gain: 0.25, filter: { type: 'lowpass', hz: 900 } });
    },
  },
  clunk: {
    gap: 0.4,
    play(out, at) {
      for (const start of [at, at + 0.13]) tone(out, start, 150, { type: 'square', to: 110, length: 0.12, gain: 0.25, filter: { type: 'lowpass', hz: 700 } });
    },
  },
  seat: { gap: 0.2, play: (out, at) => hiss(out, at, { length: 0.22, attack: 0.04, gain: 0.45, filter: { type: 'lowpass', hz: 1300 } }) },
  late: { gap: 1, play: (out, at) => tone(out, at, pitch(63), { type: 'sawtooth', to: pitch(49), length: 1.4, attack: 0.05, gain: 0.35, filter: { type: 'lowpass', hz: 900 } }) },
} satisfies Record<string, Effect>;

type EffectName = keyof typeof EFFECTS;

const HEARD: Partial<Record<SimEventType, EffectName>> = {
  groupCalled: 'announcement',
  scanned: 'scan',
  stowed: 'stow',
  binFull: 'clunk',
  bagRejected: 'clunk',
  seated: 'seat',
  departureMissed: 'late',
};

/** Which effects to play for these events. `played` remembers when each last did. */
export function effectsDue(events: readonly SimEvent[], now: number, played: Map<EffectName, number>): EffectName[] {
  const due: EffectName[] = [];
  for (const { type } of events) {
    const name = HEARD[type];
    if (!name || now - (played.get(name) ?? -Infinity) < EFFECTS[name].gap) continue;
    played.set(name, now);
    due.push(name);
  }
  return due;
}

const JINGLES = {
  passed: { notes: [67, 72, 76, 79], step: 0.13, last: 1.2 },
  failed: { notes: [67, 66, 65, 64], step: 0.3, last: 0.9 },
};

// ---------- Settings ----------

type Channel = 'music' | 'sounds';
const key = (channel: Channel) => `justsitdown.${channel}`;

export function loadOn(channel: Channel): boolean {
  try {
    return localStorage.getItem(key(channel)) !== 'off';
  } catch {
    return true;
  }
}

export function saveOn(channel: Channel, on: boolean): void {
  try {
    localStorage.setItem(key(channel), on ? 'on' : 'off');
  } catch { /* Private windows can refuse. */ }
}

// ---------- Sound ----------

const LEVEL: Record<Channel, number> = { music: 0.6, sounds: 0.6 };

export function createSound(root: HTMLElement): Sound {
  const on: Record<Channel, boolean> = { music: loadOn('music'), sounds: loadOn('sounds') };
  let audio: { context: AudioContext; out: Record<Channel, GainNode> } | null = null;

  // Browsers allow sound only after a click or a key press, and some stop it again later.
  const wake = () => {
    if (!audio) {
      const context = new AudioContext();
      const limiter = new DynamicsCompressorNode(context);
      limiter.connect(context.destination);
      const channel = (name: Channel) => {
        const gain = new GainNode(context, { gain: on[name] ? LEVEL[name] : 0 });
        gain.connect(limiter);
        return gain;
      };
      audio = { context, out: { music: channel('music'), sounds: channel('sounds') } };
    }
    if (audio.context.state !== 'running') void audio.context.resume();
  };
  window.addEventListener('click', wake, true);
  window.addEventListener('keydown', wake, true);

  const music = createMusic((step, at) => {
    if (audio) playStep(audio.out.music, step, at);
  });

  const toggle = (channel: Channel, label: string) => {
    const button = el('button', { type: 'button' });
    const update = () => {
      button.textContent = `${label} ${on[channel] ? 'on' : 'off'}`;
      if (audio) audio.out[channel].gain.value = on[channel] ? LEVEL[channel] : 0;
    };
    button.addEventListener('click', (e) => {
      // After a mouse click, let go of the button so that Space means pause again.
      if (e.detail > 0) button.blur();
      on[channel] = !on[channel];
      saveOn(channel, on[channel]);
      update();
    });
    update();
    return button;
  };
  root.append(el('div', 'sound', toggle('music', 'Music'), toggle('sounds', 'Sounds')));

  let current: Sim | null = null;
  let eventsRead = 0;
  const played = new Map<EffectName, number>();

  return {
    update(sim, { watching, paused }) {
      if (sim !== current) {
        current = sim;
        eventsRead = 0;
      }
      const events = sim.events.slice(eventsRead);
      eventsRead = sim.events.length;
      if (audio?.context.state !== 'running') return;
      const now = audio.context.currentTime;
      for (const name of effectsDue(events, now, played)) EFFECTS[name].play(audio.out.sounds, now);
      if (!paused) music.queue(now, watching && clockState(sim.flight, sim.t) !== 'normal');
    },
    recap(passed) {
      if (!audio || !on.sounds) return;
      const { notes, step, last } = JINGLES[passed ? 'passed' : 'failed'];
      const start = audio.context.currentTime + 0.3;
      notes.forEach((note, i) => {
        const length = i === notes.length - 1 ? last : step * 1.5;
        tone(audio!.out.sounds, start + i * step, pitch(note), { type: 'triangle', length, gain: 0.35 });
      });
      music.restart(start + notes.length * step + last);
    },
  };
}
