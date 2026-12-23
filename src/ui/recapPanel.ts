import { duration } from '../sim/clock.ts';
import type { Recap } from '../sim/types.ts';
import { el, svg } from './dom.ts';
import { createFace } from './hud.ts';

export interface RecapPanel {
  /** `previous` is the result to compare with, from a different rulebook. `hasNext` says whether another flight follows this one. `graphs` compare it with everyone else's. */
  show(recap: Recap, previous: Recap | null, hasNext: boolean, graphs: HTMLElement[]): void;
  hide(): void;
}

const STAR = 'M12 1.8 L15 8.6 L22.4 9.3 L16.8 14.2 L18.5 21.5 L12 17.6 L5.5 21.5 L7.2 14.2 L1.6 9.3 L9 8.6 Z';

/** Three stars, the first `won` of them filled in. */
export const starRow = (won: number): (Node | string)[] => [
  ...[1, 2, 3].map((n) =>
    svg('svg', { class: n <= won ? 'star won' : 'star', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: STAR })),
  ),
  el('span', '', `${won} of 3 stars`),
];

function timing({ spareSeconds, starSpareSeconds }: Recap): { value: string; label: string } {
  // Rounding must not turn a near miss into "0:00 late", or into a star that was not won.
  if (spareSeconds < 0) return { value: duration(-spareSeconds, (s) => Math.max(1, Math.round(s))), label: 'late' };
  const nearMiss = spareSeconds < starSpareSeconds && duration(spareSeconds) === duration(starSpareSeconds);
  return { value: duration(spareSeconds, nearMiss ? Math.floor : Math.round), label: 'to spare' };
}

/** Time, mood and seats, each with its own verdict and the stars it can win. */
export function results(
  r: Recap,
  previous: Recap | null = null,
): { value: string; label: string; ok: boolean; stars: string[]; before?: string }[] {
  const verdict = (won: boolean) => (won ? 'won' : 'not yet');
  const happy = r.averageMood >= r.starMood;
  const before = previous && timing(previous);
  return [
    {
      ...timing(r),
      ok: r.onTime,
      stars: [`On-time star: ${verdict(r.onTime)}`, `Star at ${duration(r.starSpareSeconds)}: ${verdict(r.spareSeconds >= r.starSpareSeconds)}`],
      before: before ? `Last time ${before.value} ${before.label}` : undefined,
    },
    {
      value: String(Math.floor(r.averageMood)),
      label: 'average mood',
      ok: happy && r.allSeated,
      stars: [`Star at ${r.starMood}: ${happy && !r.allSeated ? 'needs everyone seated' : verdict(happy)}`],
      before: previous ? `Last time ${Math.floor(previous.averageMood)}` : undefined,
    },
    { value: `${r.seatedCount} / ${r.total}`, label: 'seated', ok: r.allSeated, stars: [] },
  ];
}

export function createRecapPanel(
  root: HTMLElement,
  opts: { onEditRules: () => void; onWatchAgain: () => void; onNext: () => void; onPick: (passengerId: number) => void },
): RecapPanel {
  const dialog = el('dialog', 'recap');
  dialog.setAttribute('aria-labelledby', 'recap-title');
  dialog.setAttribute('aria-describedby', 'recap-headline');

  const title = el('h2', 'recap-title');
  title.id = 'recap-title';
  title.tabIndex = -1;
  const stars = el('div', 'recap-stars');
  const top = el('div', 'recap-top');
  top.append(title, stars);

  const headline = el('p', 'recap-headline');
  headline.id = 'recap-headline';
  const numbers = el('ul', 'recap-numbers');
  const scores = el('div', 'recap-scores');
  const scoresNote = el('p', 'recap-scores-note', 'Best result of each visit. The dashed line is the star target.');
  const jams = el('ol', 'recap-jams');
  const noJams = el('p', '', 'Nothing much. Suspicious.');
  const face = createFace();
  const angriestText = el('p');
  const angriest = el('div', 'recap-angriest');
  angriest.append(face.node, angriestText);
  const hint = el('p', 'recap-hint');

  const body = el('div', 'recap-body');
  body.append(
    headline, numbers, scores, scoresNote, hint,
    el('h3', '', 'What held things up'), jams, noJams,
    el('h3', '', 'Angriest passenger'), angriest,
  );

  const next = el('button', 'primary');
  next.type = 'button';
  next.addEventListener('click', opts.onNext);
  const edit = el('button', 'primary', 'Change the rules');
  edit.type = 'button';
  edit.addEventListener('click', opts.onEditRules);
  const again = el('button', '', 'Watch again');
  again.type = 'button';
  again.addEventListener('click', opts.onWatchAgain);
  const actions = el('div', 'recap-actions');
  actions.append(next, edit, again);

  dialog.append(top, body, actions);
  root.append(dialog);

  /** Text that starts with a passenger's name, with the name as a button that selects them. */
  function named({ passengerId, name, text }: { passengerId: number; name: string; text: string }): (Node | string)[] {
    const button = el('button', { type: 'button', className: 'recap-name' }, name);
    button.addEventListener('click', () => opts.onPick(passengerId));
    return [button, text.slice(name.length)];
  }

  const stage = document.getElementById('stage');

  return {
    show(recap, previous, hasNext, graphs) {
      dialog.dataset.passed = String(recap.passed);
      title.textContent = recap.passed ? 'Passed' : 'Not passed';
      stars.replaceChildren(...starRow(recap.stars));
      next.hidden = !recap.passed;
      next.textContent = hasNext ? 'Next flight' : 'All flights';
      edit.className = recap.passed ? '' : 'primary';
      headline.textContent = recap.headline;
      numbers.replaceChildren(
        ...results(recap, previous).map(({ value, label, ok, stars, before }) => {
          const item = el('li', ok ? '' : 'missed');
          item.append(el('b', '', value), el('span', '', label), el('em', '', ok ? 'Met' : 'Missed'));
          item.append(...stars.map((star) => el('span', '', star)));
          if (before) item.append(el('span', '', before));
          return item;
        }),
      );
      scores.replaceChildren(...graphs);
      scores.hidden = scoresNote.hidden = graphs.length === 0;
      jams.replaceChildren(...recap.jams.map((j) => el('li', '', ...named(j))));
      jams.hidden = recap.jams.length === 0;
      noJams.hidden = !jams.hidden;
      face.set(recap.angriest.mood);
      angriestText.replaceChildren(...named(recap.angriest), `. Mood ${Math.floor(recap.angriest.mood)}.`);
      hint.textContent = recap.hint;

      // Not modal, so the player can still click passengers on the plane behind it.
      dialog.show();
      // The renderer fits the plane into what is left beside the panel.
      stage?.style.setProperty('--stage-inset-left', `${dialog.offsetLeft + dialog.offsetWidth + 8}px`);
      body.scrollTop = 0;
      // The title, not a button: someone may be tapping Space to pause as the boarding ends.
      title.focus();
    },
    hide() {
      dialog.close(); // also returns focus to where it was
      stage?.style.removeProperty('--stage-inset-left');
    },
  };
}
