import { describe, expect, it } from 'vitest';
import { bagRoomText, cardReach, carryOnsLeft, compileRulebook, describeCard, emptyRulebook, matches, rulebookWarnings, stowedText } from './rules.ts';
import { createSim, runToEnd } from './engine.ts';
import { familyFlight, regionalFlight } from './flights.ts';
import { CALL, CONFUSION, MAX_GROUPS } from './tuning.ts';
import type { CardAction, Flight, Passenger, RuleCard, Rulebook, Selector } from './types.ts';
import { makeWorld } from './world.ts';

it('counts down the carry-ons, then checks them all', () => {
  expect([0, 11, 12].map((aboard) => carryOnsLeft(12, aboard))).toEqual(['Room for 12 carry-ons', 'Room for 1 carry-on', 'Checking all carry-ons']);
  expect(carryOnsLeft(0, 0)).toBe('Checking all carry-ons');
});

it('compares the carry-ons with the room in the bins', () => {
  expect(bagRoomText(familyFlight())).toBe('5 small and 12 large. The bins hold 28 small or 12 large. A large one takes two spaces.');
  // Two of these are oversized. They count as large, so that the text does not give away a hidden one.
  expect(bagRoomText(regionalFlight())).toBe('16 small and 24 large. The bins hold 75 small or 37 large. A large one takes two spaces.');
});

it('counts only the bags that are in a bin', () => {
  const sim = createSim(familyFlight(), { cards: [], bags: { ...emptyRulebook().bags, carryOnLimit: 6 } });
  expect(stowedText(sim)).toBe('Stowed 0 small, 0 large');
  runToEnd(sim);
  const [small, large] = stowedText(sim).match(/\d+/g)!.map(Number);
  expect(small + large).toBe(6);
  expect(large).toBe(sim.passengers.filter((p) => p.bag === 'bin' && sim.flight.crowd[p.id].carryOn!.size === 2).length);
});

const LETTERS = ['A', 'B', 'C', 'D']; // window, aisle, aisle, window

/** Ids run along each row: 0 = 1A, 3 = 1D, 4 = 2A ... Everyone arrives early with a small carry-on. */
function makeFlight(rows: number, change: Record<number, Partial<Passenger>> = {}): Flight {
  const crowd = Array.from({ length: rows * 4 }, (_, id): Passenger => ({
    id,
    name: `P${id}`,
    look: { body: 'average', skin: 0, hair: 0, hairStyle: 'short', top: 0 },
    seat: { row: Math.floor(id / 4) + 1, letter: LETTERS[id % 4] },
    partyId: null,
    arrivesAt: 0,
    walkSpeed: 1,
    fumble: 1,
    patience: 0.5,
    traits: [],
    carryOn: { size: 1, looksBig: false, color: 0 },
    personalItem: true,
    ...change[id],
  }));
  return {
    id: 't', name: 't', planeName: 't', crowd, seed: 1, boardingOpensAt: 10, departsAt: 100,
    world: makeWorld({ rows, left: ['A', 'B'], right: ['C', 'D'] }),
    moodFloor: 50, starSpareSeconds: 10, starMood: 70, maxCards: 4, brief: '', bagRules: [],
  };
}

const card = (who: Selector[], action: CardAction): RuleCard => ({ id: 'c', who, action });
const book = (...cards: RuleCard[]): Rulebook => ({ ...emptyRulebook(), cards });
const group = (n: number): CardAction => ({ kind: 'group', group: n });
const rows = (from: number, to: number): Selector => ({ kind: 'rows', from, to });
const window: Selector = { kind: 'seatKind', seatKind: 'window' };
const aisle: Selector = { kind: 'seatKind', seatKind: 'aisle' };
const everyone: Selector = { kind: 'everyone' };

describe('matches', () => {
  const flight = makeFlight(3, {
    1: { traits: ['frequentFlyer'], carryOn: null, arrivesAt: 10 },
    2: { carryOn: { size: 3, looksBig: true, color: 0 } },
    3: { carryOn: { size: 3, looksBig: false, color: 0 } },
  });
  const who = (s: Selector) => flight.crowd.filter((p) => matches(s, p, flight)).map((p) => p.id);

  it('covers each kind of selector', () => {
    expect(who(everyone)).toHaveLength(12);
    expect(who(window)).toEqual([0, 3, 4, 7, 8, 11]);
    expect(who({ kind: 'side', side: 'left' })).toEqual([0, 1, 4, 5, 8, 9]);
    expect(who({ kind: 'rowParity', parity: 'even' })).toEqual([4, 5, 6, 7]);
    expect(who({ kind: 'trait', trait: 'frequentFlyer' })).toEqual([1]);
    expect(who({ kind: 'bag', bag: 'none' })).toEqual([1]);
    expect(who({ kind: 'bag', bag: 'any' })).toHaveLength(11);
    expect(who({ kind: 'early' })).not.toContain(1); // arriving as boarding opens is not early
  });

  it('does not give away a sneaky oversized bag', () => {
    expect(who({ kind: 'bag', bag: 'big' })).toEqual([2]);
  });

  it('accepts rows typed backwards or left blank', () => {
    expect(who(rows(3, 2))).toEqual(who(rows(2, 3)));
    expect(who(rows(NaN, 2))).toEqual([4, 5, 6, 7]);
  });
});

describe('compileRulebook', () => {
  it('puts everyone in General boarding when there are no cards', () => {
    const plan = compileRulebook(emptyRulebook(), makeFlight(2));
    expect(plan.groups.map((g) => g.label)).toEqual(['General boarding']);
    expect(plan.groupIndexOf).toEqual(new Array(8).fill(0));
    expect(plan.confusion).toBe(0);
    expect(plan.callSeconds).toBe(CALL.base);
  });

  it('lets the higher card win, and needs every selector to match', () => {
    const flight = makeFlight(2);
    const windowFirst = book(card([window, rows(1, 1)], group(3)), card([rows(1, 1)], group(1)));
    expect(cardReach(windowFirst, flight)).toEqual([[0, 3], [1, 2]]);
    const flipped = book(windowFirst.cards[1], windowFirst.cards[0]);
    expect(cardReach(flipped, flight)).toEqual([[0, 1, 2, 3], []]);
  });

  it('calls groups in the fixed order, whatever the card order, and drops empty ones', () => {
    const plan = compileRulebook(
      book(card([rows(1, 1)], { kind: 'last' }), card([rows(2, 2)], group(5)), card([rows(3, 3)], group(2)),
        card([rows(4, 4)], { kind: 'first' }), card([rows(40, 41)], group(1))),
      makeFlight(5),
    );
    expect(plan.groups.map((g) => g.label)).toEqual(['Pre-boarding', 'Group 2', 'Group 5', 'General boarding', 'Final call']);
    expect([0, 4, 8, 12, 16].map((id) => plan.groupIndexOf[id])).toEqual([4, 2, 1, 0, 3]);
  });

  it('orders a group by arrival, then id, even when two cards fill it', () => {
    const flight = makeFlight(2, { 0: { arrivesAt: 5 }, 6: { arrivesAt: 2 }, 7: { arrivesAt: 2 } });
    const plan = compileRulebook(book(card([rows(2, 2)], group(1)), card([rows(1, 1)], group(1))), flight);
    expect(plan.groups).toEqual([{ label: 'Group 1', passengerIds: [1, 2, 3, 4, 5, 6, 7, 0] }]);
  });

  it('clamps group numbers that do not exist', () => {
    const plan = compileRulebook(book(card([rows(1, 1)], group(99)), card([rows(2, 2)], group(-1)), card([rows(3, 3)], group(NaN))), makeFlight(3));
    expect(plan.groups.map((g) => g.label)).toEqual(['Group 1', `Group ${MAX_GROUPS}`]);
  });

  it('grows more confusing with extra groups and cards, up to the cap', () => {
    const flight = makeFlight(6);
    const cards = [1, 2, 3, 4].map((n) => card([rows(n, n)], group(n)));
    const plan = compileRulebook(book(...cards), flight); // 5 groups with General boarding
    expect(plan.confusion).toBeCloseTo(3 * CONFUSION.perGroup + 2 * CONFUSION.perCard);
    expect(plan.callSeconds).toBeCloseTo(CALL.base + 3 * CALL.perExtraGroup);
    const bloated = book(...cards, ...new Array<RuleCard>(100).fill(card([everyone], group(1))));
    expect(compileRulebook(bloated, flight).confusion).toBe(CONFUSION.max);
  });
});

describe('children', () => {
  // 0 = 1A by the window, 1 = 1B on the aisle.
  const flight = makeFlight(2, {
    0: { partyId: 7, look: { body: 'small', skin: 0, hair: 0, hairStyle: 'short', top: 0 } },
    1: { partyId: 7, traits: ['withKids'] },
  });

  it('are reached through their adult, not their own seat', () => {
    expect(cardReach(book(card([window], group(1))), flight)).toEqual([[3, 4, 7]]);
    expect(cardReach(book(card([aisle], group(1))), flight)).toEqual([[0, 1, 2, 5, 6]]);
  });

  it('get no group of their own from a card that fits only them', () => {
    const onlyChild = book(card([window, rows(1, 1)], { kind: 'last' }));
    const alone = { ...flight, crowd: flight.crowd.slice(0, 3) };
    expect(compileRulebook(onlyChild, alone).groups.map((g) => g.label)).toEqual(['General boarding']);
    expect(rulebookWarnings(onlyChild, alone)[0]).toMatch(/^Card 1 reaches nobody/);
  });

  it.each<[string, Selector]>([
    ['window seats', window],
    ['aisle seats', aisle],
    ['adults with kids', { kind: 'trait', trait: 'withKids' }],
    ['everyone', everyone],
  ])('share a group with their adult when a card picks %s', (_, who) => {
    const { groupIndexOf } = compileRulebook(book(card([who], group(1))), flight);
    expect(groupIndexOf[0]).toBe(groupIndexOf[1]);
  });
});

describe('descriptions', () => {
  it.each<[string, Selector[], CardAction]>([
    ['Window seats in rows 7-13 board in Group 2', [window, rows(13, 7)], group(2)],
    ['Window seats in rows 7-13 board in Group 2', [rows(7, 13), window], group(2)],
    ['Frequent flyers with no carry-on board first', [{ kind: 'trait', trait: 'frequentFlyer' }, { kind: 'bag', bag: 'none' }], { kind: 'first' }],
    ['Everyone boards last', [everyone], { kind: 'last' }],
    ['Everyone boards last', [], { kind: 'last' }],
    ['Row 7 boards first', [rows(7, 7)], { kind: 'first' }],
    ['Odd rows within rows 1-6 board in Group 6', [rows(1, 6), { kind: 'rowParity', parity: 'odd' }], group(9)],
    ['Row 4 boards first', [rows(4, 4), { kind: 'rowParity', parity: 'even' }], { kind: 'first' }],
    ['Seats on the left side board first', [{ kind: 'side', side: 'left' }, everyone], { kind: 'first' }],
    ['Passengers in rows 1-3 with a carry-on that looks too big board last', [{ kind: 'bag', bag: 'big' }, rows(1, 3)], { kind: 'last' }],
    ['Passengers with kids who also need extra time board first', [{ kind: 'trait', trait: 'needsTime' }, { kind: 'trait', trait: 'withKids' }], { kind: 'first' }],
    ['Frequent flyers who arrived early board first', [{ kind: 'early' }, { kind: 'trait', trait: 'frequentFlyer' }], { kind: 'first' }],
    ['Window seats that are also aisle seats board first', [window, aisle], { kind: 'first' }],
  ])('%s', (text, who, action) => {
    expect(describeCard(card(who, action))).toBe(text);
  });
});

describe('rulebookWarnings', () => {
  const flight = makeFlight(3);
  const warn = (...cards: RuleCard[]) => rulebookWarnings(book(...cards), flight);
  const limit = (carryOnLimit: number) =>
    rulebookWarnings({ cards: [], bags: { ...emptyRulebook().bags, carryOnLimit } }, flight);

  it('stays quiet when all is well', () => {
    expect(warn(card([window], group(1)))).toEqual([]);
    expect(limit(5)).toEqual([]);
  });

  it('says why a card reaches nobody', () => {
    expect(warn(card([everyone], group(1)), card([window], group(2)))).toEqual([
      'Card 2 reaches nobody. Higher cards already claimed everyone it matches.',
    ]);
    expect(warn(card([rows(20, 30)], group(1)))).toEqual([
      'Card 1 reaches nobody. No one on this flight matches "rows 20-30".',
    ]);
  });

  it('spots selectors that cannot both be true', () => {
    const odd: Selector = { kind: 'rowParity', parity: 'odd' };
    const contradictions: Selector[][] = [
      [window, aisle],
      [rows(1, 2), rows(3, 3)],
      [odd, rows(2, 2)],
      [{ kind: 'bag', bag: 'big' }, { kind: 'bag', bag: 'none' }],
    ];
    for (const who of contradictions) {
      expect(warn(card(who, group(1)))).toEqual(['Card 1 contradicts itself. Nobody can be both.']);
    }
    expect(warn(card([odd, rows(1, 2)], group(1)))).toEqual([]);
  });

  it('questions pointless and drastic carry-on limits', () => {
    expect(limit(0)[0]).toMatch(/every carry-on to the hold/);
    expect(limit(12)).toEqual(['A carry-on limit of 12 changes nothing. This crowd brought 12.']);
  });
});
