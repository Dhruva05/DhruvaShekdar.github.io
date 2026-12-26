import { describe, expect, it } from "vitest";
import { boundZoom, ORBIT_STEP, viewerCanDraw, viewerKeyAction, viewerMotion, type ViewerGates } from "./agamemnon-viewer-state";

const open: ViewerGates = { failed: false, ready: true, visible: true, intersecting: true, interacting: false };

describe("Agamemnon viewer motion state", () => {
  it("orders error, hidden, offscreen and loading before interaction", () => {
    expect(viewerMotion(open)).toBe("idle");
    expect(viewerMotion({ ...open, interacting: true })).toBe("active");
    expect(viewerMotion({ ...open, ready: false })).toBe("loading");
    expect(viewerMotion({ ...open, intersecting: false, ready: false })).toBe("offscreen");
    expect(viewerMotion({ ...open, visible: false, intersecting: false })).toBe("hidden");
    expect(viewerMotion({ ...open, failed: true, visible: false })).toBe("error");
  });

  it("schedules frames only while visible, intersecting and not failed", () => {
    expect(viewerCanDraw(open)).toBe(true);
    // A loading viewer may draw its first frame as soon as the model is ready.
    expect(viewerCanDraw({ ...open, ready: false })).toBe(true);
    expect(viewerCanDraw({ ...open, visible: false })).toBe(false);
    expect(viewerCanDraw({ ...open, intersecting: false })).toBe(false);
    expect(viewerCanDraw({ ...open, failed: true })).toBe(false);
  });
});

describe("Agamemnon viewer keyboard", () => {
  it("maps arrows, plus/minus and Home, and leaves modified keys to the browser", () => {
    expect(viewerKeyAction("ArrowRight")).toEqual({ kind: "orbit", azimuth: ORBIT_STEP, polar: 0 });
    expect(viewerKeyAction("ArrowUp")).toEqual({ kind: "orbit", azimuth: 0, polar: -ORBIT_STEP });
    expect(viewerKeyAction("=")).toEqual({ kind: "zoom", inward: true });
    expect(viewerKeyAction("_")).toEqual({ kind: "zoom", inward: false });
    expect(viewerKeyAction("Home")).toEqual({ kind: "reset" });
    expect(viewerKeyAction("ArrowLeft", { meta: true })).toBeNull();
    expect(viewerKeyAction("Tab")).toBeNull();
  });

  it("bounds zoom to the manifest bracket around the fitted distance", () => {
    const range = { min: 0.5, max: 1.8 };
    expect(boundZoom(1, 10, range)).toBe(5);
    expect(boundZoom(100, 10, range)).toBe(18);
    expect(boundZoom(12, 10, range)).toBe(12);
  });
});
