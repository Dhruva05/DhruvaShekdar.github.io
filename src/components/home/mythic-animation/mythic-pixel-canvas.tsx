"use client";

import { useEffect, useRef, useState } from "react";

import {
  MYTHIC_CONFIG,
  type MythicPalette,
  type MythicScene,
} from "./config";
import { planFixedSteps } from "./fixed-step";
import { clamp, stepSpring, type ForcePointer } from "./physics";
import {
  createReferenceBitmapField,
  loadReferenceBitmapAssets,
  renderReferenceBitmapField,
  resizeReferenceBitmapField,
  updateReferenceBitmapField,
  type ReferenceBitmapField,
} from "./reference-bitmap-field";
import { renderMythicScene } from "./renderer";
import {
  createMythicScene,
  resizeMythicScene,
  setScenePointer,
  updateMythicScene,
  type MythicSceneState,
} from "./scenes";

type MythicPixelCanvasProps = {
  scene: MythicScene;
  label: string;
  paused?: boolean;
};

function readPalette(canvas: HTMLCanvasElement): MythicPalette {
  const styles = window.getComputedStyle(canvas);
  const read = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;
  return {
    background: read("--mythic-background", "#e9e7e1"),
    ink: read("--mythic-ink", "#171614"),
    mid: read("--mythic-mid", "#87837b"),
    faint: read("--mythic-faint", "rgba(23, 22, 20, 0.16)"),
    accent: read("--mythic-accent", "#dfd866"),
  };
}

function drawDitherTransition(
  destination: CanvasRenderingContext2D,
  previous: HTMLCanvasElement,
  next: HTMLCanvasElement,
  mix: number,
) {
  destination.drawImage(previous, 0, 0);
  const rowHeight = 2;
  destination.save();
  destination.beginPath();
  for (let y = 0; y < previous.height; y += rowHeight) {
    const hash = Math.sin(y * 41.71) * 43758.5453;
    const noise = hash - Math.floor(hash) - 0.5;
    const wave = Math.sin(y * 0.16 + mix * Math.PI * 2) * 0.045;
    const frontier = previous.width * (mix * 1.2 - 0.1 + noise * 0.12 + wave);
    destination.rect(0, y, clamp(frontier, 0, previous.width), rowHeight);
  }
  destination.clip();
  destination.drawImage(next, 0, 0);
  destination.restore();
}

export function MythicPixelCanvas({
  scene,
  label,
  paused = false,
}: MythicPixelCanvasProps) {
  const [ready, setReady] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestedScene = useRef<MythicScene>(scene);
  const pausedRef = useRef(paused);
  const wakeAnimationRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    requestedScene.current = scene;
    wakeAnimationRef.current?.();
  }, [scene]);

  useEffect(() => {
    pausedRef.current = paused;
    wakeAnimationRef.current?.();
  }, [paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const output = canvas.getContext("2d", { alpha: false });
    if (!output) return;

    const currentLayer = document.createElement("canvas");
    const previousLayer = document.createElement("canvas");
    const compositeLayer = document.createElement("canvas");
    const currentContext = currentLayer.getContext("2d", { alpha: false });
    const previousContext = previousLayer.getContext("2d", { alpha: false });
    const compositeContext = compositeLayer.getContext("2d", { alpha: false });
    if (!currentContext || !previousContext || !compositeContext) return;

    let width = 1;
    let height = 1;
    let cancelled = false;
    let frameScheduled = false;
    let dirty = true;
    let hasRendered = false;
    let state: MythicSceneState = createMythicScene(
      requestedScene.current,
      width,
      height,
    );
    const referenceFields = new Map<
      "sisyphus" | "icarus",
      ReferenceBitmapField
    >([
      ["sisyphus", createReferenceBitmapField("sisyphus", width, height)],
      ["icarus", createReferenceBitmapField("icarus", width, height)],
    ]);
    const settledReferenceScenes = new Set<"sisyphus" | "icarus">();
    const referenceSceneLoads = new Map<
      "sisyphus" | "icarus",
      Promise<void>
    >();
    let previousState: MythicSceneState | null = null;
    const sceneTransition = { value: 1, velocity: 0 };
    let palette = readPalette(canvas);
    let animationFrame = 0;
    let previousTime = performance.now();
    let simulationAccumulator = 0;
    let visible = document.visibilityState !== "hidden";
    let intersecting = true;
    const reducedMotionQuery = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );
    let reducedMotion = reducedMotionQuery.matches;
    let resizeFrame = 0;

    const pointer: ForcePointer = {
      active: false,
      position: { x: -100, y: -100 },
      velocity: { x: 0, y: 0 },
    };
    let pointerTime = performance.now();

    let renderFrame = (_time: number) => {};

    const scheduleFrame = () => {
      if (cancelled || frameScheduled) return;
      frameScheduled = true;
      animationFrame = window.requestAnimationFrame(renderFrame);
    };

    const wakeAnimation = () => {
      previousTime = performance.now();
      simulationAccumulator = 0;
      dirty = true;
      scheduleFrame();
    };

    const ensureReferenceScene = (kind: "sisyphus" | "icarus") => {
      const existing = referenceSceneLoads.get(kind);
      if (existing) return existing;
      const load = loadReferenceBitmapAssets(kind).then(() => {
        settledReferenceScenes.add(kind);
        if (!cancelled) wakeAnimation();
      });
      referenceSceneLoads.set(kind, load);
      return load;
    };

    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      const nextWidth = Math.max(
        1,
        Math.ceil(bounds.width / MYTHIC_CONFIG.pixelSize),
      );
      const nextHeight = Math.max(
        1,
        Math.ceil(bounds.height / MYTHIC_CONFIG.pixelSize),
      );
      if (
        nextWidth === width &&
        nextHeight === height &&
        canvas.width === nextWidth &&
        canvas.height === nextHeight
      ) {
        return false;
      }

      width = nextWidth;
      height = nextHeight;
      // The artwork is intentionally rendered at its logical pixel resolution.
      // CSS scales this backing store, avoiding a redundant DPR-sized blit.
      canvas.width = width;
      canvas.height = height;
      for (const layer of [currentLayer, previousLayer, compositeLayer]) {
        layer.width = width;
        layer.height = height;
      }
      output.imageSmoothingEnabled = false;
      currentContext.imageSmoothingEnabled = false;
      previousContext.imageSmoothingEnabled = false;
      compositeContext.imageSmoothingEnabled = false;
      resizeMythicScene(state, width, height);
      if (previousState) resizeMythicScene(previousState, width, height);
      for (const field of referenceFields.values()) {
        resizeReferenceBitmapField(field, width, height);
      }
      dirty = true;
      return true;
    };

    const queueResize = () => {
      if (resizeFrame) return;
      resizeFrame = window.requestAnimationFrame(() => {
        resizeFrame = 0;
        if (resize()) wakeAnimation();
      });
    };

    const onPointerMove = (event: PointerEvent) => {
      const now = performance.now();
      const elapsed = Math.max((now - pointerTime) / 1000, 1 / 120);
      const nextX = event.offsetX / MYTHIC_CONFIG.pixelSize;
      const nextY = event.offsetY / MYTHIC_CONFIG.pixelSize;
      if (!pointer.active) {
        pointer.position.x = nextX;
        pointer.position.y = nextY;
        pointer.velocity.x = 0;
        pointer.velocity.y = 0;
        pointer.active = true;
        pointerTime = now;
        return;
      }
      pointer.velocity.x = (nextX - pointer.position.x) / elapsed;
      pointer.velocity.y = (nextY - pointer.position.y) / elapsed;
      pointer.position.x = nextX;
      pointer.position.y = nextY;
      pointer.active = true;
      pointerTime = now;
    };

    const onPointerLeave = () => {
      pointer.active = false;
      pointer.velocity.x = 0;
      pointer.velocity.y = 0;
    };

    const onVisibilityChange = () => {
      visible = document.visibilityState !== "hidden";
      wakeAnimation();
    };

    const updateLayer = (
      sceneState: MythicSceneState,
      deltaSeconds: number,
    ) => {
      setScenePointer(sceneState, pointer);
      updateMythicScene(sceneState, deltaSeconds);
      if (sceneState.kind !== "northstar") {
        const field = referenceFields.get(sceneState.kind);
        if (field) updateReferenceBitmapField(field, sceneState, deltaSeconds);
      }
    };

    const renderLayer = (
      context: CanvasRenderingContext2D,
      sceneState: MythicSceneState,
    ) => {
      if (
        sceneState.kind !== "northstar" &&
        settledReferenceScenes.has(sceneState.kind)
      ) {
        const field = referenceFields.get(sceneState.kind);
        if (
          field &&
          renderReferenceBitmapField(context, field, sceneState, palette)
        ) {
          return;
        }
      }
      renderMythicScene(context, sceneState, palette);
    };

    const isRunning = () =>
      visible && intersecting && !pausedRef.current && !reducedMotion;

    renderFrame = (time: number) => {
      frameScheduled = false;
      if (cancelled) return;

      const running = isRunning();
      const elapsedSeconds = running
        ? Math.max(0, (time - previousTime) / 1000)
        : 0;
      previousTime = time;

      const nextScene = requestedScene.current;
      const nextSceneReady =
        nextScene === "northstar" ||
        settledReferenceScenes.has(nextScene);
      if (nextScene !== "northstar" && !nextSceneReady) {
        void ensureReferenceScene(nextScene);
      }
      if (state.kind !== nextScene && nextSceneReady) {
        previousState = running ? state : null;
        state = createMythicScene(nextScene, width, height);
        palette = readPalette(canvas);
        sceneTransition.value = running ? 0 : 1;
        sceneTransition.velocity = 0;
        dirty = true;
      }

      let simulationSteps = 0;
      if (running) {
        const plan = planFixedSteps(
          simulationAccumulator,
          elapsedSeconds,
          MYTHIC_CONFIG.fixedStepSeconds,
          MYTHIC_CONFIG.maxCatchUpSteps,
        );
        simulationAccumulator = plan.remainderSeconds;
        simulationSteps = plan.steps;

        for (let step = 0; step < plan.steps; step += 1) {
          updateLayer(state, MYTHIC_CONFIG.fixedStepSeconds);
          if (previousState) {
            updateLayer(previousState, MYTHIC_CONFIG.fixedStepSeconds * 0.7);
          }

          if (previousState) {
            stepSpring(
              sceneTransition,
              1,
              28,
              0.86,
              MYTHIC_CONFIG.fixedStepSeconds,
            );
            const mix = clamp(sceneTransition.value, 0, 1);
            if (mix > 0.995 && Math.abs(sceneTransition.velocity) < 0.03) {
              previousState = null;
            }
          }
        }
      } else {
        simulationAccumulator = 0;
      }

      if (dirty || simulationSteps > 0) {
        renderLayer(currentContext, state);

        let source = currentLayer;
        if (previousState) {
          renderLayer(previousContext, previousState);
          const mix = clamp(sceneTransition.value, 0, 1);
          drawDitherTransition(
            compositeContext,
            previousLayer,
            currentLayer,
            mix,
          );
          source = compositeLayer;
        }

        output.drawImage(source, 0, 0);
        if (
          !hasRendered &&
          (state.kind === "northstar" ||
            settledReferenceScenes.has(state.kind))
        ) {
          hasRendered = true;
          setReady(true);
        }
        dirty = false;
      }

      if (running) scheduleFrame();
    };

    const resizeObserver = new ResizeObserver(queueResize);
    const themeObserver = new MutationObserver(() => {
      palette = readPalette(canvas);
      wakeAnimation();
    });
    const intersectionObserver = new IntersectionObserver(([entry]) => {
      intersecting = entry?.isIntersecting ?? true;
      wakeAnimation();
    });
    const onReducedMotionChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
      previousState = null;
      sceneTransition.value = 1;
      sceneTransition.velocity = 0;
      wakeAnimation();
    };

    resizeObserver.observe(canvas);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    intersectionObserver.observe(canvas);
    reducedMotionQuery.addEventListener("change", onReducedMotionChange);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerleave", onPointerLeave);
    document.addEventListener("visibilitychange", onVisibilityChange);

    resize();
    wakeAnimationRef.current = wakeAnimation;
    const initialScene = requestedScene.current;
    const initialAssetLoad =
      initialScene === "northstar"
        ? Promise.resolve()
        : ensureReferenceScene(initialScene);
    void initialAssetLoad.then(() => {
      if (cancelled) return;
      wakeAnimation();
      for (const kind of ["sisyphus", "icarus"] as const) {
        if (kind !== initialScene) void ensureReferenceScene(kind);
      }
    });
    scheduleFrame();

    return () => {
      cancelled = true;
      wakeAnimationRef.current = null;
      window.cancelAnimationFrame(animationFrame);
      if (resizeFrame) window.cancelAnimationFrame(resizeFrame);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      intersectionObserver.disconnect();
      reducedMotionQuery.removeEventListener("change", onReducedMotionChange);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return (
    <div
      className="mythic-pixel-stage"
      data-ready={ready ? "true" : "false"}
      aria-busy={!ready}
    >
      <canvas
        ref={canvasRef}
        className="mythic-pixel-canvas"
        role="img"
        aria-label={label}
      />
      <div
        className="mythic-loading"
        role="status"
        aria-live="polite"
        aria-hidden={ready}
      >
        <span className="mythic-loading__signal" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span>Preparing scene</span>
      </div>
    </div>
  );
}
