import { expect, it } from 'vitest';
import { boardingsPage, plain, type Boarding } from './boardingsPage.ts';

const unfinished: Boarding = {
  visitId: 'a', version: '0.3.0', flight: 'regional', country: null, timeZone: 'Europe/Berlin', startedAt: '2026-12-22T20:00:00Z', dialsChanged: false,
  cards: [{ who: [{ kind: 'seatKind', seatKind: 'window' }], action: { kind: 'group', group: 2 } }],
  bags: { sizer: true, carryOnLimit: null, ownRowOnly: false },
};
const finished: Boarding = {
  ...unfinished, country: 'US',
  result: {
    passed: true, stars: 2, spareSeconds: 6, averageMood: 71.9, seatedCount: 19, total: 19,
    jams: [{ passengerId: 1, name: 'Sam', text: 'Sam blocked the aisle', personSeconds: 9 }],
    angriest: { passengerId: 4, name: 'Kim', mood: 12.5, text: 'Kim was passed twice' },
  },
};

it('turns Firestore values into plain ones', () => {
  expect(plain({ mapValue: { fields: {
    n: { integerValue: '3' }, d: { doubleValue: 1.5 }, s: { stringValue: '' }, b: { booleanValue: false }, none: { nullValue: null },
    at: { timestampValue: '2026-12-22T20:00:00Z' }, list: { arrayValue: { values: [{ integerValue: '0' }] } }, empty: { arrayValue: {} }, bare: { mapValue: {} },
  } } })).toEqual({ n: 3, d: 1.5, s: '', b: false, none: null, at: '2026-12-22T20:00:00Z', list: [0], empty: [], bare: {} });
});

it('shows the totals, the rules in words and how it went', () => {
  const page = boardingsPage([finished, unfinished]);
  for (const text of [
    'Newest 2 boardings: 1 visit, 1 finished, 1 country', 'Flight 218 to Omaha', 'Window seats board in Group 2', 'Bags: measured',
    'Passed, 2 of 3 stars', 'Not finished', 'Sam blocked the aisle', 'Kim was passed twice', '>71<',
  ]) expect(page).toContain(text);
});

it('escapes text sent by strangers', () => {
  const bad = '<img src=x onerror="alert(1)">';
  const page = boardingsPage([{
    ...finished, timeZone: bad, version: bad, flight: bad, country: bad,
    result: { ...finished.result!, jams: [{ passengerId: 1, name: bad, text: bad, personSeconds: 1 }], angriest: { passengerId: 1, name: bad, mood: 1, text: bad } },
  }]);
  expect(page).not.toContain('<img');
  expect(page).toContain('&lt;img');
});

it('copes with no boardings, and with one whose start was lost', () => {
  expect(boardingsPage([])).toContain('No boardings saved yet');
  expect(boardingsPage([{ ...finished, startedAt: null, finishedAt: '2026-12-22T20:05:00Z' }])).not.toContain('Invalid Date');
});
