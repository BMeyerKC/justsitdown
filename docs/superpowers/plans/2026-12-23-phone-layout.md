# Phone Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the whole game playable on an upright phone.

**Architecture:** The same panels, moved by CSS under `@media (max-width: 850px) and (orientation: portrait)`, with a few rules for a phone on its side. The renderer already fits the plane into what the panels leave free, so the panels only say how much that is, in CSS. Pinching is a pure helper beside `zoomAt`.

**Tech Stack:** What the project already uses.

**Spec:** [2026-12-23-phone-layout-design.md](../specs/2026-12-23-phone-layout-design.md)

## Global Constraints

- On a desktop, only the HUD's buttons and the event log move.
- Every button used during play is at least 40 px high on a phone, and text boxes use 16 px text, or iPhones zoom the page.
- Use GLOSSARY.md terms. Do not change the version.

## Review Focus

- Lifting one finger after a pinch must not make the view jump, and must not pick a passenger. (Task 1)
- Two fingers on the same spot must not divide by zero. (Task 1)
- A picked passenger must not end up behind the card. (Task 1)
- Turning the phone while the rules or the recap are open must fit the plane again. (Task 2)
- Pulling down on the rules must not reload the page. (Task 2)

### Task 1: The camera

**Files:** modify `src/render/layout.ts`, `src/render/layout.test.ts`, `src/render/renderer.ts`

**Produces:** `pinch(cam: Camera, from: [Point, Point], to: [Point, Point], min: number, max: number): Camera`.

- [x] Test `pinch`: the world points under both fingers stay under them; the limits hold; fingers on one spot give a finite camera.
- [x] Opening a card on a phone shrinks the stage. Fit the plane again, unless the player has zoomed; then only bring the passenger into view.
- [x] Implement. In the renderer, keep each pressed pointer by id. Two fingers never pick a passenger.
- [x] Show at most 3 bubbles on a small screen, or 2 when people are drawn small.

### Task 2: The panels

**Files:** modify `src/ui/theme.css`, `src/ui/watch.css`, `src/ui/rulebookEditor.css`, `src/audio/sound.css`, `src/ui/rulebookEditor.ts`, `src/ui/recapPanel.ts`, `src/ui/hud.ts`

- [x] Move `--stage-inset-left` from the two scripts into CSS, so that it follows the window.
- [x] Rules screen, HUD, passenger card and recap as in the spec.
- [x] Look at every screen at each size in the spec.

### Task 3: The documents

- [x] Say in `docs/DESIGN.md` and the first ADR that phones are supported.
- [x] Run `npm test` and `npm run build`, then commit.
