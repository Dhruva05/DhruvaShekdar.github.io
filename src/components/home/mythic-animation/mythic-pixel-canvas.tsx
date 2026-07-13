"use client";

import { useEffect, useRef } from "react";

import { assetPath } from "@/lib/paths";

import {
  MYTHIC_CONFIG,
  type MythicPalette,
  type MythicScene,
} from "./config";
import { planFixedSteps } from "./fixed-step";
import { clamp, stepSpring, type ForcePointer } from "./physics";
import {
  createReferenceParticleField,
  renderReferenceParticleField,
  resizeReferenceParticleField,
  updateReferenceParticleField,
  type ReferenceParticleField,
  type ReferenceScene,
} from "./reference-particle-field";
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

const REFERENCE_ASSETS: Record<ReferenceScene, string> = {
  sisyphus: "/images/mythic-sisyphus-reference.png",
  icarus: "/images/mythic-icarus-reference.png",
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
  destination.clearRect(0, 0, previous.width, previous.height);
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
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestedScene = useRef<MythicScene>(scene);
  const pausedRef = useRef(paused);

  useEffect(() => {
    requestedScene.current = scene;
  }, [scene]);

  useEffect(() => {
    pausedRef.current = paused;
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
    const referenceFields = new Map<ReferenceScene, ReferenceParticleField>();
    let state: MythicSceneState = createMythicScene(
      requestedScene.current,
      width,
      height,
    );
    let previousState: MythicSceneState | null = null;
    const sceneTransition = { value: 1, velocity: 0 };
    let palette = readPalette(canvas);
    let animationFrame = 0;
    let previousTime = performance.now();
    let simulationAccumulator = 0;
    let visible = document.visibilityState !== "hidden";
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const pointer: ForcePointer = {
      active: false,
      position: { x: -100, y: -100 },
      velocity: { x: 0, y: 0 },
    };
    let pointerTime = performance.now();

    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      const dpr = Math.min(
        window.devicePixelRatio || 1,
        MYTHIC_CONFIG.maxDevicePixelRatio,
      );
      width = Math.max(1, Math.ceil(bounds.width / MYTHIC_CONFIG.pixelSize));
      height = Math.max(1, Math.ceil(bounds.height / MYTHIC_CONFIG.pixelSize));
      canvas.width = Math.max(1, Math.round(bounds.width * dpr));
      canvas.height = Math.max(1, Math.round(bounds.height * dpr));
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
        resizeReferenceParticleField(field, width, height);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      const bounds = canvas.getBoundingClientRect();
      const now = performance.now();
      const elapsed = Math.max((now - pointerTime) / 1000, 1 / 120);
      const nextX = (event.clientX - bounds.left) / MYTHIC_CONFIG.pixelSize;
      const nextY = (event.clientY - bounds.top) / MYTHIC_CONFIG.pixelSize;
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
      previousTime = performance.now();
      simulationAccumulator = 0;
    };

    const resizeObserver = new ResizeObserver(resize);
    const themeObserver = new MutationObserver(() => {
      palette = readPalette(canvas);
    });
    resizeObserver.observe(canvas);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerleave", onPointerLeave);
    document.addEventListener("visibilitychange", onVisibilityChange);
    resize();

    for (const [kind, source] of Object.entries(REFERENCE_ASSETS) as Array<
      [ReferenceScene, string]
    >) {
      const image = new Image();
      image.decoding = "async";
      image.onload = () => {
        if (cancelled) return;
        referenceFields.set(
          kind,
          createReferenceParticleField(kind, image, width, height),
        );
      };
      image.src = assetPath(source);
    }

    const referenceForState = (sceneState: MythicSceneState) =>
      sceneState.kind === "northstar"
        ? undefined
        : referenceFields.get(sceneState.kind);

    const updateLayer = (
      sceneState: MythicSceneState,
      deltaSeconds: number,
    ) => {
      setScenePointer(sceneState, pointer);
      updateMythicScene(sceneState, deltaSeconds);
      const reference = referenceForState(sceneState);
      if (reference) {
        updateReferenceParticleField(reference, pointer, deltaSeconds);
      }
    };

    const renderLayer = (
      context: CanvasRenderingContext2D,
      sceneState: MythicSceneState,
    ) => {
      const reference = referenceForState(sceneState);
      if (reference) {
        renderReferenceParticleField(context, reference, palette);
      } else {
        renderMythicScene(context, sceneState, palette);
      }
    };

    const render = (time: number) => {
      const elapsedSeconds = Math.max(0, (time - previousTime) / 1000);
      previousTime = time;

      if (state.kind !== requestedScene.current) {
        previousState = state;
        state = createMythicScene(requestedScene.current, width, height);
        sceneTransition.value = 0;
        sceneTransition.velocity = 0;
      }

      if (visible && !pausedRef.current) {
        const plan = planFixedSteps(
          simulationAccumulator,
          elapsedSeconds,
          MYTHIC_CONFIG.fixedStepSeconds,
          MYTHIC_CONFIG.maxCatchUpSteps,
        );
        simulationAccumulator = plan.remainderSeconds;

        for (let step = 0; step < plan.steps; step += 1) {
          if (!reducedMotion) {
            updateLayer(state, MYTHIC_CONFIG.fixedStepSeconds);
            if (previousState) {
              updateLayer(previousState, MYTHIC_CONFIG.fixedStepSeconds * 0.7);
            }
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

      output.clearRect(0, 0, canvas.width, canvas.height);
      output.drawImage(source, 0, 0, canvas.width, canvas.height);
      animationFrame = window.requestAnimationFrame(render);
    };

    animationFrame = window.requestAnimationFrame(render);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="mythic-pixel-canvas"
      role="img"
      aria-label={label}
    />
  );
}
