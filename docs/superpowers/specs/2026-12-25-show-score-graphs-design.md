# Showing the score graphs: design

Status: approved. Changes [the score graphs](2026-12-22-score-graphs-design.md).

## Why

Comparing yourself with other players is a big part of a puzzle game. The recap already has graphs for it, but they stayed hidden until a flight had 20 visits. On 2026-12-25 the busiest flight had 5, so nobody had seen them.

## What changes

- The graphs show from the first boarding. Below 20 visits they say "Better than 3 of 5" instead of a percentage, and with none "No other visits yet".
- Only signed-in players see them. Everyone else gets a "Sign in to compare" button in the same place. Signing in there shows the graphs at once.
- Two graphs, time to spare and average mood. The one for cards used is gone.
- They look like the verification screen in SHENZHEN I/O, drawn as small airport boards: the bars are one stepped shape, a bright line marks the player, a star marks its target, and the best, current and last results stand above.

Everything else stays: no names, no ranks, one best result per visit, and no graphs after a boarding with changed dials.

## Approaches

| Approach | Trade-off |
|---|---|
| **Sign in to see them, count everyone (chosen)** | Has data on the first day. One person on two days counts twice. |
| Count only accounts | Each player counts once, but saved boardings are not linked to accounts, so every graph would start empty. |
| A leaderboard with names | Needs public names, someone to police them, and a replay of each boarding on the server to stop made-up scores. |

## Limits

- The sign-in is an invitation, not a lock: the totals stay public at `/api/boardings`.
- A few visits make a rough comparison, and one of them can be the player's own.
- "Best" is the best since the page was opened. Accounts do not save results yet.
- The server still counts cards, for copies of the game that are already open.
