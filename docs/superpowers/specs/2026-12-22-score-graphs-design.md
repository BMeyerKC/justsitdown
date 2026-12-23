# Score graphs: design

Status: approved.

## Why

The recap says how a boarding went, but not whether that was good. Seeing where a result falls among everyone else's is a reason to try a better rulebook, as in Zachtronics puzzle games.

## What the player sees

Three small bar graphs in the recap, under the time, mood and seated numbers:

| Graph | Better is | Counts |
|---|---|---|
| Time to spare | more | every finished boarding |
| Average mood | higher | every finished boarding |
| Cards used | fewer | boardings that passed, or writing no cards at all would win |

- The player's own bar is highlighted and marked "you". A line under each graph says "Better than 78%".
- A dashed line marks the star target on time and mood. Cards earn no star.
- After a boarding that did not pass, the cards graph says "Pass to compare".
- The first and last bars also hold everything beyond them, so one odd result does not flatten the rest.

## Rules that matter

- Each visit counts once per graph, with its best result on that flight.
- Only the same flight with the same crowd is compared. Boardings with changed dials are left out, and show no graphs.
- A graph with fewer than 20 visits stays hidden. So do all three without a connection. The recap never waits for them.
- The browser gets only totals, never a boarding or a visit ID.

## How it works

`GET /api/boardings?flight=first&seed=267` on the function that already saves boardings adds up that flight and answers with how many visits reached each whole number. The function and Firebase Hosting each keep an answer for an hour. The game asks when a flight is opened.

## Approaches

| Approach | Trade-off |
|---|---|
| **Add up the saved boardings when asked (chosen)** | Works with everything saved so far and needs no new storage. Reads every boarding on a flight, at most once an hour. |
| Keep running totals as boardings are saved | Cheaper at high traffic, but needs a backfill and a "best per visit" that can be corrected later. |
| Put the totals into each release | No server work, but out of date the next day. |

The owner chose cards used over stars won for the third graph.

## Limits

- Anyone can post made-up records, so this is a friendly comparison, not a leaderboard.
- Results from older game versions count too, even if people behaved a little differently then.
- One person on two days counts as two visits.
- Past 5,000 boardings on a flight, the graphs use a sample of them.

## Not included

Names, friends, rankings and all-time records.

## Order of work

Deploy the function by hand before the release. Until then the game gets a refusal and shows no graphs.
