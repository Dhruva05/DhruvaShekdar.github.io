#!/usr/bin/env node
/* global window, CanvasRenderingContext2D, performance, PerformanceObserver */
/**
 * Captures a scene's animation loop as a labelled contact sheet.
 *
 * Usage:
 *   node scripts/scene-strip.mjs --url http://127.0.0.1:3000 --scene icarus \
 *     --frames 14 --step 1 --out audit-artifacts/scene-strips
 *
 * --captureMode canvas records the existing raw canvas pixels without screenshot
 * latency. --reports accepts comma-separated motion-report.json paths to make a
 * single quarter/midpoint/seam review sheet (use --columns 8 for four viewports).
 * Discovery and paint instrumentation are also used by mythic-motion-audit.mjs.
 */

import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

export function parseArgs(argv, defaults) {
  const args = { ...defaults };
  for (let i = 2; i < argv.length; i += 1) {
    const key = argv[i].replace(/^--/, "");
    if (!(key in args) || argv[i + 1] === undefined || argv[i + 1].startsWith("--")) {
      throw new Error(`Unknown or missing argument: ${argv[i]}`);
    }
    const raw = argv[++i];
    args[key] = typeof args[key] === "number" ? Number(raw) : raw;
    if (typeof args[key] === "number" && (!Number.isFinite(args[key]) || args[key] <= 0)) {
      throw new Error(`--${key} must be a positive number`);
    }
  }
  return args;
}

export async function requireNewReport(file) {
  try {
    await access(file);
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  throw new Error(`Evidence already exists: ${file}. Choose a new --out directory.`);
}

/** Prefer the locally installed Chrome, matching scripts/visual-audit.mjs. */
export async function launchBrowser(options = {}) {
  try {
    return { browser: await chromium.launch({ ...options, channel: "chrome" }), channel: "chrome" };
  } catch (error) {
    process.stderr.write(`Chrome unavailable; trying Playwright Chromium: ${error.message}\n`);
    return {
      browser: await chromium.launch(options),
      channel: "chromium",
      chromeLaunchError: error.message,
    };
  }
}

export function contextOptions(width, height) {
  const mobile = [320, 390, 768].includes(width);
  return {
    viewport: { width, height },
    deviceScaleFactor: 1,
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: "no-preference",
  };
}

export async function installPaintAudit(page) {
  await page.addInitScript(() => {
    const runs = new WeakMap();
    window.sceneAudit = { runs: [], callbacks: [], longTasks: [], longTaskSupported: false };
    const original = CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect = function (...args) {
      const result = original.apply(this, args);
      if (this.canvas.classList.contains("editorial-halftone")) {
        let run = runs.get(this.canvas);
        if (!run || run.scene !== this.canvas.dataset.scene) {
          run = { scene: this.canvas.dataset.scene, paints: [], instance: window.sceneAudit.runs.length };
          runs.set(this.canvas, run);
          window.sceneAudit.runs.push(run);
        }
        run.paints.push(performance.now());
      }
      return result;
    };
    window.sceneAudit.current = () => runs.get(document.querySelector(".editorial-halftone"));
    const originalRaf = window.requestAnimationFrame;
    window.requestAnimationFrame = (callback) => originalRaf.call(window, (timestamp) => {
      const before = window.sceneAudit.current();
      const paintCount = before?.paints.length ?? 0;
      const started = performance.now();
      try {
        callback(timestamp);
      } finally {
        const completed = performance.now();
        const after = window.sceneAudit.current();
        const painted = after && (after !== before || after.paints.length > paintCount);
        const backgroundPaint = painted ? after.paints.at(-1) : null;
        if (after) window.sceneAudit.callbacks.push({
          name: callback.name, instance: after.instance, started, rafTimestamp: timestamp,
          duration: completed - started,
          painted,
          preparationMs: painted ? backgroundPaint - started : null,
          paintingMs: painted ? completed - backgroundPaint : null,
        });
      }
    });
    if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
      window.sceneAudit.longTaskSupported = true;
      new PerformanceObserver((list) => {
        window.sceneAudit.longTasks.push(...list.getEntries().map(({ startTime, duration }) => ({ startTime, duration })));
      }).observe({ type: "longtask", buffered: true });
    }
  });
}

export async function currentScene(page) {
  return page.locator(".editorial-halftone").getAttribute("data-scene");
}

export async function waitForScene(page, scene) {
  await page.locator(".editorial-home__visual").evaluate((panel) => {
    panel.scrollIntoView({ block: "center", behavior: "instant" });
  });
  await page.waitForFunction((id) => {
    const canvas = document.querySelector(".editorial-halftone");
    const run = window.sceneAudit.current();
    return canvas?.dataset.scene === id && canvas?.dataset.motion === "running" &&
      run?.scene === id && run.paints.length > 0;
  }, scene);
  return page.evaluate(() => {
    const run = window.sceneAudit.current();
    return { scene: run.scene, instance: run.instance, firstPaint: run.paints[0], readyAt: performance.now() };
  });
}

async function advanceScene(page) {
  const previous = await currentScene(page);
  // A physical click scrolls the mobile page back to the heading, suspending the
  // panel. Activate the same button handler without disturbing its visibility.
  await page.locator(".editorial-refresh").evaluate((button) => button.click());
  await page.waitForFunction((id) => document.querySelector(".editorial-halftone")?.dataset.scene !== id, previous);
  return currentScene(page);
}

export async function discoverScenes(page) {
  await page.locator(".editorial-halftone").waitFor({ state: "attached" });
  const first = await currentScene(page);
  await waitForScene(page, first);
  const scenes = [first];
  if (await page.locator(".editorial-refresh").count() === 0) return scenes;
  for (let i = 0; i < 100; i += 1) {
    const scene = await advanceScene(page);
    if (scene === first) return scenes;
    if (scenes.includes(scene)) throw new Error(`Scene cycle repeats ${scene} before returning to ${first}`);
    scenes.push(scene);
    await waitForScene(page, scene);
  }
  throw new Error("Scene cycle did not return to its first ID after 100 advances");
}

export async function restartScene(page, scene) {
  const seen = new Set();
  if (await page.locator(".editorial-refresh").count() === 0) {
    if (await currentScene(page) !== scene) throw new Error(`Scene ${scene} is unavailable`);
    await page.reload({ waitUntil: "domcontentloaded" });
    return waitForScene(page, scene);
  }
  for (let i = 0; i < 100; i += 1) {
    const next = await advanceScene(page);
    if (next === scene) return waitForScene(page, scene);
    if (seen.has(next)) break;
    seen.add(next);
  }
  throw new Error(`Scene ${scene} is unavailable; observed ${[...seen].join(", ")}`);
}

export async function elapsedSincePaint(page, start) {
  return page.evaluate((firstPaint) => (performance.now() - firstPaint) / 1000, start.firstPaint);
}

export async function waitUntilPaintTime(page, start, seconds) {
  const elapsed = await elapsedSincePaint(page, start);
  if (elapsed < seconds) await page.waitForTimeout((seconds - elapsed) * 1000);
}

export async function capturePanel(page, start, targetSeconds, file, mode = "screenshot") {
  await waitUntilPaintTime(page, start, targetSeconds);
  const sampled = await page.evaluate(({ firstPaint, mode }) => {
    const run = window.sceneAudit.current();
    const canvas = document.querySelector(".editorial-halftone");
    const secondsSinceFirstPaint = (performance.now() - firstPaint) / 1000;
    // JavaScript executes atomically: no animation frame can change the canvas
    // between reading its actual elapsed state and encoding its existing pixels.
    const sceneElapsedSeconds = canvas.dataset.elapsed === undefined ? null : Number(canvas.dataset.elapsed);
    const dataUrl = mode === "canvas" ? canvas.toDataURL("image/png") : null;
    return {
      secondsSinceFirstPaint,
      latestPaintSeconds: (run.paints.at(-1) - firstPaint) / 1000,
      sceneElapsedSeconds,
      canvasOpacity: getComputedStyle(canvas).opacity,
      beat: canvas.dataset.beat ?? null,
      pointerFocus: canvas.dataset.focus === undefined ? null : Number(canvas.dataset.focus),
      transition: canvas.dataset.transition === undefined ? null : Number(canvas.dataset.transition),
      canvasEncodedSeconds: dataUrl ? (performance.now() - firstPaint) / 1000 : null,
      dataUrl,
    };
  }, { firstPaint: start.firstPaint, mode });
  const { dataUrl, canvasEncodedSeconds, ...before } = sampled;
  const buffer = mode === "canvas"
    ? Buffer.from(dataUrl.split(",")[1], "base64")
    : await page.locator(".editorial-home__visual").screenshot({ path: file, type: "png" });
  if (mode === "canvas") await writeFile(file, buffer);
  const after = canvasEncodedSeconds ?? await elapsedSincePaint(page, start);
  return {
    buffer, targetSeconds, ...before,
    captureMode: mode,
    pixelSource: mode === "canvas" ? "Existing raw canvas pixels; CSS opacity, fallback image, and rail are not represented" : "Rendered panel including CSS opacity, fallback image, and rail",
    captureCompletedSeconds: after,
    screenshotCompletedSeconds: mode === "screenshot" ? after : null,
    latenessMs: (before.secondsSinceFirstPaint - targetSeconds) * 1000,
    captureDurationMs: (after - before.secondsSinceFirstPaint) * 1000,
    screenshotDurationMs: mode === "screenshot" ? (after - before.secondsSinceFirstPaint) * 1000 : null,
  };
}

/** One review sheet assembled from measured quarter/midpoint/seam captures. */
async function combineReports(args) {
  const reportPath = path.join(args.out, "combined-motion-strip-report.json");
  await requireNewReport(reportPath);
  await mkdir(args.out, { recursive: true });
  const checkpoints = ["quarter", "midpoint", "reset-before", "reset-after"];
  const frames = [];
  for (const file of args.reports.split(",")) {
    const report = JSON.parse(await readFile(file, "utf8"));
    for (const [scene, result] of Object.entries(report.scenes)) {
      for (const label of checkpoints) {
        const capture = result.visual?.captures.find((item) => item.label === label);
        if (!capture) throw new Error(`${file} is missing ${scene}/${label}`);
        const source = path.resolve(path.dirname(file), capture.file);
        frames.push({
          scene, width: report.viewport.viewport.width, label, source,
          sceneElapsedSeconds: capture.sceneElapsedSeconds,
          secondsSinceFirstPaint: capture.secondsSinceFirstPaint,
          captureMode: capture.captureMode,
          base64: (await readFile(source)).toString("base64"),
        });
      }
    }
  }
  const { browser, ...launch } = await launchBrowser();
  try {
    const width = 150;
    const height = 240;
    const page = await browser.newPage({
      viewport: { width: args.columns * (width + 8) + 16, height: Math.ceil(frames.length / args.columns) * (height + 38) + 16 },
      deviceScaleFactor: 1,
    });
    await page.setContent(`
      <style>
        body { margin: 8px; background: #f2f0eb; font: 10px ui-monospace, monospace; }
        .grid { display: grid; grid-template-columns: repeat(${args.columns}, ${width}px); gap: 8px; }
        figure { margin: 0; }
        img { display: block; width: ${width}px; height: ${height}px; object-fit: contain; background: white; }
        figcaption { text-align: center; padding: 3px 0; }
      </style>
      <div class="grid">${frames.map((frame) => `<figure>
        <img src="data:image/png;base64,${frame.base64}" />
        <figcaption>${frame.scene} · ${frame.width}px · ${frame.label}<br />scene ${(frame.sceneElapsedSeconds ?? frame.secondsSinceFirstPaint).toFixed(3)}s</figcaption>
      </figure>`).join("")}</div>
    `);
    await page.locator("img").evaluateAll((images) => Promise.all(images.map((image) => image.decode())));
    const sheet = "combined-motion-strip.png";
    await page.screenshot({ path: path.join(args.out, sheet), fullPage: true });
    await writeFile(reportPath, `${JSON.stringify({
      sheet, browser: launch, sourceReports: args.reports.split(","),
      pixelSource: "Existing captures assembled without rerendering; raw canvas frames exclude CSS opacity, fallback image, and rail",
      frames: frames.map(({ base64: _base64, ...frame }) => frame),
    }, null, 2)}\n`);
    process.stdout.write(`Combined ${frames.length} measured frames: ${path.join(args.out, sheet)}\n`);
  } finally {
    await browser.close();
  }
}

async function main() {
  const args = parseArgs(process.argv, {
    url: "http://localhost:3001", scene: "icarus", frames: 14, step: 1,
    columns: 7, out: "audit-artifacts/scene-strips", width: 1440, height: 900,
    maxLatenessMs: 150, captureMode: "screenshot", reports: "",
  });
  if (![args.frames, args.columns, args.width, args.height].every(Number.isInteger)) {
    throw new Error("--frames, --columns, --width, and --height must be integers");
  }
  if (args.reports) return combineReports(args);
  if (!["screenshot", "canvas"].includes(args.captureMode)) throw new Error("--captureMode must be screenshot or canvas");
  args.scene = args.scene.toLowerCase();
  const prefix = `${args.scene}-${args.width}x${args.height}`;
  const reportPath = path.join(args.out, `${prefix}-report.json`);
  await requireNewReport(reportPath);
  await mkdir(args.out, { recursive: true });
  const { browser, ...launch } = await launchBrowser();
  try {
    const context = await browser.newContext(contextOptions(args.width, args.height));
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await installPaintAudit(page);
    await page.goto(args.url, { waitUntil: "domcontentloaded" });
    const cycle = await discoverScenes(page);
    if (!cycle.includes(args.scene)) throw new Error(`Unknown scene ${args.scene}; available: ${cycle.join(", ")}`);
    const start = await restartScene(page, args.scene);
    const frames = [];
    const failures = [];
    for (let i = 0; i < args.frames; i += 1) {
      const file = `${prefix}-${String(i).padStart(2, "0")}.png`;
      const frame = await capturePanel(page, start, i * args.step, path.join(args.out, file), args.captureMode);
      frames.push({ ...frame, file, base64: frame.buffer.toString("base64") });
      if (frame.latenessMs > args.maxLatenessMs) failures.push(`Frame ${i} was ${frame.latenessMs.toFixed(1)}ms late`);
      process.stdout.write(`${prefix}: target=${frame.targetSeconds.toFixed(2)}s actual=${frame.secondsSinceFirstPaint.toFixed(2)}s\n`);
    }
    const panel = await page.locator(".editorial-home__visual").boundingBox();
    const thumbWidth = 190;
    const thumbHeight = Math.round(panel.height / panel.width * thumbWidth);
    const sheet = await context.newPage();
    await sheet.setViewportSize({
      width: args.columns * (thumbWidth + 8) + 16,
      height: Math.ceil(frames.length / args.columns) * (thumbHeight + 40) + 16,
    });
    await sheet.setContent(`
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <style>
        body { margin: 8px; background: #f2f0eb; font: 11px ui-monospace, monospace; }
        .grid { display: grid; grid-template-columns: repeat(${args.columns}, ${thumbWidth}px); gap: 8px; }
        figure { margin: 0; }
        img { display: block; width: ${thumbWidth}px; height: ${thumbHeight}px; border: 1px solid #d5d0c6; }
        figcaption { text-align: center; padding-top: 3px; }
      </style>
      <div class="grid">${frames.map((frame) => `<figure>
        <img src="data:image/png;base64,${frame.base64}" />
        <figcaption>target ${frame.targetSeconds.toFixed(2)}s / actual ${frame.secondsSinceFirstPaint.toFixed(2)}s</figcaption>
      </figure>`).join("")}</div>
    `);
    await sheet.locator("img").evaluateAll((images) => Promise.all(images.map((image) => image.decode())));
    const sheetFile = `${prefix}-strip.png`;
    await sheet.screenshot({ path: path.join(args.out, sheetFile), fullPage: true });
    failures.push(...errors.map((error) => `Browser error: ${error}`));
    const report = {
      url: args.url, scene: args.scene, cycle, viewport: contextOptions(args.width, args.height),
      browser: launch, start, panel, sheet: sheetFile, timingBasis: "first canvas fillRect for the selected instance",
      maxLatenessMs: args.maxLatenessMs, captureMode: args.captureMode,
      frames: frames.map(({ buffer: _buffer, base64: _base64, ...frame }) => frame),
      errors, failures, passed: failures.length === 0,
    };
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    process.stdout.write(`sheet: ${path.join(args.out, sheetFile)}; report: ${reportPath}\n`);
    if (failures.length) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(`${error.stack ?? error}\n`);
    process.exitCode = 1;
  });
}
