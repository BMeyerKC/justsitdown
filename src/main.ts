import './ui/theme.css';
import { version } from '../package.json';
import { createAccount } from './account.ts';
import { createSound } from './audio/sound.ts';
import { createBoardingLog, fetchScores, postBoarding, type Scores } from './boardingLog.ts';
import { createRenderer } from './render/renderer.ts';
import { createSim, stepSim } from './sim/engine.ts';
import { puzzles, stressFlight } from './sim/flights.ts';
import { buildRecap } from './sim/recap.ts';
import { emptyRulebook } from './sim/rules.ts';
import { TICK } from './sim/tuning.ts';
import type { Flight, Recap, Rulebook, Sim } from './sim/types.ts';
import { createAccountPanel } from './ui/accountPanel.ts';
import { createDials, createStopwatch } from './ui/dials.ts';
import { createDepartures } from './ui/departures.ts';
import { el } from './ui/dom.ts';
import { createHud } from './ui/hud.ts';
import { createInspector } from './ui/inspector.ts';
import { loadProgress, saveProgress, savesOf, withResult, withRulebook, withSave, withSaveResults, type Progress, type SaveResult } from './ui/progress.ts';
import { createRecapPanel } from './ui/recapPanel.ts';
import { better, scoreGraphs, type Bests } from './ui/scoreGraphs.ts';
import { createRulebookEditor, fitRulebook, rulesKey, type RulebookEditor } from './ui/rulebookEditor.ts';

const stage = document.querySelector<HTMLElement>('#stage')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

const stress = new URLSearchParams(location.search).has('stress');
const flights = stress ? [stressFlight()] : puzzles.map((build) => build());
let progress = loadProgress();

let rulebook: Rulebook = emptyRulebook();
let flight: Flight = flights[0];
let sim: Sim = createSim(flight, rulebook);
let mode: 'choosing' | 'editing' | 'watching' | 'recap' = 'editing';
let paused = false;
let speed = 1;
let selected: number | null = null;
let owed = 0; // sim seconds not yet stepped
let last: Recap | null = null;
/** The rules behind `last`. */
let lastRules = '';
/** The last recap from a different rulebook, so that watching again does not compare a boarding with itself. */
let previous: Recap | null = null;
/** How each rulebook did since this flight was opened. */
const boarded = new Map<string, SaveResult>();
/** The best boardings since the page was opened. */
const bests = new Map<Flight, Bests>();
/** How everyone did on this flight. Null until the server answers, and when it cannot. */
let scores: Scores | null = null;

/** What hangs over the map, in the map's own pixels: both fill the window from its top left corner. */
const covers = () =>
  [...ui.querySelectorAll('.hud-flight, .hud-announcement:not(:empty), .pass')]
    .map((panel) => panel.getBoundingClientRect())
    .filter(({ width }) => width > 0) // hidden
    .map(({ x, y, width: w, height: h }) => ({ x, y, w, h }));

const renderer = await createRenderer(stage, select, covers).catch((error: unknown) => {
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
const recapPanel = createRecapPanel(ui, { onEditRules: edit, onWatchAgain: watch, onNext: next, onPick: select });
/** Only the built game has accounts, for the same reason as the boarding log below. */
const account = import.meta.env.PROD && !stress
  ? createAccount({
    load: async () => (await import('./signIn.ts')).createSignIn(),
    read: () => progress,
    keep,
    changed: () => {
      accountPanel?.update();
      editor?.updateSaves();
      if (mode === 'recap') recapPanel.compare(comparison());
    },
  })
  : null;
const accountPanel = account && createAccountPanel(ui, account);
const departures = createDepartures(ui, flights, open, accountPanel?.bar);
const sound = createSound(ui);
let editor: RulebookEditor | null = null;

const stopwatch = createStopwatch();
// All made before anything is tuned, so that each knows the original values and changes carry over between flights.
const dialsOf = new Map(flights.map((f) => [f, createDials(f, stopwatch)]));
/** Only the built game records boardings. A copy without the server gets an error that nobody sees. */
const log = import.meta.env.PROD && !stress ? createBoardingLog(version, postBoarding) : null;
const dialsChanged = () => dialsOf.get(flight)?.changed() ?? false;
/** Whether a dial was turned at any point in this boarding, even if it was put back. */
let tuned = false;
console.info('Behind the scenes: type dials.help()');

/** Made once, so that focus can return to it when the sign-in window closes. */
const signInToCompare = el('button', { type: 'button', className: 'recap-compare' }, 'Sign in to compare');
signInToCompare.addEventListener('click', () => accountPanel?.open());

/** For the recap: how the last boarding compares with everyone else's, or a way to sign in and see it. */
function comparison(): HTMLElement[] {
  const best = bests.get(flight);
  if (!last || !best || !scores || !accountPanel || tuned) return [];
  if (account?.email != null) return scoreGraphs(scores, best, last, previous);
  return [signInToCompare];
}

function select(id: number | null) {
  selected = id;
  renderer.select(id);
}

/** Takes over the progress that came back from the account, or the empty one after signing out. */
function keep(next: Progress) {
  const rules = (of: Progress) => JSON.stringify(of.rulebooks[flight.id]);
  const moved = rules(next) !== rules(progress);
  const starsMoved = JSON.stringify(next.stars) !== JSON.stringify(progress.stars);
  progress = saveProgress(next);
  editor?.updateSaves();
  if (mode !== 'choosing') return;
  if (starsMoved) departures.update(progress.stars);
  if (!moved) return;
  // The open rulebook is out of date, or someone else's.
  editor?.remove();
  editor = null;
}

/** The departures board. */
function choose() {
  reset();
  mode = 'choosing';
  hud.hide();
  editor?.hide();
  departures.show(progress.stars);
}

/** Opens a flight with the rulebook it was last boarded with. Coming back to the same flight keeps every change to its cards. */
function open(chosen: Flight) {
  departures.hide();
  if (!editor || chosen !== flight) {
    editor?.remove();
    flight = chosen;
    rulebook = fitRulebook(progress.rulebooks[flight.id], flight) ?? emptyRulebook();
    last = previous = null;
    lastRules = '';
    boarded.clear();
    scores = null;
    // The same builds that record boardings.
    if (log) void fetchScores(chosen).then((answer) => {
      if (flight === chosen) scores = answer;
    });
    editor = createRulebookEditor(ui, {
      flight,
      initial: rulebook,
      onStart: (rules) => {
        rulebook = rules;
        if (!stress) progress = withRulebook(progress, flight.id, rules, Date.now());
        void account?.sync();
        watch();
      },
      onLeave: choose,
      onPreview: (ids) => renderer.highlightPassengerSeats(ids),
      saves: accountPanel ? {
        read: () => (account?.email == null ? null : savesOf(progress, flight.id).map((save) => (fitRulebook(save, flight) ? save : null))),
        save(number, rules) {
          progress = withSave(progress, flight.id, number, rules, boarded.get(rulesKey(rules)) ?? null, Date.now());
          void account?.sync();
        },
        signIn: accountPanel.open,
      } : undefined,
    });
    Object.assign(window, { dials: dialsOf.get(flight) });
  }
  edit();
}

const following = () => flights[flights.indexOf(flight) + 1] as Flight | undefined;

function next() {
  const flightAfter = following();
  if (flightAfter) open(flightAfter);
  else choose();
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
  tuned = dialsChanged();
  log?.started(flight, rulebook, tuned);
  editor?.hide();
  hud.show();
}

function edit() {
  reset(emptyRulebook()); // group tags from the old cards would mislead while they are being changed
  mode = 'editing';
  hud.hide();
  editor?.show(last);
}

let lastFrame = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame); // first, so that one bad frame does not stop the game
  // A background tab pauses frames; do not try to catch up on the lost time.
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (mode === 'watching' && !paused) {
    owed += dt * speed;
    tuned ||= dialsChanged();
    while (owed >= TICK) {
      stepSim(sim);
      stopwatch.watch(sim);
      owed -= TICK;
    }
    if (sim.finishedAt !== null) {
      mode = 'recap';
      dialsOf.get(flight)?.report(sim);
      const recap = buildRecap(sim);
      log?.finished(recap, tuned);
      const rules = rulesKey(rulebook);
      if (rules !== lastRules) previous = last;
      lastRules = rules;
      const before = progress;
      progress = withResult(progress, flight.id, recap.stars);
      if (!tuned) {
        const { stars, spareSeconds, averageMood } = recap;
        boarded.set(rules, { stars, spareSeconds, averageMood });
        progress = withSaveResults(progress, flight.id, (save) => {
          const fitted = fitRulebook(save, flight);
          return fitted !== null && rulesKey(fitted) === rules;
        }, { stars, spareSeconds, averageMood });
      }
      if (progress !== before) void account?.sync();
      last = recap;
      if (!tuned) bests.set(flight, better(bests.get(flight), recap));
      recapPanel.show(recap, previous, following() !== undefined, comparison());
      sound.recap(recap.passed);
    }
  }
  hud.update(sim, { paused, speed });
  inspector.update(sim, selected);
  sound.update(sim, { watching: mode === 'watching', paused });
  renderer.render(dt, owed / TICK); // last, so that it knows what the panels cover
}

if (stress) {
  open(flights[0]);
  watch();
} else choose();
account?.resume();
requestAnimationFrame(frame);
