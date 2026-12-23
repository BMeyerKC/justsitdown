# Music and sound effects

**Why:** most of the game is watching, and it is silent. Sound makes a boarding feel alive and carries some of the jokes.

**What happens**

- **Music:** a quiet, deadpan lounge bossa nova loops on every screen. It gets a little faster when the clock says "leaving soon" or "late", and stops while the game is paused or its tab is hidden.
- **Gate:** each announcement gets a two-note chime and a wordless mumble. Each scan beeps.
- **Cabin:** a thump for a stowed bag, a dull clunk for a full bin or a bag that does not fit, a soft puff when someone sits.
- **Endings:** a sad slide when the departure time passes, then a short jingle with the recap, happy or flat.
- **Crowding:** every sound has a shortest gap before it can play again. The 777 at 16x has about ten scans a second.
- **Controls:** a Music and a Sounds button in the bottom right corner of every screen. Both start on, and the browser remembers them.
- Browsers allow sound only after the first click or key press, so the departures board starts silent.

**Approaches**

- *Made in code with Web Audio (chosen):* nothing to download or license, and the music can follow the clock. It sounds simple and a bit retro.
- *A recorded track:* richer, but needs a license that fits and adds to the download.

**How:** `src/audio/music.ts` holds the tune and queues its notes. `src/audio/sound.ts` reads the simulation's events once a frame, as the HUD does, and owns the buttons. The simulation does not know about sound.

**Not included:** volume sliders, footsteps, spoken voices.

**Checks:** tests for the gaps, the saved settings and the tune's timing; levels measured in the browser. How it sounds has to be judged by ear.
