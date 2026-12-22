// Checks what a browser sent, before anything is saved. Anyone can post here, so only exact, known shapes pass.
// When the rules in src/sim/types.ts gain a new kind, add it here and deploy the function before the game.

const bool = (v) => typeof v === 'boolean';
const number = (v) => Number.isFinite(v);
const text = (max) => (v) => typeof v === 'string' && v.length <= max;
const matching = (pattern) => (v) => typeof v === 'string' && pattern.test(v);
const oneOf = (...values) => (v) => values.includes(v);
const list = (min, max, item) => (v) => Array.isArray(v) && v.length >= min && v.length <= max && v.every(item);
/** An object with exactly these fields. */
const shape = (fields) => {
  const keys = Object.keys(fields);
  return (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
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

const start = {
  id: uuid,
  visitId: uuid,
  version: matching(/^[\w.+-]{1,30}$/),
  flight: matching(/^[\w-]{1,30}$/),
  seed: number,
  cards: list(0, 10, shape({ who: list(1, 2, selector), action })),
  bags: shape({ sizer: bool, carryOnLimit: typed, ownRowOnly: bool }),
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
