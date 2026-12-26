import { describe, expect, it, vi } from "vitest";
import { automataScenes } from "@/content/home";
import { paintPerception } from "./perception-paint";
import { stillPerception } from "./perception-timeline";

describe("optional print annotations", () => {
  it("omits detection boxes, bones, keypoints, and labels when annotations are hidden", () => {
    const context = {
      save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), stroke: vi.fn(),
      moveTo: vi.fn(), lineTo: vi.fn(), arc: vi.fn(), fillText: vi.fn(),
    };
    const frame = stillPerception(automataScenes[0].annotation);
    paintPerception(context as unknown as CanvasRenderingContext2D, frame,
      { x: 20, y: 30, width: 300, height: 450 }, "monospace", { showAnnotations: false });
    expect(context.beginPath).not.toHaveBeenCalled();
    expect(context.stroke).not.toHaveBeenCalled();
    expect(context.arc).not.toHaveBeenCalled();
    expect(context.fillText).not.toHaveBeenCalled();
    expect(context.restore).toHaveBeenCalledOnce();
  });

  it("allows a restrained scan stroke in the selected print color without pose graphics", () => {
    const context = {
      strokeStyle: "", save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(),
      stroke: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), arc: vi.fn(), fillText: vi.fn(),
    };
    const frame = stillPerception(automataScenes[0].annotation);
    frame.scan = { y: 0.5, aboveInk: 1, belowInk: 0.86, lineAlpha: 0.06 };
    paintPerception(context as unknown as CanvasRenderingContext2D, frame,
      { x: 20, y: 30, width: 300, height: 450 }, "monospace",
      { showAnnotations: false, annotationColor: "#ce8b66" });
    expect(context.strokeStyle).toBe("#ce8b66");
    expect(context.moveTo).toHaveBeenCalledExactlyOnceWith(20, 255);
    expect(context.lineTo).toHaveBeenCalledExactlyOnceWith(320, 255);
    expect(context.arc).not.toHaveBeenCalled();
    expect(context.fillText).not.toHaveBeenCalled();
  });
});
