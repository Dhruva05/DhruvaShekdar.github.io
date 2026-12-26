---
name: portrait-halftone-rendering
description: Render and debug a complete opaque illustration through this repository's halftone dot screen. Use when animating the mythic portrait scenes in src/components/home/halftone, tuning dot pitch, exposure, contain-fit framing, or pointer response, and whenever the panel looks wrong and the old layered-atlas debug steps do not apply.
---

# Portrait Halftone Rendering

This repository has two different subjects going through one dot screen, and they
fail in completely different ways.

- **Layer sheets** (`public/images/mythic/*.webp`, driven by `mythic-rig.ts`,
  `mythic-scene.ts`, and `mythic-stage.ts`) are transparent RGBA line art
  composited per frame. Debug those with the ladder in
  `.kiro/skills/visual-fidelity/SKILL.md`.
- **Portraits** (`public/images/mythic/generated/*.webp`) are finished 2:3
  illustrations with opaque white grounds and baked-in engraved texture. This
  skill covers those.

Applying layer-sheet reasoning to a portrait wastes time at best and destroys the
artwork at worst.

## Do Not Reuse The Line-Art Exposure

`INK_EXPOSURE` in `src/content/home.ts` is `inkFloor: 0.06`, `gamma: 0.55`,
`desaturation: 0.94`, on the `cobalt` palette. Those values exist because fine
cross-hatching averages to light grey at a 3.4px pitch, so the atlas scenes need
their mid-tones pulled hard upward and their colour thrown away.

The portraits already carry their own shading and a restrained magenta accent. The
same exposure crushes them: the gamma flattens modelled form into flat ink, and a
desaturation near 1 discards the colour the artwork was generated for.

Start instead from `DARK_SUBJECT_TONE` in `halftone-field.ts` (`inkFloor: 0.16`,
`gamma: 0.85`, `dotScale: 0.66`, `desaturation: 0.22`, `inkCeiling: 150`), and
change one value at a time against captures. If a portrait scene needs an
exposure override at all, give it its own named constant; do not widen
`INK_EXPOSURE` to cover both subject types.

`invert` stays false. These are dark subjects on light paper, which is what the
default assumes.

## Debug Ladder For Portrait Scenes

When the panel looks wrong, work down this list in order. Stop at the first rung
that explains what you see, and only then consider the next.

1. **Fit and gutters.** Is the whole 2:3 source inside the panel with its ~6%
   motion gutters and rail clearance, or is the composition being cover-cropped
   like the layered stage was? A cropped helmet crest or a lost foot is a framing
   bug, not a tone bug. `halftone-canvas.tsx` currently hardcodes an 800x1200
   stand-in source aspect for the cover-fitted stage; a portrait renderer must
   use the real asset dimensions and contain-fit them.
2. **Sample resolution.** The grid is roughly one cell per 3.4 CSS px
   (`TARGET_DOT_PITCH`), clamped to 8..320 columns (`MIN_COLUMNS`,
   `MAX_COLUMNS`). A face reads or does not read at that pitch. Check the pitch
   before blaming the tone curve; on a 320px panel there are fewer than 100
   columns across the whole figure.
3. **Downscale path.** The dot values must come from the browser's own image
   scaler into a cell-sized buffer, not from a hand-rolled loop over full
   resolution pixels. `buildCells` requires exactly `columns * rows` RGBA
   pixels. Feeding it anything else silently misreads the image.
4. **Supersampling.** `SUPERSAMPLE` is 3 in `mythic-stage.ts` because sampling a
   grid-resolution rasterization puts every silhouette edge on a cell boundary
   and looks blocky. A portrait sampled once per asset does not need per-frame
   supersampling, but if edges look stair-stepped, sample the image at a
   multiple of the grid and box-filter down once at build time.
5. **White ground.** The portraits are opaque, so the transparency trap does not
   apply — but a buffer that is never cleared between assets will keep the
   previous scene's ink. Clear to white on every rebuild.
6. **Exposure.** Only now touch `inkFloor`, `gamma`, `dotScale`, `desaturation`,
   and `inkCeiling`, one at a time, from the `DARK_SUBJECT_TONE` baseline.

Rungs that do not exist for portraits, and which you should not go looking for:
`knockout` silhouettes, layer overlap order, the Sisyphus slope basis, and
RGB-black-under-transparent-ground. Those are all properties of the layered
renderer.

## Motion On A Still Image

The source does not move, so every visible change comes from how it is sampled or
placed. Keep the paradigm honest:

- Bounded depth/parallax offset of the whole composition. Bounded means the
  offset is provably inside the gutters for every time in the loop, asserted in
  a test, not eyeballed.
- A restrained wave in the dot field and a smooth blend between rounded and
  diamond marks.
- A local pointer swell that eases in and settles. The existing loop uses
  `FOCUS_EASE = 0.16` per frame toward the target and toward zero on departure;
  match that feel rather than inventing a new rate.

Explicitly out of scope for a single flat image: independent limb motion,
wingbeats, walking, a rotating subject, or anything that implies articulation.
Attempting it produces the anatomy wobble the plan forbids. Deforming the sample
grid non-uniformly across a figure will detach a wing or bend a boulder; keep
displacement smooth and low-frequency relative to the subject's scale.

## Cost Rules

The panel is 35vw x 100vh on desktop, so per-frame work must stay tied to the dot
grid, not the viewport or the source resolution.

- Sample on load and on resize. Never inside the animation loop.
- Cache per-cell position, source colour, coverage, and depth once per
  asset/size change.
- Batch paints by colour and opacity bucket. One `fillRect` per dot at 90x160
  cells is 14,400 calls a frame.
- Bound the canvas backing store. `MAX_DEVICE_PIXEL_RATIO` is 2.
- Do not allocate per source pixel. A 1024x1536 master is 1.5M pixels; the grid
  is three orders of magnitude smaller.
- `getImageData` needs `willReadFrequently: true` on the buffer it reads, and the
  composite target it reads *from* should not set that flag.

## Verification

Framing and motion bounds are test obligations, not screenshot obligations.
`mythic-scene.test.ts` is the precedent: it computes rotated bounding boxes across
a whole loop and asserts they stay inside the visible band. Do the same for
contain-fit bounds, gutter containment, loop-seam continuity, pointer
displacement limits, and the reduced-motion neutral state.

Reproduce a suspect frame by calling the pure frame function directly in a test
before opening a browser. Use the browser for what only it can show: real dot
pitch at real viewports, colour, and perceived motion.

Then follow `.agents/skills/motion-evidence-capture/SKILL.md` for captures, and
report the pitch, the exposure values used, and the viewports measured.
