---
name: visual-fidelity
description: Verify visual and layout fidelity of this Next.js portfolio against a reference site or a previous baseline. Use when changing the home page layout, typography, palette, halftone canvas, or responsive behaviour, and whenever a change needs screenshot or measurement evidence rather than a compile check.
---

# Visual Fidelity Verification

Compilation is not visual verification. Every visual change in this repository
needs measured evidence at the project's target viewports before it is reported
as done.

## Tools Available

**`scripts/visual-audit.mjs`** is the primary tool. It drives the locally
installed Chrome through Playwright, captures the four target viewports, and
reports the failures that actually matter.

```bash
npm run dev                      # in one shell
node scripts/visual-audit.mjs    # in another
```

Useful flags:

- `--url <origin>` audit a different origin, including the reference site.
- `--path <route>` audit a route other than `/`.
- `--out <dir>` write screenshots and `report.json` somewhere specific.
- `--settleMs <ms>` wait longer before capture for slow animations.

It exits non-zero when any viewport has horizontal overflow, a console error, or
a failed request, so it works as a gate.

**`chrome-devtools` MCP** is configured in `.kiro/settings/mcp.json` for the
cases the script cannot cover: hover and focus states, mid-animation frames,
performance traces, and stepping through interaction.

Three more scripts cover the panel specifically: `scripts/panel-audit.mjs` for
panel close-ups on narrow layouts, `scripts/scene-strip.mjs` for loop contact
sheets, and `scripts/mythic-motion-audit.mjs` for frame pacing and long tasks.
`.agents/skills/motion-evidence-capture/SKILL.md` maps each question to the script
that answers it, and
`.agents/skills/canvas-lifecycle-verification/SKILL.md` covers the paused, hidden,
offscreen, reduced-motion, and teardown states this script does not exercise.

## Target Viewports

Always all four, because the home page changes layout mode between them:

| Viewport | Width | Why it matters |
| --- | --- | --- |
| mobile-320 | 320 | Narrowest realistic device; catches overflow first |
| mobile-390 | 390 | Stacked layout with the visual panel below the prose |
| tablet-768 | 768 | Boundary of the stacked/split breakpoint |
| desktop-1440 | 1440 | Split-screen layout with the 35% visual panel |

Set `isMobile` for the three narrow viewports. Without it Chrome may not apply
mobile media queries, which produces a false pass.

## What To Check

### Layout

- `horizontalOverflow` must be 0. The report names the offending elements.
- The visual panel is 35% of the viewport width on desktop and full width when
  stacked.
- The prose column is capped at 580px and stays optically centred.

### Typography

`report.json` records computed styles. The home page targets:

| Element | Desktop | Mobile |
| --- | --- | --- |
| Name | 36px / 700 | 24px / 700 |
| Prose | 18px | 14px |
| Profile links | 14px | 12px |

The family must resolve to `libreBaskerville`. If it falls back to Georgia the
font failed to load, which the screenshot alone will not make obvious.

Palette: ink `rgb(23, 23, 23)`, body `rgb(82, 82, 82)`, muted
`rgb(115, 115, 115)`. The home page is white-only; a dark render means the
light-palette override on `.editorial-home` regressed.

### Halftone canvas

The canvas is decorative and carries `aria-hidden`, so the scene's description
must remain in the visually hidden sibling paragraph, and it must describe motion
rather than a static subject.

Two different subjects go through this dot screen and they fail differently.
Identify which one you are looking at before debugging:

- **Layer sheets** in `public/images/mythic/*.webp`, composited per frame by
  `mythic-stage.ts` from the rig in `mythic-rig.ts`. Use the ladder below.
- **Complete portraits** in `public/images/mythic/generated/*.webp`, opaque 2:3
  illustrations with their own baked shading. The ladder below does not apply;
  use `.agents/skills/portrait-halftone-rendering/SKILL.md`, which has its own
  ordered checklist for fit, sample resolution, downscale path, and exposure.

When a layered scene looks wrong, check these in order before touching tone
maths:

1. **Transparency.** The layer sheets in `public/images/mythic` are RGBA whose
   RGB is black under the transparent ground. `mythic-stage.ts` must fill the
   buffer white before drawing; sampling an uncleared buffer floods the panel
   with ink.
2. **Overlap.** Two ink drawings screen to the same mid grey, so a layer that
   crosses another disappears into it even when the draw order is right. Set
   `knockout` on the layer in front.
3. **Basis vectors.** Sisyphus is positioned in a slope frame whose two axes must
   be orthonormal. A non-perpendicular normal silently places layers somewhere
   else entirely; the symptom is the boulder sitting on the figure's hands.
4. **Exposure.** Only then reach for `inkFloor`, `gamma`, and `desaturation` in
   `src/content/home.ts`. Line art needs a low floor and a gamma well below 1,
   because fine cross-hatching averages to light grey at this dot pitch, and
   `desaturation` near 1 stops compression artefacts printing as coloured dots.

That fourth step is specific to line art. `INK_EXPOSURE` in
`src/content/home.ts` (`inkFloor: 0.06`, `gamma: 0.55`, `desaturation: 0.94`)
exists to rescue cross-hatching that would otherwise average to pale grey.
Applying it to a finished portrait crushes shading the artwork already has and
discards its colour. Portrait scenes start from `DARK_SUBJECT_TONE` in
`halftone-field.ts` instead and get their own override constant if they need one.

### Animation

Sample whole loops, not single frames. Capture a strip of checkpoints and read it
as a sequence: for Sisyphus that means the climb, the crest, the break-away, and
the roll back.

Verify by measurement, not by eye alone:

- Frames must actually differ over time, and must stop differing under
  `prefers-reduced-motion: reduce` and while `document.hidden` is true.
- Watch for long tasks. There should be none; frame gaps should sit near the
  30fps target with no outliers above 50ms.
- Framing is guarded by a test rather than a screenshot: `mythic-scene.test.ts`
  computes each layer's rotated bounding box across a loop and asserts it stays
  inside the middle ~84% of the stage width that the desktop panel shows. Retune
  the scene constants against that test instead of guessing, and remember the
  figure's pivot is at its hands, so a half-width estimate of its extent is
  wrong.

Because scenes are pure functions of time, a suspect frame can be reproduced in a
test by calling `sceneFrame(scene, t)` directly — do that before reaching for the
browser.

### Motion and accessibility

- The reveal sweep runs once and settles. It must not loop or restart on idle.
- Under `prefers-reduced-motion: reduce` the field paints complete immediately.
- Resizing rebuilds the grid without stretching the previous frame.
- Keyboard focus is visible on the refresh control and every link.

## Workflow

1. Capture a baseline before editing: `--out audit-artifacts/screenshots/before`.
2. Make one scoped change.
3. Re-audit into a different directory and compare the same viewports.
4. Read the screenshots. A passing script only proves the absence of specific
   defects, not that the result looks right.
5. Repeat until only differences you can name and justify remain.

## Asset Rights

Treat reference sites as analysis-only. Do not ship their images, video, or
fonts. Self-hosted fonts must be redistributable; Libre Baskerville is SIL OFL
1.1 and its licence sits beside the files in `src/app/fonts`.

Where an official logo is not already committed to this repository, use the
neutral monogram tiles in `public/images/marks` rather than scraping a
trademark. Dropping an official file at the same path replaces the monogram
without a code change.

## Reporting

State the viewports measured, the numbers observed, and any difference left
unresolved. Do not claim pixel-perfect fidelity unless a measurement supports
it.
