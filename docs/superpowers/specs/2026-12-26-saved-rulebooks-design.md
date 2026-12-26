# Saved rulebooks: design

Status: approved.

## Why

The game remembers only the last rulebook of each flight, so trying a new idea replaces a good one. Players should be able to keep rulebooks and come back to them.

## What the player sees

Three saves on the rules screen of each flight, for signed-in players:

```
Saved rulebooks
 1  ★★☆
    3 cards · 0:31 to spare, mood 81 · Dec 26   [Load] [Save over]
 2  2 cards · not boarded yet · Dec 26          [Load] [Save over]
 3  Empty                                       [Save here]
```

- **Save** keeps the cards, their order and the bag rules. If the player has boarded with those exact rules since opening the flight, it keeps the time, mood and stars too.
- **Load** puts all of it back. "Bring back previous cards" undoes that.
- **Save over** asks once first.
- A save without a result gets one the first time a boarding uses the same rules. Boardings with changed dials do not count.
- Signed out, there is a "Sign in to save rulebooks" button instead.

## How it works

Saves are part of the progress that an account already syncs, under `flight-number`. For each one the newer save wins, and between equals the one with a result. There is no way to empty a save, so nothing has to remember what was deleted.

## Approaches

| Approach | Trade-off |
|---|---|
| **Three saves by hand (chosen)** | A good rulebook stays until the player replaces it. |
| Keep every recent boarding by itself | Nothing to remember, but small experiments push out the good ones. |
| Whole playthroughs, each with its own stars | Suits a shared account, but does not help anyone improve a flight. |

## Order of work

Deploy the function by hand before the release. The old one refuses progress with saves in it, so signed-in players' progress would stay in their browser until then. The new one still accepts progress from older copies of the game.

## Not included

Names for saves, emptying one, and sharing them.
