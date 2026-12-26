# Dark Agamemnon refinement

This is the historical portrait refinement. The subsequent user-requested
interactive replacement is recorded in [the 3D viewer record](agamemnon-3d-viewer.md).

On 2026-10-01 the user requested a darker character contrasted with gold,
using two supplied images as mood references. The optional BRONZE scene then
uses a closed, shadowed helmet, blackened armor and a dark cloak, with gold
concentrated on edges and raised facets. The existing pose, carried shield,
lowered sword and fourteen-second whole-portrait animation remain.

The built-in image-generation tool edited the original illustration; the
reference frames are not shipped. The selected [master](../audit-artifacts/odyssey/agamemnon-dark-assets/agamemnon-dark-master.png),
[exact successful prompt](../audit-artifacts/odyssey/agamemnon-dark-assets/prompt.txt)
and [source/encoding record](../audit-artifacts/odyssey/agamemnon-dark-assets/editions.json)
are outside `public/`. The earlier master is preserved. The selected source
retains its tight three-quarter framing; runtime contain-fit supplies the
six-percent motion gutters and caption clearance. Extra source padding and
complete feet are not claimed. The optional framing attempt and its rejection
are recorded in the [asset notes](../audit-artifacts/odyssey/agamemnon-dark-assets/review.md).

Agamemnon's shadow ink changed from `[56, 35, 20]` to `[20, 18, 16]`, retaining
the gold highlight `[245, 215, 157]` and minimum printed coverage `0.42`.
This keeps source blacks near black instead of lifting them into brown, while
giving narrow metallic highlights enough dot area to read on phones. The native
print uses a tonal ramp rather than reproducing the source's full hue range.
No global exposure, layout, typography or published scene-registry change was
made. The accessible description now names the dark armor and shadowed helmet.

## Delivery

Only four WebPs ship in `public/images/odyssey/`; their names stay stable.
Source editions are opaque quality-80 WebPs. Fallbacks are native painter rest
crops with 32-color nondithered quantization and lossless WebP encoding.

| Asset | Dimensions | Bytes | Budget |
| --- | --- | --- | --- |
| `agamemnon-bronze-640.webp` | 640 × 960 | 80,702 | 200 KiB |
| `agamemnon-bronze.webp` | 1024 × 1536 | 182,952 | 500 KiB |
| `agamemnon-bronze-poster-640.webp` | 640 × 960 | 61,860 | 100 KiB |
| `agamemnon-bronze-poster-960.webp` | 960 × 1440 | 109,452 | 180 KiB |

The [poster record](../audit-artifacts/odyssey/agamemnon-dark-posters/motion-report.json)
contains the measured native rest crop and budgets. Previous source/poster
editions and matching content are archived in
`audit-artifacts/odyssey/agamemnon-dark-refinement/before/`, whose baseline hashes
match the earlier final four-width evidence.

## Startup preparation

The first production attempt had a 102 ms initialization task at 390 px,
above the 100 ms cap, while playback remained smooth. Its failed
[pacing report](../audit-artifacts/odyssey/agamemnon-dark-export-pacing-390/motion-report.json)
is retained. A separate [CPU diagnostic](../audit-artifacts/odyssey/agamemnon-dark-export-startup-profile-390/motion-report.json)
attributed the long tasks to native dot-path construction rather than sampling,
rasterization or the first main paint. Diagnostic timings have profiling
overhead and are not substituted for acceptance.

Preparation now yields after at most 512 cells instead of 2,048. Paths, colors,
paint order and completed-cache publication are unchanged; existing tests
compare stepped and synchronous preparation with arbitrary chunk lengths.
Published Automata scenes still drain the builder synchronously and retain
their cache fast path. Earlier build logs and the prior source are preserved
alongside the final build record.

## Verification

391 tests in 27 files, ESLint and strict TypeScript pass. Both normal and
GitHub Pages exports pass from an isolated snapshot; all 151 source,
configuration and delivery-asset hashes match the workspace after both builds.
The [build manifest](../audit-artifacts/odyssey/agamemnon-dark-refinement/builds/source-manifest.json)
and adjacent logs identify the final source. First-load JavaScript remains
128 kB for the preview routes and 125 kB for `/`.

All four final [production pacing runs](../audit-artifacts/odyssey/agamemnon-dark-export-pacing-390-v2/motion-report.json)
use first navigation in fresh contexts, with no warm-up, screenshot, readback
or profiler during their fifteen-second measurement. Each has a 33.3 ms median
frame gap, p95 33.8–34.0 ms and maximum at most 34.6 ms, with no initialization
long tasks, animation long tasks or gaps above 50 ms. Painted RAF work has
p95 at most 0.5 ms. The first prepared canvas appears at 191.7–433.7 ms;
the native poster remains visible during preparation. These are local served
export measurements, not physical-phone, throttled-CPU or deployed-site claims.

The [final export composition](../audit-artifacts/odyssey/agamemnon-dark-export-composition/report.json)
covers all four widths with zero overflow, stage/prose overlap, browser errors
or actionable request failures. It measures text/control/focus contrast and
keyboard/history state. FIELD still loads once after first selection, resolves
the current stage/label on return and performs no hidden paint work.

The [development composition](../audit-artifacts/odyssey/agamemnon-dark-dev-composition/report.json)
and [panel measurements](../audit-artifacts/odyssey/agamemnon-dark-dev-panels/panel-report.json)
cover 320, 390, 768 and 1440 px. Overflow, stage/prose overlap, browser errors
and failed requests are zero. Rail bottom inset is 14 px; dot pitches are
2.804–3.403 px. Keyboard switching, history and retained FIELD geometry are
checked. A direct BRONZE visit makes no FIELD binary request; first selection
makes one, and subsequent selections reuse it.

The independent [rendered review](../audit-artifacts/odyssey/agamemnon-dark-review.md)
records near-black armor and a shadowed helmet with localized gold highlights.
Props, caption and silhouette remain readable at all four widths. Broader
shield/chest reflections are noted as an adaptation question, rather than a
claim of matching the film lighting. Fine facial/engraved detail is dark and coarse
at 320 px.
# Scope change: interactive 3D

During verification on October 1, the user requested a sculpture they could
rotate and zoom instead of a moving image. This document records the earlier
dark portrait refinement. Its halftone lifecycle and pacing results do not
verify the new WebGL viewer. The darker portrait remains the loading,
JavaScript-disabled and unavailable-WebGL fallback; the interactive replacement
is recorded in `docs/agamemnon-3d-viewer.md`.
