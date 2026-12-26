# Just Sit Down: design

Status: approved. Ten flights are playable. Terms are defined in [GLOSSARY.md](../GLOSSARY.md). Technology choices are in [adr](adr).

## The idea

Write the rules for boarding a plane, then watch opinionated passengers follow, bend and break them. The fastest order is often the one that annoys the most people, and that trade-off is the heart of the game.

## How a puzzle plays

1. See the flight: the plane, the departure time, and the crowd or a forecast of it.
2. Write the rulebook.
3. Watch the boarding. Click passengers to see their thoughts, visible traits and mood. Pause, fast-forward or restart at any time.
4. Use a few spot checks on suspicious bags. This is the only live action.
5. Read the recap, which shows the star targets and the result of the previous rulebook. Then change the rules and try again. For signed-in players, small graphs compare the time and the mood with everyone else's boardings of that flight.

**Winning:** there are three stars, each earned on its own: everyone is seated by the departure time, everyone is seated with time to spare, and the average mood reaches a target. A late flight can still win the mood star once everyone is seated.

At 1× playback the airline clock advances four seconds per real second. Players can speed up playback to 2×, 4×, 8× or 16×. The boarding window runs from the first call until everyone must be seated. The departures board rounds it to the nearest minute.

A [TU Delft field study, Table 2](https://repository.tudelft.nl/file/File_468fda0e-b7e8-4c38-a9ed-4c7ca8e45c71#page=11) recorded 162 passengers boarding a 737 in 22 minutes 15 seconds and 244 boarding a 777 in 16 minutes 44 seconds. The game uses estimates for full cabins with a single gate, including time spent getting to the desk. The observed flights provide reference points for tuning.

**On a phone:** the whole game is playable. Held upright, the rules fill the screen, and during the boarding the plane sits between the numbers at the top and the buttons at the bottom. Pinch to zoom. Held sideways, everything can be reached, but there is no layout made for it.

## The rulebook

| Section | Choices |
|---|---|
| Seating | Assigned, open |
| Lining up | One line, a line per group, numbered spots, free-for-all |
| Boarding order | Cards that pair who with what, including priority, zones and take turns |
| Bags | Size check at the gate, carry-on limits, bags above your own row only |

- Cards set the boarding order from top to bottom. Each passenger joins the first matching card. Unmatched passengers board in general boarding after the stack.
- Rules can target only what the player can see, never hidden traits.
- Players paint zones on the seat map. A take turns card sends one passenger from each zone in rotation, so several can stow bags at once.
- Complicated rulebooks take longer to call and confuse passengers. Early puzzles limit the number of cards.
- Real airline methods and invented ones are both possible.

## Passengers

- They are solid bodies that block, squeeze past and bump each other.
- Some traits are visible and some are hidden. Hidden ones show small tells.
- Line-jumps cost mood, less so when the reason is obvious. People only resent being passed by another boarding group, so that resentment always comes from the rules. It is a grumble, not a ruined trip: everyone boards in their correct turn, so the total loss per person is small.
- Mood can also rise, and the rules decide when: a fair turn for people who came early, being called ahead of the crowd for those with an obvious reason, a clear run to the seat, and a bag that goes straight in above the owner's row. A quick smile shows it.
- The waiting area mixes seating as real lounges do: a nook along two walls, units of four back to back, and two rows across that face each other, with small tables. In the open corner are a coffee cart, one charging post and a play rug.
- While they wait, some people buy a coffee, charge a phone or pace on a call, and children run laps. Whoever is having a coffee poured when their group is called finishes that first. Restroom Runners always arrive with a coffee, which gives them away.
- A board beside the jet bridge names the group being called and counts the small and large bags in the bins. With a carry-on limit, it also counts down the carry-ons there is still room for, then says that all of them are being checked.
- When a group is called, about half of the next one, up to 12 people, stands around the desk. Those who get to the gate after that call go straight there instead of sitting down. They set off at once when it is their turn. Families and people who need extra time stay seated.
- Anyone called to board first walks past the people already in line, who let them in.
- Children board with their adult, whatever the cards say about the child.
- Seated passengers get up and stand in the aisle to let someone in.
- Split parties try a seat swap. They may wait for a good moment, and the answer depends on the other passenger's traits, their mood and the seat offered.
- In open seating, passengers choose seats by personality.

| Character | Habit |
|---|---|
| The Folder | Carefully folds a coat while the aisle waits |
| The Hoverer | Stands at the front of the line 25 minutes early |
| The Wrong Row | Sits confidently in someone else's seat |
| The Bin Hog | Puts a row 25 bag above row 3 |
| The Forgetter | Sits, then needs something from the bin |
| The Sprinter | Arrives at the last second, out of breath |
| The Sleeper | Dozes off at the gate and misses their group |
| The Talker | Chats to everyone and blocks the aisle |
| The Restroom Runner | Goes to the restroom they can use soonest on their own aisle and in their own cabin. With less than five airline minutes left, skips the restroom trip and loses a little mood. Trips already underway continue. |

## Bags

- Each passenger may bring one personal item and one carry-on. Most bring a carry-on.
- Small bags are quick to stow and large ones only a little slower. A small and a large bag share a bin with no trouble. Large bags also share a bin, but each one after the first takes a bit longer.
- A bin stretches over two rows on one side, so four people share six spaces. A small bag takes one and a large one two: three large bags fit, four do not. The two sides are out of step. When their own bin is full, people try the one across the aisle, then the nearest row with space. Beside the carry-on limit, the rules screen compares the bags this crowd brought with what the bins hold.
- Bins fill up. A bag that does not fit goes back against the flow of people.
- At the gate, only bags that look large are measured. Small ones go straight through.
- An oversized bag caught at the gate slows the line and annoys its owner, but keeps the aisle clear. Some passengers hide one.

## Place and look

- One gate area: seats, desk, line and jet bridge. No shops, restrooms or security in the terminal.
- 2D from above, in the spirit of Prison Architect. Bright, chunky and deadpan, with short speech bubbles and mumbled announcements.
- Passengers get random body types and colors. Jokes are about habits, never bodies, disability or background.

## Sound

A deadpan lounge bossa nova plays throughout and hurries when time is short. Announcements are a chime and a mumble, never words. Scans, bags, seats and a missed departure have their own short sounds. Music and sounds turn off separately. All of it is made in code, so there are no recordings to license.

## Planes

Each puzzle has a fixed crowd and a simplified cabin. A single gate feeds one jet bridge. On the A330 and 777, passengers turn into the nearer aisle for the left half of the cabin and the farther aisle for the right half. Each aisle serves two blocks of seats with their own overhead bins.

Restrooms are where real planes usually have them. The Beechcraft has none and the CRJ has one at the back. The E175, A220 and 737 also have one by the front door. The A330 and 777 have some between the rows; those positions are scaled from published seat maps, and airlines differ.

## Puzzles

Any star passes a flight and opens the next. The best stars and the last rulebook of each flight are saved in the browser. A player who signs in also finds them on other devices, and can keep three rulebooks for each flight to load again later. Nobody has to.

| Flight | Seats | What is new | The idea |
|---|---|---|---|
| 19 to Duluth | 19 | Two cards | Who boards when matters |
| 64 to Orlando | 19 | Three cards, carry-on limit | Being kind takes time, which has to come from somewhere |
| 218 to Omaha | 50 | Five cards, the sizer, own row only | Bins fill up |
| 6 to Newark | 50 | Four cards, no sizer | Calling all the frequent flyers first makes the plane late |
| 1225 to Denver | 50 | More oversized bags and families | No single rule is enough |
| 80 to Chicago | 80 | Embraer E175, 2–2 | Twenty rows of commuters |
| 220 to Seattle | 120 | Airbus A220, 2–3 | Middle seats appear on one side |
| 737 to Honolulu | 174 | Boeing 737-800, 3–3 | Families and heavy bags share one aisle |
| 330 to Dublin | 240 | Airbus A330, 2–4–2 | Both aisles can move at once |
| 777 to Tokyo | 330 | Boeing 777-300ER, 3–4–3 | The desk can hold up both aisles |

A flight offers only some of the bag rules. Measuring bags is strong, so it arrives on the third flight and is missing from the fourth.

## First playable version

It answers one question: is it fun to watch, and does changing a rule visibly change what happens?

- **In:** one 50-seat regional jet, a fixed crowd, the gate line, boarding order cards, gate bag checks, bins that fill up, mood, the clock and the recap
- **Characters:** the Folder, the Hoverer, the Bin Hog, the Sprinter and the Restroom Runner
- **Art:** simple shapes
- **Extra test:** 400 passengers at once in the browser

## Later

Zones, open seating, seat swaps, spot checks, the other planes, the remaining characters, and free play.

## On hold

Airline tycoon mode.

## To decide after playing the first version

- Should the view move to the cabin once everyone has been scanned?
- Should couples who board apart mind it?
- Passengers can be opened only with a mouse. Add a keyboard way before sharing the game.
