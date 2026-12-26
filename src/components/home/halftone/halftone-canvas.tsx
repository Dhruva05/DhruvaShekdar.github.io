"use client";

import { useEffect, useRef } from "react";
import { resolveHalftoneAppearance, type HalftoneScene } from "./halftone-scene";
import {
  buildPortraitField,
  paintPortraitField,
  preparePortraitBitmap,
  preparePortraitBitmapSteps,
  paintPortraitTransition,
  type PortraitField,
} from "./portrait-field";
import {
  easePointerAmount,
  FOCUS_EASE,
  PORTRAIT_LOOP_SECONDS,
  PORTRAIT_REVEAL_SECONDS,
  revealProgress,
} from "./portrait-frame";
import { FIELD_TRANSITION_SECONDS } from "./field-transition";
import { evaluatePerception, PERCEPTION_LOOP_SECONDS, SCAN_SOFTNESS, stillPerception } from "./perception-timeline";
import { paintPerception } from "./perception-paint";
import { createPortraitPreparation } from "./portrait-preparation";

import {
  portraitFrameDeadline,
  portraitFrameDelta,
  portraitPlaybackState,
} from "./portrait-playback";

const MAX_DEVICE_PIXEL_RATIO = 2;
const FOCUS_RADIUS_RATIO = 0.42;

type Props = {
  scene: HalftoneScene;
  className?: string;
  paused?: boolean;
};

/** Samples the displayed fallback image on load/resize, then paints cached dots. */
export function HalftoneCanvas({ scene, className, paused = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  const playbackSyncRef = useRef<(() => void) | null>(null);
  const displayedFieldRef = useRef<PortraitField | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const panel = canvas?.parentElement;
    const image = panel?.querySelector<HTMLImageElement>(".editorial-halftone__image");
    if (!canvas || !panel || !image) return;

    let disposed = false;
    let renderingFailed = false;
    let field: PortraitField | null = null;
    let outgoing = displayedFieldRef.current;
    let transitionTime = outgoing ? 0 : FIELD_TRANSITION_SECONDS;
    let fontsReady = false;
    let fontFamily = "monospace";
    let frameHandle = 0;
    let pendingPreparationKey: string | null = null;
    let bitmapPreparation: ReturnType<typeof preparePortraitBitmapSteps> | null = null;
    const preparation = createPortraitPreparation(
      (callback) => window.setTimeout(callback, 0),
      (handle) => window.clearTimeout(handle),
    );
    let lastTimestamp: number | null = null;
    let lastDrawn = -Infinity;
    let sceneTime = 0;
    // The initial image-to-canvas reveal is only for first load. Replaying it
    // on a scene change exposes the incoming fallback over the dot transition.
    let revealTime = outgoing ? PORTRAIT_REVEAL_SECONDS : 0;
    let sampleCount = 0;
    let source = "";
    let inViewport = false;
    let documentVisible = !document.hidden;
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const pointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
    let reducedMotion = motionQuery.matches;
    let finePointer = pointerQuery.matches;
    let focusTarget: { x: number; y: number } | null = null;
    let focusX = 0;
    let focusY = 0;
    let focusAmount = 0;
    const appearance = resolveHalftoneAppearance(scene.appearance);
    const context = canvas.getContext("2d", { alpha: false });
    canvas.dataset.ready = "false";
    canvas.dataset.preparing = "false";
    canvas.dataset.transition = outgoing ? "0" : "1";
    if (!outgoing) {
      canvas.style.visibility = "hidden";
      canvas.style.opacity = "0";
    }

    const stop = () => {
      if (frameHandle) window.cancelAnimationFrame(frameHandle);
      frameHandle = 0;
      lastTimestamp = null;
      lastDrawn = -Infinity;
    };
    const cancelPreparation = () => {
      preparation.cancel();
      bitmapPreparation?.return(undefined);
      bitmapPreparation = null;
      pendingPreparationKey = null;
      canvas.dataset.preparing = "false";
    };
    const fail = () => {
      if (disposed || renderingFailed) return;
      renderingFailed = true;
      cancelPreparation();
      stop();
      // The hidden canvas no longer shows this field. Keeping it would make the
      // next scene re-screen from a picture the visitor never saw.
      displayedFieldRef.current = null;
      canvas.dataset.motion = "error";
      canvas.dataset.ready = "false";
      canvas.style.visibility = "hidden";
      canvas.style.opacity = "0";
    };
    if (!context) {
      fail();
      return;
    }
    const canRender = () => !disposed && !renderingFailed && fontsReady && field !== null && inViewport && documentVisible;
    const paint = () => {
      if (!field || disposed || renderingFailed) return;
      try {
        const perception = evaluatePerception(scene.annotation, sceneTime, { reducedMotion });
        if (!appearance.showAnnotations) {
          // A gentle light sweep across the engraving, without detection/pose
          // graphics or the automata pass's strong quarter-ink dimming.
          const phase = (sceneTime % PORTRAIT_LOOP_SECONDS) / PORTRAIT_LOOP_SECONDS;
          perception.scan = reducedMotion
            ? { y: 1 + SCAN_SOFTNESS, aboveInk: 1, belowInk: 1, lineAlpha: 0 }
            : { y: -SCAN_SOFTNESS + phase * (1 + 2 * SCAN_SOFTNESS), aboveInk: 1, belowInk: 1 - 0.14 * Math.sin(phase * Math.PI) ** 2, lineAlpha: Math.sin(phase * Math.PI) ** 2 * 0.06 };
        }
        const progress = reducedMotion ? 1 : Math.min(1, transitionTime / FIELD_TRANSITION_SECONDS);
        let batches = 0;
        if (outgoing && progress < 1) {
          displayedFieldRef.current = paintPortraitTransition(context, outgoing, field, progress, perception.scan);
        } else {
          outgoing = null;
          displayedFieldRef.current = field;
          batches = paintPortraitField(context, field, {
            elapsedSeconds: sceneTime,
            reducedMotion,
            scan: perception.scan,
            pointer: finePointer && !reducedMotion && focusAmount > 0
              ? { x: focusX, y: focusY, radius: Math.min(field.panelWidth, field.panelHeight) * FOCUS_RADIUS_RATIO, amount: focusAmount }
              : null,
          });
        }
        // Paint the overlay during a re-screen too. The scan runs from the new
        // scene's first frame, so skipping it here made the scanline appear at
        // full strength halfway down the panel when the transition ended.
        paintPerception(context, perception, field.fit.rest, fontFamily, scene.appearance);
        // Audit observables do not trigger React updates or layout measurements.
        canvas.dataset.elapsed = sceneTime.toFixed(6);
        canvas.dataset.beat = perception.beat;
        canvas.dataset.transition = progress.toFixed(6);
        canvas.dataset.focus = focusAmount.toFixed(6);
        canvas.dataset.batches = String(batches);
        canvas.dataset.ready = "true";
        canvas.style.visibility = "visible";
        canvas.style.opacity = String(appearance.motion === "portrait" || reducedMotion || pausedRef.current ? 1 : revealProgress(revealTime));
      } catch {
        fail();
      }
    };
    const advanceFocus = () => {
      if (!finePointer || reducedMotion) return;
      if (focusTarget) {
        if (focusAmount === 0) {
          focusX = focusTarget.x;
          focusY = focusTarget.y;
        }
        focusX += (focusTarget.x - focusX) * FOCUS_EASE;
        focusY += (focusTarget.y - focusY) * FOCUS_EASE;
      }
      focusAmount = easePointerAmount(focusAmount, focusTarget ? 1 : 0);
    };
    const tick = (timestamp: number) => {
      frameHandle = 0;
      if (!canRender() || reducedMotion || pausedRef.current) return;
      const delta = portraitFrameDelta(timestamp, lastTimestamp);
      lastTimestamp = timestamp;
      sceneTime += delta / 1000;
      transitionTime += delta / 1000;
      revealTime += delta / 1000;
      const deadline = portraitFrameDeadline(timestamp, lastDrawn);
      if (deadline !== lastDrawn) {
        lastDrawn = deadline;
        advanceFocus();
        paint();
      }
      if (canRender()) frameHandle = window.requestAnimationFrame(tick);
    };
    const syncPlayback = (redraw = false) => {
      canvas.dataset.motion = portraitPlaybackState({
        failed: renderingFailed,
        documentVisible,
        inViewport,
        reducedMotion,
        paused: pausedRef.current,
        ready: field !== null && fontsReady,
      });
      if (!canRender()) {
        stop();
        return;
      }
      if (reducedMotion || pausedRef.current) {
        stop();
        revealTime = PORTRAIT_REVEAL_SECONDS;
        if (redraw) paint();
        return;
      }
      if (redraw) paint();
      if (!renderingFailed && !frameHandle) frameHandle = window.requestAnimationFrame(tick);
    };
    playbackSyncRef.current = () => syncPlayback(true);

    const resize = () => {
      if (disposed || renderingFailed || !image.complete || !image.naturalWidth) return;
      // The picture element survives scene changes. Until its new request has
      // decoded, currentSrc can still point at the outgoing illustration.
      if (!scene.editions.some((edition) => new URL(image.currentSrc || image.src).pathname.endsWith(edition.src))) return;
      const rect = panel.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const ratio = Math.min(MAX_DEVICE_PIXEL_RATIO, window.devicePixelRatio || 1);
      const requestedSource = image.currentSrc;
      const preparationKey = JSON.stringify([requestedSource, width, height, ratio]);
      if (pendingPreparationKey === preparationKey) return;
      cancelPreparation();
      if (field?.panelWidth === width && field.panelHeight === height &&
        source === requestedSource && canvas.width === Math.round(width * ratio)) return;
      try {
        const nextField = buildPortraitField(image, width, height, scene.appearance);
        const complete = function completePortraitPreparation() {
          if (disposed || renderingFailed || image.currentSrc !== requestedSource) return;
          try {
            // Keep the previous field and its pixels until both new screens
            // exist. No playback callback can rasterize a pending field early.
            preparePortraitBitmap(nextField, ratio);
            pendingPreparationKey = null;
            field = nextField;
            if (pausedRef.current && transitionTime < FIELD_TRANSITION_SECONDS) {
              transitionTime = FIELD_TRANSITION_SECONDS;
              sceneTime = appearance.showAnnotations ? stillPerception(scene.annotation).time : 0;
            }
            if (outgoing && (outgoing.panelWidth !== width || outgoing.panelHeight !== height ||
              outgoing.grid.columns !== field.grid.columns || outgoing.grid.rows !== field.grid.rows)) {
              outgoing = null;
              transitionTime = FIELD_TRANSITION_SECONDS;
            }
            source = requestedSource;
            sampleCount += 1;
            canvas.dataset.samples = String(sampleCount);
            canvas.dataset.pitch = field.metadata.dotPitch.toFixed(3);
            canvas.dataset.fit = JSON.stringify(field.fit.rest);
            canvas.width = Math.round(width * ratio);
            canvas.height = Math.round(height * ratio);
            context.setTransform(ratio, 0, 0, ratio, 0, 0);
            canvas.dataset.preparing = "false";
            syncPlayback(true);
          } catch {
            fail();
          }
        };
        if (appearance.motion === "portrait") {
          // Native path construction yields between bounded cell chunks. The
          // existing field stays renderable until both new screens are cached.
          pendingPreparationKey = preparationKey;
          canvas.dataset.preparing = "true";
          const steps = preparePortraitBitmapSteps(nextField, ratio);
          bitmapPreparation = steps;
          const advance = function advancePortraitPreparation() {
            if (disposed || renderingFailed || bitmapPreparation !== steps || image.currentSrc !== requestedSource) {
              cancelPreparation();
              return;
            }
            try {
              const result = steps.next();
              if (result.done) {
                bitmapPreparation = null;
                complete();
              } else {
                preparation.request(advance);
              }
            } catch {
              fail();
            }
          };
          preparation.request(advance);
        } else {
          complete();
        }
      } catch {
        fail();
      }
    };
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch" || !finePointer || reducedMotion || pausedRef.current || !canRender()) return;
      const rect = panel.getBoundingClientRect();
      focusTarget = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const onPointerLeave = () => { focusTarget = null; };
    const onMediaChange = () => {
      reducedMotion = motionQuery.matches;
      finePointer = pointerQuery.matches;
      if (reducedMotion || !finePointer) {
        focusTarget = null;
        focusAmount = 0;
      }
      syncPlayback(true);
    };
    const onVisibilityChange = () => {
      documentVisible = !document.hidden;
      syncPlayback(true);
    };
    const onContextLost = (event: Event) => {
      event.preventDefault();
      fail();
    };
    const observer = new ResizeObserver(resize);
    const intersection = new IntersectionObserver((entries) => {
      inViewport = entries.some((entry) => entry.isIntersecting);
      syncPlayback(true);
    });
    panel.addEventListener("pointermove", onPointerMove);
    panel.addEventListener("pointerleave", onPointerLeave);
    motionQuery.addEventListener("change", onMediaChange);
    pointerQuery.addEventListener("change", onMediaChange);
    document.addEventListener("visibilitychange", onVisibilityChange);
    canvas.addEventListener("contextlost", onContextLost);
    image.addEventListener("load", resize);
    image.addEventListener("error", fail);
    observer.observe(panel);
    intersection.observe(panel);
    void document.fonts.ready.then(() => {
      if (disposed) return;
      fontFamily = getComputedStyle(canvas).getPropertyValue("--font-ibm-plex-mono").trim() || "monospace";
      fontsReady = true;
      resize();
      syncPlayback(true);
    });
    if (image.complete) {
      if (image.naturalWidth) resize();
      else fail();
    }

    return () => {
      disposed = true;
      playbackSyncRef.current = null;
      cancelPreparation();
      stop();
      observer.disconnect();
      intersection.disconnect();
      panel.removeEventListener("pointermove", onPointerMove);
      panel.removeEventListener("pointerleave", onPointerLeave);
      motionQuery.removeEventListener("change", onMediaChange);
      pointerQuery.removeEventListener("change", onMediaChange);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      canvas.removeEventListener("contextlost", onContextLost);
      image.removeEventListener("load", resize);
      image.removeEventListener("error", fail);
      field = null;
    };
  }, [scene]);

  useEffect(() => {
    pausedRef.current = paused;
    playbackSyncRef.current?.();
  }, [paused]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      data-scene={scene.id}
      data-annotation={JSON.stringify(scene.annotation)}
      data-duration={scene.appearance?.motion === "portrait" ? PORTRAIT_LOOP_SECONDS : PERCEPTION_LOOP_SECONDS}
      data-annotations={scene.appearance?.showAnnotations === false ? "hidden" : "visible"}
      aria-hidden="true"
      style={{ position: "absolute", inset: 0, display: "block", visibility: "hidden", opacity: 0 }}
    />
  );
}
