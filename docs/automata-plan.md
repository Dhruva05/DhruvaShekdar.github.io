# Automata: implementation plan

Drafted 26 September 2026. This plan supersedes the outgoing portrait scenes in
`docs/mythic-integration-plan.md`. That document stays as the record of phase A
and B. Nothing below edits `src/components/home/mythic-animation/`.

## Concept

The current set (Athena, Sisyphus, Icarus, Atlas) tells a story of futility,
hubris, and burden, and none of it is tied to the prose beside it. Here it
changes in three ways:

1. **Subjects: myths of made minds.** Greek myth already imagined robots. Each
   scene is an automaton or a figure of craft or sight that maps to a real piece
   of Dhruva's work.
2. **Treatment: the machine's view.** Each figure is screened into dots, then
   annotated in sequence: a scan, a detection box, a pose skeleton, a label. The
   figure stays still. The motion comes from the perception pass, so a finished
   still image no longer has to pretend to walk.
3. **Control: the prose drives the picture.** Hovering or focusing an entity in
   the copy switches the panel to its scene. The numbered control stays as the
   touch and keyboard path.

## Scene map

| Scene | Myth | Prose entity | Caption (rail) | Asset | Release |
| --- | --- | --- | --- | --- | --- |
| `talos` | Bronze automaton that patrols Crete on its own | Ford (and idle/default) | Autonomy | new | v1 |
| `athena` | Athena, goddess of wisdom and patron of craft | Critical ML Lab | Wisdom | existing `athena-cobalt` | v1 |
| `kourai` | Hephaestus's golden maidens, mechanical attendants | WATonomous | Embodiment | new | v1 |
| `lynceus` | The Argonaut who saw through walls and earth | Mini-DLSS | Sight | new | v1 |
| `hephaestus` | The forge | Tesla | Production | new | v2 |
| `pythia` | Oracle of Delphi, answers that need grounding | FDA-Gemini Benchmark | Grounding | new | v2 |

Waterloo carries no scene. Hovering it leaves the current scene in place.

## Decisions

Decided 26 September 2026. The user delegated these calls.

1. **v1 ships four scenes:** Talos, Athena, Kourai, and Lynceus. Hephaestus and
   Pythia follow in v2. Four is the existing count, so the page does not grow
   while the renderer changes.
2. **Talos is the idle scene.** The first thing a visitor sees should say "AI
   for the physical world", and a self-directed bronze machine says it better
   than a portrait. Athena moves to Critical ML Lab (wisdom, research), so
   every v1 scene is tied to an entity. If the Talos art fails review (task G5),
   Athena becomes the idle scene until it passes. That fallback is a single
   line change in `home.ts`.
3. **Mobile switching is control-only.** In the stacked layout, the panel sits
   below the copy, so switching scenes on scroll would change a picture the
   reader cannot see. The numbered control is enough.
4. **The layout stays the same:** 65/35 split, same typography and rail. Only
   the panel's content and behaviour change.
5. **Retiring the old scenes is deferred** to the cleanup task, which needs the
   user's confirmation before deleting anything.

Retired from the cycle: Sisyphus, Icarus, and Atlas portraits. Their files stay in
the repo until the cleanup phase, which needs confirmation.

## Perception sequence

It is one loop per scene, 12 s long, a pure function of elapsed time, like
`mythic-scene.ts`.

| Beat | Time (s) | What draws |
| --- | --- | --- |
| Scan | 0.0–1.2 | A scanline sweeps downward. Dots above it are full ink; dots below sit at 25%. |
| Detect | 1.2–2.0 | Four box corners ease in from the panel edges and lock onto the figure. |
| Pose | 2.0–3.5 | Bones draw one at a time along the kinematic chain, from the root outward. |
| Label | 3.5–4.2 | A mono label types in above the box, e.g. `TALOS · PATROL`. |
| Track | 4.2–10.0 | The box and keypoints shift ±1.5 px with smoothed noise (tracking jitter). There is one re-detect flicker at about 7 s. |
| Release | 10.0–12.0 | The overlay fades. The dots stay put. The loop seam is continuous. |

The pointer, on fine pointers only, acts as a lens: dots within its radius switch
to the diamond mark and draw an edge-emphasised tone. This reuses
`pointerContribution`.

### Honesty constraint

The overlay is illustration, not live inference. It shows no confidence scores,
no mAP, and no latency figures, because none of them would be real. Labels are
nouns and verbs only. The alt text says "stylised detection box and pose
skeleton." This follows the evidence-backed rule in `AGENTS.md`.

## Content model (`src/content/home.ts`)

```ts
export type AutomataSceneId =
  | "athena" | "talos" | "kourai" | "lynceus" | "hephaestus" | "pythia";

/** Normalised 0..1 coordinates in the asset's own 2:3 frame. */
export type Point = { x: number; y: number };

export type SceneAnnotation = {
  box: { x: number; y: number; width: number; height: number };
  keypoints: Record<string, Point>;
  /** Parent → child pairs, in draw order. */
  bones: [string, string][];
  /** Mono label, 2–3 words, upper case. */
  label: string;
};

export type AutomataScene = {
  id: AutomataSceneId;
  label: string;
  caption: string;
  alt: string;
  advanceLabel: string;
  editions: [PortraitAsset, PortraitAsset];
  annotation: SceneAnnotation;
};
```

`HomeSegment`'s entity variant gains an optional `scene?: AutomataSceneId`.
`portraitScenes` becomes `automataScenes`. `mythicScenes` and its
`INK_EXPOSURE` go away once nothing imports them.

## Rendering changes

### Phase 0 prerequisite: fix frame pacing

The current renderer fails its own gate: median 41.6–61.8 ms against 30–37 ms,
with 242 long tasks on Atlas. The cause is in `paintPortraitField`. Every frame
rebuilds a `Path2D` of four béziers for every cell and applies a per-cell wave.

- Drop the per-cell `fieldWave`. The motion now comes from the overlay.
- Paint the settled dot field once per scene and size to an `OffscreenCanvas`
  (or a detached canvas as fallback). Each frame then costs one `drawImage`,
  plus the scanline clip, the pointer lens cells, and the overlay's handful of
  strokes.
- The pointer lens repaints only the cells inside its radius. A spatial bucket
  on the cached cells keeps that lookup O(cells in radius).

The gate is unchanged: median gap 30–37 ms at 1440 px, measured with no
screenshots running (see `.agents/skills/motion-evidence-capture`).

### New modules (`src/components/home/halftone/`)

| File | Kind | Responsibility |
| --- | --- | --- |
| `perception-timeline.ts` | pure | `evaluatePerception(annotation, t, { reducedMotion })` returns scan progress, the box rect, visible bones with partial lengths, label characters, and overlay alpha |
| `perception-timeline.test.ts` | test | beat boundaries, loop-seam continuity, jitter bound ≤ 1.5 px, reduced motion returns the fully annotated pose, box contains every keypoint |
| `perception-paint.ts` | canvas | strokes the box corners, bones, keypoints, and label in cobalt at 1 px (hairline), using IBM Plex Mono after `document.fonts.ready` |
| `field-transition.ts` | pure | lerps radius and colour cell-by-cell between two cached fields on the same lattice over 600 ms, so a scene change reads as a re-screen |
| `field-transition.test.ts` | test | endpoints equal the source fields; lattice mismatch throws; monotone ink coverage |

`portrait-field.ts` gains the cached field bitmap and the lens repaint.
`halftone-canvas.tsx` keeps its lifecycle as it is (visibility, intersection,
reduced motion, pause, context loss). It takes the new scene type, paints the
overlay, and runs the transition when the scene changes. It no longer remounts
through `key={scene.id}`: the transition needs both fields alive.

## Prose-driven switching (`editorial-home.tsx`)

- `Segment` passes `onPointerEnter` and `onFocus` for entities that have a
  `scene`. The request is debounced by 150 ms, so sweeping the cursor across a
  paragraph does not strobe the panel.
- The scene stays latched after the pointer leaves. Returning to idle would
  flicker every time the cursor crossed the whitespace between entities.
- The active entity gets `editorial-link--active`: a cobalt underline in the
  panel's ink colour, which visibly connects the word to the picture.
- The numbered control cycles `automataScenes` in order, which is the only
  path on touch devices. Its accessible name leads with the visible counter,
  then names the next scene: "01 / 04, Show Athena". Speech-input users can say
  what they see (WCAG 2.5.3, Label in Name).
- `aria-live` announces a change only when it comes from the control. Changes
  from hover or focus update the description quietly, with no live region, so
  moving the pointer over the text does not spam screen readers.
- Under reduced motion, the scene switches instantly with no re-screen, and the
  overlay is drawn fully annotated.

CSS additions in `globals.css` are limited to `editorial-link--active` and its
transition. The layout does not change.

## Artwork

Generate `talos`, `kourai`, and `lynceus` (then `hephaestus` and `pythia` in
phase 2) using the same prompt spine as the existing four. That means cobalt
engraving, sparse magenta, an opaque white ground, 1024 × 1536, and the figure
clear of the bottom 72 px rail clearance. Two added requirements:

- The pose must read clearly as a skeleton, with limbs separated rather than
  folded behind drapery, because the overlay traces them.
- There must be no baked-in coarse dot texture. The Athena notes warn against
  screening already-screened art twice.

Record the prompts in `docs/mythic-image-prompts.json`, put the masters in
git-ignored `docs/mythic-masters/`, and ship only the two WebP editions per
subject. Annotate each asset's box and keypoints by hand in `home.ts`, then
check them against a debug overlay capture.

## Task split

There are two agents. Every task is labelled with its owner.

- **[OPUS 5.5]** owns work that can be specified, written, and proven without a
  browser: the content contract, pure maths and its unit tests, art direction,
  copy and accessibility specs, annotation authoring, and the final independent
  review. Opus does not write the renderer, so its review stays independent.
- **[GPT-6]** owns everything that needs rendering, image generation, capture,
  tuning, or the full check suite. That covers the performance loop, canvas
  painting, component wiring, audit scripts, and verification.

### Tasks

| ID | Owner | Task | Depends on | Done when |
| --- | --- | --- | --- | --- |
| O1 | [OPUS 5.5] | Content contract in `home.ts`: `AutomataScene`, `SceneAnnotation`, and the entity `scene?` field. Register Athena with its annotation. Keep a `portraitScenes` alias until G4 lands so the build stays green. | none | `npm test` green; new `home.test.ts` cases pass |
| O2 | [OPUS 5.5] | `perception-timeline.ts` + tests: beats, jitter, loop seam, reduced-motion pose, `data-beat` names | O1 types | tests cover every beat boundary and the seam |
| O3 | [OPUS 5.5] | `field-transition.ts` + tests: cell-by-cell lerp between two cached fields | none | endpoint, mismatch, and monotone-coverage tests pass |
| O4 | [OPUS 5.5] | Art direction: prompts for Talos, Kourai, and Lynceus in `docs/mythic-image-prompts.json`, reusing the existing prompt spine plus the separated-limb and no-coarse-dot rules | none | prompts committed; rejection criteria written beside them |
| O5 | [OPUS 5.5] | Annotate each new asset (box, keypoints, bones) from the masters. Register the three scenes, map Ford → Talos, WATonomous → Kourai, Mini-DLSS → Lynceus, Critical ML → Athena, and set Talos as idle | G5, then G7 loop | every keypoint lands on its joint in G7 captures; contract tests pass |
| O6 | [OPUS 5.5] | Copy: labels, captions, overlay label strings, alt text, and `advanceLabel`, all following the honesty constraint | O1 | copy tests pin length and ban numeric claims in overlay labels |
| O7 | [OPUS 5.5] | `scene-intent.ts` + tests: a pure reducer from pointer, focus, and control events to `{ scene, announce }`, with the 150 ms debounce, latching, and control-only announcements | O1 | reducer tests for sweep, latch, focus, control, and reduced motion |
| O8 | [OPUS 5.5] | Independent review of G8 artifacts against this plan. Write the integration record and the list of remaining differences. Rewrite the README's "Home Page Visuals" section | G8 | the record cites capture paths; any failures go back to GPT tasks |
| O9 | [OPUS 5.5] | v2 prompts and annotations for Hephaestus → Tesla and Pythia → FDA-Gemini | O8 accepted | same as O4 and O5 |
| G1 | [GPT-6] | Frame pacing fix: drop the per-cell wave, cache the settled field as a bitmap, repaint only lens cells from a spatial bucket | none | pacing JSON: median 30–37 ms at 1440 px, zero long tasks, no screenshots in the pass |
| G2 | [GPT-6] | Audit instrumentation: `data-scene`, `data-beat`, `data-transition`; a perception checkpoint mode in `mythic-motion-audit.mjs`; a hover/focus pass in `panel-audit.mjs` | G1 | scripts run against the dev server and write one directory per pass |
| G3 | [GPT-6] | `perception-paint.ts`: hairline cobalt box corners, bones, keypoints, and the mono label drawn from O2's output after `document.fonts.ready` | O2, G1 | checkpoint captures at 0.6 / 1.6 / 2.8 / 3.9 / 6 / 11 s on Athena |
| G4 | [GPT-6] | `halftone-canvas.tsx`: take `AutomataScene`, paint the overlay, run the O3 transition without remounting, keep all existing lifecycle behaviour | G1, G3, O3 | `lifecycle.json` re-passes; transition captured at 0 / 0.3 / 0.6 s |
| G5 | [GPT-6] | Generate the art from O4. Put masters in `docs/mythic-masters/` and two WebP editions each in `public/`. Regenerate anything that fails O4's rejection criteria | O4 | budget test passes; three accepted masters |
| G6 | [GPT-6] | `editorial-home.tsx` + `globals.css`: wire the O7 reducer to entity pointer and focus events, add `editorial-link--active`, and gate the live region | O7, G4, O5 | keyboard walk and hover pass from G2; no announcements on hover |
| G7 | [GPT-6] | Debug overlay capture: render the O5 annotations over each asset for Opus to check | G5, O5 draft | one capture per asset, repeated until O5 signs off |
| G8 | [GPT-6] | Full verification: `npm test`, lint, `tsc`, both builds, `audit:visual` at four widths, reduced-motion and paused captures, pacing, Lighthouse | G6 | all green; artifacts in `audit-artifacts/automata/` |
| G9 | [GPT-6] | v2 art generation and integration | O9 | same as G5 and G8 |
| G10 | [GPT-6] | Cleanup, **after user confirmation**: remove `mythicScenes`, the layer sheets, the Sisyphus/Icarus/Atlas editions, and the `portraitScenes` alias; update `deploy.test.ts` | O8 accepted | full check suite green |

### Order

```
Wave 1 (parallel)  G1 · O1 · O3 · O4 · O6 · O7
Wave 2             G2 · O2 · G5
Wave 3             G3 · G7 ⇄ O5
Wave 4             G4 → G6
Wave 5             G8 → O8  (failures loop back to the owning G task)
Wave 6             O9 → G9 · G10 (after confirmation)
```

G1 comes first on GPT's side because every later task adds per-frame work.
Opus's wave-1 tasks are all pure, so they never block on the browser.

### File ownership

Neither agent edits a file the other owns. If a change needs the other agent's
file, add a request to the decision log instead.

| Path | Owner |
| --- | --- |
| `src/content/home.ts`, `home.test.ts` | [OPUS 5.5] |
| `halftone/perception-timeline.ts`, `field-transition.ts`, `scene-intent.ts`, and their tests | [OPUS 5.5] |
| `halftone/portrait-frame.ts` and its test | [OPUS 5.5] |
| `docs/mythic-image-prompts.json`, this plan's narrative sections, `README.md` | [OPUS 5.5] |
| `halftone/portrait-field.ts`, `perception-paint.ts`, `halftone-canvas.tsx`, `portrait-playback.ts` | [GPT-6] |
| `editorial-home.tsx`, `src/app/globals.css`, `scripts/**` | [GPT-6] |
| `public/images/mythic/generated/**`, `docs/mythic-masters/**` | [GPT-6] |
| `src/content/deploy.test.ts` | [GPT-6] (G10 only) |
| `audit-artifacts/automata/**` | [GPT-6] writes, [OPUS 5.5] reads |
| Decision log below | Append-only, both |

### Handoff contracts

- **O1 → G4 and G6:** the exported types are frozen once O1 is done. Changing
  them needs a decision-log entry.
- **O2 → G3:** `evaluatePerception` returns plain data in normalised asset
  coordinates. G3 maps them through the frame's fit box and never re-derives
  timing.
- **O3 → G4:** `blendFields(a, b, progress)` returns cells for painting. G4 owns
  when `progress` advances.
- **O7 → G6:** `sceneIntent(state, event, now)` is the only switching logic. G6
  adds no timers of its own beyond scheduling the reducer's `wakeAt`.

## Test and audit additions

- `scripts/mythic-motion-audit.mjs` gets a perception checkpoint mode that
  reads `data-elapsed` as it does now.
- `scripts/panel-audit.mjs` gets a hover pass: focus each entity, wait for
  `data-scene` to change, and capture.
- The canvas exposes `data-beat` (scan/detect/pose/label/track/release) and
  `data-transition` (0..1) so audits wait on state rather than on timeouts.

## Decision log

- 2026-09-26 [OPUS 5.5]: Plan created. Decisions 1–5 recorded above at the
  user's delegation.
- 2026-09-27 [OPUS 5.5]: Wave 1 done: O1, O2, O3, O4, O6, O7. `npm test` 348/348,
  `tsc` clean, and ESLint clean on `src/`.
  - O1: `automataScenes` registers Athena only, and `AUTOMATA_IDLE_SCENE` is
    `athena` until Talos passes G5 review (decision 2 fallback). Only Critical
    ML carries an entity `scene` so far, because entities may only point at
    registered scenes. O5 adds Ford, WATonomous, and Mini-DLSS. `portraitScenes`
    is left as is, not aliased, because it still drives the live canvas; G10
    removes it.
  - O1: Athena's annotation is a by-eye draft against the 640 px edition. It
    needs a G7 debug capture before O5 signs it off.
  - O2: the release beat is split. The overlay fades over 10.0–11.2 s, then the
    dots dim to `DIM_INK` over 11.2–12 s, so the loop seam matches the next
    scan's start. G3 should read `scanInk(frame.scan, v)` per cell and emit
    `data-beat` from `frame.beat`.
  - O4: the prompts are in `docs/mythic-image-prompts.json` under `automata`,
    with `rejectionCriteria` and a per-prompt `keypoints` list. They drop the
    set's "regular halftone dot screen" line in favour of stipple only.
  - O7: the reducer ignores hover and focus for unregistered scenes, so G6 can
    wire every entity now without breaking anything before O5 lands.
  - Request to [GPT-6]: `npm run lint` fails with 5 `no-undef` errors in
    `scripts/panel-audit.mjs` (lines 132–174: `window`, `MutationObserver`
    inside `page.evaluate`). The file is untracked and predates this plan.
    Suggested fix under G2: add browser globals for `scripts/**` in
    `eslint.config.mjs`.
- 2026-09-27 [GPT-6]: G1 bitmap/lens implementation is in place; renderer work
  measured about 0.1–0.2 ms median and 33.3 ms median frame gaps. The first
  pacing pass overlapped other validation and is exploratory, not acceptance.
  Clean isolated pacing will follow integration. Four-width before/after
  reports live in `audit-artifacts/automata/g1-before/` and `g1-after/`.
  G2 adds `--pass perception` and `panel-audit.mjs --interactions`; the latter
  uses local browser-global declarations (no shared ESLint configuration edit).
  G3/G4/G6 wiring now consumes O1/O2/O3/O7. The page currently registers only
  Athena, as provided by O1; the legacy portrait list is preserved for G10.
  For O3, G4 passes printed RGB derived from `colorKey` as `sourceColor` so
  transition endpoints match the tone-mapped bitmap rather than raw samples.
  G5: Talos master is ready at `docs/mythic-masters/talos-cobalt.png`, with
  both WebP editions under `public/images/mythic/generated/`. Kourai and
  Lynceus first attempts need more bottom clearance; Kourai also needs clearer
  separate knees. Targeted regenerations are underway. O5 may annotate Talos;
  G7 will capture all registered annotations as soon as the drafts land.
- 2026-09-27 [GPT-6] request to O5: the existing `home.test.ts` publication
  allowlist (line ~417) enumerates only `portraitScenes`. Please include the
  union with `automataScenes` when registering the new assets, and enforce
  their edition budgets. The sole current suite failure is the expected new
  Talos WebPs being absent from that legacy allowlist (347/348 pass).
- 2026-09-27 [GPT-6]: G5 master generation is ready for O5. Accepted candidates
  are `docs/mythic-masters/{talos,kourai,lynceus}-cobalt.png`; six delivery
  WebPs are in `public/images/mythic/generated/`. Dimensions and byte sizes
  are recorded in `audit-artifacts/automata/g5-artwork/assets.json`.
  Kourai revision 2 exposes both knee positions and separates the feet;
  Lynceus revision 2 reduces the rock and leaves the bottom margin clear.
  Rejected first attempts remain in ignored `docs/mythic-masters/automata-rejected/`.
  Please register/annotate all three and update the public-asset allowlist (O5).
  Athena's G3 checkpoints and draft annotation are visible at
  `audit-artifacts/automata/g3-athena-perception/` (8 captures, timing/beat gate
  passes). `athena-track.png` provides the first G7 annotation view.
- 2026-09-27 [GPT-6]: G1 acceptance now passes on the live Athena perception
  loop at 1440×900: median 33.3 ms, p95 34 ms, max 35 ms, zero gaps over
  50 ms and zero long tasks. Evidence: `g1-deadline-fixed/motion-report.json`
  under `audit-artifacts/automata/`. In addition to bitmap caching, a regression
  test covers rounded 30 Hz timestamps drifting ahead of the stored deadline;
  deadlines are now clamped to the real RAF timestamp.
  G4's available single-scene lifecycle checks pass 26/26, including native
  hidden-window freezes, pause pixel/time/paint equality, live reduced motion,
  pointer gating, offscreen precedence, and navigation cleanup. See
  `g4-lifecycle-athena-v2/lifecycle.json`; it explicitly remains incomplete
  until O5 enables transition, failure recovery, and in-flight replacement.
  G7's labelled raw Athena asset is `g7-athena-draft/athena-annotation.png`.
  Local and GitHub Pages builds pass on `/private/tmp/automata-verify-6i4x34tr`;
  logs are in `builds-final/`. Four-width dev and exported-base-path visual
  audits pass. Lint and tsc pass. Current full test result is 349/350: only
  the pending O5 publication allowlist fails for the six new WebPs.
  G2/G4/G6 are implemented but multi-scene browser acceptance, G5 ink comparison,
  the remaining G7 captures, and G8 completion await O5. G9 awaits O9; G10
  awaits O8 acceptance and the required explicit cleanup confirmation.
- 2026-09-27 [OPUS 5.5], user override: the user asked Opus to review GPT-6's
  work and finish every remaining G task. That overrides the file-ownership
  table for this pass. Opus edited GPT-owned `halftone-canvas.tsx`,
  `editorial-home.tsx`, and `scripts/mythic-motion-audit.mjs`, and wrote new
  directories under `audit-artifacts/automata/`. No earlier artifact was
  removed. Because Opus now implemented part of what O8 reviews, O8 needs a
  reviewer that did no implementation: GPT-6 or a fresh agent.
  - Review fixes to GPT-6 code:
    1. The overlay was painted only after the 0.6 s re-screen, so the scanline
       appeared at full strength halfway down the panel. It now paints during
       the transition as well. In `g4-transition/`, every scene shows a 445 px
       scanline at both 0.3 s and 0.6 s.
    2. `fail()` now clears the displayed field, so the next scene cannot
       re-screen from a picture the visitor never saw.
    3. Keyboard focus used to need a fine pointer. It now switches scenes at
       desktop widths on `:focus-visible` whatever the pointer. Hover still
       needs a fine, non-touch pointer.
    4. Lighthouse flagged `label-content-name-mismatch`: the numbered control's
       name did not contain its visible counter. The name is now
       "01 / 04, Show Athena", and the prose-switching section above says so.
  - O5 done:
    - Talos, Kourai, and Lynceus are annotated and registered in prose order
      (Talos, Athena, Kourai, Lynceus). Ford maps to Talos, WATonomous to
      Kourai, and Mini-DLSS to Lynceus. Talos is idle.
    - Athena's shoulders now use anatomical sides. Her crest tail moved to
      (0.79, 0.55), where the plume strands measurably end.
    - Alt text was checked against the art. Talos carries a stone. The Kourai
      render steel-blue, so their alt drops "golden" and names the bowl.
      Lynceus has one foot on a rock.
    - `home.test.ts` publishes the union of retired and live editions and
      budgets the automata editions: small under 200 KiB, full under 512 KiB,
      set under 1.5 MiB (actual 592,228 bytes). It also pins the prose mapping,
      cycle order, and idle scene.
  - G7 done. `--pass annotations` now fails any keypoint that lands on the white
    ground beside a figure. The ground is flood-filled from the frame edge at
    luminance ≥ 235 after a 2 px closing, and a figure-share guard stops the
    check passing vacuously. All 54 keypoints land (`g7-annotations/`).
  - G5 ink comparison done with the new `--pass ink`. It reads the bare field at
    11.2 s, when the overlay has faded and every dot is still at full ink.
    - Desktop values: Talos 0.158, Athena 0.265, Kourai 0.129, Lynceus 0.108.
      Athena is densest, as in the portrait set, so the concern that Talos was
      too dense does not hold.
    - Kourai and Lynceus sit below the old portrait floor of 0.156 because full
      figures leave more white ground.
    - Decision: keep one shared tone curve. A per-scene curve would break the
      uniform print, pacing is flat across all four scenes, and the bare-field
      captures in `g5-ink/` show every figure legible.
  - Pause freezes the current frame, even between beats, instead of jumping to
    the annotated pose. Changing the picture when pause is pressed would be
    motion nobody asked for. A scene summoned while paused shows the annotated
    pose at 4.2 s (`g8-paused-switch/`). O2's `stillPerception` comment was
    corrected to match.
  - G4, G6, and G8 pass for all four scenes. Results are tabulated in
    `audit-artifacts/automata/gpt6-handoff.md`. Suite: 367/367; lint, `tsc`, and
    `git diff --check` are clean.
  - Still open:
    - O8: independent review and the README "Home Page Visuals" rewrite. The
      README still describes Sisyphus and Icarus.
    - G9: waits on O9, and this environment has no image-generation tool for
      Opus.
    - G10: needs the user's explicit confirmation; the handoff lists its scope.
- 2026-09-27 [GPT-6], integration follow-up requested by the user:
  - Reviewed the multi-scene implementation and completed O8 using a fresh
    independent reviewer that did not implement or inspect the renderer. The
    implementer's integration record is `docs/automata-integration.md`; the
    independent findings and supplements are preserved at
    `audit-artifacts/automata/independent-review.md`.
  - Found and fixed a composed transition defect in G4: scene changes replayed
    the first-load canvas fade and exposed the incoming fallback over the dot
    blend. Scene changes now start with an opaque canvas. The new audit checks
    computed opacity before any pause or screenshot operation.
  - Refined O5's Talos elbow/knee and Athena crest anchors as part of the user's
    integration request, and clarified covered-joint/neck-base conventions.
    All 54 points pass the figure landing gate; covered joints remain inferred.
  - Expanded G2/G4/G6 evidence: 52 lifecycle checks, all-scene paused/reduced
    selections, mid-transition freeze, full numbered-control wrap and one live
    announcement per activation, explicit post-departure selection samples,
    all-width perception captures, and composed transition/reset frames held
    with the real pause control. This changes the existing audit scripts;
    no fifth capture script was added.
  - G8 reverified: 367 tests, lint, types, whitespace check, both static builds,
    all four production layout widths, and isolated all-scene pacing pass.
    Pacing median is 33.3 ms, p95 at most 35 ms, maximum 40.7 ms, with no gaps
    over 50 ms or long tasks during sampling. Lighthouse is desktop 98 and
    mobile 79 for performance; accessibility/best-practices/SEO are 100 on both.
    Mobile LCP 5.4 s remains documented rather than claimed resolved.
  - Rewrote README home visuals and architecture. Independent follow-up found
    no additional concrete visual defect in the supplied final evidence.
    v1 integration is accepted with the explicitly recorded limitations.
    O9/G9 stay in the separate v2 release; G10 cleanup still needs the plan's
    explicit user confirmation. No legacy files were deleted, and no commit,
    push or deployment was performed.
