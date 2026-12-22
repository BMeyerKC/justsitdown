import './ui/theme.css';
import { version } from '../package.json';
import { createRenderer } from './render/renderer.ts';
import { createSim, stepSim } from './sim/engine.ts';
import { regionalFlight, stressFlight } from './sim/flights.ts';
import { buildRecap } from './sim/recap.ts';
import { emptyRulebook } from './sim/rules.ts';
import { TICK } from './sim/tuning.ts';
import type { Recap, Rulebook, Sim } from './sim/types.ts';
import { createDials, createStopwatch } from './ui/dials.ts';
import { el } from './ui/dom.ts';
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
let last: Recap | null = null;
/** The rules behind `last`. */
let lastRules = '';
/** The last recap from a different rulebook, so that watching again does not compare a boarding with itself. */
let previous: Recap | null = null;

const renderer = await createRenderer(stage, select).catch((error: unknown) => {
  ui.append(el('p', { className: 'load-error', role: 'alert' }, 'The game could not start in this browser. Try reloading the page.'));
  throw error;
});
ui.append(el('p', { className: 'version' }, `v${version}`)); // first, so that every panel covers it
const hud = createHud(ui, {
  onPauseToggle: () => {
    if (mode === 'watching') paused = !paused;
  },
  onSpeed: (s) => (speed = s),
  onRestart: watch,
  onEditRules: edit,
});
const inspector = createInspector(ui, { onClose: () => select(null) });
const recapPanel = createRecapPanel(ui, { onEditRules: edit, onWatchAgain: watch, onPick: select });
const editor = createRulebookEditor(ui, {
  flight,
  initial: rulebook,
  onStart: (next) => {
    rulebook = next;
    watch();
  },
  onPreview: (ids) => renderer.highlightPassengerSeats(ids),
});

const stopwatch = createStopwatch();
const dials = createDials(flight, stopwatch);
Object.assign(window, { dials });
console.info('Behind the scenes: type dials.help()');

function select(id: number | null) {
  selected = id;
  renderer.select(id);
}

function reset(rules = rulebook) {
  sim = createSim(flight, rules);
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
  reset(emptyRulebook()); // group tags from the old cards would mislead while they are being changed
  mode = 'editing';
  hud.hide();
  editor.show(last);
}

let lastFrame = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame); // first, so that one bad frame does not stop the game
  // A background tab pauses frames; do not try to catch up on the lost time.
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (mode === 'watching' && !paused) {
    owed += dt * speed;
    while (owed >= TICK) {
      stepSim(sim);
      stopwatch.watch(sim);
      owed -= TICK;
    }
    if (sim.finishedAt !== null) {
      mode = 'recap';
      dials.report(sim);
      const recap = buildRecap(sim);
      // The editor gives identical cards new ids.
      const rules = JSON.stringify(rulebook, (key, value) => (key === 'id' ? undefined : value));
      if (rules !== lastRules) previous = last;
      lastRules = rules;
      recapPanel.show(recap, previous);
      last = recap;
    }
  }
  renderer.render(dt, owed / TICK);
  hud.update(sim, { paused, speed });
  inspector.update(sim, selected);
}

edit();
if (stress) watch();
requestAnimationFrame(frame);
