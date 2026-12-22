// Boards the regional flight with a range of rulebooks and prints how each went, then repeats them on other crowds
// to show whether the ranking is luck, and times the stress flight. Use it to see what a tuning change does.
// Run: npm run playtest, or npm run playtest -- monday for another puzzle (first, family, regional, monday or holiday)
import { airlineMinutes } from '../src/sim/clock.ts';
import { createSim, stepSim } from '../src/sim/engine.ts';
import { puzzles, stressFlight } from '../src/sim/flights.ts';
import { buildRecap } from '../src/sim/recap.ts';
import { emptyRulebook } from '../src/sim/rules.ts';
import type { BagRules, CardAction, Flight, Rulebook, Selector } from '../src/sim/types.ts';

const book = (cards: [Selector[], CardAction][], bags: Partial<BagRules> = {}): Rulebook => ({
  cards: cards.map(([who, action], i) => ({ id: String(i), who, action })),
  bags: { ...emptyRulebook().bags, ...bags },
});
const group = (n: number): CardAction => ({ kind: 'group', group: n });
const rows = (from: number, to: number): Selector => ({ kind: 'rows', from, to });
const window: Selector = { kind: 'seatKind', seatKind: 'window' };
const odd: Selector = { kind: 'rowParity', parity: 'odd' };
const even: Selector = { kind: 'rowParity', parity: 'even' };
const early: Selector = { kind: 'early' };
const kids: Selector = { kind: 'trait', trait: 'withKids' };
const slow: Selector = { kind: 'trait', trait: 'needsTime' };
const first: CardAction = { kind: 'first' };

const allBooks: Record<string, Rulebook> = {
  'no cards': book([]),
  // The same rows as the example in the rulebook editor.
  'back to front': book([[[rows(9, 13)], group(1)], [[rows(6, 8)], group(2)], [[rows(1, 5)], group(3)]]),
  'front to back': book([[[rows(1, 4)], group(1)], [[rows(5, 8)], group(2)], [[rows(9, 13)], group(3)]]),
  'windows first': book([[[window], group(1)]]),
  'reverse pyramid': book([[[window, rows(7, 13)], group(1)], [[window], group(2)], [[rows(7, 13)], group(3)]]),
  'windows odd/even': book([[[window, odd], group(1)], [[window, even], group(2)], [[odd], group(3)]]),
  'early first': book([[[early], group(1)]]),
  'flyers first': book([[[{ kind: 'trait', trait: 'frequentFlyer' }], first]]),
  'kids + slow first': book([[[kids], first], [[slow], first]]),
  'sizer': book([], { sizer: true }),
  'limit 25': book([], { carryOnLimit: 25 }),
  'own row only': book([], { ownRowOnly: true }),
  '5-card muddle': book([
    [[{ kind: 'trait', trait: 'frequentFlyer' }], first], [[kids], group(1)], [[window, odd], group(2)],
    [[{ kind: 'bag', bag: 'none' }], group(3)], [[rows(8, 13)], group(4)],
  ]),
  'windows + sizer': book([[[window], group(1)]], { sizer: true }),
  'early + limit 30': book([[[early], group(1)]], { carryOnLimit: 30 }),
  'early + sizer + limit 30': book([[[early], group(1)]], { sizer: true, carryOnLimit: 30 }),
  'early windows + sizer': book([[[window, early], group(1)], [[early], group(2)]], { sizer: true }),
};

function play(flight: Flight, rulebook: Rulebook) {
  const sim = createSim(flight, rulebook);
  let spokeAt = 0;
  let quiet = 0; // longest stretch without a new speech bubble or announcement
  while (sim.finishedAt === null) {
    const before = [sim.announcement, ...sim.passengers.map((p) => p.bubble)];
    stepSim(sim);
    if (sim.finishedAt === null && [sim.announcement, ...sim.passengers.map((p) => p.bubble)].every((b, i) => b === before[i])) continue;
    quiet = Math.max(quiet, sim.t - spokeAt);
    spokeAt = sim.t;
  }
  return {
    sim,
    recap: buildRecap(sim),
    quiet,
    lowest: Math.min(...sim.passengers.map((p) => p.mood)),
    rejected: sim.events.filter((e) => e.type === 'bagRejected').length,
    lost: airlineMinutes(sim.jams.reduce((sum, j) => sum + j.personSeconds, 0)),
  };
}

const wanted = process.argv[2] ?? 'regional';
const build = puzzles.find((b) => b().id === wanted);
if (!build) throw new Error(`There is no puzzle called ${wanted}. Try ${puzzles.map((b) => b().id).join(', ')}.`);
const flight = build();
// Leaves out what this gate does not offer.
const books = Object.fromEntries(Object.entries(allBooks).filter(([, { cards, bags }]) =>
  cards.length <= flight.maxCards && Object.entries(bags).every(([rule, on]) => !on || flight.bagRules.includes(rule as keyof BagRules))));
console.log(
  `${flight.name}: watched from 0 to ${flight.departsAt} s. Mood floor ${flight.moodFloor}, stars at mood ${flight.starMood}` +
  ` and ${airlineMinutes(flight.starSpareSeconds).toFixed(1)} airline minutes to spare.\n`,
);
console.log('rulebook               done s  spare min  mood  low  stars  rejected  lost p-min  quiet s  biggest jam');
for (const [name, rulebook] of Object.entries(books)) {
  const { sim, recap, lowest, rejected, lost, quiet } = play(flight, rulebook);
  console.log(
    name.padEnd(22), sim.finishedAt!.toFixed(0).padStart(6), airlineMinutes(recap.spareSeconds).toFixed(1).padStart(10),
    recap.averageMood.toFixed(1).padStart(5), lowest.toFixed(0).padStart(4), '*'.repeat(recap.stars).padStart(6),
    String(rejected).padStart(9), lost.toFixed(0).padStart(11), quiet.toFixed(1).padStart(8), '', recap.jams[0]?.text ?? '-',
  );
}

const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
console.log(`\nThe same rulebooks on ${seeds.length} other crowds`);
console.log('rulebook               spare min (worst..best)  mood  stars per crowd');
for (const [name, rulebook] of Object.entries(books)) {
  const recaps = seeds.map((seed) => play(build(seed), rulebook).recap);
  const spare = recaps.map((r) => airlineMinutes(r.spareSeconds)).sort((a, b) => a - b);
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  console.log(
    name.padEnd(22), `${mean(spare).toFixed(1).padStart(6)} (${spare[0].toFixed(1)}..${spare[spare.length - 1].toFixed(1)})`.padEnd(24),
    mean(recaps.map((r) => r.averageMood)).toFixed(1).padStart(5), '', recaps.map((r) => r.stars).join(' '),
  );
}

const stress = createSim(stressFlight(), emptyRulebook());
const start = performance.now();
let steps = 0;
for (; stress.finishedAt === null; steps++) stepSim(stress);
const each = (performance.now() - start) / steps;
console.log(`\nstress flight: ${stress.seatedCount} seated at ${stress.finishedAt?.toFixed(0)} s, ${each.toFixed(3)} ms per step over ${steps} steps`);
