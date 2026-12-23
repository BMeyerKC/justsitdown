# The next group gathers by the desk

**Why:** between calls only Hoverers stand near the desk, so the gate looks calmer than a real one.

**What happens**

- When a group is called, about half of the next group get up over several seconds and stand in an uneven cluster behind the Hoverers, left of the desk and clear of the way to the line. At most 12 at a time, so they fit.
- When their own group is called they set off at once, because they are already standing. That is the only effect on the result.
- Whoever gets to the gate after that call, or is still on the way to a chair, goes straight to the desk, round the line.
- Families and people who need extra time stay seated until called. Anyone having a coffee, charging a phone or on a call finishes that first.
- With a single group there is no next group, so nobody gathers.
- No mood change, no new rule. They speak the Hoverers' lines.

**Approaches**

- *Small real effect (chosen):* gathered people skip the delay of getting up. Flight times shift a little, so the puzzles are checked again.
- *Only for looks:* safe for the puzzles, but people who stand nearby would join no faster.
- *A tidy second line:* rejected, because a line per group is a planned rulebook choice.

**How:** they use the existing `hovering` phase and spots in `src/sim/engine/gate.ts`. Numbers are in `GATHER` in `src/sim/tuning.ts`. Their rolls come from a separate generator, so existing crowds stay the same people.

**Checks:** engine tests for who gathers, when, and how fast they join; the puzzle tests; `npm run playtest` before and after; a look in the browser.

**Balance:** averages over other crowds barely move, but single flights do. Flight 218 to Omaha got a new crowd and departure time, because with the old crowd boarding back to front became quicker than having no rules. Flight 19 to Duluth departs one second later. The other three flights are as they were.

**Later change:** only 13–29% of a group really stood up, because the 50% chance came on top of families staying seated and people arriving late. The chance is now 80%, which gives roughly 30–55% on planes of up to 120 seats. The limit of 12 still decides on bigger ones. Averages over other crowds barely move again. Flight 6 to Newark and Flight 80 to Chicago got new crowds. Chicago departs 1.5 seconds later, Flight 19 to Duluth 2, and Flight 64 to Orlando and Flight 737 to Honolulu 3.5. The other five flights keep their crowds, times and stars.
