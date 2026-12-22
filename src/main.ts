import './ui/theme.css';
import { createRenderer } from './render/renderer.ts';
import { createSim, stepSim } from './sim/engine.ts';
import { regionalFlight, stressFlight } from './sim/flights.ts';
import { buildRecap } from './sim/recap.ts';
import { emptyRulebook } from './sim/rules.ts';
import { TICK } from './sim/tuning.ts';
import type { Rulebook, Sim } from './sim/types.ts';
import { createHud } from './ui/hud.ts';
import { createInspector } from './ui/inspector.ts';
import { createRecapPanel } from './ui/recapPanel.ts';
import { createRulebookEditor } from './ui/rulebookEditor.ts';

const stage = document.querySelector<HTMLElement>('#stage')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

const stress = new URLSearchParams(location.search).has('stress');
const flight = stress ? stressFlight() : regionalFlight();

let rulebook: Rulebook = emptyRulebook();
let sim: Sim = createSim(flight, rulebook);
let mode: 'editing' | 'watching' | 'recap' = 'editing';
let paused = false;
let speed = 1;
let selected: number | null = null;
let owed = 0; // sim seconds not yet stepped

const renderer = await createRenderer(stage, select);
const hud = createHud(ui, {
  onPauseToggle: () => (paused = !paused),
  onSpeed: (s) => (speed = s),
  onRestart: watch,
  onEditRules: edit,
});
const inspector = createInspector(ui, { onClose: () => select(null) });
const recapPanel = createRecapPanel(ui, { onEditRules: edit, onWatchAgain: watch });
const editor = createRulebookEditor(ui, {
  flight,
  initial: rulebook,
  onStart: (next) => {
    rulebook = next;
    watch();
  },
  onPreview: (ids) => renderer.highlightPassengerSeats(ids),
});

function select(id: number | null) {
  selected = id;
  renderer.select(id);
}

function reset() {
  sim = createSim(flight, rulebook);
  owed = 0;
  paused = false;
  select(null);
  renderer.setSim(sim);
  recapPanel.hide();
}

function watch() {
  reset();
  mode = 'watching';
  editor.hide();
  hud.show();
}

function edit() {
  reset();
  mode = 'editing';
  hud.hide();
  editor.show();
}

let last = performance.now();
function frame(now: number) {
  // A background tab pauses frames; do not try to catch up on the lost time.
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (mode === 'watching' && !paused) {
    owed += dt * speed;
    while (owed >= TICK) {
      stepSim(sim);
      owed -= TICK;
    }
    if (sim.finishedAt !== null) {
      mode = 'recap';
      recapPanel.show(buildRecap(sim), sim);
    }
  }
  renderer.render(dt, owed / TICK);
  hud.update(sim, { paused, speed });
  inspector.update(sim, selected);
  requestAnimationFrame(frame);
}

edit();
if (stress) watch();
requestAnimationFrame(frame);
