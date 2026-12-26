// Bar graphs in the recap that show where a boarding falls among everyone else's.
import type { Scores } from '../boardingLog.ts';
import { duration } from '../sim/clock.ts';
import type { Recap } from '../sim/types.ts';
import { el, svg } from './dom.ts';
import { STAR, timing } from './recapPanel.ts';

const FEWEST_FOR_PERCENT = 20;
const MOST_BARS = 14; // one more when the star target moves the first bar

interface Bars {
  /** The lowest value in each bar. The first and last bars also hold everything beyond them. */
  from: number[];
  counts: number[];
  /** Where the player's result falls, from 0 at the left edge to 1 at the right. */
  you: number;
  /** Where the star target falls. It is always the start of a bar. */
  star: number;
  /** How many visits the player beat, in words. */
  standing: string;
}

/** Sorts whole-number results into bars. */
export function bars(counts: Record<string, number>, you: number, star: number): Bars {
  const results = Object.entries(counts).map(([value, visits]) => ({ value: Number(value), visits })).sort((a, b) => a.value - b.value);
  const visitsWhere = (test: (value: number) => boolean) => results.reduce((sum, r) => sum + (test(r.value) ? r.visits : 0), 0);
  const total = visitsWhere(() => true);
  const beaten = visitsWhere((v) => v < you);

  // Leave the oddest results at each end out of the scale, but always fit the player and the target.
  const odd = Math.floor(total * 0.02);
  let low = Math.min(results.find((r) => visitsWhere((v) => v <= r.value) > odd)?.value ?? you, you, star);
  const high = Math.max(results.findLast((r) => visitsWhere((v) => v >= r.value) > odd)?.value ?? you, you, star);
  const width = Math.ceil((high - low + 1) / MOST_BARS);
  low = star - Math.ceil((star - low) / width) * width;

  const from = Array.from({ length: Math.floor((high - low) / width) + 1 }, (_, i) => low + i * width);
  const barOf = (value: number) => Math.max(0, Math.min(from.length - 1, Math.floor((value - low) / width)));
  const inBars = from.map(() => 0);
  for (const { value, visits } of results) inBars[barOf(value)] += visits;
  return {
    from,
    counts: inBars,
    you: (you - low + 0.5) / (from.length * width),
    star: (star - low) / (from.length * width),
    standing: total === 0 ? 'No other visits yet'
      : total < FEWEST_FOR_PERCENT ? `Better than ${beaten} of ${total}`
      : `Better than ${Math.min(99, Math.floor((100 * beaten) / total))}%`,
  };
}

const WIDTH = 200;
const HEIGHT = 96;
const HEADROOM = 14; // for the star above its line

/** The top edge of all the bars as one stepped line, from the ground on the left to the ground on the right. */
export function skyline(counts: number[], width: number, height: number): string {
  const tallest = Math.max(1, ...counts);
  const steps = counts.map((count, i) => {
    // A bar with anyone in it is never too low to see.
    const top = count > 0 ? Math.min(height - 3, height - (count / tallest) * height) : height;
    return `V${+top.toFixed(2)} H${+(((i + 1) * width) / counts.length).toFixed(2)}`;
  });
  return `M0 ${height} ${steps.join(' ')} V${height}`;
}

/** The recaps to show above a graph. */
interface Tries { best: Recap; now: Recap; last: Recap | null }

function graph(title: string, { from, counts, you, star, standing }: Bars, tries: Tries, result: (recap: Recap) => string, tick: (value: number) => string): HTMLElement {
  const step = WIDTH / from.length;
  const shape = skyline(counts, WIDTH, HEIGHT);
  const every = Math.ceil(from.length / 3); // more labels would run into each other
  const at = (x: number) => String(+(x * WIDTH).toFixed(2));
  const picture = svg('svg', { viewBox: `0 ${-HEADROOM} ${WIDTH} ${HEADROOM + HEIGHT + 20}`, 'aria-hidden': 'true' },
    svg('g', { class: 'score-crowd' },
      svg('path', { class: 'score-fill', d: `${shape} Z` }),
      svg('path', { class: 'score-edge', d: shape })),
    svg('line', { class: 'score-base', x1: '0', x2: String(WIDTH), y1: String(HEIGHT), y2: String(HEIGHT) }),
    ...from.flatMap((value, i) => {
      const x = String(+(i * step).toFixed(2));
      const named = i % every === 0 && i * step < WIDTH - 20;
      const mark = svg('line', { class: 'score-base', x1: x, x2: x, y1: String(HEIGHT), y2: String(HEIGHT + (named ? 6 : 3)) });
      if (!named) return [mark];
      const label = svg('text', { x, y: String(HEIGHT + 18), 'text-anchor': i === 0 ? 'start' : 'middle' });
      label.textContent = tick(value);
      return [mark, label];
    }),
    svg('line', { class: 'score-star', x1: at(star), x2: at(star), y1: '0', y2: String(HEIGHT) }),
    svg('path', { class: 'score-star-top', d: STAR, transform: `translate(${Math.max(0, Math.min(WIDTH - 12, star * WIDTH - 6))} ${-HEADROOM}) scale(0.5)` }),
    svg('line', { class: 'score-you', x1: at(you), x2: at(you), y1: '-4', y2: String(HEIGHT) }),
    ...counts.map((count, i) => {
      const hover = svg('title', {});
      hover.textContent = `From ${tick(from[i])}: ${count} visit${count === 1 ? '' : 's'}`;
      return svg('rect', { x: String(i * step), y: '0', width: String(step), height: String(HEIGHT), fill: 'transparent' }, hover);
    }),
  );
  const entry = (name: string, recap: Recap | null) => el('div', name === 'Now' ? 'score-now' : '', el('dt', '', name), el('dd', '', recap ? result(recap) : '–'));
  return el('figure', 'score',
    el('b', 'score-title', title),
    el('dl', '', entry('Best', tries.best), entry('Now', tries.now), entry('Last', tries.last)),
    picture,
    el('figcaption', '', standing),
  );
}

/** The best recap for time and the best for mood. */
export interface Bests { time: Recap; mood: Recap }

export function better(before: Bests | undefined, recap: Recap): Bests {
  return {
    time: before && before.time.spareSeconds > recap.spareSeconds ? before.time : recap,
    mood: before && before.mood.averageMood > recap.averageMood ? before.mood : recap,
  };
}

export function scoreGraphs(scores: Scores, bests: Bests, now: Recap, last: Recap | null): HTMLElement[] {
  const late = (seconds: number) => (seconds < 0 ? '-' : '');
  return [
    el('div', 'recap-scores',
      graph('Time to spare', bars(scores.time, Math.floor(now.spareSeconds), now.starSpareSeconds), { best: bests.time, now, last },
        (recap) => late(recap.spareSeconds) + timing(recap).value,
        (seconds) => late(seconds) + duration(Math.abs(seconds))),
      graph('Average mood', bars(scores.mood, Math.floor(now.averageMood), now.starMood), { best: bests.mood, now, last },
        (recap) => String(Math.floor(recap.averageMood)), String)),
    el('p', 'recap-scores-note', 'The bright line is you. The shape is the best result of each visit. The star marks its target.'),
  ];
}
