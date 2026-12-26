import { describe, expect, it } from "vitest";
import { Color, PerspectiveCamera, Scene, type WebGLRenderer } from "three";
import { halftoneLayout } from "./agamemnon-halftone";
import { AgamemnonHalftonePass } from "./agamemnon-halftone-pass";

describe("halftone camera projection isolation", () => {
  for (const viewState of ["absent", "disabled", "enabled"] as const) {
    for (const throws of [false, true]) {
      it(`restores the ${viewState} camera view after ${throws ? "a render failure" : "rendering"}`, () => {
        const camera = new PerspectiveCamera(30, 1.2, 0.01, 100);
        if (viewState !== "absent") camera.setViewOffset(260, 390, -91.2, -26.8, 480, 520);
        if (viewState === "disabled") camera.clearViewOffset();
        const originalView = camera.view;
        const view = camera.view ? { ...camera.view } : null;
        const matrix = camera.projectionMatrix.clone();
        const aspect = camera.aspect;
        const scene = new Scene();
        const background = new Color("#101010");
        scene.background = background;
        const renderer = {
          getRenderTarget: () => null,
          getClearColor: (color: Color) => color.set(0),
          getClearAlpha: () => 1,
          setRenderTarget: () => {},
          setClearColor: () => {},
          render: () => { if (throws) throw new Error("test render failure"); },
        } as unknown as WebGLRenderer;
        const pass = new AgamemnonHalftonePass(renderer);
        pass.setLayout(halftoneLayout({ canvasWidth: 480, canvasHeight: 520, canvasLeft: 0, canvasTop: 0, panelWidth: 480, panelHeight: 592, pixelRatio: 2 }));
        const render = () => pass.render({ kind: "scene", scene, camera, toneMapping: "aces" });
        if (throws) expect(render).toThrow("test render failure");
        else render();
        expect(camera.view).toBe(originalView);
        expect(camera.view).toEqual(view);
        expect(camera.aspect).toBe(aspect);
        expect(camera.projectionMatrix.elements).toEqual(matrix.elements);
        expect(scene.background).toBe(background);
        pass.dispose();
      });
    }
  }
});
