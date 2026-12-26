# Agamemnon animation

The user subsequently requested a sculpture they could orbit and zoom. The
current implementation is recorded in [Agamemnon 3D viewer](agamemnon-3d-viewer.md).
This document preserves the earlier flat portrait animation and its evidence.

Current artwork: [Dark Agamemnon refinement](agamemnon-dark-refinement.md),
requested on 2026-10-01. The record below describes the initial 2026-09-30
bronze illustration and its verification. Its original master, delivery
editions and evidence are preserved; the stable delivery paths now contain
the darker revision.

An original Agamemnon portrait extends the BRONZE view at `/field/bronze/`.
The user requested animation similar to the earlier mythic scenes after the
static BRONZE handoff. This is a separately authorized mythic scene, rather than
approval of the full multi-project sensor-field rollout or the home-page switch.

The portrait keeps its pose. A fourteen-second loop moves the whole print in
bounded depth and parallax, blends its dot texture, and sweeps light through it.
The existing canvas lifecycle supplies pause, reduced motion, hidden/offscreen
gates and error containment. No limb articulation, sword swing or simulated
machine inference is claimed. The published Automata scene registry is unchanged.

Artwork was created with the built-in image-generation tool. The source master
is retained outside `public/` at
`audit-artifacts/odyssey/agamemnon-assets/agamemnon-master.png`. Only compact WebP
editions and painter-derived fallback posters are shipped in
`public/images/odyssey/`. Source edition sizes are 110,892 bytes at 640 × 960 and
264,478 bytes at 1024 × 1536. Source budgets are 200/500 KiB; poster budgets are
100/180 KiB. Asset paths use the static-export base-path helper.

The final native posters are 91,068 bytes at 640 × 960 and 175,678 bytes at
960 × 1440. They crop the painter's neutral portrait fit, quantize to 32 colors
without dithering and encode as lossless WebP. The CSS uses the same contain
fit, six-percent gutters and 72-pixel caption clearance as the live painter.

The source illustration is sampled from a hidden white-ground image. A separate
native bronze print supplies the visible loading/failure/no-JS fallback, avoiding
double screening or a white rectangle on the dark page. FIELD's keyboard buffer
loads only after visiting FIELD and is retained through later view switches.
The cached FIELD painter resolves the current stage after each return; it does
not retain layout references to a stage removed by selecting BRONZE.

The brass/copper print is deliberate. The first rendered review found flattened
face and armor shading. A wider shadow-to-highlight range and an opt-in minimum
dot area retain brighter facets while leaving white-paper rejection and sampled
shading intact. The published Automata treatment retains its previous defaults.
The independent four-width follow-up found readable broad face, armor and shield
modeling; fine facial expression and embossed relief remain coarse at 320 px.

## Generation prompt

Built-in tool, new illustration, opaque background:

> Use case: stylized-concept. Asset type: original illustrated portrait for an animated Greek-myth portfolio halftone canvas, vertical 2:3 composition. Create Agamemnon, the mythic Greek commander, as a monumental half-to-three-quarter-length bronze warrior, frontal three-quarter pose. Tall horsehair-crested ancient Greek helmet, stern bearded face visibly human, engraved battered bronze cuirass, a large round shield held naturally by one complete forearm, sword held downward at his side, deep oxblood cloak draped behind shoulders. Entire helmet crest, both arms/hands, shield and sword visible with comfortable margins. Classical engraving / intaglio illustration with strong sculpted silhouette and readable broad shadow masses, warm antique brass and parchment highlights, dark charcoal lines, restrained red oxide accents. Background pure opaque white, no scenery, no lettering, no borders, no logos, no watermark. Composition centred, body occupies roughly 76 percent of height and 75 percent of width. Original mythological character design, not a movie still, no actor likeness, no replica film costume. Avoid baked-in halftone dots or noisy stippling: the website will apply its own animated dot screen. Accurate connected anatomy and stable clean silhouette suitable for gentle whole-portrait parallax.

## Verification

391 tests in 27 files, ESLint and strict TypeScript pass. Normal and GitHub
Pages static exports pass from an isolated snapshot. All 151 source,
configuration and delivery-asset hashes match the workspace before and after
building. Build logs and the manifest are in
[`agamemnon-builds`](../audit-artifacts/odyssey/agamemnon-builds/source-manifest.json).
First-load JavaScript is 128 kB for both preview routes and 125 kB for `/`.
The [default-home regression](../audit-artifacts/odyssey/agamemnon-home-regression-cooperative/self-check.md)
captures all four widths and Talos panels, with zero overflow, console errors,
failed requests or panel errors. This is an author self-check, not the
independent Agamemnon review.

Earlier four-width dev loop captures, including reset and pointer checkpoints,
remain in `agamemnon-tonal-capture-{1440,320,390,768}` under
`audit-artifacts/odyssey/`. The full-page final static-export
[settled composition audit](../audit-artifacts/odyssey/agamemnon-cooperative-export-bronze-composition/report.json)
waits for the real reveal opacity to reach one. All four widths have zero
horizontal/element overflow and zero actionable browser/request failures;
stage/prose separation, caption containment, contrast and focus are measured.

Keyboard switching, pressed state, repeat selection, history preservation and
Back/Forward are checked. BRONZE makes no keyboard-buffer request until FIELD
is selected; all later view/history changes retain one total request. FIELD's
current stage geometry and label are checked after every return, and the
hidden FIELD painter does no work. The
[FIELD regression audit](../audit-artifacts/odyssey/agamemnon-cooperative-export-field-regression-v2/report.json)
also checks all four widths and the existing fallback cases, with zero ink
under independently measured text/mark rectangles.

The [final export lifecycle report](../audit-artifacts/odyssey/agamemnon-cooperative-export-lifecycle/motion-report.json)
records 39 checks, with no failures, browser errors or unverified checks. It verifies no-JS
posters at all four widths; pause freezes pixels, time, paints and RAF; resume
excludes suspended wall time; reduced motion shows a neutral complete print;
touch leaves no pointer focus; and offscreen/native hidden-window gates stop
work. Context, source-load and readback failures retain the separate poster and
working view controls. Remount recovers, and detached listeners, observers,
image callbacks, preparation timers and RAF handles are checked. Separate held
tasks prove teardown before preparation starts and after two completed chunks,
including safe remount after each. A held source keeps the native poster
visible; the first prepared canvas takes over at opacity one. No-JS pause
controls are disabled. Unchanged animation samples the source once rather than
reading it per frame.

Four final settled export screenshots are
[desktop](../audit-artifacts/odyssey/agamemnon-cooperative-export-bronze-composition/bronze-1440.png),
[320 px](../audit-artifacts/odyssey/agamemnon-cooperative-export-bronze-composition/bronze-320.png),
[390 px](../audit-artifacts/odyssey/agamemnon-cooperative-export-bronze-composition/bronze-390.png)
and [tablet](../audit-artifacts/odyssey/agamemnon-cooperative-export-bronze-composition/bronze-768.png).
The loading and first-ready handoff are captured separately from raw motion
frames in the lifecycle directory. The original FIELD export attempt retains
five `ERR_SOCKET_NOT_CONNECTED` JavaScript failures in
`agamemnon-cooperative-export-field-regression/`. Replacing the local static
server with a concurrent Node server and rerunning the unchanged export produced
the complete `-v2` result; the cause of the original socket errors is not proven.

Final [panel close-ups and measurements](../audit-artifacts/odyssey/agamemnon-cooperative-export-panels-v2/panel-report.json)
cover all four widths with no panel errors. The rail sits 14 px above the stage
bottom, with 36–90 px side insets and 10 px IBM Plex Mono type. The first panel
attempt remains preserved; its old rail selector returned null, and the final
tool explicitly measures the Agamemnon rail.

The final [desktop loop capture](../audit-artifacts/odyssey/agamemnon-cooperative-export-capture/motion-report.json)
contains eight raw painted checkpoints, including both sides of the loop reset
and pointer entry/departure. The [motion contact sheet](../audit-artifacts/odyssey/agamemnon-cooperative-export-motion-strip/combined-motion-strip.png)
combines those final Pages desktop frames with the earlier tonal phone/tablet
captures. Its [provenance record](../audit-artifacts/odyssey/agamemnon-cooperative-export-motion-strip/combined-motion-strip-report.json)
lists every source and painted time. These raw frames exclude CSS compositing,
the fallback and caption rail; full-page stills and the separate first-ready
handoff supply their layout evidence. Continuous composited playback, physical
device performance and CPU-throttled behavior are not asserted by these checks.
Targeted ESLint and Node syntax checks pass for the final audit-script edits.

Final screenshot-free pacing uses the first navigation in a fresh context at
each width, with no warm-up, reload, screenshot, canvas readback or CPU profiler
during measurement. Each run observes fifteen seconds, including a complete
fourteen-second loop. All four runs record no initialization or animation long
tasks and zero frame gaps above 50 ms. These are local Chromium viewport checks,
not measurements on physical phones or the hosted GitHub Pages site.

| Width | First canvas paint | Median gap | p95 gap | Maximum gap |
| --- | --- | --- | --- | --- |
| [1440 px](../audit-artifacts/odyssey/agamemnon-cooperative-export-pacing-1440/motion-report.json) | 156.1 ms | 33.3 ms | 34.1 ms | 34.6 ms |
| [320 px](../audit-artifacts/odyssey/agamemnon-cooperative-export-pacing-320/motion-report.json) | 106.7 ms | 33.3 ms | 33.9 ms | 34.3 ms |
| [390 px](../audit-artifacts/odyssey/agamemnon-cooperative-export-pacing-390/motion-report.json) | 181.6 ms | 33.3 ms | 34.1 ms | 34.4 ms |
| [768 px](../audit-artifacts/odyssey/agamemnon-cooperative-export-pacing-768/motion-report.json) | 130.2 ms | 33.3 ms | 34.1 ms | 34.5 ms |

The independent [rendered review](../audit-artifacts/odyssey/agamemnon-review.md)
includes the final export composition and independently recomputed the pacing
arrays. The earlier still-only BRONZE evidence remains preserved in
`docs/odyssey-integration.md`.

### Startup investigation

Earlier screenshot-free timing runs had steady 33.3 ms animation gaps and no
animation long tasks, but exceeded the 100 ms startup-task cap at selected
widths. Their scene-reset method reloaded after initial navigation, so those
startup observations describe a new renderer on a warmed document. The final
Agamemnon pacing method uses the first navigation in each fresh context.
These earlier reports remain preserved rather than becoming final acceptance.

The separate [390 px startup diagnostic](../audit-artifacts/odyssey/agamemnon-startup-profile-390/startup-summary.md)
attributes most setup CPU to accumulating the round and diamond `Path2D`
marks. This profiling pass is diagnostic and has its own overhead; its numbers
are not substituted for acceptance pacing. A numeric coverage lattice reduces
temporary allocations, and source sampling is separated from screen building.
Agamemnon now constructs the round and diamond paths in cancellable native tasks
of at most 2,048 cells. The complete caches publish together; the loading poster
or prior field stays visible until preparation finishes. Superseded preparation
closes its iterator and cancels its next task. Focused tests prove that stepped
and synchronous preparation produce identical ordered paths, colors, buckets,
edge weights and backgrounds, and that abandoned partial caches never publish.
Published Automata scenes retain synchronous preparation and their cache fast
path. Final pacing is recorded above; previous failed timing reports are kept.
