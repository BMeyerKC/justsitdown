// Turns saved boardings into one HTML page. See scripts/boardings.ts.
import { airlineMinutes } from '../src/sim/clock.ts';
import { puzzles } from '../src/sim/flights.ts';
import { bagsText, describeCard } from '../src/sim/rules.ts';
import type { Recap, Rulebook, RuleCard } from '../src/sim/types.ts';

/** What functions/store.js saves, without the fields the page does not show. */
export interface Boarding {
  visitId: string;
  version: string;
  flight: string;
  cards: Omit<RuleCard, 'id'>[];
  bags: Rulebook['bags'];
  dialsChanged: boolean;
  timeZone: string;
  country: string | null;
  startedAt: string | null; // null when only the end arrived
  finishedAt?: string;
  result?: Pick<Recap, 'passed' | 'stars' | 'spareSeconds' | 'averageMood' | 'seatedCount' | 'total' | 'jams' | 'angriest'>;
}

/** A value from Firestore's REST API, such as { integerValue: '3' }, as a plain one. */
export function plain(value: Record<string, any>): unknown {
  const [[kind, v]] = Object.entries(value);
  if (kind === 'mapValue') return Object.fromEntries(Object.entries<any>(v.fields ?? {}).map(([key, field]) => [key, plain(field)]));
  if (kind === 'arrayValue') return (v.values ?? []).map(plain);
  return kind === 'integerValue' ? Number(v) : v;
}

/** Anyone can post a boarding, so all text from one goes through this. */
const esc = (text: unknown) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;'); // enough between tags, where all of it goes
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const flightNames = new Map(puzzles.map((build) => build()).map(({ id, name }) => [id, name]));

function row(b: Boarding): string {
  const { result: r } = b;
  const at = b.startedAt ?? b.finishedAt;
  const minutes = r && airlineMinutes(Math.abs(r.spareSeconds)).toFixed(1);
  const outcome = !r ? 'Not finished' : r.passed ? `Passed, ${r.stars} of 3 stars` : 'Not passed';
  const more = [
    bagsText(b.bags),
    ...(r ? [
      `Seated: ${r.seatedCount} of ${r.total}`,
      ...r.jams.map((jam) => `Jam: ${jam.text}`),
      `Angriest: ${r.angriest.text}. Mood ${Math.floor(r.angriest.mood)}`,
    ] : []),
    `Time zone: ${b.timeZone || 'unknown'}`,
    `Version ${b.version}`,
    ...(b.dialsChanged ? ['Console dials were changed'] : []),
  ];
  const list = (tag: string, items: string[]) => `<${tag}>${items.map((item) => `<li>${esc(item)}</li>`).join('')}</${tag}>`;
  return `<tr>
<td>${at ? esc(new Date(at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })) : 'Unknown'}</td>
<td>${esc(flightNames.get(b.flight) ?? b.flight)}</td>
<td class="${!r ? '' : r.passed ? 'passed' : 'missed'}">${outcome}</td>
<td>${r ? `${minutes} min ${r.spareSeconds < 0 ? 'late' : 'to spare'}` : ''}</td>
<td>${r ? Math.floor(r.averageMood) : ''}</td>
<td>${esc(b.country ?? 'Unknown')}</td>
<td>${b.cards.length ? list('ol', b.cards.map(describeCard)) : 'No cards'}<details><summary>More</summary>${list('ul', more)}</details></td>
</tr>`;
}

export function boardingsPage(boardings: Boarding[]): string {
  const distinct = (values: unknown[]) => new Set(values.filter(Boolean)).size;
  const totals = `Newest ${count(boardings.length, 'boarding')}: ${count(distinct(boardings.map((b) => b.visitId)), 'visit')}, `
    + `${boardings.filter((b) => b.result).length} finished, ${count(distinct(boardings.map((b) => b.country)), 'country', 'countries')}`;
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Boardings: Just Sit Down</title>
<style>
body { margin: 0; padding: 24px; background: #f4f8fa; color: #1c2b4a; font: 15px/1.45 B612, system-ui, sans-serif; }
h1 { margin: 0; }
.table { overflow-x: auto; background: #fff; border: 2.5px solid; border-radius: 10px; }
table { width: 100%; border-collapse: collapse; }
th { background: #ffc72c; }
th, td { padding: 10px 14px; text-align: left; vertical-align: top; }
td { border-top: 1px solid #c9d3dc; }
td:last-child { min-width: 300px; }
ol, ul { margin: 0; padding-left: 20px; }
summary { cursor: pointer; color: #52607c; }
.passed { color: #1f6b41; font-weight: 700; }
.missed { color: #b8320f; font-weight: 700; }
</style>
<h1>Boardings</h1>
${boardings.length ? `<p>${totals}</p>
<div class="table"><table>
<thead><tr>${['When', 'Flight', 'Result', 'Time', 'Mood', 'Country', 'Rules'].map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead>
<tbody>${boardings.map(row).join('\n')}</tbody>
</table></div>` : '<p>No boardings saved yet.</p>'}
</html>
`;
}
