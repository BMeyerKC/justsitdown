// Checks what a browser sent, before anything is saved. Anyone can post here, so only exact, known shapes pass.
// When the rules in src/sim/types.ts gain a new kind, add it here and deploy the function before the game.

const bool = (v) => typeof v === 'boolean';
const number = (v) => Number.isFinite(v);
const text = (max) => (v) => typeof v === 'string' && v.length <= max;
const matching = (pattern) => (v) => typeof v === 'string' && pattern.test(v);
const oneOf = (...values) => (v) => values.includes(v);
const list = (min, max, item) => (v) => Array.isArray(v) && v.length >= min && v.length <= max && v.every(item);
export const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
/** An object with exactly these fields. */
const shape = (fields) => {
  const keys = Object.keys(fields);
  return (v) => isObject(v)
    && Object.keys(v).length === keys.length && keys.every((key) => Object.hasOwn(v, key) && fields[key](v[key]));
};
const anyOf = (...checks) => (v) => checks.some((check) => check(v));

const uuid = matching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
/** A number box in the game. A blank one arrives as null. */
const typed = (v) => v === null || (number(v) && v >= 0 && v <= 999);

const selector = anyOf(
  shape({ kind: oneOf('everyone', 'early') }),
  shape({ kind: oneOf('rows'), from: typed, to: typed }),
  shape({ kind: oneOf('cabin'), cabin: oneOf('first', 'economy') }),
  shape({ kind: oneOf('seatKind'), seatKind: oneOf('window', 'middle', 'aisle') }),
  shape({ kind: oneOf('rowParity'), parity: oneOf('odd', 'even') }),
  shape({ kind: oneOf('side'), side: oneOf('left', 'right') }),
  shape({ kind: oneOf('trait'), trait: oneOf('withKids', 'frequentFlyer', 'needsTime') }),
  shape({ kind: oneOf('bag'), bag: oneOf('none', 'any', 'big') }),
);
const action = anyOf(shape({ kind: oneOf('first', 'last') }), shape({ kind: oneOf('group'), group: typed }));
export const flightId = matching(/^[\w-]{1,30}$/);
const cards = list(0, 10, shape({ who: list(1, 2, selector), action }));
const bags = shape({ sizer: bool, carryOnLimit: typed, ownRowOnly: bool });

/** A rulebook in a player's saved progress. `at` is when they last boarded with it. */
export const savedRules = shape({ cards, bags, at: number });
/** A rulebook that a player chose to keep, with how it did once that is known. */
export const savedRulebook = shape({
  cards, bags, at: number,
  result: anyOf((v) => v === null, shape({ stars: oneOf(0, 1, 2, 3), spareSeconds: number, averageMood: number })),
});

const start = {
  id: uuid,
  visitId: uuid,
  version: matching(/^[\w.+-]{1,30}$/),
  flight: flightId,
  seed: number,
  cards,
  bags,
  dialsChanged: bool,
  timeZone: text(60),
};
const result = shape({
  passed: bool,
  stars: oneOf(0, 1, 2, 3),
  spareSeconds: number,
  averageMood: number,
  seatedCount: number,
  total: number,
  jams: list(0, 3, shape({ passengerId: number, name: text(60), text: text(300), personSeconds: number })),
  angriest: shape({ passengerId: number, name: text(60), mood: number, text: text(300) }),
});
const record = anyOf(shape(start), shape({ ...start, result }));

/** The record when it is one the game could have sent, otherwise null. */
export const parseRecord = (body) => (record(body) ? body : null);
