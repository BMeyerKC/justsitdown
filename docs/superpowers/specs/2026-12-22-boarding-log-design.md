# Boarding log: design

Status: waiting for approval.

## Why

Nothing about play is recorded. We want to collect the rulebooks players invent, with how each one turned out, and to know whether anyone is playing and roughly where.

## What gets saved

One record per boarding, written when it starts and completed when it ends. A record with no result is a boarding that was restarted or abandoned.

| When | Saved |
|---|---|
| Start | Server time, game version, flight ID, crowd seed, every card in order, bag rules, visit ID, country, time zone, whether console dials were changed |
| End | Server time, passed or not, stars, spare seconds, average mood, number seated, the worst jams, the angriest passenger |

- The same version, flight, seed and rulebook replay the same boarding, so passenger movements are not saved. Boardings with changed dials are marked because they do not replay.
- The visit ID is random, kept only in memory and gone when the page closes. It links attempts from one visit, not visits by one person.
- Country comes from the server and the time zone from the browser. The IP address is never put in a record.

## How it works

1. The game posts to `/api/boardings` on its own address when a boarding starts and again when it ends. The second post repeats the whole record, so it still counts if the first is lost.
2. Firebase Hosting passes that address to one Cloud Function, which checks the record, adds the time and country, and writes it to Cloud Firestore.
3. The owner reads the records in the Firebase console.

Rules that matter:

- Play never waits for saving, and a failed save shows the player nothing.
- Only production builds send. Development, tests and the `?stress` flight do not.
- Firestore rules deny all browser access. Only the function writes.
- The function accepts only known fields with sensible values, rejects anything over 8 KB, and never changes a finished record.
- The function has a low instance limit, so a flood of requests cannot scale the bill.
- A short note in the game says that boardings are recorded without names or IP addresses. The README says what is saved.

## Limits

- Anyone can post made-up records that look valid. Results are for learning, not a leaderboard.
- Google's own request logs may hold IP addresses for a limited time, apart from our records. Check this at setup and exclude them if so.
- Blaze has no hard spending cap. Set a budget alert.
- Records are kept until the owner deletes them.

## To prove first

Firebase does not document that the visitor's country reaches a function. Deploy the function and check before relying on it. If it does not, leave country out: the time zone usually implies it.

## Approaches

| Approach | Trade-off |
|---|---|
| **Firebase function and Firestore (chosen)** | Everything stays in the project already in use, and is effectively free at this traffic. Gives country and time zone, not region. Needs Blaze. |
| Cloudflare Worker and D1 | Includes region and stops at its free limits, but adds a second account and deploy. |
| Browser straight to Firestore | No server, but no country and weaker checks. |

The owner chose Firebase, and country plus time zone in place of region.

## Not included

A dashboard, player accounts, recognizing returning players, a replay viewer, and storing IP addresses.

## Order of work

1. The puzzles pull request (#22) merges first, because it changes the same game flow and adds the flights.
2. The owner turns on Blaze and Firestore. A Firestore database's location cannot be changed later; use `nam5` (United States).
3. Build and test the function and the game's side.
4. Deploy the function and Firestore rules by hand before the release that uses them. They change rarely, and the release workflow deploys only Hosting.

## Tests

- The function: valid start and end records, unknown fields, bad values, oversized records, a repeated end, and an end with no start.
- The game: what a record contains, and that a failed save does not disturb play.
