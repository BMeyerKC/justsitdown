const HOUR = 3_600_000;

/** The finished and unfinished boardings of one crowd on one flight. */
export async function readBoardings(db, flight, seed) {
  const found = await db.collection('boardings')
    .where('flight', '==', flight).where('seed', '==', seed).where('dialsChanged', '==', false)
    .select('visitId', 'cards', 'result.passed', 'result.spareSeconds', 'result.averageMood')
    .limit(5000) // shortcut: ids are random, so past this it is a fair sample. Keep running totals when the reads cost too much
    .get();
  return found.docs.map((doc) => doc.data());
}

/** How many visits reached each whole number, counting each visit's best. Holds nothing about any one visit. */
export function tally(boardings) {
  const best = { time: new Map(), mood: new Map(), cards: new Map() };
  const keep = (score, visit, value, better) => best[score].set(visit, better(value, best[score].get(visit) ?? value));
  for (const { visitId, cards, result } of boardings) {
    // Anyone can post a result, so leave out what no boarding could reach.
    if (!result || Math.abs(result.spareSeconds) > 9999 || result.averageMood < 0 || result.averageMood > 100) continue;
    keep('time', visitId, Math.floor(result.spareSeconds), Math.max);
    keep('mood', visitId, Math.floor(result.averageMood), Math.max);
    if (result.passed) keep('cards', visitId, cards.length, Math.min);
  }
  return Object.fromEntries(Object.entries(best).map(([score, visits]) => {
    const counts = {};
    for (const value of visits.values()) counts[value] = (counts[value] ?? 0) + 1;
    return [score, counts];
  }));
}

/** Answers from memory for an hour, because every fresh answer is paid for by the boarding. */
export function createScores(read, now = Date.now) {
  const kept = new Map();
  return (flight, seed) => {
    const key = `${flight} ${seed}`;
    const before = kept.get(key);
    if (before && now() - before.at < HOUR) return before.scores;
    if (kept.size >= 100) kept.clear(); // made-up flights must not fill the memory
    const scores = read(flight, seed).then(tally);
    kept.set(key, { at: now(), scores });
    scores.catch(() => kept.delete(key));
    return scores;
  };
}
