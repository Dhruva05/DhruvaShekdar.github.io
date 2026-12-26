---
name: scoped-diff-discipline
description: Work safely inside this repository's dirty worktree and its live-versus-dead module layout. Use before the first edit in any session here, when two agents share the repository, when tempted to restore files from Git for a clean diff, and when deciding whether a module under src/components/home is actually in use.
---

# Scoped Diff Discipline

This repository is normally handed over with substantial uncommitted work in the
tree, and it contains a large abandoned renderer that still looks live. Both facts
cause real damage before the first intentional edit.

## The Worktree Is Dirty On Purpose

Check `git status` before editing, and treat everything already modified as
someone else's work in progress.

- Never `git checkout`, `git restore`, `git stash`, `git reset`, or `git clean` to
  tidy the diff. Uncommitted work here is not recoverable from the remote.
- Never revert an unrelated modified file because it makes your change easier to
  read.
- Do not commit unless the user asks. If you do, stage specific paths; `git add .`
  will sweep up unrelated in-progress work.
- A `git worktree` is the wrong isolation tool in this situation. A new worktree
  starts from a commit and will not carry the uncommitted changes the task depends
  on, so the work would silently proceed against different sources.

If a file you need is in a broken intermediate state, say so and ask, rather than
resetting it.

## Live Versus Dead Modules

`src/components/home/` contains two renderers. Only one runs.

| Path | Status |
| --- | --- |
| `src/components/home/halftone/` | Live. `editorial-home.tsx` imports `HalftoneCanvas` from here |
| `src/components/home/mythic-animation/` | Dead. Nothing imports it |

`mythic-animation/` includes a second full canvas component
(`mythic-pixel-canvas.tsx`), a second rig manifest, and a second physics
implementation. Editing there has no effect on the page, and reading all twenty
files costs a great deal for nothing.

It cannot simply be deleted either: `src/content/deploy.test.ts` reads
`mythic-animation/reference-bitmap-field.ts` and asserts properties of its source,
and `rig-manifest.test.ts` asserts specific paths there exist. Removing the
directory breaks the suite. Leave it alone unless the user asks for cleanup, and
treat that cleanup as its own task with those tests updated deliberately.

Other orientation facts worth having before editing:

- `src/content/` is the source of truth for copy and scene contracts. Components
  read from it; they do not restate it.
- The root layout carries no navigation or footer. Site chrome lives in
  `src/app/projects/layout.tsx`, so the home page legitimately has none.
- `src/app/globals.css` is about 2250 lines. Search it; do not read it whole.

## Two Agents, One Repository

When work is split across agents, the split is by file, not by intention.

- Edit only files assigned to you. There is no merge step and no coordination
  primitive beyond the assignment.
- If your change appears to require a file the other agent owns, record the
  request in the shared plan's decision log and stop; do not reach across.
- Interfaces are contracts. If another agent is building against a module you own,
  changing its signature invalidates their work in progress.
- Prefer new files in your own area over edits to shared ones.

## Scope Per Change

- One scoped change at a time, verified, before the next.
- Do not reformat, rename, or restructure code you are not otherwise changing.
  There is no Prettier config here; ESLint is the authoritative style check, and a
  formatting sweep produces an unreviewable diff.
- Match the existing conventions rather than importing new ones: two-space indent,
  double quotes, semicolons, trailing commas, kebab-case files, `@/` imports,
  BEM-like class names such as `editorial-home__copy`.
- Add focused tests next to what you changed, as `*.test.ts` beside the source.

## Before Reporting

Run `npm test`, `npm run lint`, and `npx tsc --noEmit`, and state what you ran.
Then confirm the diff is what you intended: check `git status` again and account
for every changed path, including anything a script wrote into
`audit-artifacts/`. An unexplained modified file in the final diff is a defect
even when the tests pass.
