# Mythic image library

Created 12 September 2026 with the built-in `image_gen` tool. Four original static
illustrations extend the portfolio's Greek myth direction. The live
[Lance Yan reference](https://www.lanceyan.com/), the repository's saved reference
screenshots, and `docs/lanceyan-recreation.md` informed the art direction.
No reference-site image was copied or supplied as an image-generation input.

## Files

Web editions live in `public/images/mythic/generated/`, which is the only part of
this set a visitor downloads. The PNG masters, `index.html`, and `manifest.json`
live in `docs/mythic-masters/` and are git-ignored: everything under `public/`
ships in the static export, and 10.9 MB of masters plus a routable `index.html`
have no business being published. WebP editions use quality 88 encoding, with a
640px edition for smaller displays.

| Subject | Master | Web edition | Small web edition |
| --- | --- | --- | --- |
| Athena | `athena-cobalt.png` | `athena-cobalt.webp` | `athena-cobalt-640.webp` |
| Sisyphus | `sisyphus-cobalt.png` | `sisyphus-cobalt.webp` | `sisyphus-cobalt-640.webp` |
| Icarus | `icarus-cobalt.png` | `icarus-cobalt.webp` | `icarus-cobalt-640.webp` |
| Atlas | `atlas-cobalt.png` | `atlas-cobalt.webp` | `atlas-cobalt-640.webp` |

Masters and full WebP files are 1024 × 1536. Small WebP files are 640 × 960.
Full WebP editions are 273–476 KiB; small editions are 106–191 KiB.
`docs/mythic-masters/manifest.json` contains exact dimensions, byte counts,
original public paths, and alt text. The gallery's `index.html` now sits beside
the masters, so its `.webp` links resolve only when the two directories are
served together; the masters themselves still open directly. The complete
generation prompts are saved in `docs/mythic-image-prompts.json`.

## Art direction and fidelity decisions

| Dimension | Reference and repository evidence | Decision | Verification |
| --- | --- | --- | --- |
| Subject and scale | Saved reference uses a dominant cropped portrait; current repo uses Sisyphus and Icarus | Adapt: Athena adds a monumental portrait, with three full mythic compositions | Independent review of all four PNGs |
| Color | White ground, cobalt/cyan and deep shadows; sparse magenta in the saved reference | Match the main palette, with restrained magenta accents | Inspect PNG and web previews |
| Texture | Classical engraved forms and a digital halftone screen | Adapt into fine, baked-in engraving and dot texture | Check readability at smaller display sizes |
| Crop | Repo uses a 2:3 virtual stage within a narrow panel | Preserve 2:3 with `contain`; figures and wings approach the frame edges | Responsive gallery and image dimensions |
| Motion | Existing artwork is animated from separate layer atlases | Omit from this asset-only set; complete static images cannot substitute for animation atlases | Existing runtime files remain unchanged |
| Typography and layout | Established portfolio copy, typography and page structure | Outside this asset request | No homepage component or style changes |

The generated print texture is finer than the reference's coarse animated dots.
Atlas is slightly less saturated than Athena. These are original static
interpretations, not pixel-exact or motion-equivalent recreations.

## Use in the portfolio

Athena is the strongest lead portrait. These are complete static illustrations
with opaque white backgrounds and already-rendered print texture. Preserve their
2:3 aspect ratio or use `object-fit: contain`. Cropping with `cover` in a narrower
panel can remove Icarus's wing tips or Sisyphus's rock and feet. Avoid applying a
second halftone filter to these finished assets.

Use the existing base-path helper when adding an image to a Next.js component:

```tsx
import Image from "next/image";
import { assetPath } from "@/lib/paths";

<Image
  src={assetPath("/images/mythic/generated/athena-cobalt.webp")}
  alt="Cobalt halftone bust of Athena wearing a crested helmet and classical drapery."
  width={1024}
  height={1536}
  sizes="(max-width: 1023px) 100vw, 35vw"
  style={{ width: "100%", height: "auto", objectFit: "contain" }}
/>
```

If purely decorative alongside equivalent text, use `alt=""`. The original
Sisyphus and Icarus layer sheets and their animation configuration are unchanged.
The gallery uses relative asset links so it can also be viewed under a base path.

## Review

An independent visual reviewer inspected all four PNGs and found no conspicuous
anatomical or composition defect requiring regeneration. All generated masters
and WebP editions decoded successfully. The existing full Vitest suite passed:
17 files, 208 tests. No application behavior changed.

The standalone gallery was measured in the in-app browser at 1440 × 900,
768 × 1024, 390 × 844, and 320 × 568. Every image loaded, the image boxes
remained 2:3, and horizontal overflow was zero at all four widths. Image boxes
were 334 × 501, 348 × 522, 350 × 525, and 280 × 420 respectively. Browser
warning/error logs were empty. These are viewport-size checks, not emulated
mobile-device or homepage-animation audits.

Screenshots and measured results are in `audit-artifacts/mythic-image-library/`.
