// Bar graphs in the recap that show where a boarding falls among everyone else's.
import type { Scores } from '../boardingLog.ts';
import { duration } from '../sim/clock.ts';
import type { Recap } from '../sim/types.ts';
import { el, svg } from './dom.ts';

const FEWEST_FOR_PERCENT = 20;
const MOST_BARS = 10; // one more when the star target moves the first bar

interface Bars {
  /** The lowest value in each bar. The first and last bars also hold everything beyond them. */
  from: number[];
  counts: number[];
  /** The player's bar. */
  you: number;
  /** The first bar that wins the star. */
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
    you: barOf(you),
    star: barOf(star),
    standing: total === 0 ? 'No other visits yet'
      : total < FEWEST_FOR_PERCENT ? `Better than ${beaten} of ${total}`
      : `Better than ${Math.min(99, Math.floor((100 * beaten) / total))}%`,
  };
}

const WIDTH = 120;
const HEIGHT = 50;

function graph(title: string, { from, counts, you, star, standing }: Bars, text: (value: number) => string): HTMLElement {
  const step = WIDTH / from.length;
  const tallest = Math.max(1, ...counts);
  const middle = (you + 0.5) * step;
  const label = svg('text', { x: String(Math.max(11, Math.min(WIDTH - 11, middle))), y: String(HEIGHT + 19) });
  label.textContent = 'you';
  const picture = svg('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT + 22}`, 'aria-hidden': 'true' },
    ...counts.map((count, i) => {
      // A bar with anyone in it, or with the player, is never too low to see.
      const height = count > 0 || i === you ? Math.max(2, (count / tallest) * (HEIGHT - 4)) : 0;
      const hover = svg('title', {});
      hover.textContent = `From ${text(from[i])}: ${count} visit${count === 1 ? '' : 's'}`;
      return svg('g', {},
        svg('rect', { x: String(i * step), y: '0', width: String(step), height: String(HEIGHT), fill: 'transparent' }),
        svg('rect', {
          class: i === you ? 'score-you' : 'score-bar',
          x: String(i * step + 1), y: String(HEIGHT - height), width: String(step - 2), height: String(height),
        }),
        hover);
    }),
    svg('line', { class: 'score-base', x1: '0', x2: String(WIDTH), y1: String(HEIGHT), y2: String(HEIGHT) }),
    svg('line', { class: 'score-star', x1: String(star * step), x2: String(star * step), y1: '0', y2: String(HEIGHT) }),
    svg('path', { class: 'score-you', d: `M${middle} ${HEIGHT + 3} l5 7 h-10 Z` }),
    label,
  );
  return el('figure', 'score',
    el('b', '', title),
    picture,
    el('div', { className: 'score-ends', ariaHidden: 'true' }, ...[from[0], ...from.slice(1).slice(-1)].map((v) => el('span', '', text(v)))),
    el('figcaption', '', standing),
  );
}

export function scoreGraphs(scores: Scores, recap: Recap): HTMLElement[] {
  return [
    el('div', 'recap-scores',
      graph('Time to spare', bars(scores.time, Math.floor(recap.spareSeconds), recap.starSpareSeconds),
        (seconds) => `${seconds < 0 ? '-' : ''}${duration(Math.abs(seconds))}`),
      graph('Average mood', bars(scores.mood, Math.floor(recap.averageMood), recap.starMood), String)),
    el('p', 'recap-scores-note', 'Best result of each visit. The dashed line is the star target.'),
  ];
}
