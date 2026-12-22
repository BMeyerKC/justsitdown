import type { Jam, JamCause, Passenger, Recap, Sim } from './types.ts';
import { airlineMinutes } from './clock.ts';
import { MOOD } from './tuning.ts';
import { grievances, nameOf, type Grievance } from './voice.ts';

/** Combined delay below this (one airline minute) is not worth naming. */
const TRIVIAL_PERSON_SECONDS = 6;

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const people = (n: number): string => count(n, 'person', 'people');
const minutes = (watchSeconds: number): string =>
  count(Math.max(1, Math.round(airlineMinutes(watchSeconds))), 'airline minute');

const ONES = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth',
  'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth'];
const TENS = ['', '', 'twent', 'thirt', 'fort', 'fift', 'sixt', 'sevent', 'eight', 'ninet'];

function ordinal(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return n % 10 === 0 ? `${TENS[n / 10]}ieth` : `${TENS[Math.floor(n / 10)]}y-${ONES[n % 10]}`;
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
}

// ---------- Jams ----------

const DID: Record<JamCause, string> = {
  stowing: 'wrestled a bag into a bin',
  folding: 'folded a coat',
  forcingBag: 'tried to force a bag into a bin that disagreed',
  findingBin: 'went looking for a bin with space',
  bagToDoor: 'carried a bag back to the door',
  restroom: 'went to the restroom against the flow',
  seatShuffle: 'needed a seatmate to get up',
  sittingDown: 'took a while to sit down',
  slowWalking: 'set the walking pace',
  desk: 'took a while at the desk',
};

function worstJams(sim: Sim): Recap['jams'] {
  return sim.passengers
    .map(({ id }) => {
      const jams = sim.jams.filter((j) => j.passengerId === id);
      return { passengerId: id, jams, personSeconds: jams.reduce((sum, j) => sum + j.personSeconds, 0) };
    })
    .filter((j) => j.personSeconds >= TRIVIAL_PERSON_SECONDS)
    .sort((a, b) => b.personSeconds - a.personSeconds || a.passengerId - b.passengerId)
    .slice(0, 3)
    .map(({ passengerId, jams, personSeconds }) => {
      const victims = new Set(jams.flatMap((j) => j.victims)).size;
      const did = jams
        .filter((j) => j.personSeconds >= personSeconds / 4)
        .sort((a, b) => b.personSeconds - a.personSeconds)
        .slice(0, 2)
        .sort((a, b) => a.startedAt - b.startedAt)
        .map((j) => DID[j.cause])
        .join(', then ');
      const cost = `${victims === 1 ? '' : 'a combined '}${minutes(personSeconds)}`;
      return { passengerId, personSeconds, text: `${nameOf(sim.flight.crowd[passengerId])} ${did}, costing ${people(victims)} ${cost}` };
    });
}

// ---------- Angriest ----------

function boardingOrder(sim: Sim, p: Passenger): string {
  const { crowd } = sim.flight;
  const earlier = crowd.filter((o) => o.arrivesAt < p.arrivesAt).length;
  const tied = crowd.filter((o) => o.arrivesAt === p.arrivesAt).length > 1;
  const reached = tied && earlier === 0 ? 'was among the first at the gate' : `got to the gate ${ordinal(earlier + 1)}`;
  const { scannedAt } = sim.passengers[p.id];
  if (scannedAt === null) return `${reached}, never boarded`;
  const boarded = sim.passengers.filter((o) => o.scannedAt !== null && o.scannedAt < scannedAt).length;
  return boarded > earlier ? `${reached}, boarded ${ordinal(boarded + 1)}` : 'watched others go ahead in line';
}

function complaint(sim: Sim, p: Passenger, reason: Grievance): string {
  switch (reason) {
    case 'lineJumped': return boardingOrder(sim, p);
    case 'waiting': {
      const from = Math.max(p.arrivesAt, sim.flight.boardingOpensAt);
      return `waited ${minutes((sim.passengers[p.id].scannedAt ?? sim.t) - from)} at the gate`;
    }
    case 'blocked': {
      const worst = sim.jams
        .filter((j) => j.cause !== 'desk' && j.victims.includes(p.id))
        .sort((a, b) => b.personSeconds - a.personSeconds)[0];
      return worst ? `got stuck behind ${nameOf(sim.flight.crowd[worst.passengerId])}` : 'stood in a line that had stopped';
    }
    case 'confused': return 'could not work out which group was boarding';
    case 'bagTaken': return 'had a bag sent to the hold';
    case 'bagRejected': return 'had to carry a bag back to the door';
    case 'squeezed': return 'was squeezed past in the aisle';
    case 'climbedOver': return 'sat down, then had to get up again';
    case 'rushed': return 'had to run for it';
  }
}

function findAngriest(sim: Sim): Recap['angriest'] {
  const st = sim.passengers.reduce((worst, s) => (s.mood < worst.mood ? s : worst));
  const p = sim.flight.crowd[st.id];
  const why = grievances(st)
    .filter((g, i) => i === 0 || g.lost >= 1)
    .slice(0, 2)
    .map((g) => complaint(sim, p, g.reason))
    .join('; ');
  return { passengerId: st.id, mood: st.mood, text: `${p.seat.row}${p.seat.letter}, ${p.name}: ${why || 'no complaints, just a face'}` };
}

// ---------- Headline and hint ----------

type Outcome = Omit<Recap, 'headline' | 'hint' | 'angriest'>;

function headlineFor(sim: Sim, o: Outcome): string {
  const pick = (options: string[]) => options[(Math.abs(Math.round(o.spareSeconds)) + Math.round(o.averageMood)) % options.length];
  const worst = o.jams[0] && nameOf(sim.flight.crowd[o.jams[0].passengerId]);
  const standing = o.total - o.seatedCount;

  if (o.seatedCount === 0) return pick(['Nobody sat down.', 'The plane was ready, and nobody ever sat in it.']);
  if (!o.allSeated) {
    return pick([
      `The flight was called off with ${people(standing)} still not sitting down.`,
      `${people(o.seatedCount)} sat down, which was not all of them.`,
    ]);
  }
  if (!o.onTime) {
    return pick([
      `Everyone sat down, ${minutes(-o.spareSeconds)} after the plane was meant to leave.`,
      `The plane left ${minutes(-o.spareSeconds)} late and everyone knows why.`,
      worst ? `The plane left late, and ${worst} would like to move on.` : 'The plane left late, for no single reason.',
    ]);
  }
  if (!o.passed) return pick(['On time, and nobody is speaking to you.', 'The plane left on time, full of people writing reviews.']);
  if (o.stars === 3) return pick(['Early, seated and almost cheerful, which makes the crew suspicious.', 'Everyone sat down, and some of them would do it again.']);
  if (o.spareSeconds >= sim.flight.starSpareSeconds) return pick(['Fast, if not friendly.', 'Everyone sat down early and in a bit of a mood.']);
  if (o.averageMood >= sim.flight.starMood) return pick(['Everyone was happy, and the pilot was looking at a watch.', 'A lovely boarding, and quite a long one.']);
  return pick(['Everyone sat down in the end.', worst ? `Everyone is seated, including ${worst}, eventually.` : 'It was a boarding, and now it is over.']);
}

type Problem = 'bins' | 'oversized' | 'frontFirst' | 'bunching' | 'seatmates' | 'slow' | 'desk' | 'lineJumps' | 'confusion' | 'bagsTaken';

function problemOf(sim: Sim, jam: Jam): Problem | null {
  const { crowd } = sim.flight;
  const p = crowd[jam.passengerId];
  switch (jam.cause) {
    case 'findingBin': return 'bins';
    case 'forcingBag':
    case 'bagToDoor': return p.carryOn?.size === 3 ? 'oversized' : 'bins';
    case 'seatShuffle': return 'seatmates';
    case 'slowWalking': return 'slow';
    case 'desk': return 'desk';
    case 'restroom': return null; // no rule can prevent it, so a nudge would only mislead
    case 'stowing':
    case 'folding':
    case 'sittingDown': {
      const deeper = jam.victims.filter((id) => crowd[id].seat.row > p.seat.row).length;
      return deeper * 2 > jam.victims.length ? 'frontFirst' : 'bunching';
    }
  }
}

function hintFor(sim: Sim, o: Outcome): string {
  if (o.stars === 3) {
    return sim.rulebook.cards.length > 1 ? 'That worked. See if it still works with one card fewer.' : 'That worked, so leave it alone.';
  }

  // A late flight is a matter of time only. Otherwise jams weigh double when they cost both time and mood.
  const moodShort = o.onTime && o.averageMood < (o.passed ? sim.flight.starMood : sim.flight.moodFloor);
  const jamWeight = Number(o.spareSeconds < sim.flight.starSpareSeconds) + Number(moodShort);
  const size = new Map<Problem, number>();
  const add = (problem: Problem, amount: number) => size.set(problem, (size.get(problem) ?? 0) + amount);
  for (const jam of sim.jams) {
    const problem = problemOf(sim, jam);
    if (problem) add(problem, jam.personSeconds * jamWeight);
  }
  const all = sim.passengers.map(grievances);
  const upset = (reason: Grievance) => all.filter((list) => list.some((g) => g.reason === reason)).length;
  if (moodShort) {
    // Mood is converted to the seconds of standing in the aisle that would hurt as much, to compare it with jams.
    for (const { reason, lost } of all.flat()) {
      const seconds = lost / -MOOD.blockedPerSecond;
      if (reason === 'lineJumped') add('lineJumps', seconds);
      if (reason === 'confused') add('confusion', seconds);
      if (reason === 'bagTaken') add('bagsTaken', seconds);
    }
  }

  const groups = sim.plan.groups.length;
  const [worst, amount] = [...size].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  if (worst === null || amount < TRIVIAL_PERSON_SECONDS) return 'Nothing jammed for long on board, so look at how the time went at the gate.';
  switch (worst) {
    case 'bins': return 'The bins ran out of room before the passengers ran out of bags.';
    case 'oversized': return 'Some of those bags were never going to fit, and the aisle was the worst place to find out.';
    case 'frontFirst': return 'People in the front rows kept stopping while the back rows stood behind them.';
    case 'bunching': return 'Too many people needed the same few rows at once, so they stowed bags one at a time.';
    case 'seatmates': return 'People already sitting on the aisle kept getting up for people by the window.';
    case 'slow': return 'The aisle moves at the pace of whoever is in front, so look at who was behind.';
    case 'desk':
      return upset('bagTaken') >= upset('confused')
        ? 'Dealing with bags at the desk stopped the line for a moment each time, and the moments added up.'
        : `The line kept stopping while someone learned it was not their group yet, with ${count(groups, 'group')} to choose from.`;
    case 'lineJumps': return `${people(upset('lineJumped'))} watched a later arrival board first, and took it personally.`;
    case 'confusion': return `${people(upset('confused'))} lost track of which group was boarding, with ${count(groups, 'group')} to choose from.`;
    case 'bagsTaken': return `${people(upset('bagTaken'))} had a bag taken at the gate, and that is a lot of grudges.`;
  }
}

/** Call once sim.finishedAt is set. */
export function buildRecap(sim: Sim): Recap {
  const { flight, passengers } = sim;
  const total = passengers.length;
  const sat = passengers.flatMap((p) => p.seatedAt ?? []);
  const allSeated = sat.length === total;
  const spareSeconds = flight.departsAt - (allSeated ? Math.max(...sat) : (sim.finishedAt ?? sim.t));
  const onTime = allSeated && spareSeconds >= 0;
  const averageMood = passengers.reduce((sum, p) => sum + p.mood, 0) / total;
  const passed = onTime && averageMood >= flight.moodFloor;
  const extra = Number(spareSeconds >= flight.starSpareSeconds) + Number(averageMood >= flight.starMood);

  const outcome: Outcome = {
    passed,
    stars: passed ? ((1 + extra) as 1 | 2 | 3) : 0,
    onTime,
    allSeated,
    seatedCount: sat.length,
    total,
    spareSeconds,
    averageMood,
    moodFloor: flight.moodFloor,
    jams: worstJams(sim),
  };
  return { ...outcome, angriest: findAngriest(sim), headline: headlineFor(sim, outcome), hint: hintFor(sim, outcome) };
}
