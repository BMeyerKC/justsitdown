import { parseRecord } from './record.js';

const MAX_BYTES = 8192;

/** GET: how everyone did on one flight. Firebase Hosting keeps the answer too, so most requests never get here. */
async function answerScores(scores, { flight, seed }, res) {
  const text = (v, pattern) => typeof v === 'string' && pattern.test(v); // a repeated parameter arrives as a list
  if (!text(flight, /^[\w-]{1,30}$/) || !text(seed, /^-?\d{1,15}$/)) return void res.status(400).end();
  try {
    const counts = await scores(flight, Number(seed));
    res.set('Cache-Control', 'public, max-age=3600').json(counts);
  } catch (error) {
    console.error('Could not read the scores', error);
    res.status(500).end();
  }
}

export const createHandler = (save, scores) => async (req, res) => {
  if (req.method === 'GET') return answerScores(scores, req.query, res);
  if (req.method !== 'POST') return void res.set('Allow', 'GET, POST').status(405).end();
  if (req.rawBody?.length > MAX_BYTES) return void res.status(413).end();
  const record = parseRecord(req.body);
  if (!record) {
    console.warn('Refused a boarding that functions/record.js does not know');
    return void res.status(400).end();
  }
  const country = req.get('x-country-code');
  try {
    await save(record, /^[A-Z]{2}$/.test(country) ? country : null);
    res.status(204).end();
  } catch (error) {
    console.error('Could not save a boarding', error); // never the request, which holds the IP address
    res.status(500).end();
  }
};
