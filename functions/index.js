import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/https';
import { createHandler } from './handler.js';
import { createProgressHandler, progressPath, syncProgress } from './progress.js';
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

export const progress = onRequest(
  { region: 'us-central1', maxInstances: 2 },
  createProgressHandler({
    // `true` also asks whether the account still exists, so that another device cannot bring back deleted progress.
    verify: async (token) => (await getAuth().verifyIdToken(token, true)).uid,
    sync: (uid, sent) => syncProgress(db, uid, sent, FieldValue.serverTimestamp()),
    // The sign-in goes last: while it is there, the player can try again.
    remove: async (uid) => {
      await db.doc(progressPath(uid)).delete();
      await getAuth().deleteUser(uid);
    },
  }),
);
