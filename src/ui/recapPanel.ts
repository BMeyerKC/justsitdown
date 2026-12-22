import { airlineMinutes } from '../sim/clock.ts';
import type { Recap, Sim } from '../sim/types.ts';
import { el, svg } from './dom.ts';
import { createFace } from './hud.ts';

export interface RecapPanel {
  show(recap: Recap, sim: Sim): void;
  hide(): void;
}

const STAR = 'M12 1.8 L15 8.6 L22.4 9.3 L16.8 14.2 L18.5 21.5 L12 17.6 L5.5 21.5 L7.2 14.2 L1.6 9.3 L9 8.6 Z';

/** The three things that decide a pass, each with its own verdict. */
export function results(r: Recap): { value: string; label: string; ok: boolean }[] {
  const minutes = Math.round(airlineMinutes(Math.abs(r.spareSeconds)) * 10) / 10;
  const late = r.spareSeconds < 0;
  return [
    // Rounding must not turn a near miss into "0 min late".
    { value: `${late ? Math.max(0.1, minutes) : minutes} min`, label: late ? 'late' : 'to spare', ok: r.onTime },
    { value: String(Math.floor(r.averageMood)), label: `average mood, needs ${r.moodFloor}`, ok: r.averageMood >= r.moodFloor },
    { value: `${r.seatedCount} / ${r.total}`, label: 'seated', ok: r.allSeated },
  ];
}

export function createRecapPanel(
  root: HTMLElement,
  opts: { onEditRules: () => void; onWatchAgain: () => void },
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
  const jams = el('ol', 'recap-jams');
  const noJams = el('p', '', 'Nothing much. Suspicious.');
  const face = createFace();
  const angriestText = el('p');
  const angriest = el('div', 'recap-angriest');
  angriest.append(face.node, angriestText);
  const hint = el('p', 'recap-hint');

  const body = el('div', 'recap-body');
  body.append(
    headline, numbers,
    el('h3', '', 'What held things up'), jams, noJams,
    el('h3', '', 'Angriest passenger'), angriest,
    hint,
  );

  const edit = el('button', 'primary', 'Change the rules');
  edit.type = 'button';
  edit.addEventListener('click', opts.onEditRules);
  const again = el('button', '', 'Watch again');
  again.type = 'button';
  again.addEventListener('click', opts.onWatchAgain);
  const actions = el('div', 'recap-actions');
  actions.append(edit, again);

  dialog.append(top, body, actions);
  root.append(dialog);

  return {
    show(recap) {
      dialog.dataset.passed = String(recap.passed);
      title.textContent = recap.passed ? 'Passed' : 'Not passed';
      stars.replaceChildren(
        ...[1, 2, 3].map((n) =>
          svg('svg', { class: n <= recap.stars ? 'star won' : 'star', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: STAR })),
        ),
        el('span', '', `${recap.stars} of 3 stars`),
      );
      headline.textContent = recap.headline;
      numbers.replaceChildren(
        ...results(recap).map(({ value, label, ok }) => {
          const item = el('li', ok ? '' : 'missed');
          item.append(el('b', '', value), el('span', '', label), el('em', '', ok ? 'Met' : 'Missed'));
          return item;
        }),
      );
      jams.replaceChildren(...recap.jams.map((j) => el('li', '', j.text)));
      jams.hidden = recap.jams.length === 0;
      noJams.hidden = !jams.hidden;
      face.set(recap.angriest.mood);
      angriestText.textContent = `${recap.angriest.text}. Mood ${Math.floor(recap.angriest.mood)}.`;
      hint.textContent = recap.hint;

      // Not modal, so the player can still click passengers on the plane behind it.
      dialog.show();
      body.scrollTop = 0;
      // The title, not a button: someone may be tapping Space to pause as the boarding ends.
      title.focus();
    },
    hide() {
      dialog.close(); // also returns focus to where it was
    },
  };
}
