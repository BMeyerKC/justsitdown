// Keeps a signed-in player's stars and rulebooks. The sign-in token says whose they are.
import { flightId, isObject, savedRules } from './record.js';

const MAX_BYTES = 32_768;
const MAX_FLIGHTS = 50;
/** The sign-in is no good. Anything else that goes wrong is ours. */
const REFUSED = new Set(['id-token-expired', 'id-token-revoked', 'argument-error', 'user-not-found', 'user-disabled'].map((code) => `auth/${code}`));

/** The progress in a request, or null. One damaged entry is left out, so that it cannot keep the rest from being saved. */
export function parseProgress(body, now) {
  if (!isObject(body) || Object.keys(body).length !== 2 || !isObject(body.stars) || !isObject(body.rulebooks)) return null;
  const known = (entries, check) => Object.entries(entries).filter(([id, value]) => flightId(id) && check(value)).slice(0, MAX_FLIGHTS);
  return {
    stars: Object.fromEntries(known(body.stars, (n) => [1, 2, 3].includes(n))),
    rulebooks: Object.fromEntries(known(body.rulebooks, savedRules).map(([id, rules]) => [id, { ...rules, at: Math.min(rules.at, now) }])),
  };
}

const pick = (a, b, isBetter) => {
  const best = new Map(Object.entries(a));
  for (const [id, value] of Object.entries(b)) if (!best.has(id) || isBetter(value, best.get(id))) best.set(id, value);
  return Object.fromEntries(best);
};

/** The most stars and the latest rulebook of each flight. src/ui/progress.ts does the same. */
export const merge = (a, b) => ({
  stars: pick(a.stars, b.stars, (x, y) => x > y),
  rulebooks: pick(a.rulebooks, b.rulebooks, (x, y) => x.at > y.at),
});

export const progressPath = (uid) => `progress/${uid}`;

/** Adds this progress to what the account has, and returns both together. */
export function syncProgress(db, uid, progress, savedAt) {
  const ref = db.doc(progressPath(uid));
  return db.runTransaction(async (transaction) => {
    const before = (await transaction.get(ref)).data();
    const merged = before ? merge(before, progress) : progress;
    transaction.set(ref, { ...merged, savedAt });
    return merged;
  });
}

export const createProgressHandler = ({ verify, sync, remove }) => async (req, res) => {
  if (req.method !== 'POST' && req.method !== 'DELETE') return void res.set('Allow', 'POST, DELETE').status(405).end();
  const token = /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1];
  if (!token) return void res.status(401).end();
  if (req.rawBody?.length > MAX_BYTES) return void res.status(413).end();
  try {
    const uid = await verify(token);
    if (req.method === 'DELETE') {
      await remove(uid);
      return void res.status(204).end();
    }
    const progress = parseProgress(req.body, Date.now());
    if (!progress) return void res.status(400).end();
    res.json(await sync(uid, progress));
  } catch (error) {
    if (REFUSED.has(error.code)) return void res.status(401).end();
    console.error('Could not reach the saved progress', error); // never the request, which holds the token
    res.status(500).end();
  }
};
