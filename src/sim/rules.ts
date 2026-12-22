import type { BoardingPlan, CardAction, Flight, Passenger, RuleCard, Rulebook, Selector } from './types.ts';

export function emptyRulebook(): Rulebook {
  return { cards: [], bags: { sizer: false, carryOnLimit: null, ownRowOnly: false } };
}

export function matches(_selector: Selector, _p: Passenger, _flight: Flight): boolean {
  throw new Error('not built');
}

/** Who each card would apply to once higher cards have claimed theirs. Same order as rulebook.cards. */
export function cardReach(_rulebook: Rulebook, _flight: Flight): number[][] {
  throw new Error('not built');
}

export function compileRulebook(_rulebook: Rulebook, _flight: Flight): BoardingPlan {
  throw new Error('not built');
}

/** Plain-English problems, e.g. a card that applies to nobody. Empty when fine. */
export function rulebookWarnings(_rulebook: Rulebook, _flight: Flight): string[] {
  throw new Error('not built');
}

export function describeSelector(_selector: Selector): string {
  throw new Error('not built');
}

export function describeAction(_action: CardAction): string {
  throw new Error('not built');
}

export function describeCard(_card: RuleCard): string {
  throw new Error('not built');
}
