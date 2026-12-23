# Score Graphs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Show in the recap how a boarding's time, mood and card count compare with everyone else's.

**Architecture:** The function that saves boardings also answers a GET with per-flight totals. The game asks when a flight is opened and draws three SVG bar graphs in the recap.

**Tech Stack:** What the project already uses. No new dependency.

**Spec:** [2026-12-22-score-graphs-design.md](../specs/2026-12-22-score-graphs-design.md)

## Global Constraints

- The recap never waits for the graphs, and a failed request shows the player nothing.
- Only production builds ask. The `?stress` flight never does.
- Totals only leave the server: no visit ID, no single boarding.
- A graph needs 20 visits.
- Use GLOSSARY.md terms.

## Review Focus

- A forged result such as `spareSeconds: 1e300` must not stretch the graph. (Task 1)
- Made-up flights must not fill the function's memory or cost thousands of reads. (Task 1)
- A result far better or worse than all others still gets a marked bar. (Task 2)
- The answer for one flight arrives after the player has opened another. (Task 2)
- The old function answers GET with 405: no graphs, no error. (Task 2)

## The answer

```ts
/** How many visits reached each whole number. */
interface Scores { time: Record<string, number>; mood: Record<string, number>; cards: Record<string, number> }
```

`time` is whole watch seconds to spare, rounded down, negative when late.

### Task 1: The totals

**Files:** create `functions/scores.js`, `functions/scores.test.js`; modify `functions/handler.js`, `functions/index.js`, `functions/handler.test.js`

**Interfaces:**
- `tally(boardings: object[]): Scores`
- `readBoardings(db, flight: string, seed: number): Promise<object[]>`
- `createScores(read, now = Date.now): (flight, seed) => Promise<Scores>`, which keeps answers for an hour
- `createHandler(save, scores)`

- [x] Write failing tests: best per visit; passes only for cards; unfinished and implausible results skipped; kept for an hour; a failure is not kept; GET gives 200 with `public, max-age=3600`, 400 for a bad flight or seed, 500 on failure
- [x] Implement. Run `npx vitest run functions`
- [x] Commit

### Task 2: The graphs

**Files:** create `src/ui/scoreGraphs.ts`, `src/ui/scoreGraphs.test.ts`; modify `src/boardingLog.ts`, `src/boardingLog.test.ts`, `src/ui/recapPanel.ts`, `src/ui/watch.css`, `src/main.ts`, `README.md`, `docs/DESIGN.md`

**Interfaces:**
- `fetchScores(flight: Flight): Promise<Scores | null>` in `boardingLog.ts`
- `bars(counts, you: number | null, opts: { star?: number; fewer?: boolean }): Bars | null`
- `scoreGraphs(scores: Scores | null, recap: Recap, cardCount: number): HTMLElement[]`
- `RecapPanel.show(recap, previous, hasNext, graphs: HTMLElement[])`

- [x] Write failing tests for `bars` and `fetchScores`
- [x] Implement. Run the tests, `npm run build`, and look at it in a browser with a stand-in server
- [x] Commit
