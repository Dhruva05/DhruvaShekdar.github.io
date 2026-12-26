import { describe, expect, it } from "vitest";
import { Box3, PerspectiveCamera, Vector3 } from "three";
import { boundViewerZoom, composeViewerView, fitDetailViewerDistance, fitViewerDistance, referenceViewerView, viewerCameraPose, viewerBoundsCenter, type ViewerBounds } from "./agamemnon-camera";

import { halftoneLayout } from "./agamemnon-halftone";

const bounds: ViewerBounds = {
  min: { x: -1.1, y: 0, z: -0.65 },
  max: { x: 1.65, y: 4.81, z: 0.45 },
};

describe("Agamemnon perspective fit", () => {
  it("accepts the real Three bounds used by the viewer", () => {
    const box = new Box3(new Vector3(-1.1, 0, -0.65), new Vector3(1.65, 4.81, 0.45));
    expect(fitViewerDistance(box, 36, 0.75, 0.18, 1.36)).toBeCloseTo(fitViewerDistance(bounds, 36, 0.75, 0.18, 1.36));
  });
  it("keeps every protruding prop corner inside narrow, wide and rotated views", () => {
    const center = viewerBoundsCenter(bounds);
    for (const aspect of [304 / 408, 374 / 536, 752 / 568, 666 / 612]) {
      for (const azimuth of [0.18, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        for (const polar of [0.3, 1.36, Math.PI / 2 - 0.06]) {
          const distance = fitViewerDistance(bounds, 36, aspect, azimuth, polar);
          const tangent = Math.tan(Math.PI / 10);
          for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
            const dx = x - center.x;
            const dy = y - center.y;
            const dz = z - center.z;
            const depth = dx * Math.sin(polar) * Math.sin(azimuth) + dy * Math.cos(polar) + dz * Math.sin(polar) * Math.cos(azimuth);
            const forward = distance - depth;
            const screenX = dx * Math.cos(azimuth) - dz * Math.sin(azimuth);
            const screenY = -dx * Math.cos(polar) * Math.sin(azimuth) + dy * Math.sin(polar) - dz * Math.cos(polar) * Math.cos(azimuth);
            expect(forward).toBeGreaterThan(0);
            expect(Math.abs(screenX) / (forward * tangent * aspect)).toBeLessThanOrEqual(1 / 1.12 + 1e-10);
            expect(Math.abs(screenY) / (forward * tangent)).toBeLessThanOrEqual(1 / 1.12 + 1e-10);
          }
        }
      }
    }
  });
  it("centers asymmetric props and bounds zoom to half through 1.8 times the fit", () => {
    const center = viewerBoundsCenter(bounds);
    expect(center.x).toBeCloseTo(0.275);
    expect(center.y).toBeCloseTo(2.405);
    expect(center.z).toBeCloseTo(-0.1);
    expect(boundViewerZoom(1, 10)).toBe(5);
    expect(boundViewerZoom(100, 10)).toBe(18);
    expect(boundViewerZoom(12, 10)).toBe(12);
  });
  it("frames a small asymmetric inspection region throughout a full orbit", () => {
    const detail = { min: { x: -0.91, y: 2.06, z: 0.03 }, max: { x: -0.57, y: 2.42, z: 0.39 } };
    for (const aspect of [304 / 408, 374 / 536, 752 / 568, 666 / 612]) {
      const distance = fitDetailViewerDistance(detail, 36, aspect, 1.36);
      for (let step = 0; step < 192; step += 1) {
        // The sampled orbit retains more than the opening frame's required gutter.
        expect(distance).toBeGreaterThanOrEqual(fitViewerDistance(detail, 36, aspect, step * Math.PI / 96, 1.36, 1.30));
      }
    }
  });
  it("rejects invalid viewport or nonfinite/reversed model bounds", () => {
    expect(() => fitViewerDistance(bounds, 36, 0, 0, 1)).toThrow(RangeError);
    expect(() => fitViewerDistance(bounds, 180, 1, 0, 1)).toThrow(RangeError);
    expect(() => fitViewerDistance({ ...bounds, min: { ...bounds.min, x: Infinity } }, 36, 1, 0, 1)).toThrow(RangeError);
    expect(() => fitViewerDistance({ min: bounds.max, max: bounds.min }, 36, 1, 0, 1)).toThrow(RangeError);
  });
});

describe("authored reference camera framing", () => {
  const opening = { azimuth: 0.18, polar: 1.36, fov: 36 };
  const reference = { position: [1.8, 3.7, 7.4], target: [0.2, 2.5, 0], fovDegrees: 30 } as const;
  const landmarks = [new Vector3(-0.8, 3.9, 0.15), new Vector3(0.3, 2.5, 0.4), new Vector3(1.2, 1.7, -0.2)];

  it("keeps source landmark positions within the same contained 2:3 frame at all four viewports and DPRs", () => {
    const source = new PerspectiveCamera(reference.fovDegrees, 2 / 3, 0.01, 100);
    source.position.fromArray(reference.position);
    source.lookAt(new Vector3().fromArray(reference.target));
    source.updateMatrixWorld();
    for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1440, 900]]) {
      const panelWidth = width >= 1024 ? width * 0.35 : width;
      for (const pixelRatio of [1, 2]) {
        const layout = halftoneLayout({ canvasWidth: panelWidth, canvasHeight: height - 72, canvasLeft: 0, canvasTop: 0, panelWidth, panelHeight: height, pixelRatio });
        const camera = source.clone();
        const view = referenceViewerView(layout.frame, panelWidth, height - 72);
        camera.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX, view.offsetY, view.width, view.height);
        for (const landmark of landmarks) {
          const canonical = landmark.clone().project(source);
          const projected = landmark.clone().project(camera);
          expect((projected.x + 1) * panelWidth / 2).toBeCloseTo(layout.frame.x + (canonical.x + 1) * layout.frame.width / 2, 9);
          expect((1 - projected.y) * (height - 72) / 2).toBeCloseTo(layout.frame.y + (1 - canonical.y) * layout.frame.height / 2, 9);
        }
      }
    }
  });

  it("resets to the exact authored pose after detail and full-figure inspection", () => {
    const reset = viewerCameraPose(bounds, opening, reference, "reference", 1);
    const position = new Vector3().setFromSphericalCoords(reset.distance, reset.polar, reset.azimuth).add(new Vector3(reset.target.x, reset.target.y, reset.target.z));
    reference.position.forEach((value, axis) => expect(position.toArray()[axis]).toBeCloseTo(value, 12));
    expect(reset.fov).toBe(reference.fovDegrees);
    const detailBounds = { min: { x: -0.91, y: 2.06, z: 0.03 }, max: { x: -0.57, y: 2.42, z: 0.39 } };
    for (const aspect of [320 / 496, 390 / 772, 768 / 952, 504 / 828]) {
      const detail = viewerCameraPose(detailBounds, opening, reference, "detail", aspect);
      expect(detail.target).toEqual(viewerBoundsCenter(detailBounds));
      expect(detail.distance).toBeCloseTo(fitDetailViewerDistance(detailBounds, reference.fovDegrees, aspect, reset.polar));
      const figure = viewerCameraPose(bounds, opening, reference, "figure", aspect);
      expect(figure.target).toEqual(viewerBoundsCenter(bounds));
      expect(figure.distance).toBeCloseTo(fitViewerDistance(bounds, reference.fovDegrees, aspect, reset.azimuth, reset.polar));
      expect(viewerCameraPose(bounds, opening, reference, "reference", aspect)).toEqual(reset);
    }
  });

  it("retains the legacy bounds fit when the fixture has no reference camera", () => {
    const pose = viewerCameraPose(bounds, opening, null, "reference", 0.75);
    expect(pose.target).toEqual(viewerBoundsCenter(bounds));
    expect(pose.distance).toBe(fitViewerDistance(bounds, opening.fov, 0.75, opening.azimuth, opening.polar));
    expect(pose.fov).toBe(opening.fov);
  });

  it("composes nested render crops without shifting a landmark", () => {
    const camera = new PerspectiveCamera(30, 2 / 3, 0.01, 100);
    camera.position.fromArray(reference.position);
    camera.lookAt(new Vector3().fromArray(reference.target));
    camera.updateMatrixWorld();
    const view = referenceViewerView({ x: 91.2, y: 26.8, width: 260, height: 390 }, 480, 520);
    camera.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX, view.offsetY, view.width, view.height);
    const screen = landmarks[0].clone().project(camera);
    // A device-pixel crop, including the halo outside the canvas used by the dot pass.
    const rect = { x: -7, y: -9, width: 980, height: 1080 };
    const nested = composeViewerView(view, 960, 1040, rect);
    camera.setViewOffset(nested.fullWidth, nested.fullHeight, nested.offsetX, nested.offsetY, nested.width, nested.height);
    const cropped = landmarks[0].clone().project(camera);
    expect((cropped.x + 1) * rect.width / 2 + rect.x).toBeCloseTo((screen.x + 1) * 960 / 2, 9);
    expect((1 - cropped.y) * rect.height / 2 + rect.y).toBeCloseTo((1 - screen.y) * 1040 / 2, 9);
  });
});
