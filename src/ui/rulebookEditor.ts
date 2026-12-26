import './rulebookEditor.css';
import { boardingMinutes, duration } from '../sim/clock.ts';
import { bagRoomText, bagsText, cardMatches, cardReach, compileRulebook, describeCard, rulebookWarnings } from '../sim/rules.ts';
import { TRAITS } from '../sim/traits.ts';
import type { BagRules, CardAction, Flight, Recap, RuleCard, Rulebook, Selector } from '../sim/types.ts';
import { el } from './dom.ts';
import { results } from './recapPanel.ts';
import { createSavedRulebooks, type SavesOptions } from './savedRulebooks.ts';

export interface RulebookEditor {
  /** `last` is the previous boarding's recap, repeated at the top of the panel. */
  show(last?: Recap | null): void;
  hide(): void;
  /** Call when the player's saves or account changed. */
  updateSaves(): void;
  /** Takes the panel off the page for good. */
  remove(): void;
}

type NewCard = Omit<RuleCard, 'id'>;
type RowsSelector = Extract<Selector, { kind: 'rows' }>;

/** Whole number within bounds, or the fallback when the box holds no number. */
export function clampInt(value: number, min: number, max: number, fallback: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
}

/** Each new card starts on the next stretch of rows and the next group, so it does something at once. */
export function nextCard(cards: readonly RuleCard[], flight: Flight): NewCard {
  const rows = flight.world.rowS.length;
  const size = Math.ceil(rows / flight.maxCards);
  const from = Math.min(rows, cards.length * size + 1);
  return {
    who: [{ kind: 'rows', from, to: Math.min(rows, from + size - 1) }],
    action: { kind: 'group', group: cards.length + 1 },
  };
}

export function exampleCards(flight: Flight): { name: string; cards: NewCard[] }[] {
  const rows = flight.world.rowS.length;
  const third = Math.ceil(rows / 3);
  const group = (n: number): CardAction => ({ kind: 'group', group: n });
  const reachesSomeone = (card: NewCard) => flight.crowd.some((p) => cardMatches({ ...card, id: '' }, p, flight));
  const windowsFirst: NewCard[] = [{ who: [{ kind: 'seatKind', seatKind: 'window' }], action: group(1) }];
  if (hasMiddleSeats(flight)) windowsFirst.push({ who: [{ kind: 'seatKind', seatKind: 'middle' }], action: group(2) });
  const examples: { name: string; cards: NewCard[] }[] = [
    {
      name: 'Back to front',
      cards: [
        { who: [{ kind: 'rows', from: rows - third + 1, to: rows }], action: group(1) },
        { who: [{ kind: 'rows', from: third + 1, to: rows - third }], action: group(2) },
        { who: [{ kind: 'rows', from: 1, to: third }], action: group(3) },
      ],
    },
    { name: 'Windows first', cards: windowsFirst },
    {
      name: 'Families and extra time first',
      cards: [
        { who: [{ kind: 'trait', trait: 'withKids' }], action: group(1) },
        { who: [{ kind: 'trait', trait: 'needsTime' }], action: group(2) },
      ],
    },
  ];
  if (flight.world.firstClassRows) {
    examples.push({
      name: 'Premium boarding',
      cards: [
        { who: [{ kind: 'cabin', cabin: 'first' }], action: group(1) },
        { who: [{ kind: 'cabin', cabin: 'economy' }, { kind: 'early' }], action: group(2) },
      ],
    });
  }
  return examples.filter(({ cards }) => cards.every(reachesSomeone));
}

export function confusionText(confusion: number, total: number): string {
  if (confusion <= 0) return 'Easy to follow. Nobody should get lost.';
  const level = confusion < 0.05 ? 'A bit to remember' : confusion < 0.1 ? 'Confusing' : 'Very confusing';
  const lost = Math.max(1, Math.round(confusion * total));
  return `${level}. About ${people(lost)} may line up with the wrong group.`;
}

export function lastTimeText(last: Recap): string {
  const [time, mood] = results(last);
  return `Last time: ${time.value} ${time.label}, mood ${mood.value}, ${last.stars} ${last.stars === 1 ? 'star' : 'stars'}.`;
}

const hasMiddleSeats = (flight: Flight) => flight.world.seats.some((s) => s.kind === 'middle');
const people = (n: number) => `${n} ${n === 1 ? 'passenger' : 'passengers'}`;

function selectorMenu(flight: Flight): { heading: string; items: [label: string, selector: Selector][] }[] {
  return [
    {
      heading: 'Seat',
      items: [
        ...(flight.world.firstClassRows ? [
          ['First class', { kind: 'cabin', cabin: 'first' }],
          ['Economy', { kind: 'cabin', cabin: 'economy' }],
        ] as [string, Selector][] : []),
        ['Rows', { kind: 'rows', from: 1, to: Math.min(4, flight.world.rowS.length) }],
        ['Window seats', { kind: 'seatKind', seatKind: 'window' }],
        ...(hasMiddleSeats(flight)
          ? ([['Middle seats', { kind: 'seatKind', seatKind: 'middle' }]] as [string, Selector][])
          : []),
        ['Aisle seats', { kind: 'seatKind', seatKind: 'aisle' }],
        ['Odd rows', { kind: 'rowParity', parity: 'odd' }],
        ['Even rows', { kind: 'rowParity', parity: 'even' }],
        ['Left side', { kind: 'side', side: 'left' }],
        ['Right side', { kind: 'side', side: 'right' }],
      ],
    },
    {
      heading: 'Person',
      items: [
        [TRAITS.withKids.label, { kind: 'trait', trait: 'withKids' }],
        [TRAITS.needsTime.label, { kind: 'trait', trait: 'needsTime' }],
        [TRAITS.frequentFlyer.label, { kind: 'trait', trait: 'frequentFlyer' }],
        ['Reached the gate early', { kind: 'early' }],
      ],
    },
    {
      heading: 'Carry-on',
      items: [
        ['No carry-on', { kind: 'bag', bag: 'none' }],
        ['Any carry-on', { kind: 'bag', bag: 'any' }],
        ['Carry-on looks too big', { kind: 'bag', bag: 'big' }],
      ],
    },
  ];
}

/** Two selectors with the same key are the same menu item; row ranges differ only in their numbers. */
const selectorKey = (s: Selector) => (s.kind === 'rows' ? 'rows' : Object.values(s).join(':'));

/** A saved rulebook, or null when it no longer fits its flight or the game did not write it. */
export function fitRulebook(saved: any, flight: Flight): Rulebook | null {
  const { cards, bags } = saved ?? {};
  if (!Array.isArray(cards) || cards.length > flight.maxCards || !bags) return null;
  const known: Selector[] = [{ kind: 'everyone' }, ...selectorMenu(flight).flatMap(({ items }) => items.map(([, selector]) => selector))];
  const isRow = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= flight.world.rowS.length;
  /** The game's own copy, because the server can return the parts of a selector in another order. */
  const fit = (s: any): Selector | undefined => {
    if (s?.kind === 'rows') return isRow(s.from) && isRow(s.to) && s.from <= s.to ? { kind: 'rows', from: s.from, to: s.to } : undefined;
    return known.find((k) => Object.entries(k).every(([part, value]) => s?.[part] === value));
  };
  const stack: RuleCard[] = [];
  for (const card of cards) {
    const who = Array.isArray(card?.who) ? card.who.map(fit) : [];
    if (who.length < 1 || who.length > 2 || who.includes(undefined)) return null;
    stack.push({ id: `saved-${stack.length}`, who, action: { kind: 'last' } });
  }
  numberStack(stack);

  const { sizer, carryOnLimit, ownRowOnly } = bags;
  if (typeof sizer !== 'boolean' || typeof ownRowOnly !== 'boolean') return null;
  if (carryOnLimit !== null && !(Number.isInteger(carryOnLimit) && carryOnLimit >= 0)) return null;
  const used = { sizer, carryOnLimit: carryOnLimit !== null, ownRowOnly };
  if (Object.entries(used).some(([rule, on]) => on && !flight.bagRules.includes(rule as keyof BagRules))) return null;
  return { cards: stack, bags: { sizer, carryOnLimit, ownRowOnly } };
}

/** The same text for the same rules, whatever the ids of the cards. */
export const rulesKey = ({ cards, bags: { sizer, carryOnLimit, ownRowOnly } }: Rulebook): string =>
  JSON.stringify([cards.map(({ who }) => who), sizer, carryOnLimit, ownRowOnly]);

/** Keep the preview and the submitted rulebook in the same top-to-bottom order. */
export function numberStack(cards: RuleCard[]) {
  cards.forEach((card, index) => {
    card.action = { kind: 'group', group: index + 1 };
  });
}

export function createRulebookEditor(
  root: HTMLElement,
  opts: {
    flight: Flight;
    initial: Rulebook;
    onStart: (rulebook: Rulebook) => void;
    /** Back to the departures board. */
    onLeave: () => void;
    /** Passenger ids a hovered or focused card reaches, or null. */
    onPreview: (ids: number[] | null) => void;
    /** Left out where there are no accounts. */
    saves?: SavesOptions;
  },
): RulebookEditor {
  const { flight } = opts;
  const total = flight.crowd.length;
  const rowCount = flight.world.rowS.length;
  const menu = selectorMenu(flight);
  const book = structuredClone(opts.initial);

  let nextId = 0;
  const withId = (card: NewCard): RuleCard => ({ ...card, id: `ui-${++nextId}` });
  /** What an example or a save replaced, latest last. An example leaves the bag rules alone. */
  const replaced: { cards: RuleCard[]; bags?: BagRules }[] = [];
  let hovered: string | null = null;
  let focused: string | null = null;
  let previewing = false;
  let dragging: HTMLLIElement | null = null;

  // ---------- Cards ----------

  const list = el('ol', { className: 'rb-cards' });

  function selectorSelect(card: RuleCard, slot: 0 | 1): HTMLElement {
    const current = card.who[slot];
    const select = el('select');
    select.dataset.key = `${card.id}:who${slot}`;
    select.append(new Option(slot === 0 ? 'Everyone' : 'no other condition', ''));
    for (const { heading, items } of menu) {
      select.append(
        el('optgroup', { label: heading }, ...items.map(([label, s]) => new Option(label, selectorKey(s)))),
      );
    }
    select.value = current && current.kind !== 'everyone' ? selectorKey(current) : '';
    select.addEventListener('change', () => {
      const picked = menu.flatMap((m) => m.items).find(([, s]) => selectorKey(s) === select.value)?.[1];
      if (picked) card.who[slot] = structuredClone(picked);
      else if (slot === 0) card.who = [{ kind: 'everyone' }];
      else card.who.length = 1;
      update();
    });
    const field = el('div', { className: 'rb-field' }, el('label', {}, el('span', {}, slot === 0 ? 'Who' : 'and'), select));
    if (current?.kind === 'rows') field.append(...rowInputs(card, current, slot));
    return field;
  }

  function rowInputs(card: RuleCard, rows: RowsSelector, slot: 0 | 1): (Node | string)[] {
    const input = (end: 'from' | 'to') => {
      const box = el('input', {
        type: 'number',
        inputMode: 'numeric',
        min: '1',
        max: String(rowCount),
        value: String(rows[end]),
        ariaLabel: end === 'from' ? 'From row' : 'To row',
      });
      box.dataset.key = `${card.id}:${end}${slot}`;
      return box;
    };
    const from = input('from');
    const to = input('to');
    // Typing past the other end drags that end along, so the range can never be backwards.
    // The list is not rebuilt here: that would swallow the click that took focus away from the box.
    from.addEventListener('change', () => {
      rows.from = clampInt(from.valueAsNumber, 1, rowCount, rows.from);
      rows.to = Math.max(rows.from, rows.to);
      sync();
    });
    to.addEventListener('change', () => {
      rows.to = clampInt(to.valueAsNumber, 1, rowCount, rows.to);
      rows.from = Math.min(rows.from, rows.to);
      sync();
    });
    const sync = () => {
      from.value = String(rows.from);
      to.value = String(rows.to);
      refresh();
    };
    return [from, 'to', to];
  }

  function groupStub(index: number): HTMLElement {
    return el(
      'div',
      { className: 'rb-stub', ariaHidden: 'true' },
      el('span', { className: 'rb-face' }, el('span', {}, 'Group'), el('strong', {}, String(index + 1))),
    );
  }

  function moveButton(card: RuleCard, index: number, step: -1 | 1): HTMLButtonElement {
    const word = step < 0 ? 'up' : 'down';
    const button = el('button', {
      type: 'button',
      textContent: step < 0 ? '↑' : '↓',
      ariaLabel: `Move card ${index + 1} ${word}`,
      disabled: book.cards[index + step] === undefined,
    });
    button.dataset.key = `${card.id}:${word}`;
    button.addEventListener('click', () => {
      book.cards.splice(index, 1);
      book.cards.splice(index + step, 0, card);
      // At either end this button is disabled, so hand focus to its twin.
      const stuck = book.cards[index + step * 2] === undefined;
      update(`${card.id}:${stuck ? (step < 0 ? 'down' : 'up') : word}`);
    });
    return button;
  }

  function cardItem(card: RuleCard, index: number): HTMLLIElement {
    const grip = el('span', { className: 'rb-grip', draggable: true, title: 'Drag to reorder', ariaHidden: 'true' });
    const rail = el('div', { className: 'rb-rail' }, moveButton(card, index, -1), grip, moveButton(card, index, 1));

    const body = el('div', { className: 'rb-body' });
    body.append(selectorSelect(card, 0));
    if (card.who[0].kind !== 'everyone') body.append(selectorSelect(card, 1));

    const remove = el('button', {
      type: 'button',
      className: 'rb-link',
      textContent: 'Remove',
      ariaLabel: `Remove card ${index + 1}`,
    });
    remove.dataset.key = `${card.id}:remove`;
    remove.addEventListener('click', () => {
      book.cards.splice(index, 1);
      const neighbour = book.cards[index] ?? book.cards[index - 1];
      update(neighbour && `${neighbour.id}:remove`);
      if (!neighbour) add.focus();
    });
    const ticks = el('div', { className: 'rb-ticks', ariaHidden: 'true' });
    ticks.style.setProperty('--total', String(total));
    body.append(ticks, el('div', { className: 'rb-foot' }, el('span', { className: 'rb-reach' }), remove));

    const item = el('li', { className: 'rb-card' });
    item.dataset.id = card.id;
    item.append(
      el('div', { role: 'group', className: 'rb-pass' }, rail, body, groupStub(index)),
    );
    item.addEventListener('pointerenter', () => {
      hovered = card.id;
      preview();
    });
    item.addEventListener('pointerleave', () => {
      hovered = null;
      preview();
    });
    item.addEventListener('focusin', () => {
      focused = card.id;
      preview();
    });
    item.addEventListener('focusout', () => {
      focused = null;
      preview();
    });
    grip.addEventListener('dragstart', (e) => {
      const box = item.getBoundingClientRect();
      e.dataTransfer!.effectAllowed = 'move';
      e.dataTransfer!.setData('text/plain', '');
      e.dataTransfer!.setDragImage(item, e.clientX - box.left, e.clientY - box.top);
      dragging = item;
      // One frame later, or the drag image would be faded too.
      requestAnimationFrame(() => item.classList.add('rb-dragging'));
    });
    grip.addEventListener('dragend', () => {
      if (!dragging) return; // dropped, already committed
      dragging = null;
      update();
    });
    return item;
  }

  /** Rebuilds the cards and puts focus back on the same control, or on `focusKey`. */
  function renderCards(focusKey?: string) {
    const key = focusKey ?? (document.activeElement as HTMLElement | null)?.dataset.key;
    hovered = focused = null;
    list.replaceChildren(...book.cards.map(cardItem));
    if (key) [...list.querySelectorAll<HTMLElement>('[data-key]')].find((n) => n.dataset.key === key)?.focus();
  }

  function preview() {
    const index = book.cards.findIndex((c) => c.id === (hovered ?? focused));
    if (index < 0 && !previewing) return;
    previewing = index >= 0;
    opts.onPreview(previewing ? cardReach(book, flight)[index] : null);
  }

  // ---------- Boarding order section ----------

  const count = el('span', { className: 'rb-count' });
  const note = el('p', 'rb-note');
  const empty = el('p', {
    className: 'rb-empty',
    textContent:
      'No cards yet, so everyone is called at once and the quickest to the line goes first. Add your first card or try an example.',
  });
  const add = el('button', { type: 'button', textContent: 'Add a card' });
  add.addEventListener('click', () => {
    const card = withId(nextCard(book.cards, flight));
    book.cards.push(card);
    update(`${card.id}:who0`);
  });

  const undo = el('button', { type: 'button', className: 'rb-link', textContent: 'Bring back previous cards' });
  undo.addEventListener('click', () => {
    const { cards, bags } = replaced.pop()!;
    book.cards = cards;
    if (bags) setBags(bags);
    update();
    if (undo.hidden) examples.querySelector('button')!.focus();
  });
  const examples = el(
    'div',
    { className: 'rb-examples', role: 'group', ariaLabel: 'Examples' },
    el('span', {}, 'Try an example. It replaces your cards.'),
    ...exampleCards(flight).map(({ name, cards }) => {
      const button = el('button', { type: 'button', textContent: name });
      button.addEventListener('click', () => {
        if (book.cards.length > 0) replaced.push({ cards: book.cards });
        book.cards = structuredClone(cards).slice(0, flight.maxCards).map(withId);
        update();
      });
      return button;
    }),
    undo,
  );

  // ---------- Bags section ----------

  function bagSwitch(id: string, title: string, hint: string, checked: boolean, onToggle: (on: boolean) => void) {
    const input = el('input', { type: 'checkbox', role: 'switch', id, checked });
    input.setAttribute('aria-describedby', `${id}-hint`);
    input.addEventListener('change', () => {
      onToggle(input.checked);
      refresh();
    });
    return el(
      'div',
      { className: 'rb-switch' },
      input,
      el('label', { htmlFor: id }, title),
      el('p', { id: `${id}-hint` }, hint),
    );
  }

  const carryOns = flight.crowd.filter((p) => p.carryOn).length;
  let limit = book.bags.carryOnLimit ?? Math.round(carryOns * 0.75);
  const limitBox = el('input', {
    type: 'number',
    inputMode: 'numeric',
    min: '0',
    max: String(carryOns),
    value: String(limit),
    ariaLabel: 'Carry-ons allowed aboard',
    hidden: book.bags.carryOnLimit === null,
  });
  limitBox.addEventListener('change', () => {
    limit = clampInt(limitBox.valueAsNumber, 0, carryOns, limit);
    limitBox.value = String(limit);
    book.bags.carryOnLimit = limit;
    refresh();
  });
  const limitSwitch = bagSwitch(
    'rb-limit',
    'Limit carry-ons',
    `${people(carryOns)} brought one: ${bagRoomText(flight)} Bags past the limit go in the hold, and their owners mind.`,
    book.bags.carryOnLimit !== null,
    (on) => {
      book.bags.carryOnLimit = on ? limit : null;
      limitBox.hidden = !on;
    },
  );
  limitSwitch.append(limitBox);

  function setBags(bags: BagRules) {
    book.bags = { ...bags };
    if (bags.carryOnLimit !== null) limitBox.value = String((limit = bags.carryOnLimit));
    limitBox.hidden = bags.carryOnLimit === null;
    for (const [rule, on] of Object.entries({ ...bags, carryOnLimit: bags.carryOnLimit !== null })) {
      bagSwitches[rule as keyof BagRules].querySelector('input')!.checked = on;
    }
  }

  const saves = opts.saves && createSavedRulebooks({
    ...opts.saves,
    flight,
    current: () => structuredClone(book),
    load(save) {
      const loaded = fitRulebook(save, flight)!; // `read` offers only saves that fit
      if (rulesKey(loaded) === rulesKey(book)) return;
      replaced.push({ cards: book.cards, bags: book.bags });
      book.cards = loaded.cards.map(withId);
      setBags(loaded.bags);
      update();
    },
  });

  // ---------- Summary and start ----------

  /** The bag rules are often out of sight below the cards. */
  function bagsLink(text: string): HTMLButtonElement {
    const link = el('button', { type: 'button', className: 'rb-link' }, text);
    link.addEventListener('click', () => {
      bagsHeading.scrollIntoView();
      bagSwitches[flight.bagRules[0]].querySelector('input')!.focus({ preventScroll: true });
    });
    return link;
  }

  const summary = el('div', { className: 'rb-summary', role: 'status' });
  let lastSummary = '';
  function renderSummary() {
    const plan = compileRulebook(book, flight);
    const warnings = rulebookWarnings(book, flight);
    const confusion = confusionText(plan.confusion, total);
    const bags = bagsText(book.bags);
    const groups = plan.groups.map((g) => [g.label, String(g.passengerIds.length)] as const);
    // Only touch the live region when it says something new.
    const next = JSON.stringify([groups, confusion, bags, warnings]);
    if (next === lastSummary) return;
    lastSummary = next;
    summary.replaceChildren(
      el('ol', {}, ...groups.map(([label, n]) => el('li', {}, `${label} `, el('b', {}, n)))),
      el('p', {}, confusion),
      ...(flight.bagRules.length > 0 ? [el('p', {}, bagsLink(bags))] : []),
    );
    if (warnings.length > 0) summary.append(el('ul', {}, ...warnings.map((w) => el('li', {}, w))));
  }

  const start = el('button', { type: 'button', className: 'primary rb-start', textContent: 'Start boarding' });
  start.addEventListener('click', () => opts.onStart(structuredClone(book)));

  // ---------- Keeping it all in step ----------

  /** After any edit: everything that is worked out from the rulebook. */
  function refresh() {
    const reach = cardReach(book, flight);
    book.cards.forEach((card, i) => {
      const item = list.children[i];
      const n = reach[i].length;
      item.firstElementChild!.ariaLabel = `Card ${i + 1}: ${describeCard(card)}`;
      const taken = flight.crowd.filter((p) => cardMatches(card, p, flight)).length - n;
      item.querySelector('.rb-reach')!.textContent =
        `Card ${i + 1} reaches ${n === 0 ? 'nobody' : people(n)}` + (taken > 0 ? `. A higher card has ${taken} more.` : '');
      item.querySelector<HTMLElement>('.rb-ticks')!.style.setProperty('--reach', String(n));
    });
    count.textContent = `${book.cards.length} of ${flight.maxCards} cards`;
    add.disabled = book.cards.length >= flight.maxCards;
    empty.hidden = book.cards.length > 0;
    note.hidden = book.cards.length === 0;
    note.textContent =
      'Groups board from top to bottom. Each passenger joins the first card they match. Everyone else boards after the stack. Children board with their adult.';
    undo.hidden = replaced.length === 0;
    renderSummary();
    preview();
  }

  function update(focusKey?: string) {
    numberStack(book.cards);
    renderCards(focusKey);
    refresh();
  }

  // ---------- Panel ----------

  const title = el('h1', { tabIndex: -1, textContent: 'Just Sit Down' });
  const opens = boardingMinutes(flight);
  const lastTime = el('p', { className: 'rb-last-time', hidden: true });
  const leave = el('button', { type: 'button', textContent: 'All flights' });
  leave.addEventListener('click', opts.onLeave);
  const sign = el(
    'header',
    { className: 'rb-sign', hidden: true },
    title,
    el('p', {}, el('b', {}, flight.name), el('br'), `${flight.planeName}, ${people(total)}`, el('br'), `Boarding opens about ${opens} minutes before departure.`),
    el(
      'p',
      {},
      `Get everyone seated. One star each for being on time, ${duration(flight.starSpareSeconds)} to spare, and an average mood of ${flight.starMood}.`,
    ),
    leave,
  );
  const bagSwitches: Record<keyof BagRules, HTMLElement> = {
    sizer: bagSwitch(
      'rb-sizer',
      'Measure bags that look large',
      'The sizer catches every oversized bag at the desk. Small bags go straight through, but large ones take about three times as long to scan.',
      book.bags.sizer,
      (on) => (book.bags.sizer = on),
    ),
    carryOnLimit: limitSwitch,
    ownRowOnly: bagSwitch(
      'rb-own-row',
      'Bags above your own row only',
      'Nobody wanders off to find bin space. If the bin above their row is full, the bag goes back to the door.',
      book.bags.ownRowOnly,
      (on) => (book.bags.ownRowOnly = on),
    ),
  };
  const bagsHeading = el('div', { className: 'rb-heading' }, el('h2', {}, 'Bags'));
  const scroller = el(
    'div',
    { className: 'rb-scroll' },
    lastTime,
    el('p', 'rb-brief', flight.brief),
    ...(flight.notice ? [el('div', 'rb-notice', el('h2', {}, 'Gate notice'), el('p', {}, flight.notice))] : []),
    ...(saves ? [saves.node] : []),
    el('div', { className: 'rb-heading' }, el('h2', {}, 'Boarding order'), count),
    examples,
    note,
    empty,
    list,
    add,
    ...(flight.bagRules.length > 0 ? [bagsHeading] : []),
    ...flight.bagRules.map((rule) => bagSwitches[rule]),
  );
  const panel = el(
    'section',
    { className: 'rb', ariaLabel: 'Rulebook', hidden: true },
    scroller,
    el('div', { className: 'rb-bottom' }, el('h2', {}, 'Call order'), summary, start),
  );

  // Cards shuffle live under the pointer; the drop makes it real, anything else puts them back.
  panel.addEventListener('dragover', (e) => {
    if (!dragging) return;
    e.preventDefault();
    const others = [...list.children].filter((c) => c !== dragging);
    const next = others.find((c) => {
      const box = c.getBoundingClientRect();
      return e.clientY < box.top + box.height / 2;
    });
    if (dragging.nextElementSibling !== (next ?? null)) list.insertBefore(dragging, next ?? null);
  });
  panel.addEventListener('drop', (e) => {
    if (!dragging) return;
    e.preventDefault();
    dragging = null;
    const order = [...list.children].map((c) => (c as HTMLElement).dataset.id);
    book.cards.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    update();
  });

  root.append(sign, panel);
  update();

  const stage = document.getElementById('stage');
  // The sign stands where the HUD goes later, so the renderer keeps clear of it the same way.
  const observer = new ResizeObserver(() => {
    if (!sign.hidden) stage?.style.setProperty('--hud-height', `${sign.offsetHeight}px`);
  });
  observer.observe(sign);
  return {
    show(last = null) {
      sign.hidden = panel.hidden = false;
      lastTime.hidden = !last;
      if (last) {
        lastTime.replaceChildren(el('b', {}, lastTimeText(last)), ` ${last.hint}`);
        scroller.scrollTop = 0;
      }
      title.focus({ preventScroll: true });
    },
    hide() {
      sign.hidden = panel.hidden = true;
      stage?.style.removeProperty('--hud-height');
      hovered = focused = null;
      preview();
    },
    updateSaves: () => saves?.update(),
    remove() {
      observer.disconnect();
      sign.remove();
      panel.remove();
    },
  };
}
