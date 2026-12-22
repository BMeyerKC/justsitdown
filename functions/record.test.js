import { describe, expect, it } from 'vitest';
import { createBoardingLog } from '../src/boardingLog.ts';
import { createSim, runToEnd } from '../src/sim/engine.ts';
import { puzzles } from '../src/sim/flights.ts';
import { buildRecap } from '../src/sim/recap.ts';
import { parseRecord } from './record.js';

const start = () => ({
  id: '3f0c8f0e-6b1f-4d0c-9d5e-0a4f6c1b2a3d',
  visitId: 'b7a1c2d3-1111-4222-8333-abcdefabcdef',
  version: '0.3.0',
  flight: 'regional',
  seed: 1015,
  cards: [{ who: [{ kind: 'early' }], action: { kind: 'group', group: 1 } }],
  bags: { sizer: true, carryOnLimit: 30, ownRowOnly: false },
  dialsChanged: false,
  timeZone: 'America/Chicago',
});
const jam = () => ({ passengerId: 3, name: 'Pat', text: 'Pat folded a coat.', personSeconds: 41.5 });
const result = () => ({
  passed: true, stars: 2, spareSeconds: -3.5, averageMood: 71.2, seatedCount: 50, total: 50,
  jams: [jam()], angriest: { passengerId: 4, name: 'Sam', mood: 12, text: 'Sam was passed twice.' },
});
const end = () => ({ ...start(), result: result() });
const card = (who, action = { kind: 'last' }) => ({ ...start(), cards: [{ who, action }] });

describe('parseRecord accepts', () => {
  it.each([
    ['a start', start()],
    ['an end', end()],
    ['no cards and no carry-on limit', { ...start(), cards: [], bags: { sizer: false, carryOnLimit: null, ownRowOnly: true } }],
    ['a blank row number', card([{ kind: 'rows', from: null, to: 7 }])],
    ['a blank group number', card([{ kind: 'everyone' }], { kind: 'group', group: null })],
    ...[
      { kind: 'cabin', cabin: 'first' }, { kind: 'cabin', cabin: 'economy' },
      { kind: 'everyone' }, { kind: 'rows', from: 1, to: 7 }, { kind: 'seatKind', seatKind: 'middle' }, { kind: 'rowParity', parity: 'odd' },
      { kind: 'side', side: 'left' }, { kind: 'trait', trait: 'needsTime' }, { kind: 'bag', bag: 'big' }, { kind: 'early' },
    ].map((selector) => [`the ${selector.kind} selector`, card([selector])]),
    ...[{ kind: 'first' }, { kind: 'group', group: 6 }, { kind: 'last' }].map((action) => [`the ${action.kind} action`, card([{ kind: 'early' }], action)]),
  ])('%s', (_, body) => expect(parseRecord(body)).toEqual(body));
});

describe('parseRecord rejects', () => {
  it.each([
    ...[undefined, null, 'text', 7, []].map((body) => [`${JSON.stringify(body)}`, body]),
    ...Object.keys(start()).map((key) => [`a missing ${key}`, (({ [key]: _, ...rest }) => rest)(start())]),
    ...Object.keys(result()).map((key) => [`a result without ${key}`, { ...start(), result: (({ [key]: _, ...rest }) => rest)(result()) }]),
    ['an unknown field', { ...start(), ip: '1.2.3.4' }],
    ['an unknown field in a card', { ...start(), cards: [{ ...start().cards[0], id: 'x' }] }],
    ['an unknown field in a selector', card([{ kind: 'early', extra: 1 }])],
    ['an unknown field in bags', { ...start(), bags: { ...start().bags, extra: 1 } }],
    ['an unknown field in the result', { ...start(), result: { ...result(), extra: 1 } }],
    ['an unknown field in a jam', { ...start(), result: { ...result(), jams: [{ ...jam(), extra: 1 }] } }],
    ['an id that is not a UUID', { ...start(), id: '../other' }],
    ['an unknown selector', card([{ kind: 'constructor' }])],
    ['an unknown trait', card([{ kind: 'trait', trait: 'hoverer' }])],
    ['an unknown action', card([{ kind: 'early' }], { kind: 'never' })],
    ['a selector value that is not text', card([{ kind: 'side', side: ['left'] }])],
    ['a card for nobody', card([])],
    ['three selectors', card([{ kind: 'early' }, { kind: 'early' }, { kind: 'early' }])],
    ['too many cards', { ...start(), cards: Array(11).fill(start().cards[0]) }],
    ['four stars', { ...start(), result: { ...result(), stars: 4 } }],
    ['too many jams', { ...start(), result: { ...result(), jams: Array(4).fill(jam()) } }],
    ['a very long text', { ...start(), result: { ...result(), jams: [{ ...jam(), text: 'x'.repeat(301) }] } }],
    ['a number that is not finite', { ...start(), seed: Infinity }],
    ['an empty result', { ...start(), result: null }],
  ])('%s', (_, body) => expect(parseRecord(body)).toBeNull());
});

it.each(puzzles.map((build) => [build().id, build]))('accepts what the game sends for %s, even with a blank row number', (_, build) => {
  const sent = [];
  const log = createBoardingLog('0.3.0', (body) => void sent.push(JSON.parse(body)));
  const flight = build();
  const rulebook = { cards: [{ id: '1', who: [{ kind: 'rows', from: NaN, to: 5 }], action: { kind: 'first' } }], bags: { sizer: true, carryOnLimit: 20, ownRowOnly: true } };
  const sim = createSim(flight, rulebook);
  log.started(flight, rulebook, false);
  runToEnd(sim);
  log.finished(buildRecap(sim), false);
  expect(sent).toHaveLength(2);
  for (const body of sent) expect(parseRecord(body)).toEqual(body);
  expect(Math.max(...sent.map((body) => JSON.stringify(body).length))).toBeLessThan(4096); // well under the function's limit
});
