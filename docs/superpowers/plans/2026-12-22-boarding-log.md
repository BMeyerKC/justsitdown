# Boarding Log Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Save every boarding on the live site, with its rules and outcome, to Firestore.

**Architecture:** The game posts a record to `/api/boardings` when a boarding starts and again when it ends. Firebase Hosting passes that to one Cloud Function, which validates the record and writes it to Firestore.

**Tech Stack:** The existing TypeScript, Vite and Vitest game; a plain JavaScript function on Node 24 with `firebase-functions` 7 and `firebase-admin` 14.

**Spec:** [2026-12-22-boarding-log-design.md](../specs/2026-12-22-boarding-log-design.md)

## Global Constraints

- Play never waits for saving, and a failed save shows the player nothing.
- Only production builds send. The `?stress` flight never does.
- Never put an IP address in a record or a log line.
- Reject bodies over 8 KB (8192 bytes) and any unknown field.
- A finished record never changes.
- No new dependency in the root `package.json`.
- Use GLOSSARY.md terms. Commits use `feat:`, `docs:` and so on, because release-please reads them.

## Review Focus

- A blank row number is `NaN` in the game and `null` in JSON: the record is accepted. (Task 1)
- `crypto.randomUUID` is missing on a plain-http address: play continues. (Task 2)
- The end arrives before the start: the result survives. (Task 1)
- Restarting mid-boarding: the new boarding gets a new ID and the old one stays unfinished. (Task 2)
- A dial is changed and then reset during a boarding: it is still marked. (Task 2)

## The record

Both sides use this shape. `result` is absent at the start.

```ts
{
  id: string; visitId: string;            // UUIDs
  version: string;                        // "0.3.0"
  flight: string; seed: number;           // Flight.id, Flight.seed
  cards: { who: Selector[]; action: CardAction }[]; // no card ids
  bags: BagRules;
  dialsChanged: boolean;
  timeZone: string;                       // "America/Chicago"
  result?: Pick<Recap, 'passed' | 'stars' | 'spareSeconds' | 'averageMood' | 'seatedCount' | 'total' | 'jams' | 'angriest'>;
}
```

The server adds `country` (two letters or null), `startedAt` and `finishedAt`. Firestore path: `boardings/{id}`.

---

### Task 1: The function

**Files:**
- Create: `functions/package.json` (private, `type: module`, `engines.node` `"24"`, `main` `index.js`), `functions/package-lock.json`
- Create: `functions/record.js`, `functions/store.js`, `functions/handler.js`, `functions/index.js`, `firestore.rules`
- Modify: `firebase.json`
- Test: `functions/record.test.js`, `functions/handler.test.js` (root `npm test` finds them)

**Interfaces:**
- `parseRecord(body: unknown): BoardingRecord | null` in `record.js`, with no imports
- `saveBoarding(db, record, country: string | null, now: unknown): Promise<void>` in `store.js`
- `createHandler(save: (record, country) => Promise<void>): (req, res) => Promise<void>` in `handler.js`
- `boardings`, the exported function in `index.js`

- [ ] **Step 1: Write failing tests for `parseRecord`.** Start from one valid start record and change one thing per case.
  - Accepted unchanged: a start; an end; every `Selector` kind; every `CardAction` kind; `rows` with `from: null`; `carryOnLimit: null`
  - Null: not an object; a missing field; an unknown field at the top level, in a card, a selector, `bags` or `result`; an ID that is not a UUID; `stars: 4`; more than 10 cards; `who` with 0 or 3 selectors; more than 3 jams; a text over 300 characters; a non-finite number
- [ ] **Step 2: Run** `npx vitest run functions`. Expected: FAIL, `record.js` not found.
- [ ] **Step 3: Implement `parseRecord`.** Check with small predicates per field and an exact-keys helper. Card, group and row numbers may be null or 0 to 999.
- [ ] **Step 4: Write failing tests for the handler and store**, using an in-memory `db` with `doc().create()` and `runTransaction()`.
  - GET gives 405; a `rawBody` of 8193 bytes gives 413; an invalid record gives 400; a valid one gives 204; a failing save gives 500
  - `x-country-code: US` saves `US`; a missing or malformed header saves null
  - A start writes `startedAt` and no result; a repeated start changes nothing
  - An end after a start keeps `startedAt` and adds `result` and `finishedAt`
  - An end with no start saves the full record with `startedAt: null`; a late start then changes nothing
  - A second, different end changes nothing
- [ ] **Step 5: Implement `store.js` and `handler.js`.** A start uses `create()` and ignores only the already-exists error (code 6). An end uses a transaction. The 500 path logs the error, never the request.
- [ ] **Step 6: Implement `index.js`** with `onRequest({ region: 'us-central1', maxInstances: 2 }, ...)` and `FieldValue.serverTimestamp()` as `now`. Install with `npm install --prefix functions firebase-functions@7 firebase-admin@14`.
- [ ] **Step 7: Configure Firebase.**
  - `firestore.rules`: `allow read, write: if false` for every document
  - `firebase.json`: `firestore.rules`; `functions` with source `functions` and codebase `justsitdown`, so deploys never touch another project's functions; a Hosting rewrite from `/api/boardings` to `boardings` in `us-central1`
- [ ] **Step 8: Run** `npm test`. Expected: all pass.
- [ ] **Step 9: Commit** `feat: add a function that saves boardings`

### Task 2: The game's side

**Files:**
- Create: `src/boardingLog.ts`
- Modify: `src/main.ts` (`watch()`, and where `buildRecap` is called), `src/ui/dials.ts`
- Test: `src/boardingLog.test.ts`, `src/ui/dials.test.ts`, `functions/record.test.js`

**Interfaces:**
- Consumes: the record shape; `parseRecord` in a test only
- Produces: `createBoardingLog(version: string, send: (body: string) => void)` returning `{ started(flight: Flight, rulebook: Rulebook, dialsChanged: boolean): void; finished(recap: Recap, dialsChanged: boolean): void }`
- Produces: `postBoarding(body: string): void`
- Produces: `changed(): boolean` on the object from `createDials`

- [ ] **Step 1: Write failing tests.**
  - `started` sends the record without `result` or card IDs; `finished` sends the same `id` with the result
  - Two starts share a `visitId` and have different `id`s
  - Changed at the start and not at the end still ends as `dialsChanged: true`
  - With `crypto.randomUUID` missing, or `send` throwing, neither method throws
  - `dials.changed()` is false, true after `set`, and false after `reset`
  - Contract, in `functions/record.test.js`: play every puzzle to the end with a rulebook, and `parseRecord(JSON.parse(body))` accepts both bodies
- [ ] **Step 2: Run** `npm test`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** Make IDs inside the guarded methods, not at startup. `postBoarding` uses `fetch` with `keepalive: true`, a JSON content type and a swallowed rejection.
- [ ] **Step 4: Wire up `main.ts`.** Create the log only when `import.meta.env.PROD && !stress`. Call `started` in `watch()` and `finished` after `buildRecap`.
- [ ] **Step 5: Run** `npm test` and `npm run build`. Expected: both pass.
- [ ] **Step 6: Commit** `feat: record each boarding and how it went`

### Task 3: Tell players

**Files:**
- Modify: `src/ui/departures.ts`, `src/ui/departures.css`, `README.md`

- [ ] **Step 1: Add this note under the flight list:** "Boardings are recorded to improve the game: your rules, how it went, your country and your time zone. No names or IP addresses."
- [ ] **Step 2: Add a README section, "What the game records",** with the same facts, the per-visit ID, and that local copies record nothing.
- [ ] **Step 3: Check the board** at desktop and phone widths, and take a screenshot for the pull request.
- [ ] **Step 4: Commit** `feat: tell players that boardings are recorded`

### Task 4: Try it end to end, then go live

Steps marked **Owner** need the owner's account or decision.

- [ ] **Step 1: Test locally** with the Hosting, Functions and Firestore emulators and a production build. Start one boarding and finish it, and start another and restart it. Expected: one record with a result and one without. If the emulators cannot run here, say so and do this check in Step 5.
- [ ] **Step 2: Owner:** turn on Blaze, set a budget alert, and create the default Firestore database in `nam5`.
- [ ] **Step 3: Owner approves, then** look at the live Firestore rules, which the whole project shares, and deploy with `firebase deploy --only functions:justsitdown,firestore:rules`.
- [ ] **Step 4: Test the country.** Post a valid record through a Hosting preview channel and read `country`. If it is null, remove country from the function, the note, the README and the spec.
- [ ] **Step 5: Play one boarding** on the preview channel and find it in Firestore. Delete the test records with the owner's OK.
- [ ] **Step 6: Check Google's request logs** for IP addresses. If present, propose a log exclusion to the owner.
- [ ] **Step 7: Owner approves, then** open the issue "Record boardings", push, and open a pull request with `Closes #<number>` and the screenshot.
- [ ] **Step 8: After release,** confirm the workflow could deploy Hosting with the new rewrite and that a live boarding is saved. A permission failure means the deploy account needs read access to the function.
