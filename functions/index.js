import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/https';
import { createHandler } from './handler.js';
import { createScores, readBoardings } from './scores.js';
import { saveBoarding } from './store.js';

initializeApp();
const db = getFirestore();

// Few instances, so that a flood of requests costs less. It does not cap the bill: every valid boarding is still a paid write.
export const boardings = onRequest(
  { region: 'us-central1', maxInstances: 2 },
  createHandler(
    (record, country) => saveBoarding(db, record, country, FieldValue.serverTimestamp()),
    createScores((flight, seed) => readBoardings(db, flight, seed)),
  ),
);
