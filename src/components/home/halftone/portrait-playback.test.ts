import { describe, expect, it } from "vitest";
import {
  portraitFrameDeadline,
  portraitFrameDelta,
  portraitPlaybackState,
} from "./portrait-playback";

describe("portrait playback", () => {
  const running = {
    failed: false,
    documentVisible: true,
    inViewport: true,
    reducedMotion: false,
    paused: false,
    ready: true,
  };

  it("keeps errors, visibility, intersection and motion preferences independent", () => {
    expect(portraitPlaybackState(running)).toBe("running");
    expect(portraitPlaybackState({ ...running, paused: true })).toBe("paused");
    expect(portraitPlaybackState({ ...running, paused: true, reducedMotion: true })).toBe("reduced");
    expect(portraitPlaybackState({ ...running, inViewport: false, reducedMotion: true })).toBe("offscreen");
    expect(portraitPlaybackState({ ...running, documentVisible: false, inViewport: false })).toBe("hidden");
    expect(portraitPlaybackState({ ...running, failed: true, documentVisible: false })).toBe("error");
    expect(portraitPlaybackState({ ...running, ready: false })).toBe("loading");
  });

  it("resumes with zero delta and clamps an isolated stall", () => {
    expect(portraitFrameDelta(9000, null)).toBe(0);
    expect(portraitFrameDelta(9000, 8500)).toBe(250);
    expect(portraitFrameDelta(9016.7, 9000)).toBeCloseTo(16.7);
    expect(portraitFrameDelta(10, 20)).toBe(0);
  });

  it("carries fractional deadlines for a full minute of rounded 60Hz input", () => {
    let deadline = -Infinity;
    let frames = 0;
    for (let tick = 0; tick < 3600; tick += 1) {
      const timestamp = Math.round(tick * 1000 / 60 * 10) / 10;
      const next = portraitFrameDeadline(timestamp, deadline);
      if (next !== deadline) frames += 1;
      deadline = next;
    }
    expect(frames).toBe(1800);
    expect(Math.abs(deadline - 1799 * 1000 / 30)).toBeLessThan(0.5);
  });

  it("does not drop callbacks on a rounded 30Hz clock that drifts slightly fast", () => {
    let deadline = -Infinity;
    for (let tick = 0; tick < 1800; tick += 1) {
      const timestamp = Math.round((332 + tick * 33.3319) * 10) / 10;
      const next = portraitFrameDeadline(timestamp, deadline);
      expect(next).toBeGreaterThan(deadline);
      expect(next).toBeLessThanOrEqual(timestamp);
      deadline = next;
    }
  });
});
