# Playing on a phone

**Why:** someone who opens a shared link on a phone should be able to play the whole game. Writing rules is picking from lists and the boarding is for watching, so both suit a phone. Today the rules screen is cut off, the bar at the top runs off the side, and zooming needs a mouse wheel.

**What happens, with the phone upright**

- **Rules:** the cards fill the screen, with bigger arrows to reorder them. The flight's sign is at the top and "Start boarding" stays at the bottom.
- **Boarding:** the clock, group, seated count and mood are in a compact block at the top. Pause, speed, Restart and Edit rules are at the bottom, within reach of a thumb.
- **Plane:** it starts fully in view. Pinch to zoom and drag to move. Fewer speech bubbles show at once on a small screen, and fewest when zoomed out.
- **Passenger card and recap:** they sit at the bottom, so that the plane stays visible above.

**Sideways:** everything can be reached, but there is no layout made for it.

**On a desktop:** the buttons move to the bottom as well, left of the event log, which shows fewer events at once to make room. This was asked for after seeing it on the phone. Everything else stays.

**On an upright tablet:** the same layout as on an upright phone.

**Approaches**

- *One page that adapts (chosen):* the same panels, moved by CSS. Nothing to keep in step.
- *A separate phone version:* freer to design, but every later change would have to be made twice.
- *An app:* needs stores and updates, and a link would no longer be enough.

**Not included:** installing it as an app, vibration, and a camera that follows the action.

**Checks:** tests for the pinch and for keeping a picked passenger above the card; a look at every screen at 375 x 812, 360 x 640, 812 x 375 and desktop size, with the smallest and the biggest plane. Tokyo's smoothness needs a real phone.
