import { CALL, CONFUSION, MAX_GROUPS } from './tuning.ts';
import type { BagRules, BoardingGroup, BoardingPlan, Flight, Passenger, RuleCard, Rulebook, Selector, Sim } from './types.ts';
import { seatOf } from './world.ts';

export function emptyRulebook(): Rulebook {
  return { cards: [], bags: { sizer: false, carryOnLimit: null, ownRowOnly: false } };
}

/** Lowest and highest row, whatever order they were typed in. A blank end falls back to the other one. */
function rowRange(s: { from: number; to: number }): [number, number] {
  const ends = [s.from, s.to].filter(Number.isFinite).map((n) => Math.max(1, Math.round(n)));
  return ends.length ? [Math.min(...ends), Math.max(...ends)] : [1, 1];
}

function groupNumber(group: number): number {
  return Math.min(MAX_GROUPS, Math.max(1, Math.round(group) || 1));
}

export function matches(selector: Selector, p: Passenger, flight: Flight): boolean {
  switch (selector.kind) {
    case 'everyone':
      return true;
    case 'rows': {
      const [from, to] = rowRange(selector);
      return p.seat.row >= from && p.seat.row <= to;
    }
    case 'cabin':
      return (p.seat.row <= flight.world.firstClassRows ? 'first' : 'economy') === selector.cabin;
    case 'seatKind':
      return seatOf(flight.world, p).kind === selector.seatKind;
    case 'rowParity':
      return (p.seat.row % 2 === 1) === (selector.parity === 'odd');
    case 'side': {
      const seat = seatOf(flight.world, p);
      const side = flight.world.aisles.length === 1 ? seat.side : seat.aisle.lane === 0 ? 'left' : 'right';
      return side === selector.side;
    }
    case 'trait':
      return p.traits.includes(selector.trait);
    case 'bag':
      if (selector.bag === 'none') return p.carryOn === null;
      return p.carryOn !== null && (selector.bag === 'any' || p.carryOn.looksBig);
    case 'early':
      return p.arrivesAt < flight.boardingOpensAt;
  }
}

/** The grown-up a child walks behind, or null for everyone else. */
export function adultOf(p: Passenger, crowd: Passenger[]): number | null {
  if (p.look.body !== 'small' || p.partyId === null) return null;
  return crowd.find((q) => q.partyId === p.partyId && q.look.body !== 'small')?.id ?? null;
}

/** Children board with their adult, so a card reaches a child exactly when it reaches the adult. */
export function cardMatches(card: RuleCard, p: Passenger, flight: Flight): boolean {
  const judged = flight.crowd[adultOf(p, flight.crowd) ?? p.id];
  return card.who.every((s) => matches(s, judged, flight));
}

/** Who each card would apply to once higher cards have claimed theirs. Same order as rulebook.cards. */
export function cardReach(rulebook: Rulebook, flight: Flight): number[][] {
  const reach: number[][] = rulebook.cards.map(() => []);
  for (const p of flight.crowd) {
    const winner = rulebook.cards.findIndex((card) => cardMatches(card, p, flight));
    if (winner >= 0) reach[winner].push(p.id);
  }
  return reach;
}

export function compileRulebook(rulebook: Rulebook, flight: Flight): BoardingPlan {
  const numbered: BoardingGroup[] = Array.from({ length: MAX_GROUPS }, (_, i) => ({ label: `Group ${i + 1}`, passengerIds: [] }));
  const first: BoardingGroup = { label: 'Pre-boarding', passengerIds: [] };
  const general: BoardingGroup = { label: 'General boarding', passengerIds: [] };
  const last: BoardingGroup = { label: 'Final call', passengerIds: [] };

  const claimed = new Set<number>();
  cardReach(rulebook, flight).forEach((ids, i) => {
    const { action } = rulebook.cards[i];
    const group = action.kind === 'first' ? first : action.kind === 'last' ? last : numbered[groupNumber(action.group) - 1];
    group.passengerIds.push(...ids);
    for (const id of ids) claimed.add(id);
  });
  general.passengerIds = flight.crowd.map((p) => p.id).filter((id) => !claimed.has(id));

  const arrivesAt = new Map(flight.crowd.map((p) => [p.id, p.arrivesAt]));
  const groups = [first, ...numbered, general, last].filter((g) => g.passengerIds.length > 0);
  const groupIndexOf: number[] = new Array(flight.crowd.length);
  groups.forEach((g, index) => {
    g.passengerIds.sort((a, b) => arrivesAt.get(a)! - arrivesAt.get(b)! || a - b);
    for (const id of g.passengerIds) groupIndexOf[id] = index;
  });

  const extraGroups = Math.max(0, groups.length - CONFUSION.freeGroups);
  const extraCards = Math.max(0, rulebook.cards.length - CONFUSION.freeCards);
  return {
    groups,
    groupIndexOf,
    confusion: Math.min(CONFUSION.max, extraGroups * CONFUSION.perGroup + extraCards * CONFUSION.perCard),
    callSeconds: CALL.base + extraGroups * CALL.perExtraGroup,
  };
}

/** True when no passenger on any plane could match both. */
function contradicts(a: Selector, b: Selector): boolean {
  if (a.kind === 'cabin' && b.kind === 'cabin') return a.cabin !== b.cabin;
  if (a.kind === 'seatKind' && b.kind === 'seatKind') return a.seatKind !== b.seatKind;
  if (a.kind === 'side' && b.kind === 'side') return a.side !== b.side;
  if (a.kind === 'rowParity' && b.kind === 'rowParity') return a.parity !== b.parity;
  if (a.kind === 'bag' && b.kind === 'bag') return (a.bag === 'none') !== (b.bag === 'none');
  if (a.kind === 'rows' && b.kind === 'rows') {
    const [from, to] = rowRange(a);
    const [otherFrom, otherTo] = rowRange(b);
    return to < otherFrom || otherTo < from;
  }
  if (a.kind === 'rows' && b.kind === 'rowParity') {
    const [from, to] = rowRange(a);
    return from === to && (from % 2 === 1) !== (b.parity === 'odd');
  }
  return a.kind === 'rowParity' && b.kind === 'rows' && contradicts(b, a);
}

/** Plain-English problems, e.g. a card that applies to nobody. Empty when fine. */
export function rulebookWarnings(rulebook: Rulebook, flight: Flight): string[] {
  const warnings: string[] = [];
  const reach = cardReach(rulebook, flight);
  rulebook.cards.forEach((card, i) => {
    const name = `Card ${i + 1}`;
    if (card.who.some((a) => card.who.some((b) => contradicts(a, b)))) {
      warnings.push(`${name} contradicts itself. Nobody can be both.`);
    } else if (reach[i].length === 0) {
      const outranked = flight.crowd.some((p) => cardMatches(card, p, flight));
      warnings.push(
        outranked
          ? `${name} reaches nobody. Higher cards already claimed everyone it matches.`
          : `${name} reaches nobody. No one on this flight matches "${describeWho(card.who)}".`,
      );
    }
  });

  const { carryOnLimit } = rulebook.bags;
  if (carryOnLimit !== null) {
    const limit = Math.max(0, carryOnLimit);
    const brought = flight.crowd.filter((p) => p.carryOn).length;
    if (brought <= limit) warnings.push(`A carry-on limit of ${limit} changes nothing. This crowd brought ${brought}.`);
    else if (limit === 0) warnings.push('A carry-on limit of 0 sends every carry-on to the hold. Expect opinions.');
  }
  return warnings;
}

function rowsText(s: { from: number; to: number }): string {
  const [from, to] = rowRange(s);
  return from === to ? `row ${from}` : `rows ${from}-${to}`;
}

/** One lower-case noun phrase for all the selectors together, whatever order they are in. */
function describeWho(who: Selector[]): string {
  const all = <K extends Selector['kind']>(kind: K) =>
    who.filter((s): s is Extract<Selector, { kind: K }> => s.kind === kind);
  const unique = (parts: string[]) => [...new Set(parts)];

  // Where they sit, e.g. "window seats in odd rows within rows 7-13" and "on the left side".
  const seats = unique(all('seatKind').map((s) => `${s.seatKind} seats`)).join(' that are also ');
  const rowParts = unique(all('rows').map(rowsText));
  const singleRow = rowParts[0]?.startsWith('row ');
  const rows = rowParts.join(singleRow ? ' that is also ' : ' that are also ');
  // "Even rows within row 4" is just row 4.
  const parities = all('rowParity').filter((s) => !singleRow || all('rows').some((r) => contradicts(r, s)));
  const parity = unique(parities.map((s) => `${s.parity} rows`)).join(' that are also ');
  const place = [seats, [parity, rows].filter(Boolean).join(singleRow ? ' that are also ' : ' within ')].filter(Boolean).join(' in ');
  const sides = [
    ...unique(all('cabin').map((s) => s.cabin === 'first' ? 'in first class' : 'in economy')),
    ...unique(all('side').map((s) => `on the ${s.side} side`)),
  ].join(' ');

  // Who they are, e.g. "frequent flyers", "with kids and no carry-on", "who need extra time".
  const traits = all('trait').map((s) => s.trait);
  const bags = all('bag').map((s) => s.bag);
  const early = all('early').length > 0;
  const flyer = traits.includes('frequentFlyer');
  const having: string[] = [];
  if (traits.includes('withKids')) having.push('kids');
  if (bags.includes('none')) having.push('no carry-on');
  if (bags.includes('big')) having.push('a carry-on that looks too big');
  else if (bags.includes('any')) having.push('a carry-on');
  const doing: string[] = [];
  if (traits.includes('needsTime')) doing.push('need extra time');
  if (flyer && early) doing.push('arrived early');

  if (traits.length + bags.length === 0 && !early) {
    if (!place && !sides) return 'everyone';
    return [place || 'seats', sides].filter(Boolean).join(' ');
  }
  return [
    flyer ? 'frequent flyers' : early ? 'early arrivals' : 'passengers',
    place && `in ${place}`,
    sides,
    having.length > 0 && `with ${having.join(' and ')}`,
    // "also" stops "passengers with kids who need extra time" from being about the kids.
    doing.length > 0 && `who ${having.includes('kids') ? 'also ' : ''}${doing.join(' and ')}`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** One sentence without a full stop, e.g. "Window seats in rows 7-13 board in Group 2". */
export function describeCard({ who, action }: Omit<RuleCard, 'id'>): string {
  const subject = describeWho(who);
  const verb = subject === 'everyone' || subject.startsWith('row ') ? 'boards' : 'board';
  const when = action.kind === 'group' ? `in Group ${groupNumber(action.group)}` : action.kind;
  return `${subject[0].toUpperCase()}${subject.slice(1)} ${verb} ${when}`;
}

/** What the gate board says about the carry-on limit. */
export function carryOnsLeft(limit: number, aboard: number): string {
  const left = limit - aboard;
  return left > 0 ? `Room for ${left} carry-on${left === 1 ? '' : 's'}` : 'Checking all carry-ons';
}

/** Oversized bags count as large, because some passengers hide one. */
function smallAndLarge(crowd: Passenger[]): [small: number, large: number] {
  const small = crowd.filter((p) => p.carryOn?.size === 1).length;
  return [small, crowd.filter((p) => p.carryOn).length - small];
}

/** The carry-ons this crowd brought, next to what the bins hold. */
export function bagRoomText({ crowd, world: { bins } }: Flight): string {
  const [small, large] = smallAndLarge(crowd);
  const hold = (size: number) => bins.reduce((sum, bin) => sum + Math.floor(bin.capacity / size), 0);
  return `${small} small and ${large} large. The bins hold ${hold(1)} small or ${hold(2)} large. A large one takes two spaces.`;
}

/** What the gate board says about the bins. */
export function stowedText({ flight, passengers }: Sim): string {
  const [small, large] = smallAndLarge(flight.crowd.filter((p) => passengers[p.id].bag === 'bin'));
  return `Stowed ${small} small, ${large} large`;
}

export function bagsText({ sizer, carryOnLimit, ownRowOnly }: BagRules): string {
  const rules = [sizer && 'measured', carryOnLimit !== null && `limit ${carryOnLimit}`, ownRowOnly && 'own row only'];
  return `Bags: ${rules.filter(Boolean).join(', ') || 'no rules set'}`;
}
