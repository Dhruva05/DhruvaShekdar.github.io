# Agamemnon source reference — A0

Status: measured source reference, 3 October 2026. This record establishes image
evidence and proposed review targets. It does not certify the sculpture, a fitted
3D camera, or browser fidelity.

Reproduce with `node scripts/agamemnon/measure_reference.mjs` from the repository
root. The script uses Node and the existing locked `sharp` dependency, reads the
three canonical files, and writes only
`audit-artifacts/agamemnon-realism/source/reference/`. The manual semantic picks
are explicit constants in the script; rerunning reproduces their placement, not
an automatic anatomical inference. Reference images remain unchanged.

## Source identity

| Role | Dimensions | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| Canonical pixel appearance, `agamemnon-bronze-poster-960.webp` | 960 × 1440 | 109,452 | `0a0c46d228819c795c1ab99d85992931793b1ca17313457564f46799ca543ea3` |
| Detailed design, `agamemnon-bronze.webp` | 1024 × 1536 | 182,952 | `20ed4bf3238d277d50c8bc658834a4f7b7391a8f9a2a0cf2e221798a2bb0b01f` |
| Authoring master, `agamemnon-dark-master.png` | 1024 × 1536 | 2,430,175 | `2b6d299ed18d1533bb6f822a382399a97dcf602a27de7cf008db776b5dd2a601` |

All three are opaque RGB. The illustration has white paper; the poster has a
near-black ground. Whole-frame brightness comparisons between these two are
therefore meaningless. No third-party mesh or newly generated artwork was used
in this measurement task.

## Evidence and measurements

- [Machine-readable record](../audit-artifacts/agamemnon-realism/source/reference/reference.json)
  contains 24 labelled points, picking uncertainty, six feature boxes, hashes,
  RGB/luma statistics, dot correlations, silhouette scanlines, inference notes,
  and proposed acceptance targets.
- [Annotated illustration](../audit-artifacts/agamemnon-realism/source/reference/landmarks-illustration.png)
  and [annotated poster](../audit-artifacts/agamemnon-realism/source/reference/landmarks-poster.png)
  use the same normalized coordinates. Numbers map to the JSON landmark index.
- [Silhouette mask](../audit-artifacts/agamemnon-realism/source/reference/illustration-silhouette.png)
  segments the illustration at minimum RGB channel < 240. It occupies 63.7568%
  of the image. This is a paper segmentation, not a depth map. Tiny compression
  edges are included; compare blurred contours and inspect narrow features.
- Paired crops, detailed illustration left and canonical poster right:
  [helmet/crest](../audit-artifacts/agamemnon-realism/source/reference/helmet-crest-comparison.png),
  [clasps/chest](../audit-artifacts/agamemnon-realism/source/reference/clasps-chest-comparison.png),
  [belt](../audit-artifacts/agamemnon-realism/source/reference/belt-comparison.png),
  [sword hand](../audit-artifacts/agamemnon-realism/source/reference/sword-hand-comparison.png),
  [shield](../audit-artifacts/agamemnon-realism/source/reference/shield-comparison.png),
  [blade](../audit-artifacts/agamemnon-realism/source/reference/blade-comparison.png).

Coordinates use the image's top-left origin: `u=x/width`, `v=y/height`.
Image-right is the character's left/shield side. The detailed source and poster
share a 2:3 whole-source composition. Important anchors include the two clasps at
`(0.333984, 0.285807)` and `(0.578125, 0.272135)`, chest medallion at
`(0.427734, 0.385417)`, sword knuckles at `(0.118164, 0.659505)`, blade tip at
`(0.405273, 0.967448)`, and approximate shield face centre at
`(0.835938, 0.570313)`. Full precision and descriptive definitions live in JSON.

The opening camera must preserve the top-clipped crest and bottom-clipped greaves
and cloak. Do not fit the complete inferred feet inside this opening composition.
The shield is a long projected oval on image-right; its relief, rim and depth
must be checked separately. The dark helmet opening is a narrow vertical gap
between cheek guards, not the large decorated cheek plate.

## Pixel finish and tone

The existing screen uses 106 columns (159 rows at 2:3). Expected pitch at native
poster size is **9.0566 px**; an independent high-pass horizontal luma
autocorrelation measures **9.1131 px**, within 0.63%. Integer shifts 6–13 and a
parabolic peak interpolation are recorded for reproducibility. Resizing the
whole poster to width `W` gives pitch `W/106` CSS px; multiplying by DPR gives
device-pixel pitch. A new runtime clamp changes this relationship and needs
its own measured comparison at each viewport.

The source coefficients are `inkFloor=0.08`, `gamma=0.85`, `dotScale=0.66`,
`minimumCoverage=0.42`; encoded Rec. 601 weights are `(0.299, 0.587, 0.114)`.
For normalized luma `L`, skip dots when `1−L <= 0.08`; otherwise coverage is
`((1−L−0.08)/0.92)^0.85`. Radius is `pitch × 0.66 × sqrt(max(coverage,0.42))`.
The coverage-weighted ink ramp runs from shadow `(20,18,16)` to highlight
`(245,215,157)` and quantizes channels by rounding, shifting right four bits,
then multiplying by 17. Background is `(11,10,8)`. The original painter allows
large dark dots to overlap: `dotScale=0.66` is a radius factor, not diameter.

The original generation script captured the rest frame at DPR 2, cropped its
contain-fitted image rectangle, resized to 960 × 1440, quantized to 32 colors
without dithering, and encoded WebP. The stored poster decodes to 16 RGB colors;
the most common background is `(10,9,7)`, reflecting the delivered encoding.
Coefficients alone should not be described as byte-identical poster reproduction.

Inside the illustration silhouette transferred to the poster, measured mean
encoded Rec. 601 luma is **33.2011 / 255**. Its median is **31**, 90th percentile
**65**, and 99th percentile **105**. **36.9468%** is below luma 20, **4.2100%** is
above 80, and **0.9836%** is above 128. These values include the interstices and
dark dots inside the figure. Use the same mask and sizing for comparisons.

## Fidelity matrix and proposed review targets

These are review targets, not achieved results. Current sculpture evidence is
pending. Register one camera to the whole 2:3 source frame, then compare unwarped
renders; do not hide geometry errors with a nonuniform image transform.

| Dimension | Observed reference | Decision | Later verification |
| --- | --- | --- | --- |
| Crop and pose | Crest touches top, feet absent; broad chest; unequal clasp heights; sword descends across body | Match | Per-point reprojection errors, aligned outline and crops |
| Silhouette | Swept plume, cloak edge, long shield oval, narrow blade | Match | Proposed mask IoU ≥ 0.90; boundary p95 ≤ 2% of image diagonal, excluding clipped image borders; inspect fine features separately |
| Helmet | Engraved dome and border, narrow opening, long cheek guards | Match | Clay front/profile/three-quarter and close crop; opening has depth |
| Chest and belt | Paired winged creatures, two round clasps, small medallion, lion belt | Match | Recognizable individual relief and attachment in close views |
| Hands and equipment | Knuckles wrap sword grip, separate pommel/guard; shield sits over hidden forearm | Match visible; infer hidden | Hand close views, shield reverse, thickness and attachment review |
| Materials and finish | Deep brown-black armor, muted gold/olive dots, sparse bright gold | Match | Same-mask luma mean within 5/255; fraction above80 within 1.5 percentage points; inspect all six regional crops |
| Dot screen | Circular 106-column grid; expected 9.0566 px at960 width | Match | Proposed pitch relative error ≤ 5%; compare slow orbit shimmer separately |
| Rear and feet | Not established by this image | Adapt through explicit inference | Full clay/PBR turntable, grounded feet and coherent rear construction |
| Motion | No motion evidence in still | No timing claims from source | Manual orbit/zoom/discovery and lifecycle tests per plan |
| Responsive presentation | Source is 2:3; historical contain fit has 6% gutters and72 px rail clearance | Preserve full source composition | Browser comparisons at320,390,768,1440 widths; record actual CSS/device pitch |

For the 24 manually identified landmarks, propose RMS projected error ≤ 1.2% of
the image diagonal and no point above 2.5%. At 960 × 1440 those are 20.8 px
(2.3 dot pitches) and 43.3 px (4.8 pitches). Manual picks carry 5–12 source-pixel
uncertainty, except crest apex at8 px; the targets leave space for that uncertainty
without accepting gross pose displacement. Averages cannot excuse missing
ornament, a closed helmet opening or an incorrect sword/shield attachment.

Start camera fitting with orthographic or long-lens perspective and the canonical
2:3 frame. Fit crest/helmet, then clasps/chest, sword, shield extrema and cloak.
The still cannot uniquely recover azimuth, elevation, focal length or depth;
those remain measured against future renders, not declared solved here.
Authoring uses the coordinated Blender frame (X character-left, front −Y, Z up);
the delivered glTF contract is X character-left, Y up, front +Z after conversion
`(x,y,z) → (x,z,−y)` and bounds recentering.

The back, shield reverse, feet and occluded gripping anatomy are explicitly
inferred. Construct real volume and inspect the completed object around its full
orbit. Single-view agreement alone cannot certify those unseen surfaces.
