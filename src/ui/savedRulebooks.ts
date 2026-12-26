// The three rulebooks that a signed-in player can keep for each flight, on the rules screen.
import { bagsText } from '../sim/rules.ts';
import type { Flight, Rulebook } from '../sim/types.ts';
import { el, setText } from './dom.ts';
import type { Save } from './progress.ts';
import { starRow, timing } from './recapPanel.ts';

export interface SavesOptions {
  /** The three saves in order, with null for an empty one. Null when nobody is signed in. */
  read(): (Save | null)[] | null;
  save(number: number, rulebook: Rulebook): void;
  signIn(): void;
}

/** What a save holds, how it went and when it was made. Its stars are shown apart, as icons. */
export function saveText({ cards, bags, result, at }: Save, starSpareSeconds: number): string {
  const time = result && timing({ spareSeconds: result.spareSeconds, starSpareSeconds });
  return [
    `${cards.length} ${cards.length === 1 ? 'card' : 'cards'}`,
    ...(bags.sizer || bags.carryOnLimit !== null || bags.ownRowOnly ? [bagsText(bags)] : []),
    result ? `${time!.value} ${time!.label}, mood ${Math.floor(result.averageMood)}` : 'not boarded yet',
    new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
  ].join(' · ');
}

/** `current` is the rulebook on the screen, and `load` replaces it. Call `update` when the saves or the account changed. */
export function createSavedRulebooks(
  { read, save, signIn, flight, current, load }: SavesOptions & { flight: Flight; current: () => Rulebook; load: (save: Save) => void },
): { node: HTMLElement; update: () => void } {
  const message = el('p', { className: 'rb-note', role: 'status' });
  /** The save that would be replaced by one more press. */
  let asking: number | null = null;
  let wasSignedIn = false;

  const rows = [1, 2, 3].map((number) => {
    const text = el('span', { id: `rb-save-${number}` });
    const loader = el('button', { type: 'button', textContent: 'Load', ariaLabel: `Load save ${number}` });
    const saver = el('button', { type: 'button' });
    for (const button of [loader, saver]) button.setAttribute('aria-describedby', text.id);
    loader.addEventListener('click', () => {
      load(read()![number - 1]!);
      asking = null;
      update();
      message.textContent = `Loaded save ${number}.`;
    });
    saver.addEventListener('click', () => {
      if (read()![number - 1] && asking !== number) {
        asking = number;
        message.textContent = '';
        return update();
      }
      asking = null;
      save(number, current());
      update();
      message.textContent = `Saved as number ${number}.`;
    });
    return { number, text, loader, saver, item: el('li', {}, el('b', {}, String(number)), text, loader, saver) };
  });

  const used = el('span', { className: 'rb-count' });
  const list = el('ol', {}, ...rows.map(({ item }) => item));
  const details = el('details', { className: 'rb-saves' }, el('summary', {}, el('h2', {}, 'Saved rulebooks'), used), list, message);
  const signInButton = el('button', { type: 'button', className: 'rb-saves-sign-in', textContent: 'Sign in to save rulebooks' });
  signInButton.addEventListener('click', signIn);
  list.addEventListener('focusout', (e) => {
    if (asking === null || list.children[asking - 1].contains(e.relatedTarget as Node | null)) return;
    asking = null;
    update();
  });

  function update() {
    const saves = read();
    details.hidden = !saves;
    signInButton.hidden = saves !== null;
    if (!saves) {
      wasSignedIn = false;
      return;
    }
    for (const { number, text, loader, saver } of rows) {
      const saved = saves[number - 1];
      text.replaceChildren(
        ...(saved?.result ? [el('span', 'rb-saves-stars', ...starRow(saved.result.stars))] : []),
        saved ? saveText(saved, flight.starSpareSeconds) : 'Empty',
      );
      loader.hidden = !saved;
      setText(saver, !saved ? 'Save here' : asking === number ? 'Replace it?' : 'Save over');
      saver.ariaLabel = !saved ? `Save here, as number ${number}` : asking === number ? `Replace it? Save ${number} will be lost` : `Save over number ${number}`;
      saver.classList.toggle('primary', asking === number);
    }
    const kept = saves.filter(Boolean).length;
    setText(used, `${kept} of ${saves.length} used`);
    if (!wasSignedIn) details.open = kept > 0; // after that it stays as the player left it
    wasSignedIn = true;
  }
  update();
  return { node: el('div', {}, details, signInButton), update };
}
