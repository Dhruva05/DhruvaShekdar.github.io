#!/usr/bin/env node
/* global window, performance, setTimeout */
/**
 * Screenshot-free pacing followed by separately timed visual evidence.
 *
 * --scene all (default), current, or comma-separated scene IDs follows the live
 * UI cycle. The existing two-scene renderer has known 11s/13s loops. For a new
 * cycle pass --duration 14, or --durations scene-id=14,other-id=12; unknown loop
 * durations fail explicitly instead of silently capturing the wrong seam.
 * --pass pacing|capture|both separates expensive screenshots from measurement;
 * --captureMode canvas records existing pixels plus their actual scene time.
 * --pass perception captures the six perception beats using the painted clock.
 * --pass annotations draws each scene's box and skeleton over its source image
 * and fails any keypoint off the figure; --pass ink measures the bare dot field.
 * --pass lifecycle covers gates/fallback/failures/cleanup, and --pass visibility
 * runs only the headed native-visibility checks in an isolated temporary profile.
 * --profile agamemnon selects portrait-only lifecycle checks, including FIELD
 * view teardown and separate delivery poster/source-image failure handling.
 * --pass posters crops the reduced-motion canvas's data-fit rest rectangle into
 * the native 640x960 and 960x1440 delivery posters under fixed byte budgets.
 * --pass startup-profile records diagnostic CDP CPU samples and source offsets.
 * Agamemnon pacing measures the first navigation in a fresh browser context;
 * capture passes reload independently to establish their loop checkpoints.
 */
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { chromium } from "playwright";
import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import path from "node:path";
import sharp from "sharp";
import {
  capturePanel,
  contextOptions,
  currentScene,
  discoverScenes,
  elapsedSincePaint,
  installPaintAudit,
  launchBrowser,
  parseArgs,
  requireNewReport,
  restartScene,
  waitForScene,
  waitUntilPaintTime,
} from "./scene-strip.mjs";

const args = parseArgs(process.argv, {
  url: "http://127.0.0.1:3000",
  out: "audit-artifacts/recreation/motion",
  scene: "all",
  pass: "both",
  captureMode: "screenshot",
  duration: "",
  durations: "",
  pacingSeconds: 15,
  width: 1440,
  height: 900,
  maxLatenessMs: 150,
  seamOffsetMs: 150,
  minMedianGapMs: 30,
  maxMedianGapMs: 37,
  maxFrameGapMs: 50,
  maxInitializationTaskMs: 100,
  profile: "automata",
});
if (!["both", "pacing", "capture", "perception", "transition", "annotations", "ink", "lifecycle", "visibility", "posters", "startup-profile"].includes(args.pass)) throw new Error("Unknown audit pass");
if (!["automata", "agamemnon"].includes(args.profile)) throw new Error("--profile must be automata or agamemnon");
const portraitProfile = args.profile === "agamemnon";
const imagePattern = portraitProfile ? "**/images/odyssey/**" : "**/images/mythic/**";
if (!["screenshot", "canvas"].includes(args.captureMode)) throw new Error("--captureMode must be screenshot or canvas");
const reportPath = path.join(args.out, "motion-report.json");
await requireNewReport(reportPath);
await mkdir(args.out, { recursive: true });
const report = {
  url: args.url,
  viewport: contextOptions(args.width, args.height),
  timingBasis: "first canvas fillRect for each freshly selected canvas instance",
  pass: args.pass,
  profile: args.profile,
  captureMode: args.captureMode,
  thresholds: {
    maxLatenessMs: args.maxLatenessMs,
    minMedianGapMs: args.minMedianGapMs,
    maxMedianGapMs: args.maxMedianGapMs,
    maxFrameGapMs: args.maxFrameGapMs,
    maxInitializationTaskMs: args.maxInitializationTaskMs,
    allowedLongTasksDuringPacing: 0,
  },
  scenes: {},
  failures: [],
};
const positive = (raw, label) => {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${label} must be a positive number`);
  return value;
};
const durations = Object.fromEntries(args.durations ? args.durations.split(",").map((entry) => {
  const [scene, raw] = entry.split("=");
  if (!scene || !raw) throw new Error("--durations must use scene-id=seconds pairs");
  return [scene.toLowerCase(), positive(raw, `Duration for ${scene}`)];
}) : []);
const defaultDuration = args.duration ? positive(args.duration, "--duration") : null;
if (![args.width, args.height].every(Number.isInteger)) throw new Error("Viewport dimensions must be integers");

async function openScene(browser, scene, { restart = true } = {}) {
  const context = await browser.newContext(report.viewport);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await installPaintAudit(page);
  await page.goto(args.url, { waitUntil: "domcontentloaded" });
  await page.locator(".editorial-halftone").waitFor({ state: "attached" });
  const initial = await waitForScene(page, await currentScene(page));
  if (!restart && initial.scene !== scene) throw new Error(`Initial scene ${initial.scene} differs from requested ${scene}`);
  const start = restart ? await restartScene(page, scene) : initial;
  return { context, page, errors, start };
}

const percentile = (sorted, fraction) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))] : null;

async function measurePacing(browser, scene, duration) {
  const { context, page, errors, start } = await openScene(browser, scene, { restart: args.profile !== "agamemnon" });
  try {
    // This entire pass contains no screenshot or image-readback operation.
    const seconds = Math.max(args.pacingSeconds, duration + 0.5);
    await waitUntilPaintTime(page, start, seconds);
    const motion = await page.evaluate(({ instance, firstPaint }) => ({
      paints: window.sceneAudit.runs[instance].paints,
      callbacks: window.sceneAudit.callbacks.filter((item) => item.instance === instance),
      longTasks: window.sceneAudit.longTasks.filter((task) => task.startTime >= firstPaint),
      initializationTasks: window.sceneAudit.longTasks.filter((task) => task.startTime < firstPaint),
      longTaskSupported: window.sceneAudit.longTaskSupported,
      motion: document.querySelector(".editorial-halftone")?.dataset.motion,
      canvas: { ...document.querySelector(".editorial-halftone")?.dataset },
      measuredUntil: performance.now(),
    }), start);
    const gaps = motion.paints.slice(1).map((time, index) => time - motion.paints[index]);
    const sorted = [...gaps].sort((a, b) => a - b);
    const renderDurations = motion.callbacks.filter((item) => item.painted).map((item) => item.duration).sort((a, b) => a - b);
    const preparationDurations = motion.callbacks.filter((item) => item.painted).map((item) => item.preparationMs).sort((a, b) => a - b);
    const paintingDurations = motion.callbacks.filter((item) => item.painted).map((item) => item.paintingMs).sort((a, b) => a - b);
    const metrics = {
      pass: "pacing-without-screenshots",
      navigation: args.profile === "agamemnon" ? "First navigation in a fresh browser context; no warm-up or reload" : "Scene-cycle restart in a fresh browser context",
      seconds: (motion.measuredUntil - start.firstPaint) / 1000,
      start,
      frames: motion.paints.length,
      medianFrameGap: percentile(sorted, 0.5),
      p95FrameGap: percentile(sorted, 0.95),
      maxFrameGap: sorted.at(-1) ?? null,
      frameGaps: gaps,
      renderCallbacks: motion.callbacks,
      renderingWork: { samples: renderDurations.length, medianMs: percentile(renderDurations, 0.5), p95Ms: percentile(renderDurations, 0.95), maxMs: renderDurations.at(-1) ?? null, preparationMedianMs: percentile(preparationDurations, 0.5), preparationP95Ms: percentile(preparationDurations, 0.95), paintingMedianMs: percentile(paintingDurations, 0.5), paintingP95Ms: percentile(paintingDurations, 0.95), method: "Real painted RAF callback wall duration; preparation precedes background fillRect and painting follows it; screenshot passes excluded" },
      gapsOver50ms: gaps.filter((gap) => gap > 50).length,
      gapsOverBudget: gaps.filter((gap) => gap > args.maxFrameGapMs).length,
      longTasks: motion.longTasks,
      initializationTasks: motion.initializationTasks,
      longTaskSupported: motion.longTaskSupported,
      finalMotionState: motion.motion,
      canvas: motion.canvas,
      errors,
      failures: [],
    };
    if (metrics.frames < 2) metrics.failures.push("Fewer than two painted frames");
    if (metrics.medianFrameGap < args.minMedianGapMs || metrics.medianFrameGap > args.maxMedianGapMs) {
      metrics.failures.push(`Median frame gap ${metrics.medianFrameGap}ms is outside ${args.minMedianGapMs}–${args.maxMedianGapMs}ms`);
    }
    if (metrics.gapsOverBudget) metrics.failures.push(`${metrics.gapsOverBudget} frame gaps exceed ${args.maxFrameGapMs}ms`);
    if (metrics.longTasks.length) metrics.failures.push(`${metrics.longTasks.length} long tasks during pacing`);
    if (!metrics.longTaskSupported) metrics.failures.push("Long-task observation unavailable");
    const slowInitialization = metrics.initializationTasks.filter((task) => task.duration >= args.maxInitializationTaskMs);
    if (slowInitialization.length) metrics.failures.push(`${slowInitialization.length} initialization tasks reach ${args.maxInitializationTaskMs}ms`);
    if (motion.motion !== "running") metrics.failures.push(`Final motion state is ${motion.motion}`);
    metrics.failures.push(...errors.map((error) => `Browser error: ${error}`));
    return metrics;
  } finally {
    await context.close();
  }
}

async function captureMotion(browser, scene, duration) {
  const { context, page, errors, start } = await openScene(browser, scene);
  try {
    const seamOffset = args.seamOffsetMs / 1000;
    if (seamOffset >= duration / 4) throw new Error("--seamOffsetMs must be less than a quarter of the loop");
    const checkpoints = [
      ["start", 0],
      ["quarter", duration / 4],
      ["midpoint", duration / 2],
      ["three-quarter", duration * 3 / 4],
      ["reset-before", duration - seamOffset],
      ["reset-after", duration + seamOffset],
    ];
    const captures = [];
    const failures = [];
    async function capture(label, seconds) {
      const file = `${scene}-${label}.png`;
      const timing = await capturePanel(page, start, seconds, path.join(args.out, file), args.captureMode);
      delete timing.buffer;
      const capture = { label, file, ...timing };
      captures.push(capture);
      if (capture.latenessMs > args.maxLatenessMs) failures.push(`${label} was ${capture.latenessMs.toFixed(1)}ms late`);
      process.stdout.write(`${scene} ${label}: target=${seconds.toFixed(2)}s actual=${capture.secondsSinceFirstPaint.toFixed(2)}s\n`);
      return capture;
    }
    for (const [label, seconds] of checkpoints) await capture(label, seconds);
    const before = captures.find((capture) => capture.label === "reset-before");
    const after = captures.find((capture) => capture.label === "reset-after");
    if ((args.captureMode === "canvas" ? before.sceneElapsedSeconds ?? before.latestPaintSeconds : before.captureCompletedSeconds) >= duration) failures.push("Reset-before screenshot crossed the loop seam; reduce capture overhead or increase --seamOffsetMs");
    if ((after.sceneElapsedSeconds ?? after.latestPaintSeconds) < duration) failures.push("Reset-after screenshot began before a post-seam paint");
    await waitUntilPaintTime(page, start, duration + 0.75);
    const panel = await page.locator(".editorial-home__visual").boundingBox();
    await page.mouse.move(panel.x + panel.width / 2, panel.y + panel.height / 2);
    const pointerEntry = await elapsedSincePaint(page, start);
    await capture("pointer-entry", pointerEntry + 0.35);
    await page.mouse.move(0, 0);
    const pointerDeparture = await elapsedSincePaint(page, start);
    await capture("pointer-departure", pointerDeparture + 0.6);
    failures.push(...errors.map((error) => `Browser error: ${error}`));
    return {
      pass: "timed-screenshots-not-used-for-pacing", start, duration,
      seamOffsetMs: args.seamOffsetMs,
      pointer: {
        entrySeconds: pointerEntry,
        departureSeconds: pointerDeparture,
        finePointer: await page.evaluate(() => window.matchMedia("(hover: hover) and (pointer: fine)").matches),
        expectation: report.viewport.isMobile ? "Touch emulation suppresses pointer focus" : "Pointer focus enters and settles after departure",
      },
      captures, errors, failures,
    };
  } finally {
    await context.close();
  }
}

/** Hold a real painted frame with the public pause control during slow screenshots. */
async function waitForCheckpoint(page, field, target, freeze) {
  const handle = await page.waitForFunction(({ field, target, freeze }) => {
    const canvas = document.querySelector(".editorial-halftone");
    if (canvas?.dataset.ready !== "true" || Number(canvas.dataset[field]) < target) return false;
    const observed = { elapsed: Number(canvas.dataset.elapsed), transition: Number(canvas.dataset.transition),
      opacity: getComputedStyle(canvas).opacity };
    // The discrete click commits before the next RAF, retaining this exact
    // frame. Read opacity first because manual pause completes the initial fade.
    if (freeze) document.querySelector(".editorial-pause").click();
    return observed;
  }, { field, target, freeze }, { polling: "raf" });
  const observed = await handle.jsonValue();
  await handle.dispose();
  if (freeze) await lifecycleState(page, "paused");
  return observed;
}

async function capturePerception(browser, scene) {
  const { context, page, errors, start } = await openScene(browser, scene);
  const captures = [];
  const failures = [];
  try {
    const checkpoints = [["scan", 0.6], ["detect", 1.6], ["pose", 2.8],
      ["label", 3.9], ["track", 6], ["release", 11],
      ["reset-before", 11.95], ["reset-after", 12.05]];
    for (const [label, seconds] of checkpoints) {
      const freeze = args.captureMode === "screenshot" && ["track", "reset-before", "reset-after"].includes(label);
      const observed = await waitForCheckpoint(page, "elapsed", seconds, freeze);
      const file = `${scene}-${label}.png`;
      // Raw pixels and observables are read in one browser task, so the report
      // describes the actual frame even if PNG encoding is slow.
      const capture = await capturePanel(page, start, 0, path.join(args.out, file), "canvas");
      delete capture.buffer;
      capture.targetSeconds = seconds;
      capture.latenessMs = (capture.sceneElapsedSeconds - seconds) * 1000;
      captures.push({ label, file, ...capture });
      if (capture.latenessMs > args.maxLatenessMs) failures.push(`${label} was ${capture.latenessMs.toFixed(1)}ms late`);
      const expectedBeat = label.startsWith("reset") ? (label === "reset-before" ? "release" : "scan") : label;
      if (capture.beat !== expectedBeat) failures.push(`${label}: expected ${expectedBeat}, received ${capture.beat}`);
      if (freeze) {
        const renderedFile = file.replace(".png", "-composed.png");
        await page.locator(".editorial-home__visual").screenshot({ path: path.join(args.out, renderedFile) });
        captures.at(-1).renderedFile = renderedFile;
        captures.at(-1).renderedAfter = await page.locator(".editorial-halftone").evaluate((canvas) => ({
          elapsed: Number(canvas.dataset.elapsed), opacity: getComputedStyle(canvas).opacity,
        }));
        captures.at(-1).heldWithPauseControl = observed;
        if (captures.at(-1).renderedAfter.elapsed !== capture.sceneElapsedSeconds) failures.push(`${label}: composed frame moved during capture`);
        await lifecycleClick(page, ".editorial-pause");
        await lifecycleState(page, "running");
      }
    }
    failures.push(...errors);
    return { pass: "perception-checkpoints", start, captures, failures, errors };
  } finally {
    await context.close();
  }
}

async function captureTransition(browser, scene) {
  const { context, page, errors, start } = await openScene(browser, scene);
  const captures = [];
  const failures = [];
  try {
    for (const progress of [0, 0.5, 1]) {
      const freeze = args.captureMode === "screenshot";
      const observed = await waitForCheckpoint(page, "transition", progress, freeze);
      const file = `${scene}-transition-${(progress * 0.6).toFixed(1)}s.png`;
      const capture = await capturePanel(page, start, 0, path.join(args.out, file), "canvas");
      delete capture.buffer;
      captures.push({ file, targetProgress: progress, ...capture });
      if (capture.transition === null || Math.abs(capture.transition - progress) > 0.18) failures.push(`Missed transition ${progress}: observed ${capture.transition}`);
      if (Number(observed.opacity) !== 1) failures.push(`Transition ${progress} is obscured by CSS opacity ${observed.opacity}`);
      if (freeze) {
        const renderedFile = file.replace(".png", "-composed.png");
        await page.locator(".editorial-home__visual").screenshot({ path: path.join(args.out, renderedFile) });
        captures.at(-1).renderedFile = renderedFile;
        captures.at(-1).renderedAfter = await page.locator(".editorial-halftone").evaluate((canvas) => ({
          elapsed: Number(canvas.dataset.elapsed), transition: Number(canvas.dataset.transition),
          opacity: getComputedStyle(canvas).opacity,
        }));
        captures.at(-1).heldWithPauseControl = observed;
        if (captures.at(-1).renderedAfter.elapsed !== capture.sceneElapsedSeconds) failures.push(`Transition ${progress}: composed frame moved during capture`);
        await lifecycleClick(page, ".editorial-pause");
        await lifecycleState(page, "running");
      }
    }
    return { pass: "transition-checkpoints", captures, failures: [...failures, ...errors] };
  } finally {
    await context.close();
  }
}

/**
 * Ink coverage of the bare dot field, comparable across scenes and with the
 * portrait-era panel audit (red channel below 205 over the whole canvas).
 *
 * The overlay adds its own ink and the scan dims the dots, so neither the
 * panel audit's fixed delay nor an arbitrary frame measures the drawing. At
 * the end of the overlay fade (`OVERLAY_FADE_END` in perception-timeline.ts)
 * the overlay's alpha is zero while every dot still prints at full ink; the
 * pixels are read inside the animation frame that first reaches it.
 */
const INK_WINDOW = { start: 11.2, end: 11.26, loop: 12 };
async function captureInk(browser, scene) {
  const { context, page, errors } = await openScene(browser, scene);
  try {
    const handle = await page.waitForFunction((window_) => {
      const canvas = document.querySelector(".editorial-halftone");
      if (canvas?.dataset.ready !== "true") return false;
      const elapsed = Number(canvas.dataset.elapsed);
      const loopTime = elapsed % window_.loop;
      if (loopTime < window_.start || loopTime >= window_.end) return false;
      const probe = document.createElement("canvas");
      probe.width = canvas.width; probe.height = canvas.height;
      const ctx = probe.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(canvas, 0, 0);
      const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
      let inked = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] < 205) inked += 1;
      return {
        elapsed, loopTime, beat: canvas.dataset.beat, pitch: Number(canvas.dataset.pitch) || null,
        width: probe.width, height: probe.height,
        inkFraction: inked / (probe.width * probe.height),
        png: probe.toDataURL("image/png"),
      };
    }, INK_WINDOW, { polling: "raf", timeout: 40_000 });
    const measured = await handle.jsonValue();
    const file = `${scene}-ink.png`;
    await writeFile(path.join(args.out, file), Buffer.from(measured.png.split(",")[1], "base64"));
    delete measured.png;
    const failures = [...errors];
    if (measured.beat !== "release") failures.push(`Measured during ${measured.beat}, not the end of release`);
    return { pass: "bare-field-ink", metric: "fraction of canvas pixels with red < 205", window: INK_WINDOW, captures: [{ file, ...measured }], failures };
  } finally {
    await context.close();
  }
}

async function captureAnnotation(browser, scene) {
  const { context, page } = await openScene(browser, scene);
  try {
    const captured = await page.evaluate(({ groundLuminance, closeRadius }) => {
      const source = document.querySelector(".editorial-halftone__image");
      const annotation = JSON.parse(document.querySelector(".editorial-halftone").dataset.annotation);
      const canvas = document.createElement("canvas");
      const W = 640, H = 960;
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
      ctx.drawImage(source, 0, 0, W, H);
      // A keypoint lands when it sits on the figure. The ground is the
      // near-white region reachable from the frame edge once the stippled
      // outline is closed by a small dilation, so a point in a highlight inside
      // the figure still counts while a point beside a limb does not.
      const pixels = ctx.getImageData(0, 0, W, H).data;
      const wall = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        if (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2] >= groundLuminance) continue;
        for (let dy = -closeRadius; dy <= closeRadius; dy++) for (let dx = -closeRadius; dx <= closeRadius; dx++) {
          const X = x + dx, Y = y + dy;
          if (X >= 0 && Y >= 0 && X < W && Y < H) wall[Y * W + X] = 1;
        }
      }
      const ground = new Uint8Array(W * H);
      const stack = [];
      const reach = (index) => { if (!wall[index] && !ground[index]) { ground[index] = 1; stack.push(index); } };
      for (let x = 0; x < W; x++) { reach(x); reach((H - 1) * W + x); }
      for (let y = 0; y < H; y++) { reach(y * W); reach(y * W + W - 1); }
      while (stack.length) {
        const index = stack.pop(), x = index % W;
        if (x > 0) reach(index - 1);
        if (x < W - 1) reach(index + 1);
        if (index >= W) reach(index - W);
        if (index < W * (H - 1)) reach(index + W);
      }
      const offFigure = Object.entries(annotation.keypoints)
        .filter(([, point]) => ground[Math.min(H - 1, Math.round(point.y * H)) * W + Math.min(W - 1, Math.round(point.x * W))])
        .map(([name]) => name);
      let groundPixels = 0;
      for (let index = 0; index < W * H; index++) groundPixels += ground[index];
      const figureShare = 1 - groundPixels / (W * H);
      ctx.strokeStyle = "#ea008f"; ctx.fillStyle = "#ea008f";
      ctx.lineWidth = 1;
      ctx.strokeRect(annotation.box.x * 640, annotation.box.y * 960, annotation.box.width * 640, annotation.box.height * 960);
      for (const [from, to] of annotation.bones) {
        const a = annotation.keypoints[from], b = annotation.keypoints[to];
        ctx.beginPath(); ctx.moveTo(a.x * 640, a.y * 960); ctx.lineTo(b.x * 640, b.y * 960); ctx.stroke();
      }
      ctx.font = "12px monospace";
      for (const [name, point] of Object.entries(annotation.keypoints)) {
        const x = point.x * 640, y = point.y * 960;
        ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
        const labelX = Math.min(640 - ctx.measureText(name).width - 4, x + 6);
        ctx.save(); ctx.strokeStyle = "white"; ctx.lineWidth = 3;
        ctx.strokeText(name, labelX, y - 6); ctx.restore();
        ctx.fillText(name, labelX, y - 6);
      }
      return { png: canvas.toDataURL(), annotation, source: source.currentSrc, offFigure, figureShare };
    }, { groundLuminance: 235, closeRadius: 2 });
    const file = `${scene}-annotation.png`;
    await writeFile(path.join(args.out, file), Buffer.from(captured.png.split(",")[1], "base64"));
    const failures = captured.offFigure.map((name) => `${name} lands on the ground beside the figure`);
    // Guards the check itself: no ground found, or no figure, would pass or fail every point vacuously.
    if (captured.figureShare < 0.05 || captured.figureShare > 0.9) failures.push(`Figure covers ${(captured.figureShare * 100).toFixed(1)}% of the frame; the landing check cannot separate figure from ground`);
    return {
      pass: "raw-asset-annotation",
      landingCheck: "each keypoint inside the figure silhouette (ground: luminance ≥ 235 reachable from the edge after a 2px dilation)",
      captures: [{ file, source: captured.source, annotation: captured.annotation, offFigure: captured.offFigure, figureShare: captured.figureShare }],
      failures,
    };
  } finally {
    await context.close();
  }
}

async function installLifecycleAudit(page, fault = null) {
  await installPaintAudit(page);
  await page.addInitScript((faultMode) => {
    const audit = window.lifecycleAudit = {
      origin: performance.timeOrigin, stages: [], listeners: [], observers: [],
      pendingFrames: new Map(), readbacks: 0,
      faultEnabled: true,
      heldPreparations: new Map(), pendingPreparationTimers: new Map(), preparationHeld: false,
      preparationRegistrations: 0, preparationExecutions: 0, disposedCallbackExecutions: 0,
    };
    function stageId(element = document.querySelector(".editorial-halftone__stage")) {
      const stage = element?.closest?.(".editorial-halftone__stage");
      if (!stage) return null;
      let id = audit.stages.findIndex((item) => item.element === stage);
      if (id < 0) {
        id = audit.stages.length;
        audit.stages.push({ element: stage, canvas: stage.querySelector("canvas"), image: stage.querySelector("img"), effectStarted: false });
      }
      return id;
    }
    const add = window.EventTarget.prototype.addEventListener;
    const remove = window.EventTarget.prototype.removeEventListener;
    function category(target, type) {
      if (target === document && type === "visibilitychange") return "visibility";
      if (target instanceof window.MediaQueryList && type === "change" &&
        /prefers-reduced-motion|pointer: fine/.test(target.media)) return "media";
      if (typeof target.matches !== "function") return null;
      if (target.matches(".editorial-halftone__stage") && /pointermove|pointerleave/.test(type)) return "pointer";
      if (target.matches?.(".editorial-halftone") && type === "contextlost") return "context";
      if (target.matches?.(".editorial-halftone__image") && /^(load|error)$/.test(type)) return "image";
      return null;
    }
    window.EventTarget.prototype.addEventListener = function (type, callback, options) {
      let kind = category(this, type);
      const capture = typeof options === "boolean" ? options : !!options?.capture;
      if (kind && !audit.listeners.some((item) => item.active && item.target === this && item.type === type && item.callback === callback && item.capture === capture)) {
        const stage = stageId(this) ?? stageId();
        // React installs native SSR image event forwarding before the canvas
        // effect starts. Those handlers belong to the detached DOM node, not to
        // the renderer; keep them visible separately from effect cleanup.
        if (kind === "image" && !audit.stages[stage]?.effectStarted) kind = "framework-image";
        audit.listeners.push({ target: this, type, callback, capture, category: kind, stage, active: true });
      }
      return add.call(this, type, callback, options);
    };
    window.EventTarget.prototype.removeEventListener = function (type, callback, options) {
      const capture = typeof options === "boolean" ? options : !!options?.capture;
      for (const item of audit.listeners) {
        if (item.target === this && item.type === type && item.callback === callback && item.capture === capture) item.active = false;
      }
      return remove.call(this, type, callback, options);
    };
    for (const name of ["ResizeObserver", "IntersectionObserver"]) {
      const Original = window[name];
      window[name] = class extends Original {
        observe(element, ...rest) {
          const stage = stageId(element);
          if (stage !== null) audit.observers.push({ observer: this, category: name, stage, active: true });
          return super.observe(element, ...rest);
        }
        unobserve(element) {
          for (const item of audit.observers) if (item.observer === this && item.stage === stageId(element)) item.active = false;
          return super.unobserve(element);
        }
        disconnect() {
          for (const item of audit.observers) if (item.observer === this) item.active = false;
          return super.disconnect();
        }
      };
    }
    const raf = window.requestAnimationFrame;
    const cancel = window.cancelAnimationFrame;
    window.requestAnimationFrame = (callback) => {
      const stage = stageId();
      const invoke = (timestamp) => {
        audit.pendingFrames.delete(id);
        if (stage !== null && !audit.stages[stage].element.isConnected) audit.disposedCallbackExecutions += 1;
        callback(timestamp);
      };
      const id = raf.call(window, invoke);
      audit.pendingFrames.set(id, stage);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      audit.pendingFrames.delete(id);
      return cancel.call(window, id);
    };
    const scheduleTimer = window.setTimeout;
    const clearTimer = window.clearTimeout;
    window.setTimeout = (callback, delay, ...params) => {
      const stage = stageId();
      const canvas = document.querySelector(".agamemnon-canvas");
      if (canvas?.dataset.preparing !== "true" || stage === null || typeof callback !== "function") return scheduleTimer.call(window, callback, delay, ...params);
      audit.preparationRegistrations += 1;
      const holdAt = faultMode === "hold-preparation" ? 1 : faultMode === "hold-later-preparation" ? 3 : Infinity;
      const hold = audit.preparationRegistrations === holdAt && !audit.preparationHeld;
      if (hold) audit.preparationHeld = true;
      const invoke = () => {
        audit.pendingPreparationTimers.delete(id);
        audit.preparationExecutions += 1;
        if (!audit.stages[stage].element.isConnected) audit.disposedCallbackExecutions += 1;
        callback(...params);
      };
      const id = scheduleTimer.call(window, () => {
        if (hold) audit.heldPreparations.set(id, { invoke, stage });
        else invoke();
      }, delay);
      audit.pendingPreparationTimers.set(id, stage);
      return id;
    };
    window.clearTimeout = (id) => {
      audit.pendingPreparationTimers.delete(id);
      audit.heldPreparations.delete(id);
      return clearTimer.call(window, id);
    };
    audit.releaseHeldPreparations = () => {
      let executed = 0;
      for (const [id, held] of audit.heldPreparations) {
        audit.heldPreparations.delete(id);
        if (audit.pendingPreparationTimers.has(id)) { held.invoke(); executed += 1; }
      }
      return executed;
    };
    let faultScene;
    const getContext = window.HTMLCanvasElement.prototype.getContext;
    window.HTMLCanvasElement.prototype.getContext = function (...params) {
      if (this.matches(".editorial-halftone")) {
        const stage = stageId(this);
        if (stage !== null) audit.stages[stage].effectStarted = true;
      }
      if (audit.faultEnabled && faultMode === "context-null" && this.matches(".editorial-halftone")) {
        faultScene ??= this.dataset.scene;
        if (this.dataset.scene === faultScene) return null;
      }
      return getContext.apply(this, params);
    };
    const readback = window.CanvasRenderingContext2D.prototype.getImageData;
    window.CanvasRenderingContext2D.prototype.getImageData = function (...params) {
      audit.readbacks += 1;
      const scene = document.querySelector(".editorial-halftone")?.dataset.scene;
      if (audit.faultEnabled && faultMode === "readback") {
        faultScene ??= scene;
        if (scene === faultScene) throw new Error("Audit: injected image readback failure");
      }
      return readback.apply(this, params);
    };
    audit.snapshot = (pixels = false) => {
      const canvas = document.querySelector(".editorial-halftone");
      const image = document.querySelector(".editorial-halftone__image");
      const run = window.sceneAudit.current();
      return {
        origin: audit.origin, scene: canvas?.dataset.scene, state: canvas?.dataset.motion,
        elapsed: canvas?.dataset.elapsed === undefined ? null : Number(canvas.dataset.elapsed),
        beat: canvas?.dataset.beat,
        transition: canvas?.dataset.transition === undefined ? null : Number(canvas.dataset.transition),
        focus: canvas?.dataset.focus === undefined ? null : Number(canvas.dataset.focus),
        samples: canvas?.dataset.samples === undefined ? null : Number(canvas.dataset.samples),
        duration: canvas?.dataset.duration === undefined ? null : Number(canvas.dataset.duration),
        paints: run?.paints.length ?? 0, readbacks: audit.readbacks,
        heldPreparations: audit.heldPreparations.size, disposedCallbackExecutions: audit.disposedCallbackExecutions,
        preparationRegistrations: audit.preparationRegistrations, preparationExecutions: audit.preparationExecutions,
        visibility: document.visibilityState, finePointer: window.matchMedia("(hover: hover) and (pointer: fine)").matches,
        canvasVisibility: canvas ? getComputedStyle(canvas).visibility : null,
        canvasOpacity: canvas ? getComputedStyle(canvas).opacity : null,
        preparing: canvas?.dataset.preparing,
        imageCount: document.querySelectorAll(".editorial-halftone__image").length,
        imageLoaded: !!image?.complete && image.naturalWidth > 0,
        imageSource: image?.currentSrc,
        pixels: pixels && canvas ? canvas.toDataURL() : undefined,
        stages: audit.stages.map((stage, id) => ({
          id, connected: stage.element.isConnected,
          listeners: audit.listeners.filter((item) => item.stage === id && item.active && item.category !== "framework-image").map((item) => item.category),
          frameworkImageListeners: audit.listeners.filter((item) => item.stage === id && item.active && item.category === "framework-image").length,
          observers: audit.observers.filter((item) => item.stage === id && item.active).map((item) => item.category),
          pendingFrames: [...audit.pendingFrames.values()].filter((stageId) => stageId === id).length,
          pendingPreparationTimers: [...audit.pendingPreparationTimers.values()].filter((stageId) => stageId === id).length,
          removedListeners: audit.listeners.filter((item) => item.stage === id && !item.active).length,
          disconnectedObservers: audit.observers.filter((item) => item.stage === id && !item.active).length,
          imagePropertyHandlers: !!(stage.image?.onload || stage.image?.onerror),
        })),
      };
    };
  }, fault);
}

async function lifecycleSnapshot(page, pixels = false) {
  const value = await page.evaluate((withPixels) => window.lifecycleAudit.snapshot(withPixels), pixels);
  if (value.pixels) {
    value.pixelHash = createHash("sha256").update(value.pixels).digest("hex");
    delete value.pixels;
  }
  return value;
}

async function lifecycleState(page, state) {
  await page.waitForFunction((expected) => document.querySelector(".editorial-halftone")?.dataset.motion === expected, state, { polling: 50 });
}

async function lifecycleClick(page, selector) {
  await page.locator(selector).evaluate((button) => button.click());
}

async function capturePortraitPosters(browser) {
  if (!portraitProfile) throw new Error("--pass posters requires --profile agamemnon");
  const context = await browser.newContext({ ...contextOptions(1440, 900), deviceScaleFactor: 2, reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    await page.goto(args.url, { waitUntil: "networkidle" });
    await page.locator(".editorial-home__visual").evaluate((panel) => panel.scrollIntoView({ block: "center", behavior: "instant" }));
    await lifecycleState(page, "reduced");
    await page.waitForFunction(() => document.querySelector(".agamemnon-canvas")?.dataset.ready === "true");
    const capture = await page.locator(".agamemnon-canvas").evaluate((canvas) => ({
      data: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height,
      scene: canvas.dataset.scene, motion: canvas.dataset.motion, elapsed: canvas.dataset.elapsed,
      fit: canvas.dataset.fit ? JSON.parse(canvas.dataset.fit) : null,
      cssWidth: canvas.getBoundingClientRect().width,
    }));
    if (!capture.fit) throw new Error("Poster capture needs the live painter's data-fit rest rectangle");
    const source = Buffer.from(capture.data.split(",")[1], "base64");
    const ratio = capture.width / capture.cssWidth;
    const crop = { left: Math.floor(capture.fit.x * ratio), top: Math.floor(capture.fit.y * ratio),
      width: Math.round(capture.fit.width * ratio), height: Math.round(capture.fit.height * ratio) };
    const portrait = await sharp(source).extract(crop).toBuffer();
    await writeFile(path.join(args.out, "poster-rest-source.png"), portrait);
    const posters = [];
    const delivery = [];
    await mkdir("public/images/odyssey", { recursive: true });
    for (const [width, budget] of [[640, 100 * 1024], [960, 180 * 1024]]) {
      const output = `public/images/odyssey/agamemnon-bronze-poster-${width}.webp`;
      // Deliver the native 2:3 portrait crop, not the desktop stage. The same
      // contain-fit gutters can then preserve its scale on a tall mobile stage.
      const quantized = await sharp(portrait).resize({ width, height: width * 1.5, fit: "fill" }).png({ palette: true, colors: 32, dither: 0, quality: 100, effort: 10 }).toBuffer();
      let rendered;
      let encodedQuality;
      for (const quality of [100, 96, 94, 92, 90, 85, 80, 75, 70, 65, 60, 55, 50]) {
        rendered = await sharp(quantized).webp({ lossless: quality === 100, quality, effort: 6, smartSubsample: quality < 100 }).toBuffer();
        encodedQuality = quality;
        if (rendered.length <= budget) break;
      }
      if (rendered.length > budget) throw new Error(`${output} exceeds ${budget}-byte delivery budget (${rendered.length})`);
      const metadata = await sharp(rendered).metadata();
      delivery.push({ output, rendered });
      posters.push({ output, width: metadata.width, height: metadata.height, bytes: rendered.length, budget, hasAlpha: metadata.hasAlpha, sourceWidth: capture.width, sourceHeight: capture.height, fit: capture.fit, crop, scene: capture.scene, motion: capture.motion, elapsed: capture.elapsed, encoding: `Native 2:3 rest crop; 32-color nondithered quantization; ${encodedQuality === 100 ? "lossless" : "lossy with smart subsampling"} WebP quality ${encodedQuality}` });
    }
    // Validate both editions before replacing either delivery file.
    for (const edition of delivery) await writeFile(edition.output, edition.rendered);
    return posters;
  } finally { await context.close(); }
}

async function profileStartup(browser) {
  const context = await browser.newContext(report.viewport);
  try {
    const page = await context.newPage();
    await installPaintAudit(page);
    await page.addInitScript(() => {
      window.startupNativeOperations = {};
      for (const name of ["getImageData", "drawImage", "fill", "stroke"]) {
        const original = window.CanvasRenderingContext2D.prototype[name];
        window.CanvasRenderingContext2D.prototype[name] = function (...params) {
          if (window.sceneAudit.runs.length) return original.apply(this, params);
          const started = performance.now();
          try { return original.apply(this, params); } finally {
            const duration = performance.now() - started;
            const entry = window.startupNativeOperations[name] ??= { calls: 0, totalMs: 0, maxMs: 0 };
            entry.calls += 1;
            entry.totalMs += duration;
            entry.maxMs = Math.max(entry.maxMs, duration);
          }
        };
      }
    });
    const session = await context.newCDPSession(page);
    const scripts = new Map();
    session.on("Debugger.scriptParsed", ({ scriptId, url }) => { if (url) scripts.set(scriptId, url); });
    await session.send("Debugger.enable");
    await session.send("Performance.enable");
    await session.send("Profiler.enable");
    await session.send("Profiler.setSamplingInterval", { interval: 500 });
    await session.send("Profiler.start");
    await page.goto(args.url, { waitUntil: "domcontentloaded" });
    await page.locator(".editorial-halftone").waitFor({ state: "attached" });
    const start = await waitForScene(page, await currentScene(page));
    const { profile } = await session.send("Profiler.stop");
    const { metrics } = await session.send("Performance.getMetrics");
    const navigationStart = metrics.find((metric) => metric.name === "NavigationStart")?.value;
    const observation = await page.evaluate(() => ({
      tasks: window.sceneAudit.longTasks,
      nativeOperations: window.startupNativeOperations,
      canvas: { ...document.querySelector(".editorial-halftone").dataset },
    }));
    await writeFile(path.join(args.out, "startup.cpuprofile"), JSON.stringify(profile));
    const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
    const parents = new Map();
    for (const node of profile.nodes) for (const child of node.children ?? []) parents.set(child, node.id);
    const self = new Map();
    const total = new Map();
    let clock = profile.startTime;
    let samplesInLongTasks = 0;
    for (let index = 0; index < profile.samples.length; index += 1) {
      const delta = profile.timeDeltas[index];
      clock += delta;
      const localMs = navigationStart === undefined ? null : clock / 1000 - navigationStart * 1000;
      // Limit attribution to the observed pre-first-paint long task(s), rather
      // than reporting network idle and post-startup wait time as application work.
      const insideTask = localMs !== null && observation.tasks.some((task) => task.startTime < start.firstPaint && localMs >= task.startTime && localMs <= task.startTime + task.duration);
      if (!insideTask) continue;
      samplesInLongTasks += 1;
      let id = profile.samples[index];
      self.set(id, (self.get(id) ?? 0) + delta / 1000);
      while (id !== undefined) { total.set(id, (total.get(id) ?? 0) + delta / 1000); id = parents.get(id); }
    }
    const describe = (id) => {
      const node = nodes.get(id);
      return { id, ...node.callFrame, lineOneBased: node.callFrame.lineNumber + 1, columnOneBased: node.callFrame.columnNumber + 1,
        selfMs: self.get(id) ?? 0, inclusiveMs: total.get(id) ?? 0, hitCount: node.hitCount ?? 0 };
    };
    const topSelf = [...self.keys()].map(describe).sort((a, b) => b.selfMs - a.selfMs).slice(0, 20);
    const topInclusive = [...total.keys()].map(describe).sort((a, b) => b.inclusiveMs - a.inclusiveMs).slice(0, 20);
    const sourceExcerpts = [];
    for (const item of topSelf.filter((entry) => entry.url && entry.scriptId).slice(0, 8)) {
      const { scriptSource } = await session.send("Debugger.getScriptSource", { scriptId: item.scriptId });
      const lines = scriptSource.split("\n");
      const line = lines[item.lineNumber] ?? "";
      const excerpt = line.slice(Math.max(0, item.columnNumber - 120), item.columnNumber + 680);
      sourceExcerpts.push({ id: item.id, functionName: item.functionName, url: item.url, lineOneBased: item.lineOneBased, columnOneBased: item.columnOneBased, excerpt });
      const file = `script-${item.scriptId}-${path.basename(new URL(item.url).pathname)}.txt`;
      await writeFile(path.join(args.out, file), scriptSource);
    }
    return { method: "Diagnostic CDP CPU profile at 500 µs sampling; attribution restricted to observed initialization long tasks. Canvas native call wrappers add diagnostic overhead; this pass is not pacing acceptance.",
      source: "startup.cpuprofile", start, navigationStart, samplesInLongTasks, ...observation, topSelf, topInclusive, sourceExcerpts };
  } finally { await context.close(); }
}

async function auditHeadedVisibility() {
  const result = { checks: [], failures: [], unverified: [], method: "Isolated headed Chrome with two real tabs; attached with Playwright noDefaults:true so native focus/visibility remain active; no document.hidden override" };
  function check(name, passed, observed) {
    result.checks.push({ name, passed, method: result.method, observed });
    if (!passed) result.failures.push(name);
    process.stdout.write(`Visibility ${passed ? "PASS" : "FAIL"}: ${name}\n`);
  }
  let browser;
  let chrome;
  let profile;
  try {
    // A normal Playwright launch enables forced focus on its own CDP session.
    // Disabling it on a second session does not release the first override.
    // Connect to our own temporary-profile Chrome with the documented public
    // noDefaults option so that override is never installed in this context.
    let executable = process.env.CHROME_PATH ?? (process.platform === "darwin"
      ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "/usr/bin/google-chrome");
    try { await access(executable); } catch { executable = chromium.executablePath(); }
    profile = await mkdtemp(path.join(tmpdir(), "mythic-native-visibility-"));
    chrome = spawn(executable, [
      `--user-data-dir=${profile}`, "--remote-debugging-port=0", "--no-first-run",
      "--no-default-browser-check", "--window-size=1440,900", "about:blank",
    ], { stdio: "ignore" });
    let port;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      try {
        port = (await readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0];
        break;
      } catch {
        if (chrome.exitCode !== null) throw new Error(`Chrome exited with ${chrome.exitCode}`);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    if (!port) throw new Error("Temporary Chrome did not expose its local debugging port");
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { noDefaults: true });
    result.executable = executable;
    const context = browser.contexts()[0];
    const page = await context.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.bringToFront();
    await installLifecycleAudit(page);
    await page.goto(args.url, { waitUntil: "domcontentloaded" });
    await page.locator(".editorial-home__visual").evaluate((panel) => panel.scrollIntoView({ block: "center", behavior: "instant" }));
    await lifecycleState(page, "running");
    await page.waitForFunction(() => Number(document.querySelector(".editorial-halftone")?.dataset.elapsed) > 0.5);
    const other = await context.newPage();
    await other.goto("about:blank");
    await other.bringToFront();
    const pageSession = await context.newCDPSession(page);
    const pageWindow = await pageSession.send("Browser.getWindowForTarget");
    const otherWindow = await (await context.newCDPSession(other)).send("Browser.getWindowForTarget");
    result.windows = { page: pageWindow.windowId, other: otherWindow.windowId };
    // Native minimization keeps the hidden interval stable even if desktop
    // window activation changes during the audit. This is a real browser window
    // state and leaves the application's visibility event handling untouched.
    await pageSession.send("Browser.setWindowBounds", { windowId: pageWindow.windowId, bounds: { windowState: "minimized" } });
    result.hiddenApplication = "Bring second tab forward, then minimize the original native Chrome window for a stable 5-second interval";
    await page.waitForFunction(() => document.visibilityState === "hidden", null, { polling: 100, timeout: 5000 });
    await lifecycleState(page, "hidden");
    const hidden = await lifecycleSnapshot(page, true);
    await page.waitForTimeout(5000);
    const held = await lifecycleSnapshot(page, true);
    check("Native minimized window freezes pixels/time/paints/RAF", hidden.visibility === "hidden" && held.visibility === "hidden" &&
      hidden.pixelHash === held.pixelHash && hidden.elapsed === held.elapsed && hidden.paints === held.paints &&
      held.stages.filter((stage) => stage.connected).every((stage) => stage.pendingFrames === 0), { hidden, held, hiddenWallSeconds: 5 });
    await pageSession.send("Browser.setWindowBounds", { windowId: pageWindow.windowId, bounds: { windowState: "normal" } });
    await page.bringToFront();
    await lifecycleState(page, "running");
    const resumed = await lifecycleSnapshot(page);
    check("Real foreground resume excludes five hidden seconds", resumed.visibility === "visible" && resumed.elapsed >= held.elapsed && resumed.elapsed - held.elapsed < 0.25,
      { hiddenElapsed: held.elapsed, resumedElapsed: resumed.elapsed, delta: resumed.elapsed - held.elapsed });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await lifecycleState(page, "reduced");
    await lifecycleClick(page, ".editorial-pause");
    await page.locator(".editorial-home__visual").evaluate((element) => { element.style.transform = "translateY(200vh)"; });
    await lifecycleState(page, "offscreen");
    await other.bringToFront();
    await pageSession.send("Browser.setWindowBounds", { windowId: pageWindow.windowId, bounds: { windowState: "minimized" } });
    await page.waitForFunction(() => document.visibilityState === "hidden", null, { polling: 100, timeout: 5000 });
    await lifecycleState(page, "hidden");
    const combined = await lifecycleSnapshot(page);
    await page.waitForTimeout(1000);
    const combinedHeld = await lifecycleSnapshot(page);
    check("Hidden precedes independent offscreen/reduced/pause gates", combined.state === "hidden" && combinedHeld.state === "hidden" &&
      combined.elapsed === combinedHeld.elapsed && combined.paints === combinedHeld.paints, { combined, combinedHeld });
    await pageSession.send("Browser.setWindowBounds", { windowId: pageWindow.windowId, bounds: { windowState: "normal" } });
    await page.bringToFront();
    await lifecycleState(page, "offscreen");
    const foregroundOffscreen = await lifecycleSnapshot(page);
    check("Foregrounding keeps the offscreen gate closed", foregroundOffscreen.visibility === "visible" && foregroundOffscreen.state === "offscreen" &&
      foregroundOffscreen.paints === combinedHeld.paints && foregroundOffscreen.elapsed === combinedHeld.elapsed, foregroundOffscreen);
  } catch (error) {
    result.unverified.push({ name: "Real headed visibility acceptance", reason: error.message });
  } finally {
    if (browser) await browser.close();
    if (chrome && chrome.exitCode === null) {
      chrome.kill("SIGTERM");
      await new Promise((resolve) => {
        chrome.once("exit", resolve);
        setTimeout(resolve, 1500);
      });
      if (chrome.exitCode === null) chrome.kill("SIGKILL");
    }
    if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
  result.passed = result.failures.length === 0;
  result.complete = result.passed && result.unverified.length === 0;
  return result;
}

async function auditLifecycle(browser) {
  const result = report.lifecycle = { checks: [], failures: [], unverified: [], browserErrors: [] };
  function check(name, passed, method, observed) {
    result.checks.push({ name, passed, method, observed });
    process.stdout.write(`Lifecycle ${passed ? "PASS" : "FAIL"}: ${name}\n`);
    if (!passed) result.failures.push(name);
  }
  const detachedClean = (snapshot) => snapshot.stages.filter((stage) => !stage.connected).every((stage) =>
    stage.listeners.length === 0 && stage.observers.length === 0 && stage.pendingFrames === 0 && stage.pendingPreparationTimers === 0 && !stage.imagePropertyHandlers);
  async function open(options = report.viewport, fault = null, configure = null) {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    const requests = [];
    page.on("pageerror", (error) => result.browserErrors.push(error.message));
    page.on("request", (request) => {
      if (request.resourceType() === "image" && request.url().includes("/images/mythic/")) requests.push(request.url());
    });
    await installLifecycleAudit(page, fault);
    if (configure) await configure(page);
    await page.goto(args.url, { waitUntil: "domcontentloaded" });
    await page.locator(".editorial-halftone").waitFor({ state: "attached" });
    await page.locator(".editorial-home__visual").evaluate((panel) => panel.scrollIntoView({ block: "center", behavior: "instant" }));
    return { context, page, requests };
  }
  for (const [width, height] of [[1440, 900], [320, 568]]) {
    for (const mode of ["no-js", "loading"]) {
      const context = await browser.newContext({ ...contextOptions(width, height), javaScriptEnabled: mode !== "no-js" });
      const page = await context.newPage();
      const heldScripts = [];
      const scriptPattern = "**/_next/static/chunks/**";
      try {
        if (mode === "loading") await page.route(scriptPattern, (route) => { heldScripts.push(route); });
        await page.goto(args.url, { waitUntil: "domcontentloaded" });
        await page.locator(".editorial-halftone__image").waitFor({ state: "attached" });
        await page.waitForFunction(() => {
          const image = document.querySelector(".editorial-halftone__image");
          return image?.complete && image.naturalWidth > 0;
        });
        await page.locator(".editorial-home__visual").evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
        const measured = await page.evaluate(() => {
          const panel = document.querySelector(".editorial-home__visual");
          const fallback = document.querySelector(".editorial-halftone__fallback");
          const image = document.querySelector(".editorial-halftone__image");
          const canvas = document.querySelector(".editorial-halftone");
          const box = (element) => element.getBoundingClientRect().toJSON();
          const imageStyle = getComputedStyle(image);
          return {
            panel: box(panel), fallback: box(fallback), image: box(image),
            sourceWidth: image.naturalWidth, sourceHeight: image.naturalHeight,
            imageSource: image.currentSrc, imageVisibility: imageStyle.visibility,
            objectFit: imageStyle.objectFit,
            canvasVisibility: getComputedStyle(canvas).visibility,
            canvasOpacity: getComputedStyle(canvas).opacity,
            proseCharacters: document.querySelector(".editorial-prose").innerText.length,
          };
        });
        const geometryMatches = Math.abs(measured.fallback.height - (measured.panel.height - 72)) < 1 &&
          Math.abs(measured.image.x - measured.fallback.x - measured.fallback.width * 0.06) < 1 &&
          Math.abs(measured.image.y - measured.fallback.y - measured.fallback.height * 0.06) < 1 &&
          Math.abs(measured.image.width - measured.fallback.width * 0.88) < 1 &&
          Math.abs(measured.image.height - measured.fallback.height * 0.88) < 1 &&
          Math.abs(measured.sourceWidth / measured.sourceHeight - 2 / 3) < 0.001;
        check(`${mode} fallback ${width}px`, measured.imageVisibility === "visible" && measured.canvasVisibility === "hidden" &&
          measured.objectFit === "contain" && measured.proseCharacters > 100 && geometryMatches && (mode !== "loading" || heldScripts.length > 0),
        mode === "no-js" ? "Disable page JavaScript, wait for native responsive image, measure contain fit/6% gutters/72px rail, and capture panel" : "Hold application script requests before hydration while native image loads; measure the visible fallback and hidden canvas", { ...measured, geometryMatches, heldScriptRequests: heldScripts.length });
        const file = `lifecycle-${mode}-${width}.png`;
        await page.locator(".editorial-home__visual").screenshot({ path: path.join(args.out, file) });
        result.checks.at(-1).evidence = file;
        if (mode === "loading") {
          await page.unroute(scriptPattern);
          await Promise.all(heldScripts.map((route) => route.continue().catch(() => {})));
          await lifecycleState(page, "running");
          check(`Loading fallback transitions to canvas ${width}px`, true,
            "Release application scripts and await the live canvas running state", { state: "running" });
        }
      } finally {
        await context.close();
      }
    }
  }
  const desktop = await open();
  let hasCycle;
  try {
    const { page, context, requests } = desktop;
    await lifecycleState(page, "running");
    await page.waitForFunction(() => Number(document.querySelector(".editorial-halftone")?.dataset.elapsed) > 1);
    const initial = await lifecycleSnapshot(page);
    hasCycle = await page.locator(".editorial-refresh").count() > 0;
    check("Audit observables available", initial.elapsed !== null && initial.samples !== null && initial.focus !== null,
      "Read canvas data-elapsed/data-samples/data-focus after a painted running frame", initial);
    const activeResources = initial.stages.filter((stage) => stage.connected);
    check("Lifecycle resource instrumentation is active", activeResources.length === 1 &&
      ["pointer", "media", "visibility", "context", "image"].every((kind) => activeResources[0].listeners.includes(kind)) &&
      activeResources[0].observers.includes("ResizeObserver") && activeResources[0].observers.includes("IntersectionObserver") && activeResources[0].pendingFrames > 0,
      "Observe the actual effect's listener categories, both observers, and scheduled RAF before testing teardown", activeResources);
    check("One current scene image", new Set(requests).size === 1 && initial.imageCount === 1 && initial.imageLoaded,
      "Record actual mythic image requests and fallback image elements before any scene switch", { requests, imageCount: initial.imageCount, imageLoaded: initial.imageLoaded });
    await page.waitForTimeout(700);
    const cached = await lifecycleSnapshot(page);
    check("No repeated sampling during animation", cached.samples === initial.samples && cached.readbacks === initial.readbacks && cached.paints > initial.paints,
      "Compare sample/readback counts during uninterrupted animation", { initial, cached });
    await page.setViewportSize({ width: args.width - 40, height: args.height });
    await page.waitForFunction((previous) => Number(document.querySelector(".editorial-halftone")?.dataset.samples) > previous, cached.samples);
    const resized = await lifecycleSnapshot(page);
    await page.waitForTimeout(300);
    const resizeSettled = await lifecycleSnapshot(page);
    check("Resize rebuilds sampling once geometry settles", resized.samples > cached.samples && resizeSettled.samples === resized.samples,
      "Resize viewport by 40px, await sample count increment, then observe settled count", { before: cached.samples, resized: resized.samples, settled: resizeSettled.samples });
    await lifecycleClick(page, ".editorial-pause");
    await lifecycleState(page, "paused");
    const paused = await lifecycleSnapshot(page, true);
    await page.locator(".editorial-home__visual").screenshot({ path: path.join(args.out, "lifecycle-paused.png") });
    await page.waitForTimeout(2000);
    const held = await lifecycleSnapshot(page, true);
    check("Pause freezes pixels, scene time, paints, and RAF", paused.pixelHash === held.pixelHash && paused.elapsed === held.elapsed && paused.paints === held.paints && held.stages.filter((stage) => stage.connected).every((stage) => stage.pendingFrames === 0),
      "Activate pause control; compare canvas pixel SHA-256, elapsed time, paint count, and pending RAF across 2 seconds", { paused, held });
    await lifecycleClick(page, ".editorial-pause");
    await lifecycleState(page, "running");
    const resumed = await lifecycleSnapshot(page);
    check("Resume excludes paused wall time", resumed.elapsed >= held.elapsed && resumed.elapsed - held.elapsed < 0.25,
      "Read first resumed scene time after the 2-second pause", { pausedElapsed: held.elapsed, resumedElapsed: resumed.elapsed });
    const panel = await page.locator(".editorial-home__visual").boundingBox();
    await page.mouse.move(panel.x + panel.width / 2, panel.y + panel.height / 2);
    await page.waitForTimeout(400);
    const focused = await lifecycleSnapshot(page);
    check("Fine pointer enters", focused.focus > 0, "Move a fine pointer to panel center and allow easing", { focus: focused.focus, finePointer: focused.finePointer });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await lifecycleState(page, "reduced");
    const reduced = await lifecycleSnapshot(page, true);
    await page.mouse.move(panel.x + panel.width * 0.7, panel.y + panel.height * 0.3);
    await page.waitForTimeout(500);
    const reducedHeld = await lifecycleSnapshot(page, true);
    check("Live reduced motion is complete, neutral, and ignores pointer", reduced.focus === 0 && reducedHeld.focus === 0 && reduced.canvasOpacity === "1" && reduced.pixelHash === reducedHeld.pixelHash && reduced.paints === reducedHeld.paints,
      "Change prefers-reduced-motion live after pointer entry, then move pointer and compare pixels/paints", { reduced, reducedHeld });
    const reducedFile = "lifecycle-reduced.png";
    await page.locator(".editorial-home__visual").screenshot({ path: path.join(args.out, reducedFile) });
    result.reducedEvidence = reducedFile;
    await lifecycleClick(page, ".editorial-pause");
    await lifecycleState(page, "reduced");
    check("Reduced motion precedes manual pause", (await lifecycleSnapshot(page)).state === "reduced",
      "Enable manual pause while reduced motion remains enabled", { state: "reduced" });
    await page.locator(".editorial-home__visual").evaluate((element) => { element.style.transform = "translateY(200vh)"; });
    await lifecycleState(page, "offscreen");
    const offscreen = await lifecycleSnapshot(page);
    await page.waitForTimeout(700);
    const offscreenHeld = await lifecycleSnapshot(page);
    check("Offscreen precedes reduced/pause and stops work", offscreen.paints === offscreenHeld.paints && offscreen.elapsed === offscreenHeld.elapsed && offscreenHeld.stages.filter((stage) => stage.connected).every((stage) => stage.pendingFrames === 0),
      "Move panel physically beyond viewport; use real IntersectionObserver and compare paints/time/RAF", { offscreen, offscreenHeld });
    const other = await context.newPage();
    await other.goto("about:blank");
    await other.bringToFront();
    await page.waitForTimeout(200);
    const backgrounded = await lifecycleSnapshot(page);
    if (backgrounded.visibility === "hidden") {
      await lifecycleState(page, "hidden");
      const hidden = await lifecycleSnapshot(page);
      await page.waitForTimeout(2000);
      const hiddenHeld = await lifecycleSnapshot(page);
      check("Hidden precedes offscreen/reduced/pause and stops work", hidden.paints === hiddenHeld.paints && hidden.elapsed === hiddenHeld.elapsed && hiddenHeld.stages.filter((stage) => stage.connected).every((stage) => stage.pendingFrames === 0),
        "Bring a second real browser tab to front and verify document.visibilityState is hidden for 2 seconds", { hidden, hiddenHeld });
    } else {
      result.unverified.push({ name: "Real hidden-tab gate and hidden/offscreen precedence", reason: "Chrome headless kept document.visibilityState visible after a second tab was brought to front; installed CDP schema provides no visibility override. No document.hidden patch or lifecycle freeze was used." });
    }
    await page.bringToFront();
    await other.close();
    await lifecycleState(page, "offscreen");
    check("Foregrounding preserves offscreen gate", (await lifecycleSnapshot(page)).state === "offscreen",
      "Bring the original page to front while its panel remains outside the viewport", { visibility: (await lifecycleSnapshot(page)).visibility, state: "offscreen" });
    await page.locator(".editorial-home__visual").evaluate((element) => { element.style.transform = ""; });
    await lifecycleState(page, "reduced");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await lifecycleState(page, "paused");
    const beforeOffscreenResume = await lifecycleSnapshot(page);
    await lifecycleClick(page, ".editorial-pause");
    await lifecycleState(page, "running");
    const afterOffscreenResume = await lifecycleSnapshot(page);
    check("Returning to view excludes inactive wall time", afterOffscreenResume.elapsed - beforeOffscreenResume.elapsed < 0.25 && afterOffscreenResume.elapsed >= beforeOffscreenResume.elapsed,
      "Remove offscreen/reduced/manual gates in precedence order and inspect resumed time", { before: beforeOffscreenResume.elapsed, after: afterOffscreenResume.elapsed });
    await page.mouse.move(0, 0);
    await page.waitForTimeout(900);
    const departed = await lifecycleSnapshot(page);
    check("Pointer settles after departure", departed.focus === 0, "Move pointer outside panel and allow 900ms easing", { focus: departed.focus });
    if (hasCycle) {
    const oldScene = await currentScene(page);
    await lifecycleClick(page, ".editorial-refresh");
    await page.waitForFunction((scene) => document.querySelector(".editorial-halftone")?.dataset.scene !== scene, oldScene);
    await lifecycleState(page, "running");
    await page.waitForTimeout(100);
    const changed = await lifecycleSnapshot(page);
    const changedResources = changed.stages.filter((stage) => stage.connected);
    check("Scene change keeps the canvas and replaces previous effect resources", detachedClean(changed) &&
      changedResources.length === 1 && changedResources[0].id === activeResources[0].id &&
      changedResources[0].listeners.length === activeResources[0].listeners.length &&
      changedResources[0].observers.length === activeResources[0].observers.length &&
      changedResources[0].removedListeners > activeResources[0].removedListeners &&
      changedResources[0].disconnectedObservers > activeResources[0].disconnectedObservers,
      "Assert the same stage survives, active listener/observer counts stay constant, and old effect resources are removed", changed.stages);
    } else {
      result.unverified.push({ name: "Scene transition, fault recovery, and in-flight scene replacement", reason: "Only one scene is registered. O5 must register the new assets before these checks can run." });
    }
    await page.getByRole("link", { name: "Mini-DLSS", exact: true }).click();
    await page.waitForURL(/projects\/mini-dlss/);
    if (await page.evaluate((origin) => window.lifecycleAudit?.origin === origin, initial.origin)) {
      await page.waitForTimeout(150);
      const unmounted = await lifecycleSnapshot(page);
      check("Navigation unmount tears down resources", unmounted.stages.every((stage) => !stage.connected) && detachedClean(unmounted),
        "Navigate through the existing client-side project link; inspect prior-stage resources in the same document", unmounted.stages);
    } else {
      result.unverified.push({ name: "Navigation unmount teardown", reason: "Navigation replaced the document, so in-document listener/observer accounting could not observe React cleanup." });
    }
  } finally {
    await desktop.context.close();
  }
  const mobile = await open(contextOptions(320, 568));
  try {
    await lifecycleState(mobile.page, "running");
    const panel = await mobile.page.locator(".editorial-home__visual").boundingBox();
    await mobile.page.touchscreen.tap(panel.x + panel.width / 2, panel.y + panel.height / 2);
    await mobile.page.mouse.move(panel.x + panel.width / 2, panel.y + panel.height / 2);
    await mobile.page.waitForTimeout(400);
    const touched = await lifecycleSnapshot(mobile.page);
    check("Mobile touch leaves no pointer focus", !touched.finePointer && touched.focus === 0,
      "320px isMobile/hasTouch context, real touchscreen tap, then synthetic mouse movement", touched);
  } finally {
    await mobile.context.close();
  }
  if (hasCycle) {
  const stills = await open();
  try {
    const { page } = stills;
    const scenes = await discoverScenes(page);
    const frozen = (a, b) => a.pixelHash === b.pixelHash && a.elapsed === b.elapsed &&
      a.transition === b.transition && a.paints === b.paints &&
      b.stages.filter((stage) => stage.connected).every((stage) => stage.pendingFrames === 0);
    for (const scene of scenes) {
      await restartScene(page, scene);
      await page.waitForFunction(() => Number(document.querySelector(".editorial-halftone")?.dataset.transition) >= 0.25);
      await lifecycleClick(page, ".editorial-pause");
      await lifecycleState(page, "paused");
      const paused = await lifecycleSnapshot(page, true);
      await page.locator(".editorial-home__visual").screenshot({ path: path.join(args.out, `${scene}-paused-transition.png`) });
      await page.waitForTimeout(350);
      const held = await lifecycleSnapshot(page, true);
      check(`${scene}: pause holds an unfinished transition`, paused.transition > 0 && paused.transition < 1 && frozen(paused, held),
        "Pause during the real scene blend; compare pixels, time, transition, paint count, and pending RAF", { paused, held });

      await lifecycleClick(page, ".editorial-refresh");
      await page.waitForFunction((previous) => {
        const canvas = document.querySelector(".editorial-halftone");
        return canvas?.dataset.scene !== previous && canvas?.dataset.ready === "true" && canvas?.dataset.motion === "paused";
      }, scene);
      const selected = await lifecycleSnapshot(page, true);
      await page.locator(".editorial-home__visual").screenshot({ path: path.join(args.out, `${selected.scene}-selected-while-paused.png`) });
      await page.waitForTimeout(350);
      const selectedHeld = await lifecycleSnapshot(page, true);
      check(`${selected.scene}: selecting while paused shows an annotated still`, selected.transition === 1 && selected.beat === "track" && selected.elapsed === 4.2 && frozen(selected, selectedHeld),
        "Select the next scene while paused, capture its composed panel, and verify the fully annotated clock stays frozen", { selected, selectedHeld });

      await page.emulateMedia({ reducedMotion: "reduce" });
      await lifecycleClick(page, ".editorial-refresh");
      await page.waitForFunction((previous) => {
        const canvas = document.querySelector(".editorial-halftone");
        return canvas?.dataset.scene !== previous && canvas?.dataset.ready === "true" && canvas?.dataset.motion === "reduced";
      }, selected.scene);
      const reduced = await lifecycleSnapshot(page, true);
      await page.locator(".editorial-home__visual").screenshot({ path: path.join(args.out, `${reduced.scene}-selected-while-reduced.png`) });
      await page.waitForTimeout(350);
      const reducedHeld = await lifecycleSnapshot(page, true);
      check(`${reduced.scene}: reduced-motion scene change stays annotated and still`, reduced.transition === 1 && reduced.beat === "track" && frozen(reduced, reducedHeld),
        "Change scene under the real reduced-motion media query; capture the composed panel and verify no blending or scheduled animation", { reduced, reducedHeld });
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await lifecycleClick(page, ".editorial-pause");
      await lifecycleState(page, "running");
    }
  } finally {
    await stills.context.close();
  }
  for (const fault of ["context-null", "context-loss", "readback", "image-load"]) {
    let failedUrl;
    const faultPage = await open(report.viewport, fault, fault === "image-load" ? async (page) => {
      await page.route("**/images/mythic/**", async (route) => {
        failedUrl ??= route.request().url();
        if (route.request().url() === failedUrl) await route.abort("failed");
        else await route.continue();
      });
    } : null);
    try {
      const { page } = faultPage;
      if (fault === "context-loss") {
        await lifecycleState(page, "running");
        await page.locator(".editorial-halftone").dispatchEvent("contextlost");
      }
      await lifecycleState(page, "error");
      if (fault !== "image-load") await page.waitForFunction(() => { const image = document.querySelector(".editorial-halftone__image"); return image?.complete && image.naturalWidth > 0; });
      const failed = await lifecycleSnapshot(page);
      await page.waitForTimeout(400);
      const failedHeld = await lifecycleSnapshot(page);
      check(`${fault}: contained failure`, failed.canvasVisibility === "hidden" && failed.paints === failedHeld.paints &&
        (fault === "image-load" || failed.imageLoaded) && await page.locator(".editorial-prose").isVisible() && await page.locator(".editorial-refresh").isEnabled(),
      "Inject failure only for the first scene; verify hidden canvas, stable paint count, fallback/prose/next control", { failed, failedHeld, failedUrl });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await lifecycleClick(page, ".editorial-pause");
      await page.locator(".editorial-home__visual").evaluate((element) => { element.style.transform = "translateY(200vh)"; });
      await page.waitForTimeout(100);
      check(`${fault}: error precedes other gates`, (await lifecycleSnapshot(page)).state === "error",
        "Apply reduced motion, pause, and real offscreen state after failure", { state: (await lifecycleSnapshot(page)).state });
      await page.locator(".editorial-home__visual").evaluate((element) => { element.style.transform = ""; });
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await lifecycleClick(page, ".editorial-pause");
      await lifecycleClick(page, ".editorial-refresh");
      await lifecycleState(page, "running");
      const recovered = await lifecycleSnapshot(page);
      check(`${fault}: next scene recovers`, recovered.scene !== failed.scene && recovered.paints > 0 && recovered.imageLoaded && recovered.canvasVisibility === "visible" && detachedClean(recovered),
        "Advance to a different scene after the first-scene-only fault", recovered);
    } finally {
      await faultPage.context.close();
    }
  }
  let pendingRoute;
  let firstImageUrl;
  const inflight = await open(report.viewport, null, async (page) => {
    await page.route("**/images/mythic/**", async (route) => {
      firstImageUrl ??= route.request().url();
      if (route.request().url() === firstImageUrl) pendingRoute = route;
      else await route.continue();
    });
  });
  try {
    const { page } = inflight;
    await lifecycleState(page, "loading");
    const before = await lifecycleSnapshot(page);
    await lifecycleClick(page, ".editorial-refresh");
    await page.waitForFunction((scene) => document.querySelector(".editorial-halftone")?.dataset.scene !== scene, before.scene);
    await lifecycleState(page, "running");
    if (pendingRoute) await pendingRoute.continue().catch(() => {});
    await page.waitForTimeout(300);
    const after = await lifecycleSnapshot(page);
    check("In-flight image callbacks are detached on scene change", before.scene !== after.scene && detachedClean(after),
      "Hold the initial image request, change scene before it loads, release the old request, and inspect old image listeners/handlers and resources", { before, after, firstImageUrl });
  } finally {
    await inflight.context.close();
  }
  }
  result.headedVisibility = await auditHeadedVisibility();
  result.checks.push(...result.headedVisibility.checks);
  result.failures.push(...result.headedVisibility.failures);
  result.unverified = result.unverified.filter((item) => item.name !== "Real hidden-tab gate and hidden/offscreen precedence");
  result.unverified.push(...result.headedVisibility.unverified);
  if (result.browserErrors.length) result.failures.push(...result.browserErrors.map((error) => `Browser error: ${error}`));
  result.passed = result.failures.length === 0;
  result.complete = result.passed && result.unverified.length === 0;
  return result;
}

async function auditPortraitLifecycle(browser) {
  const result = { checks: [], failures: [], unverified: [], browserErrors: [], profile: "agamemnon" };
  const check = (name, passed, method, observed) => {
    result.checks.push({ name, passed, method, observed });
    process.stdout.write(`Lifecycle ${passed ? "PASS" : "FAIL"}: ${name}\n`);
    if (!passed) result.failures.push(name);
  };
  const detachedClean = (snapshot) => snapshot.stages.filter((stage) => !stage.connected).every((stage) =>
    stage.listeners.length === 0 && stage.observers.length === 0 && stage.pendingFrames === 0 && stage.pendingPreparationTimers === 0 && !stage.imagePropertyHandlers);
  const frozen = (a, b) => a.paints === b.paints && a.elapsed === b.elapsed && a.pixelHash === b.pixelHash &&
    b.stages.filter((stage) => stage.connected).every((stage) => stage.pendingFrames === 0);
  async function open(options = report.viewport, fault = null, configure = null) {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    const networkDiagnostics = [];
    page.on("pageerror", (error) => result.browserErrors.push(error.message));
    page.on("requestfailed", (request) => networkDiagnostics.push({ source: "requestfailed", url: request.url(), reason: request.failure()?.errorText, resourceType: request.resourceType() }));
    page.on("response", (response) => {
      if (response.status() >= 400) networkDiagnostics.push({ source: "response", url: response.url(), status: response.status(), resourceType: response.request().resourceType() });
    });
    await installLifecycleAudit(page, fault);
    if (configure) await configure(page);
    await page.goto(args.url, { waitUntil: "domcontentloaded" });
    await page.locator(".agamemnon-canvas").waitFor({ state: "attached" });
    await page.locator(".editorial-home__visual").evaluate((panel) => panel.scrollIntoView({ block: "center", behavior: "instant" }));
    return { context, page, networkDiagnostics };
  }
  async function switchField(page) {
    await lifecycleClick(page, '[data-field-palette-target="field"]');
    await page.waitForFunction(() => !document.querySelector(".agamemnon-canvas") && document.querySelector(".field-home")?.dataset.fieldPalette === "field");
  }
  async function switchPortrait(page) {
    await lifecycleClick(page, '[data-field-palette-target="bronze"]');
    await page.locator(".editorial-home__visual").evaluate((panel) => panel.scrollIntoView({ block: "center", behavior: "instant" }));
    await lifecycleState(page, "running");
  }
  for (const [width, height] of [[1440, 900], [320, 568], [390, 844], [768, 1024]]) {
    const context = await browser.newContext({ ...contextOptions(width, height), javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await page.goto(args.url, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => {
        const poster = document.querySelector(".agamemnon-poster");
        return poster?.complete && poster.naturalWidth > 0;
      });
      const observed = await page.locator(".agamemnon-poster").evaluate((poster) => {
        const stage = document.querySelector(".editorial-halftone__stage").getBoundingClientRect();
        const fallback = document.querySelector(".agamemnon-fallback").getBoundingClientRect();
        const box = poster.getBoundingClientRect();
        const canvas = document.querySelector(".agamemnon-canvas");
        return { loaded: poster.complete && poster.naturalWidth > 0, src: poster.currentSrc,
          visibility: getComputedStyle(poster).visibility, canvasVisibility: getComputedStyle(canvas).visibility,
          stage: stage.toJSON(), fallback: fallback.toJSON(), poster: box.toJSON(), fit: getComputedStyle(poster).objectFit,
          sourceWidth: poster.naturalWidth, sourceHeight: poster.naturalHeight,
          proseCharacters: document.querySelector(".field-prose")?.textContent.length ?? 0,
          controlsDisabled: [...document.querySelectorAll("[data-field-palette-target]")].every((control) => control.disabled),
          pauseDisabled: document.querySelector(".agamemnon-pause")?.disabled === true,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      const geometryMatches = Math.abs(observed.fallback.height - (observed.stage.height - 72)) <= 1 &&
        Math.abs(observed.poster.x - observed.fallback.x - observed.fallback.width * 0.06) <= 1 &&
        Math.abs(observed.poster.y - observed.fallback.y - observed.fallback.height * 0.06) <= 1 &&
        Math.abs(observed.poster.width - observed.fallback.width * 0.88) <= 1 &&
        Math.abs(observed.poster.height - observed.fallback.height * 0.88) <= 1 &&
        Math.abs(observed.sourceWidth / observed.sourceHeight - 2 / 3) < 0.001 && observed.fit === "contain";
      check(`No-JavaScript portrait fallback ${width}px`, observed.loaded && observed.visibility === "visible" && observed.canvasVisibility === "hidden" && observed.proseCharacters > 100 && observed.controlsDisabled && observed.pauseDisabled && !observed.overflow && geometryMatches,
        "Disable JavaScript; wait on native delivery poster decode; measure poster/stage bounds, hidden canvas, readable prose, disabled view controls and horizontal overflow", { ...observed, geometryMatches });
      const file = `lifecycle-no-js-${width}.png`;
      await page.screenshot({ path: path.join(args.out, file), fullPage: true });
      result.checks.at(-1).evidence = file;
    } finally { await context.close(); }
  }
  const desktop = await open();
  try {
    const { page } = desktop;
    await lifecycleState(page, "running");
    await page.waitForFunction(() => Number(document.querySelector(".agamemnon-canvas")?.dataset.elapsed) > 1);
    const initial = await lifecycleSnapshot(page);
    const active = initial.stages.filter((stage) => stage.connected);
    check("Portrait resource instrumentation active", active.length === 1 && ["pointer", "media", "visibility", "context", "image"].every((kind) => active[0].listeners.includes(kind)) && active[0].observers.includes("ResizeObserver") && active[0].observers.includes("IntersectionObserver") && active[0].pendingFrames > 0,
      "Observe real renderer listeners, both observers and pending RAF before testing cleanup", initial);
    await page.waitForTimeout(650);
    const sampled = await lifecycleSnapshot(page);
    check("Portrait samples once during unchanged animation", initial.samples === sampled.samples && initial.readbacks === sampled.readbacks && sampled.paints > initial.paints,
      "Compare sampling/readback/paint counts across an uninterrupted 650ms interval", { initial, sampled });
    await lifecycleClick(page, ".editorial-pause");
    await lifecycleState(page, "paused");
    const paused = await lifecycleSnapshot(page, true);
    await page.waitForTimeout(2000);
    const held = await lifecycleSnapshot(page, true);
    check("Pause freezes pixels, time, paints and RAF", frozen(paused, held), "Compare pixel hashes, scene time, paints and pending RAF across a real two-second pause", { paused, held });
    await page.locator(".editorial-home__visual").screenshot({ path: path.join(args.out, "lifecycle-paused.png") });
    await lifecycleClick(page, ".editorial-pause");
    await lifecycleState(page, "running");
    const resumed = await lifecycleSnapshot(page);
    check("Resume excludes paused wall time", resumed.elapsed >= held.elapsed && resumed.elapsed - held.elapsed < 0.25,
      "Read first resumed clock; the two-second wall interval must be excluded", { before: held.elapsed, after: resumed.elapsed });
    const panel = await page.locator(".editorial-home__visual").boundingBox();
    await page.mouse.move(panel.x + panel.width * 0.5, panel.y + panel.height * 0.5);
    await page.waitForTimeout(400);
    const focused = await lifecycleSnapshot(page);
    check("Fine pointer enters", focused.finePointer && focused.focus > 0, "Move real mouse to portrait center and allow easing", focused);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await lifecycleState(page, "reduced");
    const reduced = await lifecycleSnapshot(page, true);
    await page.mouse.move(panel.x + panel.width * 0.7, panel.y + panel.height * 0.3);
    await page.waitForTimeout(600);
    const reducedHeld = await lifecycleSnapshot(page, true);
    check("Live reduced motion holds a complete pointer-neutral still", reduced.focus === 0 && reduced.canvasOpacity === "1" && reducedHeld.focus === 0 && frozen(reduced, reducedHeld),
      "Toggle media preference after pointer entry, move pointer and compare pixels/time/paint/RAF", { reduced, reducedHeld });
    await page.locator(".editorial-home__visual").screenshot({ path: path.join(args.out, "lifecycle-reduced.png") });
    await lifecycleClick(page, ".editorial-pause");
    await page.locator(".editorial-home__visual").evaluate((element) => { element.style.transform = "translateY(200vh)"; });
    await lifecycleState(page, "offscreen");
    const offscreen = await lifecycleSnapshot(page, true);
    await page.waitForTimeout(750);
    const offscreenHeld = await lifecycleSnapshot(page, true);
    check("Offscreen precedes reduced/pause and stops all work", frozen(offscreen, offscreenHeld), "Use actual IntersectionObserver by moving stage outside viewport; compare pixels/time/paints/RAF", { offscreen, offscreenHeld });
    await page.locator(".editorial-home__visual").evaluate((element) => { element.style.transform = ""; });
    await lifecycleState(page, "reduced");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await lifecycleState(page, "paused");
    const beforeReturn = await lifecycleSnapshot(page);
    await lifecycleClick(page, ".editorial-pause");
    await lifecycleState(page, "running");
    const afterReturn = await lifecycleSnapshot(page);
    check("Return excludes offscreen/reduced wall time", afterReturn.elapsed >= beforeReturn.elapsed && afterReturn.elapsed - beforeReturn.elapsed < 0.25,
      "Release real offscreen, reduced and pause gates in precedence order", { before: beforeReturn.elapsed, after: afterReturn.elapsed });
    await page.mouse.move(0, 0);
    await page.waitForTimeout(900);
    const departed = await lifecycleSnapshot(page);
    check("Pointer departure clears focus", departed.focus === 0, "Move pointer outside portrait and allow easing to zero", departed);
    await switchField(page);
    const unmounted = await lifecycleSnapshot(page);
    check("FIELD selection unmounts portrait and releases resources", unmounted.stages.every((stage) => !stage.connected) && detachedClean(unmounted),
      "Use real view button; inspect the detached portrait stage's listeners, observers, RAF and image handlers", unmounted);
    await switchPortrait(page);
    const remounted = await lifecycleSnapshot(page);
    check("BRONZE selection remounts a healthy portrait", remounted.state === "running" && remounted.paints > 0 && remounted.imageLoaded && detachedClean(remounted) && remounted.stages.filter((stage) => stage.connected).length === 1,
      "Select BRONZE again; wait for paint and assert one live stage with previous stages clean", remounted);
  } finally { await desktop.context.close(); }
  const mobile = await open(contextOptions(320, 568));
  try {
    await lifecycleState(mobile.page, "running");
    const panel = await mobile.page.locator(".editorial-home__visual").boundingBox();
    await mobile.page.touchscreen.tap(panel.x + panel.width / 2, panel.y + panel.height / 2);
    await mobile.page.mouse.move(panel.x + panel.width / 2, panel.y + panel.height / 2);
    await mobile.page.waitForTimeout(400);
    const touched = await lifecycleSnapshot(mobile.page);
    check("Touch context leaves no pointer focus", !touched.finePointer && touched.focus === 0, "Real touchscreen tap at 320px with isMobile/hasTouch enabled, then mouse movement", touched);
  } finally { await mobile.context.close(); }
  for (const fault of ["context-null", "context-loss", "readback", "image-load"]) {
    let failedUrl;
    const faultPage = await open(report.viewport, fault, fault === "image-load" ? async (page) => {
      await page.route(imagePattern, async (route) => {
        // Keep the independent halftone poster available while the sampled
        // original illustration fails. This proves the actual delivery fallback.
        if (!route.request().url().includes("poster-")) {
          failedUrl = route.request().url();
          await route.abort("failed");
        } else await route.continue();
      });
    } : null);
    try {
      const { page } = faultPage;
      if (fault === "context-loss") {
        await lifecycleState(page, "running");
        await page.locator(".agamemnon-canvas").dispatchEvent("contextlost");
      }
      await lifecycleState(page, "error");
      await page.waitForFunction(() => { const poster = document.querySelector(".agamemnon-poster"); return poster?.complete && poster.naturalWidth > 0; });
      const failed = await lifecycleSnapshot(page);
      await page.waitForTimeout(400);
      const failedHeld = await lifecycleSnapshot(page);
      const poster = await page.locator(".agamemnon-poster").evaluate((image) => ({ loaded: image.complete && image.naturalWidth > 0, visibility: getComputedStyle(image).visibility }));
      check(`${fault}: delivery fallback contains failure`, failed.canvasVisibility === "hidden" && failed.paints === failedHeld.paints && poster.loaded && poster.visibility === "visible" && await page.locator(".field-prose").isVisible() && await page.locator('[data-field-palette-target="field"]').isEnabled(),
        "Inject renderer/source failure while preserving separate delivery poster; inspect canvas, poster, prose and usable view control", { failed, failedHeld, poster, failedUrl });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await lifecycleClick(page, ".editorial-pause");
      await page.locator(".editorial-home__visual").evaluate((element) => { element.style.transform = "translateY(200vh)"; });
      await page.waitForTimeout(150);
      check(`${fault}: error precedes independent gates`, (await lifecycleSnapshot(page)).state === "error", "Apply reduced, paused and physical offscreen gates after failure", await lifecycleSnapshot(page));
      await page.evaluate(() => { window.lifecycleAudit.faultEnabled = false; });
      if (fault === "image-load") await page.unroute(imagePattern);
      await page.emulateMedia({ reducedMotion: "no-preference" });
      // Manual pause belongs to the view and intentionally survives remount.
      // Release the pause we applied for precedence before expecting running.
      await lifecycleClick(page, ".editorial-pause");
      await switchField(page);
      await switchPortrait(page);
      const recovered = await lifecycleSnapshot(page);
      check(`${fault}: view remount recovers`, recovered.state === "running" && recovered.paints > 0 && recovered.imageLoaded && detachedClean(recovered),
        "Release injected fault; select FIELD then BRONZE through real controls; verify decoded image, paints and disposed old resources", recovered);
      const diagnostics = faultPage.networkDiagnostics.map((entry) => ({ ...entry,
        expectedInjection: fault === "image-load" && entry.source === "requestfailed" && entry.url === failedUrl && entry.reason === "net::ERR_FAILED" }));
      result.checks.at(-1).networkDiagnostics = diagnostics;
      if (diagnostics.some((entry) => !entry.expectedInjection)) result.failures.push(`${fault}: unexpected network failure during fallback/recovery`);
    } finally { await faultPage.context.close(); }
  }
  let pendingRoute;
  let firstImageUrl;
  const inflight = await open(report.viewport, null, async (page) => {
    await page.route(imagePattern, async (route) => {
      if (!route.request().url().includes("poster-")) { firstImageUrl = route.request().url(); pendingRoute = route; }
      else await route.continue();
    });
  });
  try {
    const { page } = inflight;
    await lifecycleState(page, "loading");
    const before = await lifecycleSnapshot(page);
    await switchField(page);
    if (pendingRoute) await pendingRoute.continue().catch(() => {});
    await page.waitForTimeout(350);
    const after = await lifecycleSnapshot(page);
    check("In-flight source callbacks detach during view change", after.stages.every((stage) => !stage.connected) && detachedClean(after),
      "Hold sampled illustration request, select FIELD before decode, release old request and inspect prior stage's resources", { before, after, firstImageUrl });
  } finally { await inflight.context.close(); }
  for (const [fault, label, partial] of [
    ["hold-preparation", "Initial deferred bitmap preparation", false],
    ["hold-later-preparation", "Partial bitmap preparation", true],
  ]) {
    const preparation = await open(report.viewport, fault);
    try {
      const { page } = preparation;
      await page.waitForFunction(() => window.lifecycleAudit.heldPreparations.size === 1);
      const before = await lifecycleSnapshot(page);
      await switchField(page);
      const released = await page.evaluate(() => window.lifecycleAudit.releaseHeldPreparations());
      await page.waitForTimeout(250);
      const after = await lifecycleSnapshot(page);
      const workStarted = partial ? before.preparationRegistrations >= 3 && before.preparationExecutions >= 2 : before.preparationExecutions === 0;
      check(`${label} cancels during view teardown`, before.readbacks > 0 && before.preparing === "true" && workStarted && before.heldPreparations === 1 && released === 0 &&
        after.stages.every((stage) => !stage.connected) && detachedClean(after) && after.heldPreparations === 0 && after.disposedCallbackExecutions === 0 && after.preparationExecutions === before.preparationExecutions,
        `${partial ? "Run two preparation tasks, then hold the next native timer" : "Hold the first native preparation timer"} while data-preparing is true; select FIELD, release held work, and inspect cancelled preparation, disposed callback executions and prior-stage resources`, { before, after, released });
      await switchPortrait(page);
      const recovered = await lifecycleSnapshot(page);
      check(`${label} remount recovers`, recovered.state === "running" && recovered.paints > 0 && recovered.imageLoaded && detachedClean(recovered) && recovered.disposedCallbackExecutions === 0,
        "Select BRONZE after cancellation; await freshly prepared pixels with all prior resources detached", recovered);
    } finally { await preparation.context.close(); }
  }
  let heldSource;
  const handoff = await open(report.viewport, null, async (page) => {
    await page.route(imagePattern, async (route) => {
      if (!route.request().url().includes("poster-")) heldSource = route;
      else await route.continue();
    });
  });
  try {
    const { page } = handoff;
    await lifecycleState(page, "loading");
    await page.waitForFunction(() => { const poster = document.querySelector(".agamemnon-poster"); return poster?.complete && poster.naturalWidth > 0; });
    const loading = await page.evaluate(() => {
      const canvas = document.querySelector(".agamemnon-canvas");
      const poster = document.querySelector(".agamemnon-poster");
      window.firstPortraitHandoff = null;
      const observer = new window.MutationObserver(() => {
        if (canvas.dataset.ready !== "true") return;
        window.firstPortraitHandoff = { ready: canvas.dataset.ready, opacity: getComputedStyle(canvas).opacity,
          canvasVisibility: getComputedStyle(canvas).visibility, posterVisibility: getComputedStyle(poster).visibility,
          preparing: canvas.dataset.preparing, elapsed: canvas.dataset.elapsed, observedAt: performance.now() };
        observer.disconnect();
      });
      observer.observe(canvas, { attributes: true, attributeFilter: ["data-ready", "style"] });
      return { ready: canvas.dataset.ready, canvasVisibility: getComputedStyle(canvas).visibility,
        canvasOpacity: getComputedStyle(canvas).opacity, posterVisibility: getComputedStyle(poster).visibility,
        posterLoaded: poster.complete && poster.naturalWidth > 0 };
    });
    const loadingFile = "lifecycle-loading-handoff.png";
    await page.locator(".editorial-home__visual").screenshot({ path: path.join(args.out, loadingFile) });
    check("Loading source keeps the native poster visible", loading.ready === "false" && loading.canvasVisibility === "hidden" && loading.posterVisibility === "visible" && loading.posterLoaded,
      "Hold only the sampled source request, wait for separate poster decode, and capture the composited loading panel", { ...loading, evidence: loadingFile });
    if (!heldSource) throw new Error("The source-handoff request was not held");
    await heldSource.continue();
    await page.unroute(imagePattern);
    await page.waitForFunction(() => window.firstPortraitHandoff !== null);
    const first = await page.evaluate(() => window.firstPortraitHandoff);
    const firstFile = "lifecycle-first-ready-handoff.png";
    await page.locator(".editorial-home__visual").screenshot({ path: path.join(args.out, firstFile) });
    check("First prepared paint takes over at full opacity", first.ready === "true" && first.opacity === "1" && first.canvasVisibility === "visible" && first.posterVisibility === "hidden" && first.preparing === "false",
      "Record the first ready/style mutation atomically after the real preparation task; require full-opacity canvas when native poster hides, then capture the composed panel", { ...first, evidence: firstFile });
    if (handoff.networkDiagnostics.length) result.failures.push("Unexpected network failure during initial poster handoff");
  } finally { await handoff.context.close(); }
  result.headedVisibility = await auditHeadedVisibility();
  result.checks.push(...result.headedVisibility.checks);
  result.failures.push(...result.headedVisibility.failures);
  result.unverified.push(...result.headedVisibility.unverified);
  result.failures.push(...result.browserErrors.map((error) => `Browser error: ${error}`));
  result.passed = result.failures.length === 0;
  result.complete = result.passed && result.unverified.length === 0;
  return result;
}

let browser;
try {
  const launched = await launchBrowser();
  browser = launched.browser;
  report.browser = { channel: launched.channel, chromeLaunchError: launched.chromeLaunchError };
  if (args.pass === "startup-profile") {
    report.startupProfile = await profileStartup(browser);
  } else if (args.pass === "posters") {
    report.posters = await capturePortraitPosters(browser);
  } else if (args.pass === "visibility") {
    report.lifecycle = await auditHeadedVisibility();
    report.failures.push(...report.lifecycle.failures);
  } else if (args.pass === "lifecycle") {
    report.lifecycle = portraitProfile ? await auditPortraitLifecycle(browser) : await auditLifecycle(browser);
    report.failures.push(...report.lifecycle.failures);
  } else {
    const discovery = await browser.newContext(report.viewport);
    let cycle;
    let initial;
    try {
      const page = await discovery.newPage();
      await installPaintAudit(page);
      await page.goto(args.url, { waitUntil: "domcontentloaded" });
      await page.locator(".editorial-halftone").waitFor({ state: "attached" });
      initial = await currentScene(page);
      cycle = await discoverScenes(page);
    } finally {
      await discovery.close();
    }
    report.cycle = cycle;
    const selected = args.scene === "all" ? cycle : args.scene === "current" ? [initial] : args.scene.toLowerCase().split(",");
    const legacyCycle = cycle.length === 2 && cycle.includes("sisyphus") && cycle.includes("icarus");
    const legacyDurations = legacyCycle ? { sisyphus: 11, icarus: 13 } : {};
    for (const scene of new Set(selected)) {
      if (!cycle.includes(scene)) throw new Error(`Unknown scene ${scene}; available: ${cycle.join(", ")}`);
      const duration = durations[scene] ?? defaultDuration ?? legacyDurations[scene];
      if (!duration) throw new Error(`No duration for ${scene}; pass --duration or --durations scene-id=seconds`);
      report.scenes[scene] = {
        duration,
        durationSource: durations[scene] ? "--durations" : defaultDuration ? "--duration" : "existing two-scene runtime SCENE_DURATION",
      };
    }
    // Finish all screenshot-free measurements before starting any capture pass.
    for (const [scene, result] of Object.entries(["capture", "perception", "transition", "annotations", "ink"].includes(args.pass) ? {} : report.scenes)) {
      process.stdout.write(`Pacing ${scene} without screenshots for ${Math.max(args.pacingSeconds, result.duration + 0.5)}s\n`);
      result.pacing = await measurePacing(browser, scene, result.duration);
      report.failures.push(...result.pacing.failures.map((failure) => `${scene} pacing: ${failure}`));
    }
    if (args.pass !== "pacing") process.stdout.write("Starting separate timed screenshot passes.\n");
    for (const [scene, result] of Object.entries(args.pass === "pacing" ? {} : report.scenes)) {
      result.visual = args.pass === "perception"
        ? await capturePerception(browser, scene)
        : args.pass === "transition" ? await captureTransition(browser, scene)
        : args.pass === "annotations" ? await captureAnnotation(browser, scene)
        : args.pass === "ink" ? await captureInk(browser, scene)
        : await captureMotion(browser, scene, result.duration);
      report.failures.push(...result.visual.failures.map((failure) => `${scene} capture: ${failure}`));
    }
  }
} catch (error) {
  report.failures.push(error.stack ?? String(error));
} finally {
  if (browser) await browser.close();
}
report.passed = report.failures.length === 0;
report.complete = report.passed && report.lifecycle?.complete !== false;
await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
if (report.lifecycle) await writeFile(path.join(args.out, "lifecycle.json"), `${JSON.stringify(report.lifecycle, null, 2)}\n`);
console.log(JSON.stringify({
  reportPath, passed: report.passed, complete: report.complete, cycle: report.cycle,
  scenes: Object.fromEntries(Object.entries(report.scenes).map(([scene, value]) => [scene, {
    duration: value.duration,
    pacing: value.pacing ? { frames: value.pacing.frames, medianFrameGap: value.pacing.medianFrameGap, p95FrameGap: value.pacing.p95FrameGap, maxFrameGap: value.pacing.maxFrameGap, gapsOver50ms: value.pacing.gapsOver50ms, longTaskCount: value.pacing.longTasks.length, renderingWork: value.pacing.renderingWork } : undefined,
    captures: value.visual?.captures.length,
  }])),
  lifecycleChecks: report.lifecycle?.checks.length,
  unverified: report.lifecycle?.unverified,
  failures: report.failures,
}, null, 2));
if (!report.complete) process.exitCode = 1;
