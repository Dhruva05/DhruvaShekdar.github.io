# Mythic artwork integration: instructions and plan

Status updated 13 September 2026 by Codex at the user's request: **phase A is
complete; phase B is implemented but not accepted because frame pacing fails.**
Tests, lint, types, both production builds, all 16 panel captures, and lifecycle
checks have passed on the recorded candidate. Renderer optimization, final
motion evidence, and phase C review remain. Implementation is paused after the
interrupted run; this update records progress only. See "Phase B: completed work
and remaining tasks" below for evidence and the resumption order.

Work is split between two agents; see
the ownership split below before making any edit, including "Skills: where they
live and how to use them" for the seven skills in `.agents/skills/` and the one in
`.kiro/skills/`.

## Objective

Integrate the four newly generated Greek myth illustrations into the existing
homepage, using the animated halftone aesthetic of
[Lance Yan's website](https://www.lanceyan.com/). Preserve Dhruva's portfolio
content, existing navigation, accessibility, and GitHub Pages static export.

Use this document as the implementation brief. Record any material deviation and
the evidence behind it here before calling the integration complete.

## Inputs and existing behavior

The new artwork lives in `public/images/mythic/generated/`:

1. `athena-cobalt.webp` — primary portrait and initial scene.
2. `sisyphus-cobalt.webp` — uphill effort and a strong diagonal.
3. `icarus-cobalt.webp` — flight, wings, and flowing drapery.
4. `atlas-cobalt.webp` — kneeling figure beneath a celestial sphere.

Each has a 1024 × 1536 PNG master, a matching full-size WebP, and a 640 × 960
WebP edition. They are complete images with opaque white backgrounds and fine
engraved print texture. Their generation prompts and provenance are recorded in
`docs/mythic-image-prompts.json` and `docs/mythic-image-library.md`.

Only the eight WebP editions live under `public/`. Step 2 moved the masters and
the generated `index.html` and `manifest.json` to git-ignored
`docs/mythic-masters/`, so a static export can no longer publish them.

The pre-integration homepage used two animated layer-based scenes, Sisyphus and
Icarus, inside `HalftoneCanvas`. The current homepage uses the four complete
portrait scenes. Reveal, pointer focus, pause/resume, reduced-motion support,
and hidden/offscreen suspension have been retained and checked; the target
30 fps playback remains an open performance requirement.

The working tree already contains substantial unrelated and prior changes.
Preserve them. Do not replace files with versions from Git merely to obtain a
clean diff, and do not overwrite the existing animation atlases.

`src/components/home/mythic-animation/` is dead code: nothing imports it except
`src/content/deploy.test.ts` and its own `rig-manifest.test.ts`, which assert
that specific files there still exist. The live renderer is
`src/components/home/halftone/`. Do not edit, extend, or delete the
`mythic-animation` directory as part of this integration.

## Ownership split

Two agents implement this plan.

- **Opus 5** owns work that can be specified, written, and proven without a
  browser: content contracts, pure maths and their unit tests, skills,
  accessible copy, asset-budget decisions, the fidelity matrix, blind review,
  and the final record.
- **Codex** owns every part that requires rendering, capture, tuning, browser
  audits, or the repository's full check suite.

The split exists for two reasons. The open-ended capture-and-tune loop is the
most expensive part of this integration, and keeping it out of the same context
as the bounded authoring work stops one from starving the other. Separately, the
independent review this plan requires is only meaningful if the reviewer did not
write the renderer.

### Step assignment

| Step | Owner | Scope held by that owner |
| --- | --- | --- |
| 1 Baseline | Codex | Reference and current capture at all viewports and temporal checkpoints |
| 1 Baseline | Opus | Fidelity matrix authored from Codex's captured artifacts |
| 2 Register scenes | Opus | `src/content/home.ts`, `home.test.ts`, asset selection and budget |
| 3a Framing maths | Opus | `portrait-frame.ts` and its tests: pure, browser-free |
| 3b Sampling and paint | Codex | `portrait-field.ts`: image sampling, dot painting, pointer response |
| 4 Canvas lifecycle | Codex | `halftone-canvas.tsx` adaptation and static fallback |
| 5 Composition | Codex | `editorial-home.tsx` and `src/app/globals.css` |
| 5 Copy | Opus | Scene labels, accessible descriptions, control accessible names |
| 6 Verify | Codex | Audits, tuning iterations, `npm test`, lint, types, both builds |
| 6 Review | Opus | Blind visual review, integration record, remaining-difference list |

### File ownership

Neither agent edits a file the other owns. This is the whole conflict-avoidance
mechanism; there is no merge step.

| Path | Owner |
| --- | --- |
| `src/content/home.ts`, `src/content/home.test.ts` | Opus |
| `src/components/home/halftone/portrait-frame.ts` and its test | Opus |
| `.agents/skills/**`, `.kiro/skills/**` | Opus |
| `docs/mythic-integration-plan.md` narrative sections | Opus |
| `src/components/home/halftone/portrait-field.ts` and its test | Codex |
| `src/components/home/halftone/portrait-playback.ts` and its test | Codex |
| `src/components/home/halftone/halftone-canvas.tsx` | Codex |
| `src/components/home/editorial-home.tsx`, `src/app/globals.css` | Codex |
| `scripts/**` | Codex |
| `audit-artifacts/mythic-integration/**` | Codex writes, Opus reads |
| Decision log at the end of this document | Append-only, both |

If a change appears to need a file the other agent owns, record the request in
the decision log instead of editing across the boundary.

The user explicitly requested this plan's progress update on 13 September 2026;
Codex updated its status and integration record under that instruction. The
implementation ownership above and Opus's final review responsibility remain.

### Interface contract between 3a and 3b

Opus writes `portrait-frame.ts` first and Codex builds against it without
changing it. It exports pure functions only, with no canvas, DOM, or image
dependency:

- Contain-fit placement of a 2:3 source inside the panel, including the ~6%
  motion gutters and the bottom rail clearance.
- The loop's bounded depth/parallax offset as a function of elapsed seconds,
  continuous across the loop seam.
- The dot-shape blend parameter as a function of elapsed seconds.
- The pointer displacement contribution, given a pointer position, a radius, and
  an eased amount, bounded by a stated maximum.
- A reduced-motion evaluation that returns the neutral, fully revealed state.

Anything that touches `getImageData`, `HTMLImageElement`, or
`CanvasRenderingContext2D` belongs in `portrait-field.ts` and is Codex's.

### Sequencing

1. Opus phase A: skills, this ownership section, step 2, step 3a, copy.
2. Codex phase B: step 1 capture, steps 3b, 4, 5, then step 6 checks and audits,
   iterating on tuning until the audits are clean.
3. Opus phase C: fidelity matrix and blind review of Codex's evidence, with no
   expected verdict supplied.
4. Defects from phase C return to Codex phase B. Repeat until only documented
   minor differences remain.

Phase A and the phase B capture work are independent and may run concurrently.

Every phase starts the same way: read
`.agents/skills/scoped-diff-discipline/SKILL.md`, check `git status`, and confirm
which files this phase is allowed to touch before the first edit.

### Token discipline

- Navigate `src/app/globals.css` (2250 lines) by search, never by full read.
- Never read the PNG masters or open the generated `index.html` preview.
- Reuse the four existing audit scripts before writing a fifth.
- Cap the evidence crossing into review: one screenshot per scene per breakpoint
  plus one contact sheet, not the whole capture directory.
- Prove motion maths with `portrait-frame.ts` tests before spending a browser
  iteration on it.

### Skills: where they live and how to use them

Skills are Markdown files with YAML frontmatter, one per directory, named
`SKILL.md`. Two directories hold them:

- `.agents/skills/` — the Codex-facing set, tracked in Git. Seven skills.
- `.kiro/skills/` — the Kiro-facing set. One skill. This directory is untracked,
  so edits there will not appear in a `git diff`.

The directory is a convention, not an access boundary. Either agent can and
should read either set; load by task, not by which folder a file sits in.

Six of these skills were written for this integration. Read the ones a step names
before starting that step, not after a defect appears.

| Skill | Path | Read before | What it obligates |
| --- | --- | --- | --- |
| reference-portfolio | `.agents/skills/reference-portfolio/SKILL.md` | Steps 1 and 6 | Baselines captured at matching states, a fidelity matrix with explicit match/adapt/omit decisions, motion forensics over time rather than single frames, analysis-only treatment of the reference site |
| portrait-halftone-rendering | `.agents/skills/portrait-halftone-rendering/SKILL.md` | Steps 3a and 3b, and every tone or pitch change | Its ordered debug ladder for opaque portraits, replacing the layer-sheet ladder; starting tone from `DARK_SUBJECT_TONE` and never from `INK_EXPOSURE`; sampling once per asset or resize; keeping per-frame cost tied to the dot grid |
| canvas-lifecycle-verification | `.agents/skills/canvas-lifecycle-verification/SKILL.md` | Step 4 and the paused, inactive, reduced-motion, and failure acceptance rows | Proving each gate by paint count and `data-motion`, not by appearance; preserving the error/hidden/offscreen/reduced/paused/running precedence; asserting complete teardown; keeping pixel assertions out of Vitest |
| motion-evidence-capture | `.agents/skills/motion-evidence-capture/SKILL.md` | Any capture in steps 1 or 6 | Reusing the four existing scripts before writing a new one; `isMobile` on the three narrow viewports; waiting on `data-motion` rather than a timeout; measuring frame pacing in a pass with no screenshots; one directory per pass |
| static-export-asset-budget | `.agents/skills/static-export-asset-budget/SKILL.md` | Step 2 and the deployment acceptance row | Keeping masters and generated previews out of `public/`; WebP delivery; `assetPath` for every browser URL; decoding only the active scene; asserting the budget in a test |
| blind-visual-review | `.agents/skills/blind-visual-review/SKILL.md` | Phase C only | A reviewer who did not write the renderer, an evidence handoff that states intent but no verdict, findings reported as defects/questions/observations with no proposed implementation |
| scoped-diff-discipline | `.agents/skills/scoped-diff-discipline/SKILL.md` | The first edit of every session | No Git restore or reset to tidy the diff; no edits across the file-ownership boundary; leaving `mythic-animation/` alone; accounting for every changed path before reporting |
| visual-fidelity | `.kiro/skills/visual-fidelity/SKILL.md` | Any visual change | The four target viewports, the typography and palette targets, and evidence over compilation |

How to apply them:

- A skill's checklist is an obligation for the step that names it, not background
  reading. If a step's skill requires evidence, the step is not done without it.
- Where two skills overlap, the more specific one wins: portrait scenes follow
  `portrait-halftone-rendering`, and the layer-sheet ladder in `visual-fidelity`
  does not apply to them.
- Where this plan and a skill disagree, this plan wins for this integration.
  Record the conflict in the decision log so the skill can be corrected rather
  than quietly ignored next time.
- If a skill turns out to be wrong or incomplete, fix the skill. Skills are owned
  by Opus per the file-ownership table, so Codex records the correction request in
  the decision log instead of editing it.

## Visual and motion instructions

### Reference qualities to reproduce

- A white editorial page with the existing desktop 65/35 split and fine divider.
- A large, recognizable subject in the artwork panel.
- Cobalt/cyan highlights, deep navy shadows, and visible digital halftone marks.
- A smooth initial reveal, continuous visual movement, and pointer response.
- The numbered next-scene control beside the heading.

Inspect the live reference at multiple temporal checkpoints, including pointer
entry and departure. Use its rendered appearance as evidence; do not copy its
source implementation or deploy its media. Existing reference observations in
`docs/lanceyan-recreation.md` are supporting evidence, not a substitute for
checking the current page.

### Adaptation for these images

The reference has moving source footage. The new assets are still illustrations.
Animate their screened presentation using subtle depth, coherent displacement,
and changing dot shapes. Preserve the figures' anatomy and the relation between
their hands, wings, rocks, and spheres.

The proposed motion is a seamless loop of approximately 14 seconds:

- Very slow, bounded depth/parallax movement across the whole composition.
- A restrained wave in the printed field and a smooth transition between rounded
  and diamond-like marks, tuned against the reference.
- A local pointer ripple that eases in and settles after departure.
- A one-time reveal of approximately 0.9 seconds on initial load or scene change.

These are starting values for visual testing, not claims about exact reference
timing. Keep the page calm enough for reading. Do not make the anatomy wobble,
detach wings, float a supported boulder, or simulate separate limb movement from
a single flat image. Literal wingbeats, walking, or a rotating filmed sculpture
would require additional authored layers or video and are outside this approach.

### Color, texture, and framing

- Preserve the generated source colors, including restrained magenta accents.
- Do not apply the old engraving exposure unchanged: its aggressive gamma and
  forced cobalt palette would crush the new artwork's existing shading.
- Sample the image into a controlled dot field rather than stacking a coarse
  CSS filter over its baked-in engraving.
- Begin with roughly 3.4 CSS pixels between marks; this is already
  `TARGET_DOT_PITCH` in `src/components/home/halftone/halftone-grid.ts`, so start
  from the existing constant and adjust only after comparing desktop and mobile
  captures for facial and feather detail.
- Contain-fit the complete 2:3 source with motion gutters of approximately 6%
  and room for the bottom caption/control rail.
- Preserve helmet crests, hands, wing tips, and feet throughout the full loop.
- Remove the mobile Sisyphus-only vertical offset that was tuned for the old
  layered composition.

## Homepage behavior

The scene cycle will be:

**Athena → Sisyphus → Icarus → Atlas → Athena**

Keep the existing numbered next-scene button and pause/resume control. Update
scene names and accessible descriptions to match what the new renderer actually
does. Do not retain descriptions of old walking, falling, or wingbeat actions.

Keep portfolio prose, organization marks, profile links, project routes, and
typography unchanged unless testing reveals a defect caused by this integration.

## Proposed implementation

### 1. Establish a baseline

Owner: Codex for all capture. Opus for the fidelity matrix.

- Follow `.agents/skills/reference-portfolio/SKILL.md`,
  `.agents/skills/motion-evidence-capture/SKILL.md`, and
  `.kiro/skills/visual-fidelity/SKILL.md`.
- Inspect the current worktree, relevant tests, and live homepage.
- Capture current and reference pages at matching viewport sizes and states.
- Save evidence under `audit-artifacts/mythic-integration/`. The `before/`
  directory already exists; keep later passes in sibling directories.
- Record a compact fidelity matrix: reference, current implementation, intended
  adaptation, and verification method. Codex captures the evidence and states
  measurements; Opus writes the matrix from those artifacts so the implementer
  does not also grade the result.

#### Fidelity matrix (baseline and original specification)

Authored by Opus from artifacts on disk, not from a live inspection. Reference
columns come from `audit-artifacts/recreation/reference/` (captured 5 September
2026) and the measured table in `docs/lanceyan-recreation.md`; Codex has since
added `audit-artifacts/mythic-integration/reference-timeline/`, which does cover
the reference at phase checkpoints and at pointer entry and departure across all
four viewports. Current columns come from
`audit-artifacts/mythic-integration/before/report.json` and
`baseline-current/report.json`, which agree on every measurement.

The "Current, measured" column below means the pre-integration baseline, not
the current four-scene renderer. The intended-adaptation column records phase
A's starting specification. Renderer tone, narrow-panel pitch, and reveal were
subsequently tuned; their current values and evidence are in the phase B record.
Opus still needs to refresh this matrix against the September 13 reference
captures and the final accepted implementation.

| Dimension | Reference, measured | Current, measured | Intended adaptation | Verification |
| --- | --- | --- | --- | --- |
| Page split | 65/35 at 1440x900: copy column 936px, panel 504px; fine divider | Same 504px panel, 0 overflow at all four widths | Match — unchanged by this integration | Codex, four-viewport audit; regression only |
| Type | Libre Baskerville, 36/18px desktop under a 0.85 page zoom | 32/16px desktop, 32/18px at 768, 24/16px at 390, 20/15px at 320, prose `rgb(82,82,82)` | Match — no typography change | Codex, computed type in `report.json` |
| Subject | One oversized cropped portrait filling the panel | Two small layered etchings composed in an 800x1200 stage, cover-fitted | Adapt: four complete 1024x1536 illustrations, contain-fitted so no anatomy is cropped | Opus, `portrait-frame.test.ts` bounds; Codex, panel close-ups |
| Framing | Subject bleeds past the panel edges | Cover fit shows the middle ~84% of the stage width | Deviate deliberately: `contain` with 6% motion gutters and 72px rail clearance. Cover-cropping a 2:3 illustration removes helmet crests, wing tips, and feet | Opus, full-loop containment test at all four panel sizes |
| Palette | White ground, cobalt/cyan, near-black shadows, sparse magenta | `INK_EXPOSURE`: `inkFloor` 0.06, `gamma` 0.55, `desaturation` 0.94, forced cobalt | Adapt: `PORTRAIT_TONE` at 0.16 / 0.85 / 0.22, from `DARK_SUBJECT_TONE`. The line-art curve flattens artwork that is already shaded and discards its magenta | Opus, contract test asserts the two tones stay distinct; Codex, colour in captures |
| Dot pitch | Coarse animated dots, clearly resolvable | `TARGET_DOT_PITCH` 3.4 CSS px, 8..320 columns | Match: start at 3.4 unchanged; adjust only if a face fails to read at 320px, where the panel spans under 100 columns | Codex, panel close-ups at 320 and 1440 |
| Loop | ~14.65s video loop | Layered loops of 11s and 13s | Adapt: 14s `PORTRAIT_LOOP_SECONDS`, seamless by construction rather than by crossfade | Opus, seam value-and-slope continuity test; Codex, contact sheet |
| Motion paradigm | Genuine source motion in footage | Articulated layers: climbing, wingbeats, a fall | Deviate: a still image cannot articulate. Bounded depth/parallax, a low-frequency field wave, and a round-to-diamond mark blend. No wingbeat, walk, or limb motion | Opus, per-frame displacement bounds; Codex, motion audit |
| Pointer | Local response on entry, settles after departure | `FOCUS_EASE` 0.16 per frame, radius 0.42 of the shorter side, strength 0.5 | Match the rate; add a bounded outward ripple capped at 2.4px that crests at half the radius | Opus, displacement ceiling and exact-settle tests; Codex, hover and departure captures |
| Reveal | Smooth entry on load | Top-to-bottom sweep, `revealGate` softness 0.32 | Match: 0.9s smoothstep, reaching exactly 1 so the canvas has a definite ready point | Opus, monotonic reveal test; Codex, first-frame capture |
| Controls | Numbered next-scene control beside the heading | Numbered control plus a pause control | Match; four scenes, and each scene names itself in its own accessible label | Opus, control-name contract test; Codex, keyboard and focus |
| Reduced motion | Not assessed | Holds one representative pose per scene at `stillTime` | Adapt: neutral is time-independent for a portrait, so there is no pose to choose and every visitor sees the same still composition | Opus, neutral-state test; Codex, live preference change |
| Lifecycle | Not assessed | Pauses hidden/offscreen, 30fps with fractional carry, manual pause | Match — retained wholesale | Codex, paint counts and `data-motion` |
| Asset budget | Not applicable | 13.1 MB under `public/images/mythic/generated/`, incl. 10.9 MB of masters and a routable `index.html` | Deviate from the generated layout: publish the 8 WebP editions only, 2,190,432 bytes, masters git-ignored outside `public/` | Opus, `home.test.ts` budget and absence tests, confirmed against `out/` |
| Scene count | One subject | Two | Adapt: four, Athena leading as the strongest portrait | Opus, cycle-order contract test |

#### Fidelity matrix (refreshed against the frozen candidate)

Authored by Opus at 15:40 on 13 September 2026, replacing the specification
matrix above as the current record. Reference columns are the 13 September
measurements in `reference-measured/report.json`, captured live from
lanceyan.com. Implementation columns are the frozen candidate:
`final-verification/export-visual/report.json` (a served production export, not a
dev server), `final-verification/panels/panel-report.json`, and
`final/pacing/motion-report.json`. No runtime source has changed since 15:04:58;
all of this evidence postdates it, so the matrix describes one build.

| Dimension | Reference, measured 13 Sep | Frozen candidate, measured | Verdict |
| --- | --- | --- | --- |
| Panel width | 503px at 1440x900 | 504px, 35% of 1440 | Match, within 1px |
| Prose measure | 452px desktop, 576px at 768, 342px at 390, 272px at 320 | Unchanged from baseline; same four widths | Match |
| Heading type | Libre Baskerville 36px/40px desktop and 768; 28px/28px at 390 and 320 | 32px desktop and 768, 24px at 390, 20px at 320 | Adapt, as specified: the reference renders under a 0.85 page zoom, and this page declines a global zoom to keep mobile type readable |
| Prose type | 18px/29.25px desktop and 768; 16px/28px at 390 and 320; `rgb(82,82,82)` | 16px desktop, 18px at 768, 16px at 390, 15px at 320; same colour | Adapt; colour matches exactly |
| Secondary type | 14px/20px, `rgb(115,115,115)` | 13px, `rgb(115,115,115)` | Match in colour, 1px smaller |
| Page height | 1285 / 1325 / 1930 at 320 / 390 / 768 | 1185 / 1210 / 1508 | Differs by content, not by layout: this page carries less copy |
| Overflow, errors | 0 horizontal overflow at all four widths | 0 overflow, 0 console errors, 0 failed requests at all four widths, served from the export | Match |
| Subject and framing | Oversized subject bleeding past the panel edges | Four complete illustrations, contain-fitted. 16 of 16 panels carry no clipped edge; artwork clears the rail at every viewport | Deviate as specified, and verified |
| Dot pitch | Coarse, clearly resolvable dots | 2.816px at 320, 2.813px at 390, 3.405px at 768 and 1440 | Adapt: narrower panels were given a denser screen than the specified 3.4 to hold Icarus's ankle |
| Palette | White ground, cobalt/cyan, near-black shadows, sparse magenta | Chroma preserved at `desaturation: 0`, `inkFloor: 0.08`; violet and magenta accents visible in Athena's crest and drapery | Match, and closer than the specification's 0.22 desaturation would have been |
| Ink density | Not measurable from the reference | 0.156–0.271 desktop, 0.138–0.235 at 320px; Athena densest, Icarus lightest | Adapt; uniform tone across four drawings of different density |
| Frame pacing | ~14.65s loop, continuous | **Fails.** Median gap 61.8ms Atlas, 41.6ms Athena, against a 30–37ms gate; 242 long tasks on Atlas | **Open defect**, see the blocker below |
| Temporal behaviour | Reference timeline captured at five phases plus pointer entry and departure | Not captured for this candidate | Unverified |

### 2. Register the four artwork scenes

Owner: Opus. Codex does not edit `src/content/`.

Update `src/content/home.ts` so it remains the source of truth for scene IDs,
labels, asset URLs, accessible descriptions, and scene motion offsets.

Use `assetPath` from `src/lib/paths.ts` for every browser asset URL. Select WebP
delivery assets rather than serving PNG masters during normal homepage use.
Load only the current scene's image initially; avoid decoding all four at startup.

Completed in phase A: the PNG masters and generated preview were moved outside
`public/`, following `.agents/skills/static-export-asset-budget/SKILL.md`.
The original directory totaled about 13.1 MB, including about 10.9 MB of PNG
masters. `home.test.ts` now asserts the eight-WebP delivery budget and the absence
of masters, `index.html`, and `manifest.json` from the published directory.

Update the scene contract tests in `src/content/home.test.ts` to check unique
scenes, valid local assets, useful descriptions, and reasonable asset sizes. The
existing suite already pins label length, an `alt` that mentions motion,
`stillTime` inside the loop, and exposure ranges; extend rather than replace it.

### 3a. Framing and motion maths

Owner: Opus. Pure module, no canvas or image dependency. Read
`.agents/skills/portrait-halftone-rendering/SKILL.md` first; its fit, gutter, and
bounded-motion rules are what this module has to encode, and its "Motion On A
Still Image" section defines what these functions must refuse to express.

Create `src/components/home/halftone/portrait-frame.ts` exporting the functions
named in the interface contract above. Add tests for full-loop bounds, loop
continuity across the seam, neutral reduced-motion output, pointer displacement
limits, and invalid or empty dimensions. `mythic-scene.test.ts` is the precedent:
it proves framing by computing bounds across a loop rather than by screenshot.

Codex builds against this module and does not modify it.

### 3b. Sampling and painting

Owner: Codex.

Create `src/components/home/halftone/portrait-field.ts`.

Responsibilities:

- Sample a downscaled image once per asset/size change.
- Cache positions, source colors, tonal coverage, and depth information.
- Paint the reveal, continuous motion, dot shapes, and pointer response, using
  the bounds and offsets from `portrait-frame.ts`.
- Batch similar colors/opacity levels to limit canvas draw calls.

Keep image readbacks out of the animation loop. Avoid per-frame React state,
layout measurements, full-resolution pixel scans, or allocations proportional to
the original image resolution. Bound the screen density and canvas pixel ratio;
`MAX_DEVICE_PIXEL_RATIO` in `halftone-canvas.tsx` is the existing precedent.

Follow `.agents/skills/portrait-halftone-rendering/SKILL.md`. In particular, do
not route these opaque illustrations through the atlas line-art exposure.

### 4. Integrate with the canvas lifecycle

Owner: Codex. Verify against
`.agents/skills/canvas-lifecycle-verification/SKILL.md`.

Adapt `src/components/home/halftone/halftone-canvas.tsx` to the complete-image
renderer while retaining:

- Approximately 30 fps pacing with fractional timing carried forward.
- Manual pause/resume without a scene-time jump.
- Live updates to `prefers-reduced-motion`.
- Independent document-visibility and intersection gates.
- No active animation frames while hidden, offscreen, paused, or reduced.
- Fine-pointer-only interaction that clears on pointer departure.
- Cancellation and cleanup of image callbacks, observers, events, and animation
  frames when a scene changes or the component unmounts.

Provide a visible static image beneath the canvas for initial loading, disabled
JavaScript, and canvas failure. Reveal the canvas only when its first valid
frame is ready. A failure to load an image must not break scene switching or the
portfolio content.

### 5. Update composition and controls

Owner: Codex for `editorial-home.tsx` and `src/app/globals.css`. Opus for scene
labels, accessible descriptions, and control accessible names, which live in
`src/content/home.ts`.

Make only the necessary changes in
`src/components/home/editorial-home.tsx` and the relevant rules in
`src/app/globals.css`:

- Four-scene count, labels, and descriptions.
- Static image fallback and canvas layering.
- Complete artwork framing and rail clearance.
- Smooth scene entry without a flash or layout shift.
- Removal of the obsolete Sisyphus-specific mobile offset.

Retain keyboard access and visible focus. Under reduced motion, show a complete,
stable composition immediately and disable continuous pointer effects.

Verify this step against `.kiro/skills/visual-fidelity/SKILL.md` for the viewport,
typography, and palette targets, and capture the panel close-ups described in
`.agents/skills/motion-evidence-capture/SKILL.md` — the four-viewport audit alone
will not show the panel on the narrow layouts, where it sits below the fold.

### 6. Verify and refine

Owner: Codex for every command and audit below. Opus for the blind review that
follows them.

Run the repository's required checks:

```sh
npm test
npm run lint
npx tsc --noEmit
npm run build
GITHUB_ACTIONS=true npm run build
```

Run the visual audit against the local preview and validate the exported site
under its actual GitHub Pages base path. A successful build alone does not verify
the appearance or motion.

Add a focused browser audit in `scripts/mythic-portrait-audit.mjs` only if the
four existing scripts leave an acceptance row unproven. `visual-audit.mjs`,
`panel-audit.mjs`, `scene-strip.mjs`, and `mythic-motion-audit.mjs` between them
already cover viewport overflow and computed type, panel close-ups and rail
geometry, loop contact sheets, and frame-gap and long-task measurement;
`.agents/skills/motion-evidence-capture/SKILL.md` maps each acceptance row to the
script that satisfies it. Keep old evidence distinct from new results.

## Acceptance criteria

| Area | Required result |
| --- | --- |
| Assets | All four generated images appear in the correct cycle; no old atlas is accidentally used by the new scene renderer |
| Desktop | 1440 × 900: existing 35% panel, clear face/silhouette, no cut-off anatomy, rail unobstructed |
| Responsive | 320 × 568, 390 × 844, and 768 × 1024: complete artwork, readable controls, zero horizontal overflow; use mobile emulation for the three narrow audit sizes |
| Continuous motion | Observable changes over a full loop, seamless reset, no flashing, tearing, detached features, or abrupt jumps |
| Pointer | Local response is bounded and returns smoothly to rest; touch scrolling does not leave a stuck effect |
| Pause | Pixels and scene time stay stable while paused, then resume smoothly |
| Reduced motion | Complete still composition immediately; no reveal animation, ambient movement, or pointer ripple; preference changes apply live |
| Inactive state | Hidden/offscreen rendering stops; resuming does not skip forward by the inactive duration |
| Failure handling | Static artwork remains usable when canvas rendering fails; scene switching can recover after a failed scene |
| Performance | Sampling happens on load/resize, not every frame; investigate initialization tasks over 100 ms and active frame gaps over 50 ms |
| Access | Correct descriptions, keyboard scene switching and pause/resume, visible focus, decorative canvas excluded from the accessibility tree |
| Deployment | Static export builds and generated assets resolve under the GitHub Pages base path |
| Regression safety | Existing tests pass and unrelated worktree changes remain intact |

Capture all four scenes at the target widths. For motion, sample the start,
quarter-cycle, midpoint, three-quarter point, and loop reset, plus pointer entry
and departure. Measure normal frame pacing separately from screenshot capture so
capture overhead is not mistaken for animation cost.

Have an independent reviewer inspect the rendered results without supplying an
expected verdict. Opus performs this review under
`.agents/skills/blind-visual-review/SKILL.md`, in a session that did not write
the renderer, and returns findings only. Codex fixes any significant visual or
behavioral defect before completion is declared.

## Deliverables

- Four integrated, animated homepage scenes using the generated artwork.
- Static fallback and working motion/accessibility controls.
- Focused regression tests and any necessary browser audit tooling.
- Desktop/mobile screenshots and measured motion/lifecycle evidence.
- An updated integration record describing matched qualities, intentional
  adaptations, checks completed, and remaining limitations.

Do not publish, deploy, commit, or push as part of this integration unless the
user requests that action. Local preview and production-export verification are
part of the implementation work.

## Integration record

Phase A and the provisional phase C review were recorded by Opus. Codex updated
the phase B results and remaining work on 13 September 2026. Historical passes
and decision-log entries are retained; they are not the current acceptance state.

### Phase A: complete

| Step | Result |
| --- | --- |
| Skills | Six new skills in `.agents/skills/`, plus the corrected halftone ladder in `.kiro/skills/visual-fidelity/SKILL.md` |
| 1 Matrix | Authored above from Codex's captured artifacts |
| 2 Asset budget | `public/images/mythic/generated/` is 8 WebP editions, 2,190,432 bytes (2.09 MiB), down from 13.1 MB. Masters, `index.html`, and `manifest.json` are in git-ignored `docs/mythic-masters/` |
| 2 Contract | `portraitScenes` in `src/content/home.ts`: four scenes in cycle order, two editions each, rail label and caption, accessible description, per-scene control name, `portraitControls`, `PORTRAIT_TONE` |
| 3a Maths | `src/components/home/halftone/portrait-frame.ts`, pure, no canvas/DOM/image reference |
| 5 Copy | Scene labels, captions, descriptions, and control accessible names, all in `src/content/home.ts` |

Checks run by Opus at 15:00, after Codex's steps 3b–5 had landed: `npm test`
(20 files, 278 tests, all passing — of which 43 in `portrait-frame.test.ts` and 35
in `home.test.ts` are Opus's), `npm run lint` clean, `npx tsc --noEmit` clean, and
`npm run build`. The build was run only to confirm the asset budget:
`out/images/mythic/generated/` contains exactly the eight WebP editions and no
master, preview page, or manifest. The audits, the base-path build, and the visual
verification in step 6 remain Codex's. These counts are a snapshot of a tree that
Codex was editing concurrently; re-take them on a settled tree before relying on
them.

`PORTRAIT_TONE` is numerically identical to `DARK_SUBJECT_TONE`, deliberately.
The skill names that constant as the starting point for a dark subject on light
paper and requires one value to change at a time against captures, so phase A
starts there rather than guessing an offset.

### Phase B: completed work and remaining tasks

**Implemented, with final acceptance pending.** No commit, push, publication, or
deployment has been performed. Existing unrelated worktree changes were
preserved. The interrupted optimization assignment has not produced a completed
palette optimization or a passing performance result.

| Step | Status | Work completed |
| --- | --- | --- |
| 1 Baseline | Capture complete; matrix refresh pending with Opus | Fresh local/reference viewport measurements and reference timeline/pointer captures; old two-scene panel, loop, and pacing baselines preserved separately |
| 3b Sampling and paint | Implemented; performance refinement open | Whole-image contain-fit sampling cached per image/size, source colors and coverage, bounded drift/wave/pointer response, round-to-diamond marks, and batched painting |
| 4 Canvas lifecycle | Implemented and lifecycle checks passed | Active-scene responsive image reuse; static loading/no-JS/failure fallback; pause/resume; live reduced motion; independent visibility/intersection gates; pointer clearing; failure recovery and teardown; pure `portrait-playback.ts` tests |
| 5 Composition | Implemented and still captures passed | Four-scene cycle and accessible copy, complete-image gutters and rail clearance, 0.9s fallback-to-canvas crossfade, removal of old mobile offset, readable captions and pause control |
| 6 Checks and audits | Partially complete | Full tests/lint/types and both builds pass; viewport/panel and lifecycle evidence pass; screenshot-free pacing fails; final temporal captures and independent acceptance remain |

Current visual calibration preserves source chroma (`desaturation: 0`), uses
`inkFloor: 0.08`, gamma 0.85, dot scale 0.66, and full-opacity painted dots.
Panels at most 390px wide target 2.8px dot pitch; wider panels target 3.4px.
Measured pitches are 2.816px at 320, 2.813px at 390, and 3.405px at 768/1440.
The shared content tone constant is unchanged. Responsive source cropping and
washed-out highlights were corrected during passes 2–5. A supplemental
independent Codex still review of the four 320px panels in pass 5 found no
significant defect; fine engraving and Icarus's delicate ankle remain minor
limitations. This does not replace Opus's final temporal review.

#### Checks and evidence completed

Evidence paths below are relative to this document.

- **Repository checks:** 280 tests in 20 files passed; `npm run lint` and
  `npx tsc --noEmit` passed on the candidate before optimization.
- **Production builds:** `npm run build` and `GITHUB_ACTIONS=true npm run build`
  passed from an isolated copy of the dirty worktree. Eight portrait WebPs total
  2,190,432 bytes; no generated masters, preview, or manifest ship. The
  [frozen-source verification report](../audit-artifacts/mythic-integration/final-verification/report.md)
  records source hashes and export budgets. Despite its directory name, this is
  pre-optimization evidence, not final acceptance.
- **Layout and stills:** all four viewport audits passed with zero horizontal
  overflow, console errors, or failed requests. Typography, palette, and width
  measurements match the baseline. All 16 scene/viewport panel captures passed
  framing and rail checks. See the
  [export viewport report](../audit-artifacts/mythic-integration/final-verification/export-visual/report.json)
  and [panel report](../audit-artifacts/mythic-integration/final-verification/panels/panel-report.json).
- **Lifecycle:** the [corrected lifecycle audit](../audit-artifacts/mythic-integration/pass-3/lifecycle-corrected/motion-report.json)
  passed 33 checks covering pause/resume, sampling, reduced motion, pointer/touch,
  offscreen suspension, failures/recovery, teardown, and loading/no-JS fallbacks.
  Earlier teardown/recovery failures came from audit instrumentation and were
  corrected; the earlier failed reports remain historical evidence.
- **Real document visibility:** the [native window audit](../audit-artifacts/mythic-integration/pass-3/native-window-visibility/motion-report.json)
  passed four checks. Five seconds of actual hidden state produced zero paints
  or RAF callbacks and identical pixels/time; restoration preserved scene time
  and independent offscreen gating.
- **Audit tooling:** the four existing scripts now support the four-scene cycle,
  reliable readiness, mobile panel crops, separate screenshot-free pacing,
  lifecycle probes, and atomic canvas temporal captures. Raw canvas captures
  exclude CSS opacity, fallback, and rail; page captures cover those layers.

#### Open blocker: renderer cost exceeds the frame budget

The isolated production [pacing report](../audit-artifacts/mythic-integration/final/pacing/motion-report.json)
fails seven checks across four scenes at 1440 × 900. These measurements were
taken without screenshots, so the slowdown is renderer work rather than capture
latency. All 59 runtime source hashes still match the frozen build candidate;
no later palette optimization has landed.

| Scene | Median frame gap | Median painted RAF work |
| --- | ---: | ---: |
| Athena | 41.6ms | 41.4ms |
| Sisyphus | 32.7ms | 32.1ms |
| Icarus | 33.3ms | 20.8ms |
| Atlas | 61.8ms | 61.5ms |

Atlas recorded 242 long tasks and 243 frame gaps over 50ms in the 15-second
measurement. Every scene exceeded the maximum-gap threshold at least once;
Athena and Atlas also failed the median-gap threshold. The current painter
creates many color/path batches each frame.
Reducing this cost is the next task; a bounded palette computed during sampling
is a proposed optimization, not a completed or verified fix. Additional audit
instrumentation now separates preparation from painting for the next profile.

#### Remaining tasks, in resumption order

1. **Codex — optimize `portrait-field.ts`.** Profile batch counts and preparation
   versus painting; bound color/path work while preserving source colors,
   highlights, framing, and the verified narrow-panel detail. Keep palette work
   and image reads out of the animation loop.
2. **Codex — pass screenshot-free pacing.** Re-run all four scenes on an isolated
   production candidate. Retain the existing 30–37ms median-gap gate, investigate
   gaps over 50ms and initialization tasks over 100ms, and require zero active
   long tasks. Do not relax thresholds to hide the failure.
3. **Codex — freeze and revalidate changed source.** Run focused tests, the full
   suite, lint, types, both production builds, and base-path asset checks after
   optimization. Re-capture all 16 panels because palette changes can affect
   color/detail. Recheck lifecycle behavior affected by any runtime changes.
4. **Codex — complete final motion evidence.** Capture all four scenes at all four
   target viewports at loop start, quarter, midpoint, three-quarter, and both
   sides of reset, plus desktop pointer entry/departure. Confirm the 0.9s reveal
   through page evidence. Prepare a compact review handoff: 16 stills, one motion
   contact sheet, measurements, and lifecycle evidence. Earlier screenshot
   seam captures arrived late and cannot establish seamless playback.
5. **Opus — complete phase C.** Refresh the fidelity matrix from the new reference
   measurements/timeline and frozen implementation; independently review the
   still and temporal evidence without an expected verdict. Codex fixes any
   significant findings and repeats affected checks.
6. **Opus — finalize the integration record.** Record accepted results,
   intentional adaptations, and remaining minor differences only after pacing
   and final review pass. Removal of legacy `mythicScenes` and its tests is
   optional follow-up work, not a completion requirement.

### What Codex builds against

`portrait-frame.ts` is fixed; changing a signature there invalidates work in
progress. It exports:

| Export | Purpose |
| --- | --- |
| `computePortraitFit` | Contain fit, safe area, per-axis gutters, source scale |
| `portraitFrameBounds` | The containment claim as a box: rest plus depth, drift, wave, and pointer budget |
| `evaluatePortraitFrame` | One call per frame: artwork box, reveal, dot shape, still flag |
| `portraitDrift` | Bounded depth and parallax offset for a time |
| `dotShapeBlend` | 0 round to 1 diamond for a time |
| `fieldWave` | Per-cell wave displacement, capped at `FIELD_WAVE_AMPLITUDE` |
| `pointerContribution` | Per-cell displacement and swell, capped at `MAX_POINTER_DISPLACEMENT` and `MAX_POINTER_SWELL` |
| `easePointerAmount` | The `FOCUS_EASE` ramp, which settles to exactly zero |
| `revealProgress` | 0..1 over `PORTRAIT_REVEAL_SECONDS`, reaching exactly 1 |

Four things about it are easy to get wrong from the outside:

- Every offset is already inside the gutters `computePortraitFit` reserved. Adding
  drift, wave, and pointer together cannot leave the safe area, so nothing
  downstream needs a clamp. Adding a fifth displacement term would break that
  proof.
- `evaluatePortraitFrame` returns the artwork box in panel CSS pixels; the safe
  area excludes `RAIL_CLEARANCE` (72px) at the bottom. If the rail's real height
  differs, pass `railClearance` rather than adjusting the box afterward.
- Reduced motion is time-independent. There is no `stillTime` for a portrait, and
  passing an elapsed time with `reducedMotion` set changes nothing.
- Tone starts at `PORTRAIT_TONE`, not `INK_EXPOSURE`. The latter is for the
  layered line art and crushes these illustrations.

`mythicScenes` is now dead content. `editorial-home.tsx` reads `portraitScenes`
and `halftone-canvas.tsx` reads `portrait-field.ts`, so nothing outside
`home.test.ts` consumes the layered set. It is left in place through phase B
rather than removed mid-iteration: defects still return to Codex, and deleting it
would also delete the seven tests that cover it. Removing both is an Opus edit,
on request, once the audits settle.

### Phase C: historical provisional review; final review pending

The findings below describe the pass-1/pass-3 state at 14:52–15:00. Subsequent
Codex evidence resolves the crop, lifecycle, hidden-state, fallback, and narrow
Icarus readability concerns. Pacing has since been measured and fails; final
loop/reveal evidence and phase C acceptance remain open. Use the phase B record
above for current status, and retain this review as the history of those fixes.

Run by Opus between 14:52 and 15:00 on 13 September 2026, against
`audit-artifacts/mythic-integration/pass-1`, which was the newest complete pass at
the time. Reported under `.agents/skills/blind-visual-review/SKILL.md` with one
disclosure: the reviewer wrote `portrait-frame.ts`, so it is independent of the
sampling, paint, canvas, and CSS work but not of the framing maths. The evidence
arrived as artifacts on disk rather than as a prepared handoff, so no intent
statement accompanied it and none was assumed.

**Defect, since resolved.** Anatomy was clipped at a hard straight edge in all four
scenes. Detected by comparing each capture's ink extent against the source's, then
by looking for a column or row dense with ink whose neighbour holds none:

| Pass | Panel captures clipped | Motion checkpoints clipped |
| --- | --- | --- |
| `pass-1` | 4 of 16 | 24 of 32 |
| `pass-2/crop-check` | 0 of 4 | not captured |
| `pass-3/panels` | 0 of 16 | not captured |

In `pass-1` the cuts sat at the artwork box's own moving edge — vertical cuts at
x=470..489 and horizontal cuts at y=742..775 in the 504x900 desktop panel — and
took Athena's helmet, Sisyphus's boulder, hand, and both feet, Icarus's wing, and
Atlas's sphere. Athena lost about 38px of width against the source's own ink
extent and Sisyphus about 83px. Every checkpoint type was affected, including
`reset-before`, `reset-after`, `pointer-entry`, and `pointer-departure`. The same
detector finds nothing in `pass-2` or `pass-3`, and the artwork in
`pass-3/panels/mobile-320-athena-panel.png` and
`pass-2/crop-check/desktop-1440-sisyphus-panel.png` is complete and clear of the
rail. Codex found and fixed this independently while the review was running.

**Findings recorded against `pass-3` at 14:58 (historical).**

- Lifecycle: `pass-3/lifecycle/motion-report.json` is `passed: false` with seven
  failures — scene-change teardown, navigation-unmount teardown, in-flight image
  callback detachment, and all three recovery cases (`context-null`, `readback`,
  `image-load`), plus a page error, `target.matches is not a function`. These are
  the "Failure handling" and "Access" acceptance rows and the step 4 cleanup
  requirement.
- Frame pacing is unmeasured for the portrait renderer. Every post-integration
  motion report is `passed: false`; `pass-1/motion/motion-report.json` recorded no
  scenes at all ("No duration for athena"). The only `passed: true` pacing report,
  `baseline-motion/capture/`, has two scenes and therefore predates this work. The
  "Continuous motion" and "Performance" rows are unproven.
- Loop-seam evidence is unreliable rather than adverse:
  `pass-1/motion-14s/motion-report.json` reports that Athena's and Atlas's
  `reset-before` screenshots crossed the seam and that Atlas's `reset-after` was
  601ms late. A pop at the seam can be neither confirmed nor ruled out from it.
- Tone is uniform across four drawings of visibly different density. Measured ink
  fraction at desktop runs 0.133 (Sisyphus) to 0.247 (Athena), and at 320px
  Icarus falls to 0.097 against Athena's 0.184. Whether Icarus reads as too faint
  at 320px is a judgement the numbers cannot settle.
- Uncaptured states: paused, hidden, offscreen, the no-JavaScript static
  fallback, and canvas failure. Reduced motion has one capture,
  `pass-1/lifecycle/lifecycle-reduced.png`.

**Why this is provisional.** `pass-3` was written 2 seconds before it was read, and
`portrait-field.ts`, `halftone-canvas.tsx`, `editorial-home.tsx`, and `globals.css`
were all edited during the review. Reviewing a tree that changes between two reads
produces findings that race the fixes, which is what happened to the crop defect
above. A review worth recording as final needs a frozen pass: a settled tree, one
screenshot per scene per breakpoint, a contact sheet, a motion report that
actually ran, and captures of the paused, reduced, offscreen, and failure states.

Measurements from that historical pass: dot pitch holds at 3.39–3.41 across
all four viewports; the desktop panel is 504x900, exactly 35% of 1440; horizontal
overflow is 0 with no console errors or failed requests at all four widths in
`pass-1/viewports/report.json`; and the artwork clears the rail by 10–21px at
every viewport, against `RAIL_CLEARANCE` of 72.

### Phase C: review of the frozen candidate

Run by Opus at 15:32–15:45 on 13 September 2026 against the frozen candidate.
Same disclosure as above: the reviewer wrote `portrait-frame.ts`, so this is
independent of the sampling, paint, canvas, and CSS work but not of the framing
maths. No handoff or expected verdict was supplied.

Evidence reviewed, all of it postdating the last runtime edit at 15:04:58:
`final-verification/panels` (16 stills), `final-verification/export-visual`
(four viewports served from a production export), `final/pacing`,
`pass-3/native-window-visibility`, and `reference-measured`. The freeze check
records 119 files with only the two audit scripts differing, which this review
re-derived from the file timestamps rather than taking on trust.

**Accepted.** Framing, palette, layout, and narrow-panel legibility all hold.

- No clipped anatomy in any of the 16 panels. A detector for a dense ink row or
  column beside an empty one flagged one candidate, `desktop-1440-atlas`, at
  y=745. Inspecting the artwork's own edge shows the plinth's feathered
  underside, and Atlas's source carries a 42px bottom margin, so the boundary is
  the drawing's, not a crop. Reported as a false positive, not a defect.
- Crests, wing tips, fingers, feet, and both of Sisyphus's supported forms are
  present at desktop and at 320px. Icarus's ankle is thin at 320px but connected.
- Chroma is preserved: violet and magenta read clearly in Athena's crest and
  drapery, which the specification's 0.22 desaturation would have muted.
- Rail clearance holds at every viewport, and captions read at the rail's size.
- Measured pitch, panel width, overflow, and type are in the refreshed matrix
  above. The export serves with zero console errors and zero failed requests.

**Defect, open.** Renderer cost exceeds the frame budget, and it is the one thing
standing between this integration and completion. `final/pacing` fails seven
checks with no screenshots running, so this is renderer work rather than capture
latency:

| Scene | Median gap | Frames in 15s | Gaps over 50ms | Long tasks | Desktop ink |
| --- | ---: | ---: | ---: | ---: | ---: |
| Atlas | 61.8ms | 244 | 243 | 242 | 0.259 |
| Athena | 41.6ms | 361 | 1 | 0 | 0.271 |
| Icarus | 33.3ms | 452 | 7 | 0 | 0.156 |
| Sisyphus | 32.7ms | 451 | 8 | 0 | 0.200 |

Atlas renders at about 16fps against a 30fps target. Cost tracks ink density —
the two densest scenes are the two that fail the median gate — which points at
per-inked-cell work rather than at setup. Two properties of the painter are
visible in `paintPortraitField`: every inked cell contributes five path
operations through `appendMark`'s four cubic segments, and cells are batched by
`cell.colorKey`, a 12-bit key that admits up to 4096 distinct batches, each an
allocated `Path2D` and a separate `fill`. Preserving chroma at `desaturation: 0`
is what multiplied that key's range, so the calibration that fixed the washed-out
highlights is also what made the batch count explode. Both observations are
stated as measured properties of the code, not as a prescribed fix.

**Unverified, not adverse.** No temporal evidence exists for this candidate.
`final/` holds pacing only, so the loop seam, the 0.9s reveal, and pointer entry
and departure are unmeasured on the frozen build. Separately, the 33-check
lifecycle audit in `pass-3/lifecycle-corrected` was written at 15:01:13, before
the 15:04:58 sampling edit, so it does not cover this candidate;
`pass-3/native-window-visibility` at 15:08:53 does. Re-running the lifecycle
audit is cheap and would close that gap.

This review does not claim pixel or motion fidelity. It covers stills at four
viewports, one served export, and one pacing profile. Acceptance stays open on
the pacing defect.

## Decision log

Append-only. One entry per material deviation, cross-boundary request, or
unresolved difference. Format: date, owner, decision, evidence.
Entries describe the state when recorded; later rows and the current phase B
record supersede earlier open findings.

| Date | Owner | Decision or request | Evidence |
| --- | --- | --- | --- |
| 2026-09-13 | Opus | Split implementation by owner and file, added the 3a/3b renderer boundary | This document |
| 2026-09-13 | Opus | Authored six new skills under `.agents/skills/` and corrected the halftone ladder in `.kiro/skills/visual-fidelity/SKILL.md` | Skill files; `npm test`, `npm run lint`, `npx tsc --noEmit` pass |
| 2026-09-13 | Opus | Documented skill locations, per-step load points, and the obligations each skill imposes | "Skills: where they live and how to use them"; every step now names the skills it is verified against |
| 2026-09-13 | Opus | Moved the four PNG masters, `index.html`, and `manifest.json` to `docs/mythic-masters/`. `public/images/mythic/generated/` is now 8 WebP editions, 2.3 MB, from 13.1 MB | `npm run build`: `out/images/mythic/generated/` holds exactly the eight WebP files, no master, preview, or manifest; `home.test.ts` asserts absence, per-file budget, total budget, and that nothing unreferenced is published |
| 2026-09-13 | Opus | Added `/docs/mythic-masters/` to `.gitignore`, a file the ownership table assigns to neither agent | `git check-ignore -v` resolves the rule; 12 MB of archival masters cannot be committed by accident. One line to revert if the masters should be tracked |
| 2026-09-13 | Opus | Put the master-absence assertions in `home.test.ts` rather than extending `src/content/deploy.test.ts`, which the skill named. `deploy.test.ts` is unowned and already carries another agent's uncommitted changes | The assertions follow the same `existsSync(...) === false` pattern; `deploy.test.ts` is untouched |
| 2026-09-13 | Opus | Kept `mythicScenes` exported alongside the new `portraitScenes` instead of replacing it. Replacing it would break `halftone-canvas.tsx` and `editorial-home.tsx`, which Codex owns and has not yet adapted | 265 tests, lint, and `tsc --noEmit` all pass with the live page unchanged; removal noted as an Opus edit once step 4 lands |
| 2026-09-13 | Opus | Portrait scenes carry no `stillTime`. A still image has no representative pose, so the reduced-motion state is the neutral composition and is time-independent | `evaluatePortraitFrame` returns the rest box, `reveal: 1`, round marks at any time under `reducedMotion`; asserted across four times and four viewports |
| 2026-09-13 | Opus | `portrait-frame.ts` exports four functions beyond the five the interface contract named: `portraitFrameBounds`, `fieldWave`, `easePointerAmount`, `revealProgress`. Additive only; the five contracted behaviours are unchanged | The field wave and the reveal are required by the plan's motion section, and both need their bounds proven in a test rather than tuned in a browser |
| 2026-09-13 | Opus | Framing is `contain` with a 6% gutter and 72px rail clearance, against the reference's bled-off subject | Cover-cropping a 2:3 source into a 504x900 panel removes crests, wing tips, and feet, which `docs/mythic-image-library.md` already recorded; `portrait-frame.test.ts` proves the whole source stays inside the safe area for the full loop at all four panel sizes |
| 2026-09-13 | Opus | Corrected the file locations in `docs/mythic-image-library.md`, a doc the ownership table does not assign. The relocation made its "Files" section wrong | Only the locations and the gallery caveat changed; the art-direction and review sections are untouched |
| 2026-09-13 | Opus | Fidelity matrix authored from artifacts, not a live inspection | Reference rows cite `audit-artifacts/recreation/reference/` and `docs/lanceyan-recreation.md`; current rows cite both `mythic-integration` baseline passes, which agree. Codex has since captured `reference-timeline/`, covering the reference at phase checkpoints and pointer entry/departure |
| 2026-09-13 | Opus | Retracted an earlier entry in this log that recorded phase C as blocked because `portrait-field.ts` was absent and the canvas was still layered. That was true when read at 14:35 and false by 14:50: Codex landed steps 3b, 4, and 5 while phase A was being written | `portrait-field.ts`, `portrait-playback.ts`, and the adapted `halftone-canvas.tsx` exist; `editorial-home.tsx` reads `portraitScenes`. An independent auditor caught the stale claim before it was reported as fact |
| 2026-09-13 | Opus | Phase C performed against `pass-1` and reported in "Phase C: attempted, provisional". Found anatomy clipped at a hard straight edge in all four scenes; Codex fixed it independently during the review | Ink-extent comparison against the sources plus a dense-ink-beside-empty edge detector: 24 of 32 `pass-1` motion checkpoints and 4 of 16 panels clipped, versus 0 of 16 in `pass-3/panels` and 0 of 8 in `pass-2`. Athena lost ~38px of width, Sisyphus ~83px |
| 2026-09-13 | Opus | Phase C recorded as provisional, not final. Three of the four renderer files were edited during the review and `pass-3` was written 2 seconds before it was read | A review of a tree that changes between reads races its own fixes, which is exactly what happened to the crop defect. A final review needs a frozen pass plus captures of the paused, offscreen, failure, and no-JavaScript states, which no pass contains |
| 2026-09-13 | Opus | Open for Codex: `pass-3/lifecycle/motion-report.json` is `passed: false` with seven failures — scene-change and unmount teardown, in-flight image callback detachment, all three recovery cases, and a page error `target.matches is not a function`. Frame pacing is still unmeasured for the portrait renderer | Every post-integration motion report is `passed: false`; the only passing pacing report, `baseline-motion/capture/`, covers two scenes and predates this work. The "Failure handling", "Continuous motion", and "Performance" acceptance rows are unproven |
| 2026-09-13 | Opus | Open for Codex, judgement not defect: one tone serves four drawings of different density. Measured ink fraction runs 0.133–0.247 at desktop, and Icarus falls to 0.097 at 320px against Athena's 0.184 | `pass-1/panels/panel-report.json`. Whether Icarus reads too faint at 320px is not settleable from the numbers; `PORTRAIT_TONE` is Opus's to change on request |
| 2026-09-13 | Opus | Corrected two figures in this record after an independent audit: the published set is 2,190,432 bytes, not "2.3 MB" (a `du` block-size reading), and the suite is 20 files / 278 tests after Codex's additions, not 18 / 265 | `du` versus a byte sum over the eight files; `npx vitest run` at 15:00 |
| 2026-09-13 | Codex | Phase B prerequisite request: supply the four-scene content and control-copy contract, selected delivery assets and budget assertions, and `portrait-frame.ts` with explicit exports and passing math tests before renderer integration. No Opus-owned implementation files changed. Baseline work proceeds independently. | Readiness inspection: `home.ts` still contains the two atlas scenes; `portrait-frame.ts` and its test are absent; PNG masters, preview, and manifest remain in `public/images/mythic/generated/`. |
| 2026-09-13 | Codex | Correct the existing audit tooling before using it for integration: discover scene cycles instead of assuming two scenes, time from first paint, and separate pacing measurement from screenshots. Add rendered-reference probes to the existing viewport and panel tools. | `scene-strip.mjs` resets with two clicks; `mythic-motion-audit.mjs` includes screenshot overhead in frame gaps; reference viewport reports currently have no computed-style probes because all selectors are local-only. |
| 2026-09-13 | Codex | Phase A dependency resolved as Opus files arrived in the shared worktree: consume `portraitScenes`, `portraitControls`, and the explicit `portrait-frame.ts` API. Preserve legacy contracts for their existing tests. | 78 content/framing tests pass; eight delivery WebPs total 2,190,432 bytes after Opus asset cleanup. |
| 2026-09-13 | Codex | Implement the 0.9s reveal as a crossfade from the complete static illustration to the complete screened field, so first-frame loading never blanks or partially removes anatomy. Reuse the browser-selected fallback image as the sampler input. Extract lifecycle decisions into Codex-owned `portrait-playback.ts` for DOM-free tests. | Static fallback is server-rendered; the canvas stays hidden until its first successful paint. Three playback tests cover gate precedence, inactive-time handling, and fractional pacing. |
| 2026-09-13 | Codex | Use isolated dirty-worktree snapshots for previews/builds after port 3000 stopped reliably serving hydration chunks; preserve the original server. | Old production baseline passes normal and base-path builds and all four viewport audits. Immutable baseline: `audit-artifacts/mythic-integration/baseline-checks/`; new preview on port 3003. |
| 2026-09-13 | Codex | Correct responsive-image sampling with the whole-image `drawImage` overload. Density-corrected `naturalWidth` was being used as a source-pixel crop, truncating tablet/desktop artwork. Keep real dimensions for aspect/contain fit. | Independent still review found the defect in pass 1; pass 2 crop checks and pass 3 review show complete compositions at all four widths. |
| 2026-09-13 | Codex | Calibrate portrait rendering separately from the shared tone constant: preserve chroma (`desaturation: 0`), paint at full opacity because source color and dot area already carry shading, and retain light engraving with an `inkFloor: 0.08` override. Keep gamma 0.85 and dot scale 0.66. | Incremental captures in passes 2–3 informed calibration; reviewer identified lost highlights; focused regression retains RGB225 engraving while rejecting white ground. Opus-owned `PORTRAIT_TONE` is unchanged. |
| 2026-09-13 | Codex | Correct mobile capture clipping by cropping a full-page screenshot, and use atomic canvas-pixel captures for temporal checkpoints when screenshot latency crosses a loop seam. These raw frames exclude CSS opacity, fallback, and rail; separate page screenshots/lifecycle checks cover those states. | Pass 1 tablet image had an unpainted bottom band; pass 3 full-page crops show the rail. Pass 1 Atlas screenshot latency reached 800ms; atomic canvas smoke capture encodes pixels in 5–7ms. |
| 2026-09-13 | Codex | Use a 2.8px target pitch on panels at most 390px wide, retaining the 3.4px target elsewhere. This preserves Icarus's ankle connection at 320px after source-fit and tone corrections. Strengthen the pause glyph and keep captions at the rail's text size. | Pass 5 mobile review finds complete, connected figures and no significant still defect; measured 320px pitch is 2.816px. Fine engraving remains an intentional abstraction at this scale. |
| 2026-09-13 | Codex | Verify native visibility independently of Playwright's default forced-focus emulation, using an isolated headed Chrome profile and native window minimization. No synthetic `document.hidden` override. | `pass-3/native-window-visibility/motion-report.json`: five seconds hidden with zero new paints/RAF, identical pixels/time, smooth resume, and independent hidden/offscreen precedence. The corrected lifecycle report separately passes 33 checks. |
| 2026-09-13 | Codex | Keep final acceptance open after screenshot-free production pacing exposed expensive per-frame paint work. Palette/batch optimization was assigned but interrupted before a completed fix or passing result. | `final/pacing/motion-report.json`: Athena median gap 41.6ms; Atlas 61.8ms with 242 long tasks and 243 gaps over 50ms. `final-verification/report.md` explicitly preserves pre-optimization build/layout evidence. |
| 2026-09-13 | Codex | Update this plan's narrative and progress at the user's explicit request. Record completed implementation/checks, supersede historical lifecycle findings, and list optimization, final captures/checks, and Opus review as remaining work. Do not resume implementation during this documentation update. | Current phase B record; 280 passing tests, both builds, 16 panel captures, 33 lifecycle checks, and four native-visibility checks; performance and final temporal acceptance remain open. |
| 2026-09-13 | Opus | Refreshed the fidelity matrix against the frozen candidate and the 13 September reference measurements, keeping the specification matrix above it as history rather than overwriting it | New "Fidelity matrix (refreshed against the frozen candidate)". Reference panel 503px against 504px built; prose colour `rgb(82,82,82)` identical; heading 36px against 32px, the documented page-zoom adaptation |
| 2026-09-13 | Opus | Completed phase C against the frozen candidate. Framing, palette, layout, and narrow-panel legibility accepted; the pacing defect is the only open blocker | 16 of 16 panels carry no clipped anatomy; the one detector flag on `desktop-1440-atlas` at y=745 is the plinth's own feathered edge, confirmed against a 42px bottom margin in the source |
| 2026-09-13 | Opus | Verified the freeze independently rather than accepting it: all runtime source predates the evidence | Last runtime edit `portrait-field.ts` 15:04:58; `final-verification` captures 15:09:05–15:09:56; `final/pacing` 15:11:34. The freeze check's own mismatch list names only the two audit scripts |
| 2026-09-13 | Opus | Finding for Codex: `pass-3/lifecycle-corrected/motion-report.json` was written at 15:01:13, three minutes before the 15:04:58 sampling edit, so its 33 passing checks do not cover the frozen candidate. `native-window-visibility` at 15:08:53 does | File timestamps against the freeze. Re-running the lifecycle audit on the current build would close the gap cheaply |
| 2026-09-13 | Opus | Cross-boundary request, not an edit: the pacing blocker lives in `paintPortraitField` in Codex-owned `portrait-field.ts`. Opus stopped at the boundary rather than optimizing it, per the file-ownership rule | Measured: cost tracks ink density, and the two densest scenes fail the median gate. `appendMark` spends five path operations per inked cell, and batching on the 12-bit `cell.colorKey` admits up to 4096 `Path2D` allocations and `fill` calls per frame. `desaturation: 0` widened that key's range |
| 2026-09-13 | Opus | Kept `PORTRAIT_TONE` unchanged in `src/content/home.ts` despite the renderer overriding two of its three values | `portrait-field.ts` spreads `PORTRAIT_TONE` into `PORTRAIT_FIELD_TONE` and then overrides `desaturation` and `inkFloor`, so the constant is live, not stale. Editing it to match would silently re-tune the render, and the calibration is Codex's evidence-backed decision |
| 2026-09-13 | Opus | Left legacy `mythicScenes` in place. Codex records its removal as optional follow-up, and it is the last consumer of the layered scene tests | Nothing outside `home.test.ts` imports it. Deleting it also deletes seven passing tests, which is not work to do while an acceptance blocker is open |
