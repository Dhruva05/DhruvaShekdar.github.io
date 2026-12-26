---
name: blind-visual-review
description: Review rendered visual and motion evidence as an independent reviewer without being told the expected verdict. Use when acting as the reviewer for a visual change in this portfolio, when a plan requires independent inspection before completion, and when handing evidence to a reviewer so the handoff does not leak the answer.
---

# Blind Visual Review

An implementer grading their own render will confirm what they intended. This
skill defines the review that is worth running instead, and how to prepare a
handoff that does not spoil it.

## Preparing The Handoff

The reviewer receives evidence and the user-facing intent. Nothing else.

Include:

- The artefacts: screenshots per scene per breakpoint, one loop contact sheet, the
  audit `report.json`, and the motion report.
- The intent, stated as what a visitor should experience.
- The states covered, so the reviewer knows what is missing rather than guessing.

Exclude:

- Any claim that something is fixed, correct, or matching.
- Diffs, commit messages, and implementation notes.
- Which defects were already found, and which are believed unfixable.
- Before/after pairings labelled as such when the question is "is this right",
  rather than "did this change".

Keep the handoff small. One image per scene per breakpoint plus one contact sheet
is enough to find real defects, and reading a hundred screenshots degrades the
review.

## Reviewing

Look at the evidence before reading any surrounding prose. Write down what you
see, then compare against intent.

Work through these deliberately, since defects hide in the ones that are easy to
skip:

- **Anatomy and completeness.** Every scene, every checkpoint: crests, hands, wing
  tips, feet, and supported objects present and attached. A limb clipped by the
  panel edge at one checkpoint is a defect even if the other four are clean.
- **Framing.** Whole subject inside the gutters, rail unobstructed, no
  cover-crop of a composition meant to be contained.
- **Loop.** Read the contact sheet as a sequence. Look specifically at the frames
  either side of the reset for a pop, a flash, or a retained frame.
- **Texture.** Dot pitch consistent across breakpoints, faces still legible at
  320px, no moiré, no stray coloured dots on white ground.
- **Colour.** Source shading preserved. Flat crushed ink or a monochrome result
  where the artwork had colour is a tone-curve defect.
- **Layout.** Split proportions, prose measure, and no horizontal overflow in the
  report.
- **Numbers.** Read `report.json` and the motion report rather than the summary
  someone wrote from them. Check console errors and failed requests are zero,
  frame gaps sit near 33ms, and long tasks are absent.

## Reporting

Report findings, not a verdict on the work.

For each finding: what you observed, where (scene, viewport, checkpoint, file),
and how confident you are that it is a defect rather than an intended adaptation.
Separate the list into defects, questions, and observations. Do not propose an
implementation.

State explicitly what the evidence could not tell you. Missing states are
findings: if no capture shows reduced motion, say so instead of assuming it works.

Do not claim pixel-perfect or motion-perfect fidelity. Say what was measured, at
what viewport and checkpoint, and what remains unverified.

## If You Wrote The Code

Then you are not the independent reviewer. Say so and ask for one. A reviewer who
implemented the renderer can still do a useful self-check, but it does not satisfy
a requirement for independent inspection, and reporting it as such is a false
claim about the verification performed.
