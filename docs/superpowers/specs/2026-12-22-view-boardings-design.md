# View boardings: design

Status: approved.

## Why

Boardings are saved, but the Firebase console shows them one raw record at a time. The owner wants to see which rulebooks people invent, how they turn out, and whether anyone is playing and from where. Nobody else should be able to.

## What it does

`npm run boardings` reads the newest 200 boardings, writes one HTML page to the computer's temporary folder and opens it.

- Totals at the top: boardings, visits, how many finished, countries.
- One row per boarding, newest first: when, flight, result, time, mood, country, and the cards in the game's own words. Opening "More" shows the bag rules, jams and angriest passenger.
- It only reads.

## The gate

The owner's own Google login, through the `gcloud` command-line tool. Google refuses anyone without access to the Firebase project. Nothing new goes online.

The records come from strangers' browsers, so the page escapes all of their text.

## Approaches

| Approach | Trade-off |
|---|---|
| **A command on the owner's computer (chosen)** | Nothing new online and no project settings change. Needs `gcloud`, and does not work on a phone. |
| A web page with Google sign-in | Works anywhere, but turns on sign-in for the Firebase project that the owner's personal site shares. |
| A web page in a new Firebase project | Works anywhere and stays apart, but the function and saved boardings should move too. |

## Not included

Charts, filters, export, deleting, and access for other people.
