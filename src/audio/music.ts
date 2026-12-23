import { hiss, pitch, tone } from './synth.ts';

/** Seconds per step. There are eight steps, all eighth notes, in a bar. */
const STEP = 0.24;
const HURRIED_STEP = 0.2;
/** How far ahead notes are queued, so that a slow frame leaves no gap. */
const AHEAD = 0.2;

export interface Music {
  /** Call every frame. Not calling it stops the music. */
  queue(now: number, hurry: boolean): void;
  /** Starts the tune again from the top, at this time. */
  restart(at: number): void;
}

/** Keeps time. `play` gets each step's number, counted from the top, and when to sound it. */
export function createMusic(play: (step: number, at: number) => void): Music {
  let step = 0;
  let next = 0;
  return {
    queue(now, hurry) {
      next = Math.max(next, now);
      for (; next < now + AHEAD; next += hurry ? HURRIED_STEP : STEP) play(step++, next);
    },
    restart(at) {
      step = 0;
      next = at;
    },
  };
}

// ---------- The tune ----------

type Melody = [step: number, note: number, steps: number][];
interface Bar {
  /** The bass alternates between these two notes. */
  bass: [root: number, fifth: number];
  chord: number[];
  melody: Melody;
}
const bar = (bass: Bar['bass'], chord: number[], ...melody: Melody): Bar => ({ bass, chord, melody });

/** A bossa nova in C for nobody in particular. Numbers are MIDI notes. */
const TUNE: Bar[] = [
  bar([48, 43], [52, 55, 59, 62], [2, 67, 1], [3, 71, 1], [4, 74, 4]),
  bar([45, 40], [55, 58, 61, 64], [0, 73, 4], [4, 70, 3]),
  bar([50, 45], [53, 57, 60, 64], [2, 69, 1], [3, 72, 1], [4, 76, 4]),
  bar([43, 50], [53, 57, 59, 64], [0, 74, 4], [4, 71, 3]),
  bar([40, 47], [50, 55, 59, 64], [1, 74, 1], [2, 74, 1], [3, 71, 1], [4, 67, 4]),
  bar([45, 40], [55, 58, 61, 64], [3, 67, 1], [4, 70, 1], [5, 73, 1], [6, 76, 2]),
  bar([50, 45], [53, 57, 60, 64], [0, 74, 7]),
  bar([43, 50], [53, 57, 59, 64]),
  bar([41, 48], [57, 60, 64, 67], [0, 76, 3], [3, 76, 1], [4, 79, 4]),
  bar([41, 48], [56, 60, 62, 67], [0, 77, 3], [3, 74, 1], [4, 72, 4]),
  bar([40, 47], [50, 55, 59, 64], [0, 74, 3], [3, 71, 5]),
  bar([45, 40], [55, 58, 61, 64], [0, 73, 2], [2, 70, 1], [3, 67, 5]),
  bar([50, 45], [53, 57, 60, 64], [1, 69, 1], [2, 72, 1], [3, 76, 1], [4, 74, 2], [6, 72, 2]),
  bar([43, 50], [53, 57, 59, 62], [0, 71, 3], [3, 74, 5]),
  bar([48, 43], [52, 57, 62, 67], [0, 67, 2], [3, 67, 2], [6, 72, 2]),
  bar([43, 50], [53, 57, 60, 62]),
];

/** Where the guitar and the rim click land, over two bars. */
const CLAVE = [0, 3, 6, 10, 13];

export function playStep(out: AudioNode, step: number, at: number): void {
  const beat = step % 8;
  const { bass, chord, melody } = TUNE[Math.floor(step / 8) % TUNE.length];

  hiss(out, at, { length: 0.05, gain: beat % 2 ? 0.03 : 0.06, filter: { type: 'highpass', hz: 7000 } });
  if (CLAVE.includes(step % 16)) {
    tone(out, at, 1700, { length: 0.03, gain: 0.05 });
    for (const note of chord) tone(out, at, pitch(note), { type: 'triangle', length: 0.45, gain: 0.07 });
  }
  if (beat === 0 || beat === 4) tone(out, at, pitch(bass[beat / 4]), { type: 'triangle', length: 0.7, gain: 0.3 });
  if (beat === 3 || beat === 7) tone(out, at, pitch(bass[beat === 3 ? 1 : 0]), { type: 'triangle', length: 0.25, gain: 0.2 });

  // Every other time round, the vibraphone has nothing to add.
  if (Math.floor(step / 8 / TUNE.length) % 2) return;
  for (const [start, note, steps] of melody) {
    if (start !== beat) continue;
    tone(out, at, pitch(note), { length: steps * STEP + 0.5, gain: 0.2 });
    tone(out, at, 4 * pitch(note), { length: 0.25, gain: 0.03 });
  }
}
