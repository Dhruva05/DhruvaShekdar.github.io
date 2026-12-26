---
name: static-export-asset-budget
description: Keep this portfolio's public assets shippable under its GitHub Pages static export. Use when adding images to public/, choosing delivery formats, wiring asset URLs, deciding what loads at startup, or asserting asset budgets in tests, and whenever generated source masters or preview files sit inside public/.
---

# Static Export Asset Budget

Everything under `public/` ships. `npm run build` produces a static export in
`out/`, and GitHub Pages serves it whole — there is no image optimizer, no CDN
transform, and no server-side format negotiation at runtime. An asset committed
to `public/` is an asset a visitor can download.

## Masters Do Not Belong In public/

Current state: `public/images/mythic/generated/` totals about 13.1 MB. It holds
four PNG masters of roughly 2.2–3.0 MB each (10.9 MB together), their full-size
and 640px WebP editions, plus a generated `index.html` and `manifest.json`. All of
that would be published, against WebP deliveries of roughly 108–195 KB at 640px
and 279–488 KB at full size.

Rules:

- Keep only the delivery assets under `public/`.
- Move masters, contact sheets, prompts, manifests, and preview pages outside
  `public/` — `docs/` or `audit-artifacts/` — or leave them untracked.
- A generated `index.html` inside `public/` is worse than large: it becomes a
  routable page in the export.

`src/content/deploy.test.ts` already asserts the old reference PNGs are absent
from `public/images/`. Extend that pattern for the new masters so the mistake
cannot come back:

```ts
expect(existsSync(path.join(process.cwd(), "public", "images", "mythic",
  "generated", "athena-cobalt.png"))).toBe(false);
```

## Format And Size

Serve WebP. PNG masters are for regeneration and archival only. The existing
budgets in the repository, all enforced by tests, are the precedent to follow:

| Asset class | Budget | Enforced in |
| --- | --- | --- |
| Inline entity marks | under 8 KB each | `src/content/home.test.ts` |
| Mythic layer sheets | under 300 KB each, 750 KB total | `home.test.ts`, `deploy.test.ts` |

Pick an explicit budget for the portrait deliveries and assert it in the content
test that owns them. Prefer the 640px edition when the panel never exceeds that
width in CSS pixels at the device ratios you support; `MAX_DEVICE_PIXEL_RATIO` is
capped at 2, so a 35vw panel on a 1440px viewport needs about 1008 device pixels
of width, and the full-size WebP is the honest choice there while narrow layouts
can use the 640px edition.

## Path Handling

Every browser-facing URL goes through `assetPath` from `src/lib/paths.ts`, which
prefixes `NEXT_PUBLIC_BASE_PATH`. Production serves from
`/DhruvaShekdar.github.io`, so a hardcoded absolute path works locally and 404s in
production. Store the bare `/images/...` path in `src/content/`, and apply
`assetPath` at the point of use — that is what `editorial-home.tsx` and
`halftone-canvas.tsx` already do.

Validate with `GITHUB_ACTIONS=true npm run build` and then audit the built output,
not just the dev server. A dev-server pass proves nothing about the base path.

## Startup Cost

Load only what the first paint needs.

- Decode the current scene's image, not all four. The existing canvas derives its
  asset set from the scene's own layer list and loads only those.
- Set `decoding = "async"` on images created in script.
- Do not preload the next scene speculatively unless a measurement shows the
  switch is visibly slow; four full-size portraits at startup is several megabytes
  of decode on a phone.
- Marks in the first screenful stay eager, because a lazy swap reflows the
  paragraph. That exception is deliberate and documented in `editorial-home.tsx`.

## Checks

- `npm test` for the asset-existence and budget assertions.
- `npm run build`, then confirm what actually landed: inspect `out/images/` and
  compare its total against expectations before declaring the budget met.
- `GITHUB_ACTIONS=true npm run build` for base-path correctness.
- `npm run audit:visual` reports failed requests, which is how a missing or
  misprefixed asset shows up at each viewport.
