import './departures.css';
import logo from '../logo/logo.svg';
import { boardingMinutes } from '../sim/clock.ts';
import type { Flight } from '../sim/types.ts';
import { el } from './dom.ts';
import { isOpen, type Stars } from './progress.ts';
import { starRow } from './recapPanel.ts';

export interface Departures {
  show(stars: Stars): void;
  /** Shows other stars without moving the player's focus or place. */
  update(stars: Stars): void;
  hide(): void;
}

/** The departures board: every puzzle, the stars won on it, and which ones are open. `account` goes above the list. */
export function createDepartures(root: HTMLElement, flights: readonly Flight[], onPick: (flight: Flight) => void, account: HTMLElement | null = null): Departures {
  const ids = flights.map((f) => f.id);
  const title = el('h1', { tabIndex: -1 }, el('img', { src: logo, alt: 'Just Sit Down', width: 522, height: 318 }));
  const intro = el('p');
  const list = el('ol');
  const note = el('p', 'departures-note', 'Boardings are saved to improve the game: your rules, how it went, your country and your time zone. We don\'t save your name or IP address with them.'
    + (account ? ' An account is optional. It saves your email address, stars and rulebooks, apart from the boardings.' : ''));
  const board = el('section', { className: 'departures', ariaLabel: 'Departures', hidden: true }, el('div', {}, title, intro, ...(account ? [account] : []), list, note));
  root.append(board);

  function update(stars: Stars) {
    const won = ids.reduce((sum, id) => sum + (stars[id] ?? 0), 0);
    intro.textContent = ids.every((id) => stars[id])
      ? won === ids.length * 3 ? 'Everyone, everywhere, has sat down.' : 'Every flight has left. Some of the stars have not.'
      : 'Write the boarding rules. Then watch people follow them, more or less.';
    list.replaceChildren(...flights.map((flight, i) => {
      const open = isOpen(ids, i, stars);
      const best = stars[flight.id] ?? 0;
      const button = el(
        'button',
        { type: 'button', disabled: !open },
        el('b', {}, flight.name),
        el('span', {}, `${flight.planeName}, ${flight.crowd.length} seats · ${boardingMinutes(flight)} min to board`),
        el('span', 'departures-status', !open ? 'Delayed. Pass the flight above first.' : best ? 'Departed' : 'Now boarding'),
        el('span', 'departures-stars', ...starRow(best)),
      );
      button.addEventListener('click', () => onPick(flight));
      return el('li', {}, button);
    }));
  }

  return {
    update,
    show(stars) {
      update(stars);
      board.hidden = false;
      title.focus({ preventScroll: true });
      list.children[ids.findIndex((id) => !stars[id])]?.scrollIntoView({ block: 'center' });
    },
    hide() {
      board.hidden = true;
    },
  };
}
