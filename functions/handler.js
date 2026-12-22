import { parseRecord } from './record.js';

const MAX_BYTES = 8192;

export const createHandler = (save) => async (req, res) => {
  if (req.method !== 'POST') return void res.set('Allow', 'POST').status(405).end();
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
