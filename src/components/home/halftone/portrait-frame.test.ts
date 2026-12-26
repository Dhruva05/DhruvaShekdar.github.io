import { describe, expect, it } from "vitest";

import {
  DEPTH_SCALE,
  FIELD_WAVE_AMPLITUDE,
  FOCUS_EASE,
  MAX_POINTER_DISPLACEMENT,
  MAX_POINTER_SWELL,
  MOTION_GUTTER,
  PORTRAIT_LOOP_SECONDS,
  PORTRAIT_REVEAL_SECONDS,
  RAIL_CLEARANCE,
  computePortraitFit,
  dotShapeBlend,
  easePointerAmount,
  evaluatePortraitFrame,
  fieldWave,
  pointerContribution,
  portraitDrift,
  portraitFrameBounds,
  revealProgress,
  type PortraitFit,
} from "./portrait-frame";

/** The generated portraits are all 1024 x 1536. */
const SOURCE = { sourceWidth: 1024, sourceHeight: 1536 };

/**
 * The four audited viewports, as the panel sizes they produce. Desktop is the
 * 35vw column beside the prose; the narrow layouts stack, so the panel is the
 * full width and a fraction of the height.
 */
const PANELS = [
  { name: "desktop-1440", panelWidth: 504, panelHeight: 900 },
  { name: "tablet-768", panelWidth: 768, panelHeight: 620 },
  { name: "mobile-390", panelWidth: 390, panelHeight: 520 },
  { name: "mobile-320", panelWidth: 320, panelHeight: 460 },
];

const fitFor = (panel: (typeof PANELS)[number]): PortraitFit =>
  computePortraitFit({ ...SOURCE, ...panel });

/** Enough samples that a 14s loop is checked well under one 30fps frame apart. */
const LOOP_SAMPLES = 601;

const loopTimes = (samples = LOOP_SAMPLES): number[] =>
  Array.from(
    { length: samples },
    (_, index) => (index / (samples - 1)) * PORTRAIT_LOOP_SECONDS,
  );

describe("computePortraitFit", () => {
  it("contains the whole source rather than cover-cropping it", () => {
    for (const panel of PANELS) {
      const fit = fitFor(panel);
      // Contain keeps the source aspect exactly; a cover fit would have to
      // exceed the safe area on one axis.
      expect(fit.rest.width / fit.rest.height).toBeCloseTo(1024 / 1536, 6);
      expect(fit.rest.width).toBeLessThanOrEqual(fit.safe.width + 1e-9);
      expect(fit.rest.height).toBeLessThanOrEqual(fit.safe.height + 1e-9);
    }
  });

  it("keeps the artwork clear of the bottom rail", () => {
    for (const panel of PANELS) {
      const fit = fitFor(panel);
      expect(fit.safe.height).toBe(panel.panelHeight - RAIL_CLEARANCE);
      expect(fit.rest.y + fit.rest.height).toBeLessThanOrEqual(
        panel.panelHeight - RAIL_CLEARANCE + 1e-9,
      );
    }
  });

  it("reserves the motion gutter on the limiting axis", () => {
    for (const panel of PANELS) {
      const fit = fitFor(panel);
      const limitedHorizontally =
        fit.rest.width / fit.safe.width > fit.rest.height / fit.safe.height;
      const [slack, extent] = limitedHorizontally
        ? [fit.gutterX, fit.safe.width]
        : [fit.gutterY, fit.safe.height];
      expect(slack / extent).toBeCloseTo(MOTION_GUTTER, 6);
    }
  });

  it("centres the artwork in the safe area", () => {
    for (const panel of PANELS) {
      const fit = fitFor(panel);
      expect(fit.rest.x).toBeCloseTo(fit.gutterX, 9);
      expect(fit.rest.y).toBeCloseTo(fit.gutterY, 9);
      expect(fit.safe.width - (fit.rest.x + fit.rest.width)).toBeCloseTo(
        fit.gutterX,
        9,
      );
    }
  });

  it("honours an explicit gutter and rail clearance", () => {
    const wide = computePortraitFit({
      ...SOURCE,
      panelWidth: 504,
      panelHeight: 900,
      gutter: 0.2,
      railClearance: 0,
    });
    expect(wide.safe.height).toBe(900);
    expect(wide.gutterX / wide.safe.width).toBeCloseTo(0.2, 6);
  });

  it("returns an empty frame for unusable dimensions instead of NaN geometry", () => {
    const cases = [
      { panelWidth: 0, panelHeight: 900, ...SOURCE },
      { panelWidth: 504, panelHeight: 0, ...SOURCE },
      { panelWidth: 504, panelHeight: 900, sourceWidth: 0, sourceHeight: 1536 },
      { panelWidth: 504, panelHeight: 900, sourceWidth: 1024, sourceHeight: 0 },
      { panelWidth: -504, panelHeight: 900, ...SOURCE },
      { panelWidth: Number.NaN, panelHeight: 900, ...SOURCE },
      { panelWidth: Number.POSITIVE_INFINITY, panelHeight: 900, ...SOURCE },
    ];

    for (const input of cases) {
      const fit = computePortraitFit(input);
      expect(fit.scale).toBe(0);
      expect(fit.rest).toEqual({ x: 0, y: 0, width: 0, height: 0 });
      expect(Number.isNaN(fit.gutterX)).toBe(false);
      expect(Number.isNaN(fit.gutterY)).toBe(false);
    }
  });

  it("does not invert the safe box when the panel is shorter than the rail", () => {
    const fit = computePortraitFit({
      ...SOURCE,
      panelWidth: 320,
      panelHeight: RAIL_CLEARANCE - 10,
    });
    expect(fit.safe.height).toBeGreaterThan(0);
    expect(fit.rest.height).toBeGreaterThan(0);
    expect(fit.rest.height).toBeLessThanOrEqual(fit.safe.height);
  });
});

describe("portraitFrameBounds", () => {
  it("stays inside the safe area at every audited viewport", () => {
    for (const panel of PANELS) {
      const fit = fitFor(panel);
      const bounds = portraitFrameBounds(fit);
      expect(bounds.x, panel.name).toBeGreaterThanOrEqual(-1e-9);
      expect(bounds.y, panel.name).toBeGreaterThanOrEqual(-1e-9);
      expect(bounds.x + bounds.width, panel.name).toBeLessThanOrEqual(
        fit.safe.width + 1e-9,
      );
      expect(bounds.y + bounds.height, panel.name).toBeLessThanOrEqual(
        fit.safe.height + 1e-9,
      );
    }
  });

  it("is empty for an empty fit", () => {
    const fit = computePortraitFit({
      ...SOURCE,
      panelWidth: 0,
      panelHeight: 0,
    });
    expect(portraitFrameBounds(fit)).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
  });
});

describe("portraitDrift", () => {
  it("holds every frame of the loop inside the declared bounds", () => {
    for (const panel of PANELS) {
      const fit = fitFor(panel);
      const bounds = portraitFrameBounds(fit);

      for (const time of loopTimes()) {
        const { box } = evaluatePortraitFrame(fit, time);
        // The declared bounds also carry the per-dot wave and pointer budget,
        // so the artwork box must sit strictly inside them.
        expect(box.x, `${panel.name} @ ${time}`).toBeGreaterThanOrEqual(
          bounds.x - 1e-9,
        );
        expect(box.y, `${panel.name} @ ${time}`).toBeGreaterThanOrEqual(
          bounds.y - 1e-9,
        );
        expect(
          box.x + box.width,
          `${panel.name} @ ${time}`,
        ).toBeLessThanOrEqual(bounds.x + bounds.width + 1e-9);
        expect(
          box.y + box.height,
          `${panel.name} @ ${time}`,
        ).toBeLessThanOrEqual(bounds.y + bounds.height + 1e-9);
      }
    }
  });

  it("never lets a dot leave the safe area, wave and pointer included", () => {
    for (const panel of PANELS) {
      const fit = fitFor(panel);
      // The corners of the artwork are the extreme cells; a pointer sitting on
      // one of them pushes outward with the wave at full amplitude.
      for (const time of loopTimes(241)) {
        const { box } = evaluatePortraitFrame(fit, time);
        const corners = [
          { x: box.x, y: box.y },
          { x: box.x + box.width, y: box.y },
          { x: box.x, y: box.y + box.height },
          { x: box.x + box.width, y: box.y + box.height },
        ];

        for (const corner of corners) {
          const wave = fieldWave(corner.x, corner.y, time);
          const pointer = pointerContribution(corner.x, corner.y, {
            // Half a radius away, which is where the ripple crests.
            x: corner.x - 60,
            y: corner.y - 60,
            radius: 240,
            amount: 1,
          });
          const worstX =
            corner.x +
            Math.sign(corner.x - box.x - box.width / 2) *
              (Math.abs(wave.x) + Math.abs(pointer.x));
          const worstY =
            corner.y +
            Math.sign(corner.y - box.y - box.height / 2) *
              (Math.abs(wave.y) + Math.abs(pointer.y));

          expect(worstX, `${panel.name} @ ${time}`).toBeGreaterThanOrEqual(
            -1e-9,
          );
          expect(worstX, `${panel.name} @ ${time}`).toBeLessThanOrEqual(
            fit.safe.width + 1e-9,
          );
          expect(worstY, `${panel.name} @ ${time}`).toBeGreaterThanOrEqual(
            -1e-9,
          );
          expect(worstY, `${panel.name} @ ${time}`).toBeLessThanOrEqual(
            fit.safe.height + 1e-9,
          );
        }
      }
    }
  });

  it("closes the loop: the seam matches the start in value and slope", () => {
    const fit = fitFor(PANELS[0]);
    const step = 1 / 120;

    const start = portraitDrift(fit, 0);
    const end = portraitDrift(fit, PORTRAIT_LOOP_SECONDS);
    expect(end.x).toBeCloseTo(start.x, 9);
    expect(end.y).toBeCloseTo(start.y, 9);
    expect(end.scale).toBeCloseTo(start.scale, 9);

    // Slope across the seam, compared with the slope just after the start. A
    // value-only match would still permit a visible direction reversal.
    const before = portraitDrift(fit, PORTRAIT_LOOP_SECONDS - step);
    const after = portraitDrift(fit, step);
    expect((end.x - before.x) / step).toBeCloseTo((after.x - start.x) / step, 4);
    expect((end.y - before.y) / step).toBeCloseTo((after.y - start.y) / step, 4);
  });

  it("repeats exactly on the next loop, so a long session cannot drift", () => {
    const fit = fitFor(PANELS[0]);
    for (const time of loopTimes(97)) {
      const first = portraitDrift(fit, time);
      const later = portraitDrift(fit, time + PORTRAIT_LOOP_SECONDS * 40);
      expect(later.x).toBeCloseTo(first.x, 6);
      expect(later.y).toBeCloseTo(first.y, 6);
      expect(later.scale).toBeCloseTo(first.scale, 6);
    }
  });

  it("moves without a jump between adjacent 30fps frames", () => {
    const fit = fitFor(PANELS[0]);
    const step = 1 / 30;
    let moved = 0;

    for (let time = 0; time < PORTRAIT_LOOP_SECONDS; time += step) {
      const here = portraitDrift(fit, time);
      const next = portraitDrift(fit, time + step);
      const delta = Math.hypot(next.x - here.x, next.y - here.y);
      // One frame of drift must stay well under a dot pitch, or the screen
      // shears instead of drifting.
      expect(delta).toBeLessThan(1);
      if (delta > 1e-4) moved += 1;
    }

    // And it does have to actually move: a bounded function that returns zero
    // would satisfy every containment assertion above.
    expect(moved).toBeGreaterThan(PORTRAIT_LOOP_SECONDS * 30 * 0.9);
  });

  it("starts and ends the depth push at rest", () => {
    const fit = fitFor(PANELS[0]);
    expect(portraitDrift(fit, 0).scale).toBeCloseTo(1, 9);
    expect(portraitDrift(fit, PORTRAIT_LOOP_SECONDS).scale).toBeCloseTo(1, 9);
    expect(portraitDrift(fit, PORTRAIT_LOOP_SECONDS / 2).scale).toBeCloseTo(
      1 + DEPTH_SCALE,
      9,
    );
    for (const time of loopTimes(121)) {
      const { scale } = portraitDrift(fit, time);
      expect(scale).toBeGreaterThanOrEqual(1 - 1e-9);
      expect(scale).toBeLessThanOrEqual(1 + DEPTH_SCALE + 1e-9);
    }
  });

  it("treats a negative or non-finite clock as the start of the loop", () => {
    const fit = fitFor(PANELS[0]);
    const rest = portraitDrift(fit, 0);
    for (const time of [-1, -PORTRAIT_LOOP_SECONDS, Number.NaN]) {
      expect(portraitDrift(fit, time)).toEqual(rest);
    }
  });

  it("is inert for an empty fit", () => {
    const fit = computePortraitFit({
      ...SOURCE,
      panelWidth: 0,
      panelHeight: 0,
    });
    expect(portraitDrift(fit, 3)).toEqual({ x: 0, y: 0, scale: 1 });
  });
});

describe("dotShapeBlend", () => {
  it("stays a 0..1 blend across the loop", () => {
    for (const time of loopTimes()) {
      const blend = dotShapeBlend(time);
      expect(blend).toBeGreaterThanOrEqual(0);
      expect(blend).toBeLessThanOrEqual(1);
    }
  });

  it("rests on round marks at the seam and reaches the diamond mid-loop", () => {
    expect(dotShapeBlend(0)).toBeCloseTo(0, 9);
    expect(dotShapeBlend(PORTRAIT_LOOP_SECONDS)).toBeCloseTo(0, 9);
    expect(dotShapeBlend(PORTRAIT_LOOP_SECONDS / 2)).toBeCloseTo(1, 9);
  });

  it("changes smoothly, without a step between frames", () => {
    const step = 1 / 30;
    for (let time = 0; time < PORTRAIT_LOOP_SECONDS; time += step) {
      const delta = Math.abs(dotShapeBlend(time + step) - dotShapeBlend(time));
      expect(delta).toBeLessThan(0.05);
    }
  });
});

describe("fieldWave", () => {
  it("stays inside its stated amplitude", () => {
    // Prime-ish steps so the sweep does not land on the wavelength's own
    // period and miss the crests.
    for (const time of loopTimes(29)) {
      for (let x = 0; x <= 768; x += 13) {
        for (let y = 0; y <= 900; y += 53) {
          const wave = fieldWave(x, y, time);
          expect(Math.abs(wave.x)).toBeLessThanOrEqual(
            FIELD_WAVE_AMPLITUDE + 1e-9,
          );
          expect(Math.abs(wave.y)).toBeLessThanOrEqual(
            FIELD_WAVE_AMPLITUDE + 1e-9,
          );
        }
      }
    }
  });

  it("moves neighbouring dots together, so the drawing keeps its shape", () => {
    // Two cells one dot pitch apart must not be displaced in opposition.
    const pitch = 3.4;
    for (const time of [0, 3.5, 7, 10.5]) {
      for (let x = 0; x <= 500; x += 11) {
        const here = fieldWave(x, 200, time);
        const next = fieldWave(x + pitch, 200, time);
        expect(Math.abs(next.x - here.x)).toBeLessThan(0.25);
        expect(Math.abs(next.y - here.y)).toBeLessThan(0.25);
      }
    }
  });

  it("returns the same displacement one loop later", () => {
    for (const time of [0, 2, 5.5, 13.9]) {
      const here = fieldWave(120, 340, time);
      const later = fieldWave(120, 340, time + PORTRAIT_LOOP_SECONDS);
      expect(later.x).toBeCloseTo(here.x, 6);
      expect(later.y).toBeCloseTo(here.y, 6);
    }
  });

  it("is inert for non-finite cell coordinates", () => {
    expect(fieldWave(Number.NaN, 0, 1)).toEqual({ x: 0, y: 0 });
    expect(fieldWave(0, Number.POSITIVE_INFINITY, 1)).toEqual({ x: 0, y: 0 });
  });
});

describe("pointerContribution", () => {
  const pointer = { x: 200, y: 300, radius: 180, amount: 1 };

  it("never exceeds the stated displacement or swell", () => {
    for (let x = 0; x <= 500; x += 3) {
      for (let y = 100; y <= 500; y += 3) {
        const response = pointerContribution(x, y, pointer);
        expect(Math.hypot(response.x, response.y)).toBeLessThanOrEqual(
          MAX_POINTER_DISPLACEMENT + 1e-9,
        );
        expect(response.swell).toBeGreaterThanOrEqual(0);
        expect(response.swell).toBeLessThanOrEqual(MAX_POINTER_SWELL + 1e-9);
      }
    }
  });

  it("scales with the eased amount and vanishes at rest", () => {
    const cell = { x: 260, y: 340 };
    const full = pointerContribution(cell.x, cell.y, pointer);
    const half = pointerContribution(cell.x, cell.y, {
      ...pointer,
      amount: 0.5,
    });
    expect(Math.hypot(half.x, half.y)).toBeCloseTo(
      Math.hypot(full.x, full.y) / 2,
      9,
    );
    expect(pointerContribution(cell.x, cell.y, { ...pointer, amount: 0 })).toEqual(
      { x: 0, y: 0, swell: 0 },
    );
  });

  it("pushes outward from the pointer", () => {
    const right = pointerContribution(pointer.x + 90, pointer.y, pointer);
    expect(right.x).toBeGreaterThan(0);
    const left = pointerContribution(pointer.x - 90, pointer.y, pointer);
    expect(left.x).toBeLessThan(0);
    const below = pointerContribution(pointer.x, pointer.y + 90, pointer);
    expect(below.y).toBeGreaterThan(0);
  });

  it("settles to exactly nothing at and beyond the rim", () => {
    expect(pointerContribution(pointer.x + pointer.radius, pointer.y, pointer))
      .toEqual({ x: 0, y: 0, swell: 0 });
    expect(
      pointerContribution(pointer.x + pointer.radius + 40, pointer.y, pointer),
    ).toEqual({ x: 0, y: 0, swell: 0 });
  });

  it("carries the swell but no displacement exactly under the pointer", () => {
    const centre = pointerContribution(pointer.x, pointer.y, pointer);
    expect(centre.x).toBe(0);
    expect(centre.y).toBe(0);
    expect(centre.swell).toBeCloseTo(MAX_POINTER_SWELL, 9);
  });

  it("crests partway out rather than at the cursor", () => {
    const near = pointerContribution(pointer.x + 10, pointer.y, pointer);
    const mid = pointerContribution(pointer.x + pointer.radius / 2, pointer.y, pointer);
    expect(Math.abs(mid.x)).toBeGreaterThan(Math.abs(near.x));
  });

  it("is inert for a missing pointer, zero radius, or non-finite input", () => {
    expect(pointerContribution(10, 10, null)).toEqual({ x: 0, y: 0, swell: 0 });
    expect(pointerContribution(10, 10, undefined)).toEqual({
      x: 0,
      y: 0,
      swell: 0,
    });
    expect(
      pointerContribution(10, 10, { ...pointer, radius: 0 }),
    ).toEqual({ x: 0, y: 0, swell: 0 });
    expect(
      pointerContribution(Number.NaN, 10, pointer),
    ).toEqual({ x: 0, y: 0, swell: 0 });
    expect(
      pointerContribution(10, 10, { ...pointer, x: Number.NaN }),
    ).toEqual({ x: 0, y: 0, swell: 0 });
  });
});

describe("easePointerAmount", () => {
  it("approaches the target at the shared focus rate", () => {
    expect(easePointerAmount(0, 1)).toBeCloseTo(FOCUS_EASE, 9);
  });

  it("arrives exactly, rather than repainting a residue forever", () => {
    let amount = 1;
    let frames = 0;
    let framesToInvisible = 0;
    while (amount !== 0 && frames < 500) {
      amount = easePointerAmount(amount, 0);
      frames += 1;
      // 5% of full strength is where the swell stops being visible; the tail
      // below it only matters because an exponential never reaches zero on its
      // own and would keep the cell in the repaint set.
      if (framesToInvisible === 0 && amount <= 0.05) framesToInvisible = frames;
    }
    expect(amount).toBe(0);
    // 0.84^n: about 17 frames to become invisible, about 40 to close the tail.
    expect(framesToInvisible).toBeLessThanOrEqual(Math.ceil(30 * 0.6));
    expect(frames).toBeLessThanOrEqual(Math.ceil(30 * 1.5));
  });

  it("stays within 0..1 for out-of-range or non-finite input", () => {
    expect(easePointerAmount(0, 5)).toBeLessThanOrEqual(1);
    expect(easePointerAmount(0, -5)).toBeGreaterThanOrEqual(0);
    expect(easePointerAmount(Number.NaN, 1)).toBeCloseTo(FOCUS_EASE, 9);
  });
});

describe("revealProgress", () => {
  it("runs from nothing to complete over the reveal window", () => {
    expect(revealProgress(0)).toBe(0);
    expect(revealProgress(PORTRAIT_REVEAL_SECONDS)).toBe(1);
    expect(revealProgress(PORTRAIT_REVEAL_SECONDS * 3)).toBe(1);
    expect(revealProgress(PORTRAIT_REVEAL_SECONDS / 2)).toBeCloseTo(0.5, 6);
  });

  it("increases monotonically", () => {
    let previous = -1;
    for (let time = 0; time <= PORTRAIT_REVEAL_SECONDS; time += 1 / 120) {
      const value = revealProgress(time);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });

  it("treats a negative or non-finite clock as the start", () => {
    expect(revealProgress(-1)).toBe(0);
    expect(revealProgress(Number.NaN)).toBe(0);
  });
});

describe("evaluatePortraitFrame", () => {
  const fit = fitFor(PANELS[0]);

  it("returns the neutral, fully revealed state under reduced motion", () => {
    for (const time of [0, 1.7, 6.2, PORTRAIT_LOOP_SECONDS * 2.5]) {
      const state = evaluatePortraitFrame(fit, time, { reducedMotion: true });
      // Neutral is time-independent: two visitors with the preference set see
      // the same composition, and no reveal plays.
      expect(state.box).toEqual(fit.rest);
      expect(state.reveal).toBe(1);
      expect(state.dotShape).toBe(0);
      expect(state.still).toBe(true);
    }
  });

  it("keeps the reduced-motion box inside the safe area", () => {
    for (const panel of PANELS) {
      const panelFit = fitFor(panel);
      const { box } = evaluatePortraitFrame(panelFit, 4, {
        reducedMotion: true,
      });
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(panelFit.safe.width + 1e-9);
      expect(box.y + box.height).toBeLessThanOrEqual(
        panelFit.safe.height + 1e-9,
      );
    }
  });

  it("does not hand back a reference to the fit's own rest box", () => {
    const state = evaluatePortraitFrame(fit, 2, { reducedMotion: true });
    state.box.x = -999;
    expect(fit.rest.x).toBeGreaterThan(0);
  });

  it("animates when motion is allowed", () => {
    const first = evaluatePortraitFrame(fit, 0.2);
    const later = evaluatePortraitFrame(fit, 5.4);
    expect(first.still).toBe(false);
    expect(later.box.x).not.toBeCloseTo(first.box.x, 3);
    expect(first.reveal).toBeLessThan(1);
    expect(later.reveal).toBe(1);
  });

  it("keeps the source aspect through the depth push", () => {
    for (const time of loopTimes(121)) {
      const { box } = evaluatePortraitFrame(fit, time);
      expect(box.width / box.height).toBeCloseTo(1024 / 1536, 6);
    }
  });

  it("reports a still, revealed, empty frame for an empty fit", () => {
    const empty = computePortraitFit({
      ...SOURCE,
      panelWidth: 0,
      panelHeight: 0,
    });
    const state = evaluatePortraitFrame(empty, 3);
    expect(state.box).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(state.still).toBe(true);
    expect(state.reveal).toBe(1);
  });
});
