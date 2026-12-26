#!/usr/bin/env node
/* global window, HTMLCanvasElement, WebGLRenderingContext, WebGL2RenderingContext, performance, PerformanceObserver, MutationObserver */
/**
 * Demand-rendered 3D interaction and lifecycle evidence for the single
 * Agamemnon shell at /agamemnon/.
 *
 * The portrait audit samples a looping 2D painter. This viewer instead exposes
 * its orbit camera and render counter, and should render only in response to an
 * input, layout change, or restoration. Capture WebGL through real screenshots;
 * toDataURL does not preserve the cleared WebGL drawing buffer.
 *
 * node scripts/agamemnon-3d-audit.mjs --url http://127.0.0.1:3000/agamemnon/ \
 *   --out audit-artifacts/agamemnon-realism/browser/<pass>
 * --pass all runs interaction, lifecycle, genuine unmount/remount (client
 *   navigation away and back), context loss and no-JS/no-WebGL fallbacks.
 * --pass composition measures the shell layout, containment, contrast and
 *   noindex at the four widths and captures full-page and stage screenshots.
 * --pass routes checks the retired /field/ URLs are real 404s in an export and
 *   that the development route stays out of the sitemap.
 * --pass reference screens the canonical illustration (?finish=reference) and
 *   compares it with the canonical poster: the halftone finish's calibration.
 * --pass network inventories one cold load per width (no screenshots).
 * --pass visibility repeats only the owned native-window acceptance.
 * --pass detail completes construction, then captures matching full-figure
 *   views, available-zoom/detail-focus views and projected part crops at
 *   --dpr. --regions reads world-space part boxes from agamemnon-inventory.mjs.
 * --pass performance measures startup, sustained drag/zoom frame cost,
 *   input-to-draw, uploads, draw calls and long tasks without screenshots.
 * --pass motion records native keyboard orbits before/after complete view,
 *   including manual reset. It is visual motion evidence, not a pacing test.
 */

import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout } from "node:timers";
import { chromium } from "playwright";
import sharp from "sharp";
import { contextOptions, launchBrowser, parseArgs, requireNewReport } from "./scene-strip.mjs";

const PASSES = ["all", "composition", "routes", "reference", "visibility", "detail", "performance", "network", "motion"];
const args = parseArgs(process.argv, {
  url: "http://127.0.0.1:3000/agamemnon/",
  out: "audit-artifacts/agamemnon-realism/browser/agamemnon-3d-dev",
  idleMs: 1000,
  headless: "yes",
  widths: "320,390,768,1440",
  nativeVisibility: "no",
  pass: "all",
  transport: "Unspecified local server",
  dpr: 2,
  regions: "none",
  runs: 3,
  throttle: 4,
  quality: "default",
  finish: "default",
});
if (!["yes", "no"].includes(args.headless)) throw new Error("--headless must be yes or no");
if (!["yes", "no"].includes(args.nativeVisibility)) throw new Error("--nativeVisibility must be yes or no");
if (!PASSES.includes(args.pass)) throw new Error(`--pass must be one of ${PASSES.join(", ")}`);
if (![1, 2, 3].includes(args.dpr)) throw new Error("--dpr must be 1, 2 or 3");
if (!["default", "compact", "detailed"].includes(args.quality)) throw new Error("--quality must be default, compact or detailed");
if (!["default", "halftone", "pbr"].includes(args.finish)) throw new Error("--finish must be default, halftone or pbr");
const reportPath = path.join(args.out, "report.json");
await requireNewReport(reportPath);
await mkdir(args.out, { recursive: true });

const selectors = {
  main: ".agamemnon-home",
  copy: ".agamemnon-home__copy",
  canvas: ".agamemnon-3d-canvas",
  stage: ".agamemnon-stage",
  panel: ".agamemnon-panel",
  rail: ".agamemnon-rail",
  poster: ".agamemnon-poster",
  focusGroup: ".agamemnon-viewer__focus",
  focusButtons: ".agamemnon-viewer__focus [data-detail-focus]",
  /** An in-site prose link: following it unmounts the shell without a reload. */
  internalLink: '.agamemnon-home__prose a[href*="/projects/"]',
};
const requestedWidths = args.widths.split(",").map(Number);
if (!requestedWidths.length || requestedWidths.some((width) => ![320, 390, 768, 1440].includes(width)) || new Set(requestedWidths).size !== requestedWidths.length) throw new Error("--widths must select distinct target widths: 320,390,768,1440");
const viewports = [[320, 568], [390, 844], [768, 1024], [1440, 900]].filter(([width]) => requestedWidths.includes(width));
/** The audited route, carrying only the audit-only quality and finish overrides. */
const viewerUrl = () => {
  const url = new URL(args.url);
  if (args.quality !== "default") url.searchParams.set("quality", args.quality);
  if (args.finish !== "default") url.searchParams.set("finish", args.finish);
  return url.href;
};
const report = {
  kind: "Single Agamemnon shell: interactive 3D viewer, orbit/zoom/reset, demand rendering and lifecycle",
  url: viewerUrl(),
  transport: args.transport,
  createdAt: new Date().toISOString(),
  settings: { pass: args.pass, idleMs: args.idleMs, widths: requestedWidths, deviceScaleFactor: ["detail", "performance"].includes(args.pass) ? args.dpr : 1, quality: args.quality, finish: args.finish, headless: args.headless === "yes", nativeVisibility: args.nativeVisibility === "yes" || args.pass === "visibility", selectors },
  method: "Camera/render observables from canvas datasets; screenshots from browser compositor. No continuous-animation FPS requirement or WebGL pixel readback.",
  viewports: {},
  fallbacks: [],
  failures: [],
  unverified: [],
};

function diagnostics(page, { noJavaScript = false, injectedWebGlFailure = false } = {}) {
  const result = { pageErrors: [], consoleErrors: [], failedRequests: [], keyboardRequests: [], sculptureRequests: [], crashes: [], expectedDiagnostics: [] };
  page.on("pageerror", (error) => result.pageErrors.push(error.message));
  page.on("crash", () => result.crashes.push({ at: new Date().toISOString(), url: page.url() }));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const item = { text: message.text(), location: message.location() };
    const expectedContextFailure = injectedWebGlFailure && /^(?:THREE\.WebGLRenderer: ){1,2}(?:Error creating WebGL context\.?|A WebGL context could not be created\.?)$/.test(item.text);
    const faviconProbe = noJavaScript && item.location.url && new URL(item.location.url).pathname === "/favicon.ico" && item.text.includes("status of 404");
    if (expectedContextFailure || faviconProbe) {
      result.expectedDiagnostics.push({ ...item, reason: expectedContextFailure ? "Deliberately injected unavailable WebGL context" : "Chrome automatic favicon probe during no-JavaScript run" });
    } else result.consoleErrors.push(item);
  });
  page.on("request", (request) => {
    const pathname = new URL(request.url()).pathname;
    if (/\/fields\/keyboard-preview[^/]*$/.test(pathname)) result.keyboardRequests.push(request.url());
    const role = assetRole(pathname, request.resourceType());
    if (["sculpture-manifest", "sculpture-mesh", "sculpture-texture", "voxel-field"].includes(role)) result.sculptureRequests.push({ role, path: pathname });
  });
  page.on("requestfailed", (request) => {
    const item = { url: request.url(), reason: request.failure()?.errorText, resourceType: request.resourceType() };
    if (noJavaScript && item.resourceType === "script" && item.reason === "csp" && new URL(item.url).pathname.includes("/_next/static/")) {
      result.expectedDiagnostics.push({ ...item, reason: "Next.js script intentionally blocked by javaScriptEnabled:false" });
    } else result.failedRequests.push(item);
  });
  page.on("response", (response) => {
    if (response.status() >= 400) result.failedRequests.push({ url: response.url(), status: response.status(), resourceType: response.request().resourceType() });
  });
  return result;
}

async function settleDocument(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const main = document.querySelector(".agamemnon-home");
    if (main) await Promise.all(main.getAnimations({ subtree: true }).map((animation) => animation.finished.catch(() => {})));
  });
}

async function installInteractionJournal(page) {
  await page.addInitScript(() => {
    window.agamemnon3dAuditEvents = [];
    const record = (event) => {
      const viewerInput = event.target?.classList?.contains("agamemnon-3d-canvas");
      const target = typeof event.target?.className === "string" ? event.target.className : event.target?.nodeName;
      window.agamemnon3dAuditEvents.push({ type: event.type, at: performance.now(), trusted: event.isTrusted, viewerInput,
        target, key: event.key, pointerType: event.pointerType, buttons: event.buttons,
        deltaX: event.deltaX, deltaY: event.deltaY,
        width: window.innerWidth, height: window.innerHeight, visualScale: window.visualViewport?.scale, hidden: document.hidden });
      if (window.agamemnon3dAuditEvents.length > 1000) window.agamemnon3dAuditEvents.shift();
    };
    for (const name of ["keydown", "pointerdown", "pointermove", "pointerup", "pointercancel", "wheel", "touchstart", "touchmove", "touchend", "resize", "scroll", "visibilitychange"]) window.addEventListener(name, record, { capture: true, passive: true });
    window.visualViewport?.addEventListener("resize", record, { passive: true });
    const owners = new WeakMap();
    window.agamemnon3dAuditResources = [];
    const kinds = [["Buffer", "buffers"], ["Program", "programs"], ["Texture", "textures"], ["VertexArray", "vertexArrays"]];
    const owner = (context) => {
      if (!context.canvas?.classList?.contains("agamemnon-3d-canvas")) return null;
      let value = owners.get(context);
      if (!value) {
        value = { canvas: context.canvas, kinds: Object.fromEntries(kinds.map(([, key]) => [key, { created: 0, deleted: 0, live: new Set() }])) };
        owners.set(context, value);
        window.agamemnon3dAuditResources.push(value);
      }
      return value;
    };
    for (const prototype of [typeof WebGLRenderingContext === "undefined" ? null : WebGLRenderingContext.prototype, typeof WebGL2RenderingContext === "undefined" ? null : WebGL2RenderingContext.prototype]) {
      if (!prototype) continue;
      for (const [suffix, key] of kinds) {
        const create = prototype[`create${suffix}`];
        const remove = prototype[`delete${suffix}`];
        if (typeof create !== "function" || typeof remove !== "function") continue;
        prototype[`create${suffix}`] = function (...args) {
          const resource = create.apply(this, args);
          const tracked = owner(this)?.kinds[key];
          if (tracked && resource) { tracked.created += 1; tracked.live.add(resource); }
          return resource;
        };
        prototype[`delete${suffix}`] = function (resource) {
          const tracked = owner(this)?.kinds[key];
          if (tracked?.live.has(resource)) { tracked.deleted += 1; tracked.live.delete(resource); }
          return remove.call(this, resource);
        };
      }
    }
  });
}

async function resources(page, retired = false) {
  return page.evaluate(({ selector, retired }) => {
    const canvas = retired ? window.agamemnonAuditRetiredCanvas : document.querySelector(selector);
    return (window.agamemnon3dAuditResources ?? []).filter((owner) => owner.canvas === canvas).map((owner) => ({
      connected: owner.canvas.isConnected,
      // getContext returns the canvas's existing WebGL2 context; it never creates one here.
      contextLost: owner.canvas.getContext("webgl2")?.isContextLost() ?? null,
      dataset: { ...owner.canvas.dataset },
      kinds: Object.fromEntries(Object.entries(owner.kinds).map(([key, value]) => [key, { created: value.created, deleted: value.deleted, live: value.live.size }])),
    }));
  }, { selector: selectors.canvas, retired });
}

/**
 * Released means: every geometry/instance buffer and vertex array was deleted
 * natively, the renderer reported no retained geometry or texture when the
 * viewer publishes `retainedGeometries`/`retainedTextures`, and the context is
 * lost, which frees three.js's internal fallback textures and programs that
 * `renderer.dispose()` does not delete one by one.
 */
const released = (owners) => owners.length > 0 && owners.every((owner) => owner.kinds.buffers.live === 0
  && owner.kinds.vertexArrays.live === 0 && owner.contextLost === true
  && ["retainedGeometries", "retainedTextures"].every((key) => owner.dataset[key] === undefined || owner.dataset[key] === "0"));

async function waitForViewer(page) {
  await page.locator(selectors.canvas).waitFor({ state: "attached" });
  await page.locator(selectors.stage).evaluate((stage) => stage.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForFunction((selector) => {
    const canvas = document.querySelector(selector);
    return canvas?.dataset.ready === "true" && !["loading", "hidden", "offscreen", "error", "disposed"].includes(canvas.dataset.motion);
  }, selectors.canvas);
  await settleDocument(page);
  await waitForDraw(page);
}

async function waitForDraw(page) {
  await page.waitForFunction((selector) => {
    const canvas = document.querySelector(selector);
    if (canvas?.dataset.pendingRaf !== "0" || canvas.dataset.motion !== "idle" || canvas.dataset.ready !== "true") return false;
    // A ResizeObserver may not have queued its draw yet when setViewportSize
    // resolves. Require the backing buffer and published projection to match
    // the current host before measuring the next camera interaction.
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.floor(canvas.parentElement.clientWidth * ratio);
    const height = Math.floor(canvas.parentElement.clientHeight * ratio);
    const camera = JSON.parse(canvas.dataset.camera ?? "{}");
    const aspect = camera.view?.enabled ? camera.view.width / camera.view.height : camera.aspect;
    return canvas.width === width && canvas.height === height && Math.abs(aspect - width / height) < 1e-6;
  }, selectors.canvas);
}

async function snapshot(page) {
  return page.evaluate((selected) => {
    const canvas = document.querySelector(selected.canvas);
    const dataset = canvas ? { ...canvas.dataset } : null;
    let camera = null;
    let cameraParseError = null;
    try { camera = dataset?.camera ? JSON.parse(dataset.camera) : null; }
    catch (error) { cameraParseError = error.message; }
    const numeric = (...names) => {
      const value = names.map((name) => dataset?.[name] ?? camera?.[name]).find((item) => item !== undefined);
      return value === undefined || value === "" ? null : Number(value);
    };
    const geometry = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, display: style.display, visibility: style.visibility, opacity: style.opacity };
    };
    return {
      exists: !!canvas,
      ready: dataset?.ready,
      motion: dataset?.motion,
      disposed: dataset?.disposed,
      renders: numeric("renders", "renderCount"),
      azimuth: numeric("azimuth", "yaw"),
      polar: numeric("polar", "pitch"),
      distance: numeric("distance", "zoom"),
      revealed: numeric("revealed"),
      total: numeric("total"),
      revealedArea: numeric("revealedArea"),
      totalArea: numeric("totalArea"),
      coverage: numeric("coverage"),
      quality: dataset?.quality,
      detailFocus: dataset?.detailFocus,
      progress: (() => {
        const progress = document.querySelector(".agamemnon-viewer__progress");
        return progress ? { value: progress.value, max: progress.max, label: progress.getAttribute("aria-label") } : null;
      })(),
      documentHidden: document.hidden,
      documentVisibility: document.visibilityState,
      browserViewport: { width: window.innerWidth, height: window.innerHeight, visualScale: window.visualViewport?.scale, visualWidth: window.visualViewport?.width, visualHeight: window.visualViewport?.height },
      camera,
      cameraParseError,
      host: geometry(".agamemnon-viewer"),
      stage: geometry(selected.stage),
      panel: geometry(selected.panel),
      canvasGeometry: geometry(selected.canvas),
      status: document.querySelector(".agamemnon-viewer__status")?.textContent,
      railText: document.querySelector(selected.rail)?.textContent,
      canvasLabel: canvas?.getAttribute("aria-label"),
      error: dataset?.error,
      dataset,
    };
  }, selectors);
}

function sameCamera(a, b, tolerance = 1e-5) {
  return ["azimuth", "polar", "distance"].every((key) => Number.isFinite(a[key]) && Number.isFinite(b[key]) && Math.abs(a[key] - b[key]) <= tolerance);
}
function sameTarget(a, b, tolerance = 1e-5) {
  const before = a.camera?.target ?? a.target;
  const after = b.camera?.target ?? b.target;
  return before?.length === 3 && after?.length === 3 && before.every((value, axis) => Number.isFinite(value) && Math.abs(value - after[axis]) <= tolerance);
}

const angleDifference = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
/** Mixed cell sizes publish area-weighted coverage; uniform cells use counts. */
const coverageConsistent = (state) => {
  const { revealedArea, totalArea } = state;
  if (Number.isFinite(revealedArea) && Number.isFinite(totalArea) && totalArea > 0) return Math.abs(state.coverage - revealedArea / totalArea) <= 1e-4;
  return Math.abs(state.coverage - state.revealed / state.total) <= 1e-4;
};
const areaProgressConsistent = (state) => [state.revealedArea, state.totalArea, state.coverage].every(Number.isFinite)
  && state.totalArea > 0 && state.revealedArea >= 0 && state.revealedArea <= state.totalArea + 1e-6
  && Number.isInteger(state.revealed) && Number.isInteger(state.total) && state.revealed >= 0 && state.revealed <= state.total
  && coverageConsistent(state) && (state.ready !== "true" || state.dataset?.discovery === "complete" || (!!state.progress?.label
    && Math.abs(state.progress.value - state.revealedArea) <= 1e-4
    && Math.abs(state.progress.max - state.totalArea) <= 1e-4));
const constructionRetained = (before, after, { unchanged = false } = {}) => before.dataset?.instance === after.dataset?.instance
  && before.quality === after.quality && before.total === after.total
  && Math.abs(before.totalArea - after.totalArea) <= 1e-6
  && (unchanged ? before.revealed === after.revealed && Math.abs(before.revealedArea - after.revealedArea) <= 1e-6
    : after.revealed >= before.revealed && after.revealedArea + 1e-6 >= before.revealedArea)
  && areaProgressConsistent(after);
const addCheck = (result, name, passed, observation) => {
  result.checks.push({ name, passed: !!passed, ...observation });
  if (!passed) result.failures.push(name);
};
/** Contract budgets for the continuous mesh; the voxel viewer used cube ceilings. */
const MESH_BUDGETS = { compact: { triangles: 60000, draws: 8 }, detailed: { triangles: 120000, draws: 8 } };
function initialMeshEvidence(result, state, width) {
  const expectedQuality = args.quality === "default" ? width < 1024 ? "compact" : "detailed" : args.quality;
  const budget = MESH_BUDGETS[state.quality] ?? { triangles: 0, draws: 0 };
  const triangles = Number(state.dataset.triangles);
  const draws = Number(state.dataset.draws);
  addCheck(result, "The mounted mesh profile matches the requested selection and its triangle/draw budgets", state.quality === expectedQuality && triangles > 0 && triangles <= budget.triangles && draws > 0 && draws <= budget.draws, { expectedQuality, budget, triangles, draws, initial: state });
  addCheck(result, "Surface discovery publishes finite source-area-weighted coverage and a named progress element", areaProgressConsistent(state) && state.total >= 16 && state.total <= 4096 && state.revealed > 0, { initial: state });
  if (state.dataset?.discovery === "complete") addCheck(result, "Complete mode exposes every source patch", state.coverage === 1 && state.revealed === state.total, { initial: state });
  else addCheck(result, "Normal motion starts with a partial surface discovery", state.revealed < state.total && state.coverage < 1, { initial: state });
  addCheck(result, "A temporary fixture is labelled as one in the rail and canvas name", state.dataset.status !== "fixture" || ((/fixture/i.test(state.railText ?? "") && /not the sculpture/i.test(state.railText ?? "")) && /not the finished sculpture/i.test(state.canvasLabel ?? "")), { status: state.dataset.status, railText: state.railText, canvasLabel: state.canvasLabel });
  addCheck(result, "The viewer publishes separate finite preparation and first-draw timings", ["prepareMs", "firstDrawMs"].every((key) => state.dataset?.[key] !== undefined && Number.isFinite(Number(state.dataset[key])) && Number(state.dataset[key]) >= 0), { prepareMs: state.dataset?.prepareMs, firstDrawMs: state.dataset?.firstDrawMs });
}

async function idleEvidence(page, label, result) {
  const active = await snapshot(page);
  if (!active.documentHidden && active.motion === "idle") {
    // Drain layout/ResizeObserver delivery after screenshots or media changes;
    // the measured idle interval itself remains free of screenshots and input.
    await page.evaluate(() => new Promise((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve))));
    await waitForDraw(page);
  }
  const journalStart = await page.evaluate(() => performance.now());
  const before = await snapshot(page);
  await page.waitForTimeout(args.idleMs);
  const after = await snapshot(page);
  const events = await page.evaluate((since) => (window.agamemnon3dAuditEvents ?? []).filter((event) => event.at >= since), journalStart);
  const observed = { intervalMs: args.idleMs, before, after, events };
  addCheck(result, label, sameCamera(before, after) && before.renders === after.renders && constructionRetained(before, after, { unchanged: true }) && after.dataset?.pendingRaf === "0", observed);
  return observed;
}

async function cameraChange(page, operation) {
  const before = await snapshot(page);
  await operation();
  await page.waitForFunction(({ selector, before }) => {
    const data = document.querySelector(selector)?.dataset;
    if (!data) return false;
    const camera = data.camera ? JSON.parse(data.camera) : null;
    const keys = [["azimuth", "yaw"], ["polar", "pitch"], ["distance", "zoom"]];
    return keys.some((names, index) => {
      const value = names.map((name) => data[name] ?? camera?.[name]).find((item) => item !== undefined);
      return value !== undefined && Math.abs(Number(value) - [before.azimuth, before.polar, before.distance][index]) > 1e-5;
    });
  }, { selector: selectors.canvas, before }, { timeout: 5000 });
  await waitForDraw(page);
  return { before, after: await snapshot(page) };
}

async function screenshotCanvas(page, filename) {
  const file = path.join(args.out, filename);
  await page.locator(selectors.canvas).screenshot({ path: file });
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const statistics = await sharp(file).stats();
  return {
    file: filename,
    width: info.width,
    height: info.height,
    pixelSha256: createHash("sha256").update(data).digest("hex"),
    channelDeviation: statistics.channels.slice(0, 3).map((channel) => channel.stdev),
    camera: await snapshot(page),
  };
}

async function keyboardViews(page, width, result) {
  const canvas = page.locator(selectors.canvas);
  await canvas.focus();
  await page.keyboard.press("Home");
  await waitForDraw(page);
  const front = await snapshot(page);
  const keyboardHint = await page.locator(".agamemnon-viewer__instructions").innerText();
  addCheck(result, "Keyboard focus exposes visible orbit, zoom and reset guidance", /Arrows rotate/.test(keyboardHint) && /zoom/.test(keyboardHint) && /Home resets/.test(keyboardHint) && !/Drag to rotate/.test(keyboardHint), { keyboardHint });
  const frontCapture = await screenshotCanvas(page, `${width}-front.png`);
  const rotateUntil = async (radians) => {
    let observed = await snapshot(page);
    let steps = 0;
    while (angleDifference(observed.azimuth, front.azimuth) < radians - 0.10 && steps < 80) {
      const rotated = await cameraChange(page, () => page.keyboard.press("ArrowRight"));
      observed = rotated.after;
      steps += 1;
    }
    return { steps, observed, angleFromFront: angleDifference(observed.azimuth, front.azimuth) };
  };
  const side = await rotateUntil(Math.PI / 2);
  const sideCapture = await screenshotCanvas(page, `${width}-side.png`);
  const back = await rotateUntil(Math.PI);
  const backCapture = await screenshotCanvas(page, `${width}-back.png`);
  if (front.dataset?.discovery === "complete") {
    addCheck(result, "Orbiting through side and back retains the completed sculpture", [front, side.observed, back.observed].every((state) => state.coverage === 1 && state.revealed === state.total && areaProgressConsistent(state)) && constructionRetained(front, side.observed, { unchanged: true }) && constructionRetained(side.observed, back.observed, { unchanged: true }), { front, side, back });
  } else {
    addCheck(result, "Orbiting discovers additional source surfaces while retaining earlier patches", front.revealed > 0 && front.revealed < front.total && side.observed.revealed >= front.revealed && back.observed.revealed > front.revealed && constructionRetained(front, side.observed) && constructionRetained(side.observed, back.observed) && [front, side.observed, back.observed].every((state) => state.coverage > 0 && state.coverage <= 1 && areaProgressConsistent(state)), { front, side, back });
  }
  await idleEvidence(page, "A held back angle neither discovers surfaces nor renders while idle", result);
  const vertical = await cameraChange(page, () => page.keyboard.press("ArrowUp"));
  const down = await cameraChange(page, () => page.keyboard.press("ArrowDown"));
  const left = await cameraChange(page, () => page.keyboard.press("ArrowLeft"));
  const plus = await cameraChange(page, () => page.keyboard.press("+"));
  const minus = await cameraChange(page, () => page.keyboard.press("-"));
  await page.keyboard.press("Home");
  await waitForDraw(page);
  const home = await snapshot(page);
  addCheck(result, "Keyboard arrows orbit horizontally and vertically", side.steps > 0 && Math.abs(side.angleFromFront - Math.PI / 2) <= 0.35 && Math.abs(back.angleFromFront - Math.PI) <= 0.35 && vertical.before.polar !== vertical.after.polar && down.before.polar !== down.after.polar && left.before.azimuth !== left.after.azimuth,
    { front, side, back, vertical, down, left });
  addCheck(result, "Keyboard plus/minus zoom and Home resets", plus.after.distance < plus.before.distance && minus.after.distance > minus.before.distance && sameCamera(front, home), { plus, minus, home });
  addCheck(result, "Keyboard zoom retains all discovered cells and area at the fixed quality", constructionRetained(plus.before, plus.after) && constructionRetained(minus.before, minus.after), { plus, minus });
  addCheck(result, "Home preserves the accumulated sculpture", constructionRetained(minus.after, home) && (discoveryMode(home) === "complete" ? home.revealed === home.total : home.revealed > front.revealed) && home.detailFocus === "figure", { discovery: discoveryMode(home), beforeHome: minus.after, home, initialPartial: front.revealed });
  await page.keyboard.press("Home");
  await waitForDraw(page);
  const repeatedHome = await snapshot(page);
  addCheck(result, "Repeating an already visited angle leaves construction unchanged", constructionRetained(home, repeatedHome, { unchanged: true }) && sameCamera(home, repeatedHome), { home, repeatedHome });
  const focus = await canvas.evaluate((element) => {
    const style = getComputedStyle(element);
    return { focused: document.activeElement === element, focusVisible: element.matches(":focus-visible"), outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth, outlineColor: style.outlineColor, role: element.getAttribute("role"), label: element.getAttribute("aria-label"), describedBy: element.getAttribute("aria-describedby") };
  });
  addCheck(result, "Viewer keyboard focus is named and visibly indicated", focus.focused && focus.focusVisible && focus.outlineStyle !== "none" && Number.parseFloat(focus.outlineWidth) > 0 && !!focus.label, { focus });
  addCheck(result, "Front, side and back screenshots contain distinct rendered sculpture views", new Set([frontCapture, sideCapture, backCapture].map((capture) => capture.pixelSha256)).size === 3 && [frontCapture, sideCapture, backCapture].every((capture) => capture.channelDeviation.some((value) => value > 2)), { captures: [frontCapture, sideCapture, backCapture] });
  result.captures = [frontCapture, sideCapture, backCapture];
  return front;
}

async function manualPointer(page, context, width, result) {
  const bounds = await page.locator(selectors.canvas).boundingBox();
  if (!bounds) throw new Error("3D canvas has no interaction bounds");
  const x = bounds.x + bounds.width * 0.5;
  const y = bounds.y + bounds.height * 0.5;
  const delta = Math.min(95, bounds.width * 0.24);
  if (width === 1440) {
    const orbit = await cameraChange(page, async () => {
      await page.mouse.move(x - delta, y);
      await page.mouse.down();
      await page.mouse.move(x + delta, y + 12, { steps: 8 });
      await page.mouse.up();
    });
    const zoom = await cameraChange(page, async () => {
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, -180);
    });
    addCheck(result, "Mouse drag orbits and wheel zooms", orbit.before.azimuth !== orbit.after.azimuth && zoom.after.distance < zoom.before.distance, { input: "Trusted mouse drag and wheel", orbit, zoom });
    addCheck(result, "Mouse orbit retains discovery and wheel zoom preserves count and area", constructionRetained(orbit.before, orbit.after) && constructionRetained(zoom.before, zoom.after), { orbit, zoom });
  } else {
    const session = await context.newCDPSession(page);
    try {
      const orbit = await cameraChange(page, async () => {
        await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x - delta, y, id: 1 }] });
        for (let index = 1; index <= 8; index += 1) await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - delta + delta * 2 * index / 8, y: y + index, id: 1 }] });
        await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      });
      const pinch = await cameraChange(page, async () => {
        await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x - 24, y, id: 1 }, { x: x + 24, y, id: 2 }] });
        for (let index = 1; index <= 6; index += 1) {
          const spread = 24 + index * 7;
          await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - spread, y, id: 1 }, { x: x + spread, y, id: 2 }] });
        }
        await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      });
      addCheck(result, "One-finger orbit and two-finger pinch work in a mobile touch context", orbit.before.azimuth !== orbit.after.azimuth && pinch.after.distance < pinch.before.distance, { input: "Trusted CDP touch drag and pinch", orbit, pinch });
      addCheck(result, "Touch orbit retains discovery and pinch preserves count and area", constructionRetained(orbit.before, orbit.after) && constructionRetained(pinch.before, pinch.after), { orbit, pinch });
    } finally {
      await session.detach();
    }
  }
  await pressAndDraw(page, "Home");
  await waitForDraw(page);
  const buttonZoom = await cameraChange(page, () => page.getByRole("button", { name: "Zoom in", exact: true }).click());
  const buttonZoomOut = await cameraChange(page, () => page.getByRole("button", { name: "Zoom out", exact: true }).click());
  await pressAndDraw(page, "Home");
  await waitForDraw(page);
  addCheck(result, "Named zoom buttons change distance in both directions", buttonZoom.after.distance < buttonZoom.before.distance && buttonZoomOut.after.distance > buttonZoomOut.before.distance, { buttonZoom, buttonZoomOut });
  addCheck(result, "Zoom buttons preserve discovered cells and area", constructionRetained(buttonZoom.before, buttonZoom.after) && constructionRetained(buttonZoomOut.before, buttonZoomOut.after), { buttonZoom, buttonZoomOut });
  const reset = await snapshot(page);
  addCheck(result, "Home shortcut preserves built cells instead of restarting construction", constructionRetained(buttonZoomOut.after, reset) && reset.detailFocus === "figure", { beforeReset: buttonZoomOut.after, reset });
}

async function resizeEvidence(page, width, height, result) {
  const before = await snapshot(page);
  const alternate = width < 1024 ? { width: 1440, height: 900 } : { width: 390, height: 844 };
  await page.setViewportSize(alternate);
  await waitForViewer(page);
  const resized = await snapshot(page);
  await page.setViewportSize({ width, height });
  await waitForViewer(page);
  const restored = await snapshot(page);
  addCheck(result, "Resizing across the quality breakpoint retains the mount, selected quality, discovery and focus", constructionRetained(before, resized) && constructionRetained(resized, restored) && before.detailFocus === resized.detailFocus && resized.detailFocus === restored.detailFocus && sameTarget(before, resized) && sameTarget(resized, restored), { before, alternate, resized, restored });
}

async function focusControlEvidence(page, width, height, result) {
  const readButtons = () => page.locator(selectors.focusButtons).evaluateAll((elements) => elements.map((element) => ({
    id: element.dataset.detailFocus, tag: element.tagName, type: element.getAttribute("type"),
    label: element.getAttribute("aria-label") || element.textContent.trim(), pressed: element.getAttribute("aria-pressed"),
    disabled: element.disabled, tabIndex: element.tabIndex, focused: document.activeElement === element,
    focusVisible: element.matches(":focus-visible"), outlineStyle: getComputedStyle(element).outlineStyle,
    outlineWidth: getComputedStyle(element).outlineWidth,
  })));
  const ids = ["helmet", "swordHand", "shield"];
  const group = await page.locator(selectors.focusGroup).evaluate((element) => ({ role: element.getAttribute("role"), label: element.getAttribute("aria-label") }));
  await pressAndDraw(page, "Home");
  await waitForDraw(page);
  const figure = await snapshot(page);
  const controls = await readButtons();
  addCheck(result, "Detail focus is a named group of three enabled native keyboard buttons with distinct names", group.role === "group" && !!group.label && controls.length === ids.length && ids.every((id) => controls.some((button) => button.id === id)) && new Set(controls.map((button) => button.label)).size === ids.length && controls.every((button) => button.tag === "BUTTON" && button.type === "button" && !!button.label && !button.disabled && button.tabIndex >= 0 && button.pressed === "false"), { group, controls });
  await page.getByRole("button", { name: "Zoom in", exact: true }).focus();
  await page.keyboard.press("Tab");
  const fullFigure = await page.locator("[data-fit-figure]").evaluate((button) => ({
    tag: button.tagName, type: button.getAttribute("type"), label: button.getAttribute("aria-label"),
    disabled: button.disabled, focused: document.activeElement === button,
    focusVisible: button.matches(":focus-visible"), outlineStyle: getComputedStyle(button).outlineStyle,
    outlineWidth: getComputedStyle(button).outlineWidth,
  }));
  await page.keyboard.press("Enter");
  await waitForDraw(page);
  const fitted = await snapshot(page);
  const fittedCamera = JSON.parse(fitted.dataset?.camera ?? "{}");
  addCheck(result, "Keyboard Enter fits the complete figure from a named native button with visible focus", fullFigure.tag === "BUTTON" && fullFigure.type === "button" && !!fullFigure.label && !fullFigure.disabled && fullFigure.focused && fullFigure.focusVisible && fullFigure.outlineStyle !== "none" && Number.parseFloat(fullFigure.outlineWidth) > 0 && fitted.detailFocus === "figure" && fittedCamera.framing === "figure" && constructionRetained(figure, fitted), { control: fullFigure, before: figure, fitted, fittedCamera });
  let before = fitted;
  for (const [index, id] of ids.entries()) {
    await page.keyboard.press("Tab");
    const keyboardFocus = (await readButtons()).find((button) => button.id === id);
    const key = index % 2 === 0 ? "Enter" : "Space";
    await page.keyboard.press(key);
    await waitForDraw(page);
    const selected = await snapshot(page);
    const pressed = await readButtons();
    addCheck(result, `Keyboard ${key} selects ${id} with a visible focus indicator and matching pressed state`, keyboardFocus?.focused && keyboardFocus.focusVisible && keyboardFocus.outlineStyle !== "none" && Number.parseFloat(keyboardFocus.outlineWidth) > 0 && selected.detailFocus === id && pressed.every((button) => button.pressed === (button.id === id ? "true" : "false")) && constructionRetained(before, selected), { keyboardFocus, key, before, selected, pressed });
    before = selected;
  }
  await resizeEvidence(page, width, height, result);
  const plus = await cameraChange(page, async () => {
    await focusCanvas(page);
    await page.keyboard.press("+");
  });
  const minus = await cameraChange(page, () => page.keyboard.press("-"));
  addCheck(result, "Detail zoom retains the selected part, quality and discovered area", plus.after.distance < plus.before.distance && minus.after.distance > minus.before.distance && [plus.after, minus.after].every((state) => state.detailFocus === "shield") && constructionRetained(plus.before, plus.after) && constructionRetained(minus.before, minus.after), { plus, minus });
  await page.keyboard.press("Home");
  await waitForDraw(page);
  const reset = await snapshot(page);
  const cleared = await readButtons();
  addCheck(result, "Keyboard Home exits detail focus, restores the opening composition and clears every pressed state", reset.detailFocus === "figure" && sameCamera(figure, reset) && sameTarget(figure, reset) && constructionRetained(minus.after, reset) && cleared.every((button) => button.pressed === "false"), { figure, beforeReset: minus.after, reset, controls: cleared });
}

async function reducedMotion(page, result) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator(selectors.canvas).focus();
  const orbit = await cameraChange(page, () => page.keyboard.press("ArrowRight"));
  addCheck(result, "Reduced motion retains deliberate manual orbit", !sameCamera(orbit.before, orbit.after), { orbit, media: await page.evaluate(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches) });
  addCheck(result, "A live reduced-motion preference completes source-area discovery immediately", orbit.after.coverage === 1 && orbit.after.revealed === orbit.after.total && orbit.after.dataset.reducedMotion === "true", { state: orbit.after });
  await idleEvidence(page, "Reduced-motion view has no idle renders or camera drift", result);
  await page.keyboard.press("Home");
  await waitForDraw(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
}

async function completeControlEvidence(page, result) {
  const before = await snapshot(page);
  const button = page.locator("[data-complete-sculpture]");
  const control = await button.evaluate((element) => ({ tag: element.tagName, type: element.getAttribute("type"), label: element.getAttribute("aria-label") || element.textContent.trim(), disabled: element.disabled }));
  if (!control.disabled) {
    await button.focus();
    await page.keyboard.press("Enter");
    await waitForDraw(page);
  }
  const after = await snapshot(page);
  addCheck(result, "The complete-sculpture button reveals every surface without changing camera or pixel finish", control.tag === "BUTTON" && control.type === "button" && /sculpture/i.test(control.label) && after.coverage === 1 && after.revealed === after.total && sameCamera(before, after) && sameTarget(before, after) && before.dataset.finish === after.dataset.finish && constructionRetained(before, after), { control, before, after });
}

async function offscreenLifecycle(page, result) {
  const before = await snapshot(page);
  await page.evaluate(() => {
    const spacer = document.createElement("div");
    spacer.id = "agamemnon-audit-scroll-spacer";
    spacer.style.height = "300vh";
    spacer.setAttribute("aria-hidden", "true");
    document.body.append(spacer);
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
  });
  try {
    await page.waitForFunction((selector) => document.querySelector(selector)?.dataset.motion === "offscreen", selectors.canvas);
    await idleEvidence(page, "A genuinely offscreen viewer performs no renders and holds the camera", result);
    await page.locator(selectors.stage).evaluate((stage) => stage.scrollIntoView({ block: "center", behavior: "instant" }));
    await waitForViewer(page);
    const resumed = await snapshot(page);
    addCheck(result, "Restoring a scrolled viewer keeps the same orbit camera", sameCamera(before, resumed) && resumed.ready === "true", { method: "Append a temporary blank spacer and actually scroll the viewport; no IntersectionObserver mocking", before, resumed });
  } finally {
    await page.evaluate(() => document.getElementById("agamemnon-audit-scroll-spacer")?.remove());
    await page.locator(selectors.stage).evaluate((stage) => stage.scrollIntoView({ block: "center", behavior: "instant" }));
  }
}

async function hiddenLifecycle(page, context, result) {
  const foreground = await snapshot(page);
  const second = await context.newPage();
  try {
    await second.goto("about:blank");
    await second.bringToFront();
    const hidden = await snapshot(page);
    if (!hidden.documentHidden) {
      const reason = "Normal Playwright launch: opening and foregrounding a second real tab did not mark the first document hidden. No synthetic document.hidden override was used.";
      if (args.nativeVisibility === "yes") result.observationLimits = [...(result.observationLimits ?? []), `${reason} A separate noDefaults/native-window pass follows.`];
      else result.unverified.push(`${reason} Run --nativeVisibility yes for the isolated native-window acceptance.`);
      return;
    }
    await page.waitForFunction((selector) => document.querySelector(selector)?.dataset.motion === "hidden", selectors.canvas);
    await idleEvidence(page, "A natively backgrounded tab performs no renders and holds the camera", result);
    await page.bringToFront();
    await waitForViewer(page);
    const resumed = await snapshot(page);
    addCheck(result, "Foregrounding a real tab preserves its orbit camera", sameCamera(foreground, resumed), { foreground, hidden, resumed });
  } finally {
    await second.close();
    await page.bringToFront();
  }
}

async function nativeWindowVisibility(width, height) {
  const result = { checks: [], failures: [], unverified: [], method: "Own temporary-profile Chrome, connected with public noDefaults:true; second real tab plus native Browser.setWindowBounds minimization. No document.hidden override or lifecycle freeze." };
  let chrome;
  let nativeBrowser;
  let profile;
  let session;
  let windowId;
  let page;
  let observed;
  let phase = "Launch owned native browser";
  try {
    let executable = process.env.CHROME_PATH ?? (process.platform === "darwin"
      ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "/usr/bin/google-chrome");
    try { await access(executable); } catch { executable = chromium.executablePath(); }
    profile = await mkdtemp(path.join(tmpdir(), "agamemnon-3d-native-visibility-"));
    chrome = spawn(executable, [
      `--user-data-dir=${profile}`, "--remote-debugging-port=0", "--no-first-run",
      "--no-default-browser-check", `--window-size=${width},${height}`, "about:blank",
    ], { stdio: "ignore" });
    let port;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      try {
        port = (await readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0];
        break;
      } catch {
        if (chrome.exitCode !== null) throw new Error(`Isolated Chrome exited with ${chrome.exitCode}`);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    if (!port) throw new Error("Isolated Chrome did not expose its local debugging port");
    nativeBrowser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { noDefaults: true });
    result.executable = executable;
    const context = nativeBrowser.contexts()[0];
    page = await context.newPage();
    await page.setViewportSize({ width, height });
    observed = diagnostics(page);
    await installInteractionJournal(page);
    session = await context.newCDPSession(page);
    const targetId = (await session.send("Target.getTargetInfo")).targetInfo.targetId;
    windowId = (await session.send("Browser.getWindowForTarget")).windowId;
    result.windowId = windowId;
    const foregroundWindow = async () => {
      await session.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } });
      await session.send("Target.activateTarget", { targetId });
      await page.bringToFront();
    };
    await page.goto(viewerUrl(), { waitUntil: "networkidle" });
    phase = "Initial visible viewer readiness";
    await foregroundWindow();
    await waitForViewer(page);
    await page.locator(selectors.canvas).focus();
    await cameraChange(page, () => page.keyboard.press("ArrowRight"));
    const foreground = await snapshot(page);
    const other = await context.newPage();
    await other.goto("about:blank");
    await other.bringToFront();
    phase = "First native minimization and hidden hold";
    await session.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "minimized" } });
    await page.waitForFunction(() => document.visibilityState === "hidden", null, { polling: 100, timeout: 5000 });
    await page.waitForFunction((selector) => document.querySelector(selector)?.dataset.motion === "hidden", selectors.canvas, { polling: 100, timeout: 5000 });
    const hidden = await snapshot(page);
    await idleEvidence(page, "Native minimized window holds camera, construction, render count and zero pending RAF", result);
    phase = "First native restore and visible viewer readiness";
    await foregroundWindow();
    await waitForViewer(page);
    const restored = await snapshot(page);
    addCheck(result, "Restoring the native window preserves its camera and accumulated sculpture", foreground.documentHidden === false && hidden.documentHidden === true && restored.documentHidden === false && sameCamera(foreground, restored) && restored.revealed === foreground.revealed, { foreground, hidden, restored });
    await page.evaluate(() => {
      const spacer = document.createElement("div");
      spacer.id = "agamemnon-audit-scroll-spacer";
      spacer.style.height = "300vh";
      document.body.append(spacer);
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
    });
    await page.waitForFunction((selector) => document.querySelector(selector)?.dataset.motion === "offscreen", selectors.canvas);
    const offscreen = await snapshot(page);
    await other.bringToFront();
    phase = "Independent offscreen plus native hidden hold";
    await session.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "minimized" } });
    await page.waitForFunction(() => document.visibilityState === "hidden", null, { polling: 100, timeout: 5000 });
    await page.waitForFunction((selector) => document.querySelector(selector)?.dataset.motion === "hidden", selectors.canvas, { polling: 100, timeout: 5000 });
    await idleEvidence(page, "Native hidden state also gates an independently offscreen viewer", result);
    phase = "Native restore while viewer remains independently offscreen";
    await foregroundWindow();
    await page.waitForFunction((selector) => document.visibilityState === "visible" && document.querySelector(selector)?.dataset.motion === "offscreen", selectors.canvas, { polling: 100, timeout: 5000 });
    const foregroundOffscreen = await snapshot(page);
    addCheck(result, "Foregrounding the native window does not bypass the offscreen gate", foregroundOffscreen.dataset?.pendingRaf === "0" && foregroundOffscreen.renders === offscreen.renders && sameCamera(foregroundOffscreen, offscreen) && foregroundOffscreen.revealed === offscreen.revealed, { offscreen, foregroundOffscreen });
    await page.evaluate(() => document.getElementById("agamemnon-audit-scroll-spacer")?.remove());
    phase = "Final visible viewer readiness";
    await waitForViewer(page);
    await other.close();
    result.diagnostics = observed;
    addCheck(result, "Native lifecycle has no unexpected page errors or failed resources", observed.pageErrors.length === 0 && observed.consoleErrors.length === 0 && observed.failedRequests.length === 0, { diagnostics: observed });
  } catch (error) {
    result.unverified.push(`Native visibility acceptance could not complete: ${error.stack || error.message}`);
    result.failure = { phase, message: error.message };
    if (page && !page.isClosed()) {
      try {
        result.failure.state = await snapshot(page);
        result.failure.events = await page.evaluate(() => window.agamemnon3dAuditEvents);
        if (session && windowId !== undefined) result.failure.windowBounds = (await session.send("Browser.getWindowBounds", { windowId })).bounds;
        const file = "native-visibility-failure.png";
        await page.screenshot({ path: path.join(args.out, file), fullPage: true });
        result.failure.file = file;
      } catch (diagnosticError) {
        result.failure.diagnosticError = diagnosticError.message;
      }
    }
    if (observed) result.diagnostics = observed;
  } finally {
    if (session && windowId !== undefined) {
      try { await session.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } }); } catch { /* The owned browser may already have exited. */ }
    }
    if (nativeBrowser) await nativeBrowser.close();
    if (chrome && chrome.exitCode === null) {
      chrome.kill("SIGTERM");
      await new Promise((resolve) => { chrome.once("exit", resolve); setTimeout(resolve, 1500); });
      if (chrome.exitCode === null) chrome.kill("SIGKILL");
    }
    if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
  result.passed = result.failures.length === 0;
  result.complete = result.passed && result.unverified.length === 0;
  return result;
}

/** Discovery mode published by the viewer; the legacy voxel viewer publishes none. */
const discoveryMode = (state) => state.dataset?.discovery ?? "cumulative";

/**
 * Leaves the shell through one of its own in-site prose links, so the App Router
 * unmounts the page without a document reload, then returns with history.back()
 * for a fresh mount. Nothing in the product is driven by a test-only hook.
 */
async function navigateAwayAndBack(page, { beforeReturn } = {}) {
  const href = await page.locator(selectors.internalLink).first().getAttribute("href");
  const origin = page.url();
  const token = `remount-${Date.now()}`;
  await page.evaluate((value) => { window.agamemnonAuditSentinel = value; }, token);
  await page.locator(selectors.internalLink).first().click();
  await page.waitForFunction((main) => !document.querySelector(main) && document.querySelector("main"), selectors.main, { timeout: 30000 });
  // A document reload would clear the sentinel; a client transition keeps it.
  const away = { url: page.url(), href, documentReloaded: await page.evaluate((value) => window.agamemnonAuditSentinel !== value, token) };
  if (beforeReturn) await beforeReturn(away);
  await page.goBack();
  await page.waitForURL(origin);
  await waitForViewer(page);
  away.documentReloadedOnReturn = await page.evaluate((value) => window.agamemnonAuditSentinel !== value, token);
  return away;
}

async function remountTeardown(page, result, observed) {
  const resourceBefore = await resources(page);
  await page.locator(selectors.canvas).evaluate((canvas) => { window.agamemnonAuditRetiredCanvas = canvas; });
  let retired = null;
  let after = null;
  let resourceAfter = null;
  const away = await navigateAwayAndBack(page, {
    beforeReturn: async () => {
      retired = await page.evaluate(() => {
        const canvas = window.agamemnonAuditRetiredCanvas;
        return { connected: canvas?.isConnected, dataset: canvas ? { ...canvas.dataset } : null, liveViewerCount: document.querySelectorAll(".agamemnon-3d-canvas").length };
      });
      await page.waitForTimeout(args.idleMs);
      after = await page.evaluate(() => ({ ...window.agamemnonAuditRetiredCanvas?.dataset }));
      resourceAfter = await resources(page, true);
    },
  });
  addCheck(result, "Client navigation away unmounts and disposes the viewer with no further renders", !away.documentReloaded && !away.documentReloadedOnReturn && retired.connected === false && retired.liveViewerCount === 0 && retired.dataset?.disposed === "true" && Number(retired.dataset?.renders) === Number(after.renders), { away, retired, after, intervalMs: args.idleMs });
  addCheck(result, "Unmounting deletes every buffer and vertex array, retains no renderer resource and releases the context", resourceBefore.some((owner) => owner.kinds.buffers.created > 0) && released(resourceAfter), { method: "Observe successful create* results and matching delete* calls on the viewer's actual native WebGL context, the viewer's published renderer.info.memory at release, and isContextLost(). GPU memory itself is not sampled.", resourceBefore, resourceAfter });
  const restored = await snapshot(page);
  addCheck(result, "Returning creates exactly one usable viewer", restored.ready === "true" && await page.locator(selectors.canvas).count() === 1 && restored.disposed !== "true", { restored, keyboardRequests: observed.keyboardRequests });
  const fresh = discoveryMode(restored) === "complete"
    ? restored.coverage === 1 && restored.total === result.initial.total
    : restored.revealed > 0 && restored.revealed < restored.total && restored.revealed === result.initial.revealed && restored.revealed < Number(retired.dataset?.revealed);
  addCheck(result, "A new mount starts its own discovery state", restored.dataset?.instance !== retired.dataset?.instance && restored.total === result.initial.total && fresh, { discovery: discoveryMode(restored), initial: result.initial, retired: retired.dataset, restored });
}

/**
 * Failure-state layout: the sentence and the retry control must stay off the
 * painted poster (object-fit: contain), clear of the caption and inside the stage.
 */
async function failureLayoutEvidence(page, result) {
  const layout = await page.evaluate((selected) => {
    const box = (element) => {
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, right: rect.right, bottom: rect.bottom };
    };
    const posterElement = document.querySelector(selected.poster);
    const element = box(posterElement);
    let painted = null;
    if (element && posterElement.naturalWidth) {
      const scale = Math.min(element.width / posterElement.naturalWidth, element.height / posterElement.naturalHeight);
      const width = posterElement.naturalWidth * scale;
      const height = posterElement.naturalHeight * scale;
      const x = element.x + (element.width - width) / 2;
      const y = element.y + (element.height - height) / 2;
      painted = { x, y, width, height, right: x + width, bottom: y + height };
    }
    const retryElement = document.querySelector("[data-viewer-retry]");
    const status = document.querySelector(".agamemnon-viewer__status");
    return {
      stage: box(document.querySelector(selected.stage)),
      painted,
      status: box(status),
      statusText: status?.textContent.trim(),
      caption: box(document.querySelector(`${selected.rail} > span`)),
      retry: retryElement && { ...box(retryElement), tag: retryElement.tagName, type: retryElement.getAttribute("type"), disabled: retryElement.disabled, label: retryElement.getAttribute("aria-label"), text: retryElement.textContent.trim() },
    };
  }, selectors);
  const overlaps = (a, b) => !!a && !!b && a.x < b.right - 1 && b.x < a.right - 1 && a.y < b.bottom - 1 && b.y < a.bottom - 1;
  const inside = (inner, outer) => !!inner && !!outer && inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.right <= outer.right + 1 && inner.bottom <= outer.bottom + 1;
  const { retry } = layout;
  addCheck(result, "Failure offers an enabled, named native retry control of at least 24 × 24 px", retry?.tag === "BUTTON" && retry.type === "button" && !retry.disabled && !!retry.label && retry.label.includes(retry.text) && retry.width >= 24 && retry.height >= 24, { retry });
  addCheck(result, "The failure sentence and retry control stay off the poster, clear of the caption and inside the stage", /unavailable/i.test(layout.statusText ?? "") && [layout.status, retry].every((item) => inside(item, layout.stage) && !overlaps(item, layout.painted) && !overlaps(item, layout.caption)) && !overlaps(layout.status, retry), { layout });
  return layout;
}

/** Retry control after a failure if the viewer offers one, else a genuine remount. */
async function recoverViewer(page) {
  const retry = page.locator("[data-viewer-retry]");
  if (await retry.count() && await retry.isVisible()) {
    await retry.click();
    await waitForViewer(page);
    return "Native retry control";
  }
  await navigateAwayAndBack(page);
  return "Client navigation away and back";
}

async function contextLoss(page, width, result) {
  const before = await snapshot(page);
  const resourceBefore = await resources(page);
  const injected = await page.locator(selectors.canvas).evaluate((canvas) => {
    const gl = canvas.getContext("webgl2");
    const extension = gl?.getExtension("WEBGL_lose_context");
    if (!extension) return false;
    extension.loseContext();
    return true;
  });
  if (!injected) {
    result.unverified.push("Live context-loss/recovery: this native WebGL context exposes no WEBGL_lose_context extension. No synthetic loss event was substituted.");
    return;
  }
  await page.waitForFunction((selector) => {
    const canvas = document.querySelector(selector);
    return canvas?.dataset.motion === "error" && canvas.dataset.ready === "false" && canvas.dataset.disposed === "true" && canvas.dataset.pendingRaf === "0";
  }, selectors.canvas);
  const failed = await snapshot(page);
  const fallback = await page.evaluate((selected) => {
    const poster = document.querySelector(selected.poster);
    let opacity = 1;
    for (let element = poster; element; element = element.parentElement) opacity *= Number(getComputedStyle(element).opacity);
    const style = poster && getComputedStyle(poster);
    return { poster: poster && { complete: poster.complete, naturalWidth: poster.naturalWidth, visibility: style.visibility, display: style.display, cumulativeOpacity: opacity },
      controls: [...document.querySelectorAll(".agamemnon-viewer__controls button:not([data-viewer-retry]), .agamemnon-viewer__focus button, [data-complete-sculpture]")].map((button) => ({ label: button.getAttribute("aria-label"), disabled: button.disabled })),
      canvasVisibility: getComputedStyle(document.querySelector(selected.canvas)).visibility,
      status: document.querySelector(".agamemnon-viewer__status")?.textContent.trim() };
  }, selectors);
  addCheck(result, "A real WebGL context loss exposes a truthful still fallback and disables 3D controls", failed.ready === "false" && failed.motion === "error" && failed.disposed === "true" && failed.dataset?.pendingRaf === "0" && fallback.poster?.complete && fallback.poster.naturalWidth > 0 && fallback.poster.visibility !== "hidden" && fallback.poster.display !== "none" && fallback.poster.cumulativeOpacity > 0 && fallback.canvasVisibility === "hidden" && fallback.controls.length >= 3 && fallback.controls.every((control) => control.disabled) && /unavailable.*still portrait/i.test(fallback.status), { method: "WEBGL_lose_context.loseContext() on the real renderer context", before, failed, fallback });
  await idleEvidence(page, "A lost WebGL context performs no further renders or construction", result);
  const resourceAfter = await resources(page);
  addCheck(result, "The context-loss path deletes buffers and vertex arrays and retains no renderer resource", resourceBefore.some((owner) => owner.kinds.buffers.created > 0) && released(resourceAfter), { resourceBefore, resourceAfter });
  await failureLayoutEvidence(page, result);
  const file = `${width}-context-loss-fallback.png`;
  await page.screenshot({ path: path.join(args.out, file), fullPage: true });
  result.contextLossFallbackFile = file;
  const method = await recoverViewer(page);
  const recovered = await snapshot(page);
  const fresh = discoveryMode(recovered) === "complete" ? recovered.coverage === 1 : recovered.revealed === result.initial.revealed && recovered.revealed < recovered.total;
  addCheck(result, "The viewer recovers after context loss with a fresh usable instance", recovered.ready === "true" && recovered.disposed === "false" && recovered.dataset?.instance !== failed.dataset?.instance && fresh, { method, failed, recovered });
}

async function layoutEvidence(page, result) {
  const layout = await page.evaluate((selected) => {
    const box = (element) => {
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, right: rect.right, bottom: rect.bottom };
    };
    const canvas = document.querySelector(selected.canvas);
    const rail = document.querySelector(selected.rail);
    const poster = document.querySelector(selected.poster);
    const posterBox = box(poster);
    let artworkFrame = null;
    if (posterBox && poster.naturalWidth && poster.naturalHeight) {
      const scale = Math.min(posterBox.width / poster.naturalWidth, posterBox.height / poster.naturalHeight);
      const width = poster.naturalWidth * scale;
      const height = poster.naturalHeight * scale;
      const x = posterBox.x + (posterBox.width - width) / 2;
      const y = posterBox.y + (posterBox.height - height) / 2;
      artworkFrame = { x, y, width, height, right: x + width, bottom: y + height };
    }
    return {
      horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      viewportWidth: document.documentElement.clientWidth,
      stage: box(document.querySelector(selected.stage)),
      panel: box(document.querySelector(selected.panel)),
      canvas: box(canvas),
      artworkFrame,
      canvasBacking: canvas ? { width: canvas.width, height: canvas.height } : null,
      rail: box(rail),
      instructions: box(document.querySelector(".agamemnon-viewer__instructions")),
      detailControls: box(document.querySelector(".agamemnon-viewer__focus")),
      captionText: box(rail.querySelector("span")),
      cameraControls: box(document.querySelector(".agamemnon-viewer__controls")),
      controls: [...document.querySelectorAll(`${selected.stage} button`)].map((element) => ({ label: element.getAttribute("aria-label") || element.textContent.trim(), ...box(element) })),
      robots: document.querySelector('meta[name="robots"]')?.getAttribute("content"),
    };
  }, selectors);
  const within = (inner, outer) => inner && outer && inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.right <= outer.right + 1 && inner.bottom <= outer.bottom + 1;
  const overlaps = (a, b) => !!a && !!b && a.x < b.right - 1 && b.x < a.right - 1 && a.y < b.bottom - 1 && b.y < a.bottom - 1;
  addCheck(result, "The four-width layout has no horizontal overflow and contains canvas, rail and controls", layout.horizontalOverflow <= 1 && layout.canvas?.width > 0 && layout.canvas.height > 0 && within(layout.canvas, layout.panel) && within(layout.rail, layout.stage) && layout.controls.length >= 3 && layout.controls.every((control) => within(control, layout.stage) && control.width >= 24 && control.height >= 24) && layout.canvas.x >= -1 && layout.canvas.right <= layout.viewportWidth + 1, { layout });
  addCheck(result, "The canvas contains the entire canonical artwork frame without clipping", within(layout.artworkFrame, layout.canvas), { canvas: layout.canvas, artworkFrame: layout.artworkFrame });
  addCheck(result, "Instructions and inspection controls leave the canonical artwork frame clear", !!layout.artworkFrame && layout.instructions?.y >= layout.artworkFrame.bottom - 1 && layout.detailControls?.bottom <= layout.artworkFrame.y + 1 && layout.controls.every((control) => !overlaps(control, layout.artworkFrame)), { artworkFrame: layout.artworkFrame, instructions: layout.instructions, detailControls: layout.detailControls });
  addCheck(result, "Caption and camera controls have separate readable footer space", !!layout.captionText && !!layout.cameraControls && !overlaps(layout.captionText, layout.cameraControls) && !overlaps(layout.rail, layout.cameraControls) && layout.instructions?.bottom + 1 <= Math.min(layout.captionText.y, layout.cameraControls.y) && layout.controls.every((control, index) => layout.controls.slice(index + 1).every((other) => !overlaps(control, other))), { instructions: layout.instructions, caption: layout.captionText, rail: layout.rail, controls: layout.cameraControls });
  result.layout = layout;
}

async function fallbackEvidence(browser, mode, width, height) {
  const context = await browser.newContext({ ...contextOptions(width, height), javaScriptEnabled: mode !== "no-js" });
  const item = { mode, width, height, checks: [], failures: [], unverified: [] };
  try {
    const page = await context.newPage();
    const observed = diagnostics(page, { noJavaScript: mode === "no-js", injectedWebGlFailure: mode === "no-webgl" });
    if (mode === "no-webgl") await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
        if (["webgl", "webgl2", "experimental-webgl"].includes(kind)) return null;
        return getContext.call(this, kind, ...options);
      };
    });
    await page.goto(viewerUrl(), { waitUntil: "networkidle" });
    await page.locator(selectors.stage).evaluate((stage) => stage.scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForFunction((selector) => {
      const poster = document.querySelector(selector);
      return poster?.complete && poster.naturalWidth > 0;
    }, selectors.poster);
    if (mode === "no-webgl") await page.waitForFunction(() => document.querySelector('[data-viewer-state="error"]') || document.querySelector(".agamemnon-3d-canvas")?.dataset.motion === "error");
    const state = await page.evaluate((selected) => {
      const poster = document.querySelector(selected.poster);
      const style = poster && getComputedStyle(poster);
      const rect = poster?.getBoundingClientRect();
      const viewer = document.querySelector(selected.canvas);
      const main = document.querySelector(selected.main);
      return {
        poster: poster && { source: poster.currentSrc, naturalWidth: poster.naturalWidth, naturalHeight: poster.naturalHeight, width: rect.width, height: rect.height, display: style.display, visibility: style.visibility, opacity: style.opacity },
        viewer: viewer && { ...viewer.dataset },
        viewerVisibility: viewer ? getComputedStyle(viewer).visibility : null,
        horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        // innerText omits a <noscript> that is not rendered, so this is the visible copy.
        explanatoryCopy: main?.innerText.trim(),
        links: [...(main?.querySelectorAll("a[href]") ?? [])].map((link) => link.getAttribute("href")),
        viewerControls: [...document.querySelectorAll(".agamemnon-viewer__controls button:not([data-viewer-retry]), .agamemnon-viewer__focus button, [data-complete-sculpture]")].map((button) => ({ label: button.getAttribute("aria-label"), disabled: button.disabled })),
      };
    }, selectors);
    addCheck(item, "A visible decoded still portrait replaces the unavailable 3D view", state.poster?.naturalWidth > 0 && state.poster.width > 0 && state.poster.height > 0 && state.poster.display !== "none" && state.poster.visibility !== "hidden" && Number(state.poster.opacity) > 0 && state.horizontalOverflow <= 1 && (mode === "no-js" ? !state.viewer : state.viewer?.motion === "error" || state.viewerVisibility === "hidden"), { state });
    addCheck(item, "Unavailable interaction explains itself, disables 3D controls and keeps every portfolio link", /still portrait|requires? JavaScript|unavailable/i.test(state.explanatoryCopy) && state.viewerControls.every((control) => control.disabled) && state.links.length >= 11, { explanatoryCopy: state.explanatoryCopy, viewerControls: state.viewerControls, links: state.links });
    if (mode === "no-webgl") await failureLayoutEvidence(page, item);
    const file = `${width}-${mode}-fallback.png`;
    await page.screenshot({ path: path.join(args.out, file), fullPage: true });
    item.file = file;
    item.diagnostics = observed;
    addCheck(item, "Fallback has no unexpected page errors or failed resources", observed.pageErrors.length === 0 && observed.consoleErrors.length === 0 && observed.failedRequests.length === 0, { diagnostics: observed });
    // Without JavaScript nothing loads; without WebGL only the manifest may, before the context fails.
    addCheck(item, "An unavailable 3D view never downloads a sculpture mesh, environment or voxel field", observed.sculptureRequests.every((request) => mode !== "no-js" && request.role === "sculpture-manifest"), { sculptureRequests: observed.sculptureRequests });
  } catch (error) {
    item.failures.push(`Audit could not complete: ${error.stack || error.message}`);
  } finally {
    await context.close();
  }
  return item;
}

// --- Detail pass -----------------------------------------------------------
// Keyboard steps from Home give identical cameras before and after a change.
// Home is azimuth 0.18; each arrow press is 0.14 rad. +X is the shield side.
const DETAIL_VIEWS = [
  ["front", -1],
  ["three-quarter-shield", 4],
  ["profile-shield", 10],
  ["rear-three-quarter-shield", 16],
  ["rear", 21],
  ["profile-sword", -12],
  ["three-quarter-sword", -5],
];
const DETAIL_FOCUS_VIEWS = {
  helmet: [["front", -1], ["three-quarter-shield", 4], ["profile-shield", 10]],
  swordHand: [["three-quarter-sword", -5], ["front", -1]],
  shield: [["three-quarter-shield", 4], ["rear-three-quarter-shield", 16]],
};

async function focusCanvas(page) {
  await page.locator(selectors.canvas).focus();
}

async function pressAndDraw(page, key) {
  await focusCanvas(page);
  await page.keyboard.press(key);
  await waitForDraw(page);
}

async function stepAzimuth(page, steps) {
  await focusCanvas(page);
  for (let index = 0; index < Math.abs(steps); index += 1) await cameraChange(page, () => page.keyboard.press(steps > 0 ? "ArrowRight" : "ArrowLeft"));
}

/** Projects the published camera, including the contained reference view. */
function projectBox(camera, box, width, height) {
  const position = camera.position;
  const forward = camera.target.map((value, axis) => value - position[axis]);
  const forwardLength = Math.hypot(...forward);
  const f = forward.map((value) => value / forwardLength);
  const rightLength = Math.hypot(f[2], f[0]);
  const r = [-f[2] / rightLength, 0, f[0] / rightLength];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const tangent = Math.tan(camera.fov * Math.PI / 360);
  const view = camera.view?.enabled ? camera.view : null;
  const aspect = view ? view.fullWidth / view.fullHeight : width / height;
  const points = [];
  for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) {
    const v = [x - position[0], y - position[1], z - position[2]];
    const depth = v[0] * f[0] + v[1] * f[1] + v[2] * f[2];
    if (depth <= 0.05) return { behindCamera: true, visible: false, inside: false };
    const ndcX = (v[0] * r[0] + v[1] * r[1] + v[2] * r[2]) / (depth * tangent * aspect);
    const ndcY = (v[0] * u[0] + v[1] * u[1] + v[2] * u[2]) / (depth * tangent);
    points.push(view
      ? [((ndcX + 1) / 2 * view.fullWidth - view.offsetX) / view.width * width, ((1 - ndcY) / 2 * view.fullHeight - view.offsetY) / view.height * height]
      : [(ndcX + 1) / 2 * width, (1 - ndcY) / 2 * height]);
  }
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  const rect = { x: Math.min(...xs), y: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
  return {
    ...rect,
    width: rect.right - rect.x,
    height: rect.bottom - rect.y,
    heightShare: (rect.bottom - rect.y) / height,
    visible: rect.right > 0 && rect.bottom > 0 && rect.x < width && rect.y < height,
    inside: rect.x >= -0.5 && rect.y >= -0.5 && rect.right <= width + 0.5 && rect.bottom <= height + 0.5,
  };
}

async function captureGeometry(page) {
  return page.evaluate((selected) => {
    const canvas = document.querySelector(selected.canvas).getBoundingClientRect();
    const exclude = [...document.querySelectorAll(".agamemnon-viewer__instructions, .agamemnon-viewer__focus")]
      .map((element) => element.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0 && rect.bottom > canvas.y && rect.y < canvas.bottom)
      .map((rect) => ({ x: rect.x - canvas.x, y: rect.y - canvas.y, width: rect.width, height: rect.height }));
    return { width: canvas.width, height: canvas.height, exclude };
  }, selectors);
}

/**
 * Pixel statistics outside overlaid instructions/controls. Gold is a coarse
 * hue/luminance classifier for the aged-gold material, not a colour standard.
 */
async function imageStats(file, geometry) {
  const { data, info } = await sharp(path.join(args.out, file)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const scale = info.width / geometry.width;
  const excluded = geometry.exclude.map((rect) => ({
    x0: Math.floor((rect.x - 4) * scale), y0: Math.floor((rect.y - 4) * scale),
    x1: Math.ceil((rect.x + rect.width + 4) * scale), y1: Math.ceil((rect.y + rect.height + 4) * scale),
  }));
  const background = [data[0], data[1], data[2]];
  const margin = Math.max(2, Math.round(Math.min(info.width, info.height) * 0.012));
  let counted = 0;
  let sculpture = 0;
  let gold = 0;
  let edgePixels = 0;
  let readable = 0;
  const luminance = [];
  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      if (excluded.some((rect) => x >= rect.x0 && x < rect.x1 && y >= rect.y0 && y < rect.y1)) continue;
      counted += 1;
      const index = (y * info.width + x) * 3;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      if (Math.max(Math.abs(red - background[0]), Math.abs(green - background[1]), Math.abs(blue - background[2])) <= 8) continue;
      sculpture += 1;
      const value = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      luminance.push(value);
      if (value >= 40) readable += 1;
      if (red >= 140 && red - blue >= 60 && green >= red * 0.45) gold += 1;
      if (x < margin || y < margin || x >= info.width - margin || y >= info.height - margin) edgePixels += 1;
    }
  }
  luminance.sort((a, b) => a - b);
  const percentile = (share) => luminance.length ? Number(luminance[Math.min(luminance.length - 1, Math.floor(share * luminance.length))].toFixed(1)) : null;
  return {
    devicePixels: { width: info.width, height: info.height },
    background,
    sculptureShare: Number((sculpture / Math.max(1, counted)).toFixed(4)),
    goldShareOfSculpture: Number((gold / Math.max(1, sculpture)).toFixed(4)),
    readableShareOfSculpture: Number((readable / Math.max(1, sculpture)).toFixed(4)),
    luminance: { mean: Number((luminance.reduce((sum, value) => sum + value, 0) / Math.max(1, luminance.length)).toFixed(1)), p50: percentile(0.5), p90: percentile(0.9) },
    edgeMarginPixels: margin,
    edgePixels,
  };
}

async function detailCapture(page, width, name, regions) {
  // The canvas focus ring is drawn inside the canvas; capture without it.
  await page.evaluate(() => document.activeElement?.blur());
  await page.evaluate(() => new Promise((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve))));
  await waitForDraw(page);
  const state = await snapshot(page);
  const geometry = await captureGeometry(page);
  const file = `${width}-${name}.png`;
  await page.locator(selectors.canvas).screenshot({ path: path.join(args.out, file) });
  const stats = await imageStats(file, geometry);
  const bounds = state.dataset?.bounds ? JSON.parse(state.dataset.bounds) : null;
  return {
    name,
    file,
    camera: state.camera,
    revealed: state.revealed,
    total: state.total,
    revealedArea: state.revealedArea,
    totalArea: state.totalArea,
    coverage: state.coverage,
    quality: state.quality,
    target: state.dataset?.detailFocus ?? "figure",
    geometry,
    stats,
    fit: bounds && state.camera ? projectBox(state.camera, bounds, geometry.width, geometry.height) : null,
    regions: regions && state.camera ? Object.fromEntries(Object.entries(regions).filter(([, region]) => region?.min && region?.max)
      .map(([id, region]) => [id, projectBox(state.camera, region, geometry.width, geometry.height)])) : null,
  };
}

async function cropRegions(capture, width) {
  if (!capture.regions) return [];
  const source = path.join(args.out, capture.file);
  const { width: imageWidth, height: imageHeight } = await sharp(source).metadata();
  const scale = imageWidth / capture.geometry.width;
  const crops = [];
  for (const [id, rect] of Object.entries(capture.regions)) {
    if (!rect.visible) continue;
    const pad = Math.max(rect.width, rect.height) * 0.12;
    const left = Math.max(0, Math.floor((rect.x - pad) * scale));
    const top = Math.max(0, Math.floor((rect.y - pad) * scale));
    const right = Math.min(imageWidth, Math.ceil((rect.right + pad) * scale));
    const bottom = Math.min(imageHeight, Math.ceil((rect.bottom + pad) * scale));
    if (right - left < 16 || bottom - top < 16) continue;
    const file = `${width}-${capture.name}-${id}.png`;
    await sharp(source).extract({ left, top, width: right - left, height: bottom - top }).toFile(path.join(args.out, file));
    crops.push({ view: capture.name, region: id, file, devicePixels: { width: right - left, height: bottom - top }, clipped: !rect.inside });
  }
  return crops;
}

const escapeXml = (value) => String(value).replace(/[<>&"]/g, (character) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[character]);

/** Labelled grid for review; labels are file names only, with no verdict. */
async function contactSheet(files, out, { columns = 3, height = 420, gutter = 10 } = {}) {
  if (!files.length) return null;
  const images = await Promise.all(files.map(async (file) => {
    const buffer = await sharp(path.join(args.out, file)).resize({ height, width: Math.round(height * 1.6), fit: "inside" }).png().toBuffer();
    const meta = await sharp(buffer).metadata();
    return { buffer, width: meta.width, height: meta.height, file };
  }));
  const cellWidth = Math.max(...images.map((image) => image.width), 220);
  const labelHeight = 22;
  const rows = Math.ceil(images.length / columns);
  const composites = [];
  images.forEach((image, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = gutter + column * (cellWidth + gutter);
    const y = gutter + row * (height + labelHeight + gutter);
    composites.push({ input: image.buffer, left: x + Math.floor((cellWidth - image.width) / 2), top: y + labelHeight });
    composites.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cellWidth}" height="${labelHeight}"><text x="2" y="15" font-family="Menlo, monospace" font-size="13" fill="#d8c8a8">${escapeXml(image.file)}</text></svg>`), left: x, top: y });
  });
  await sharp({ create: { width: columns * cellWidth + (columns + 1) * gutter, height: rows * (height + labelHeight) + (rows + 1) * gutter, channels: 3, background: "#0b0a08" } })
    .composite(composites).png().toFile(path.join(args.out, out));
  return out;
}

async function detailPass() {
  // The mesh viewer publishes its manifest regions; the voxel viewer needed an inventory file.
  let regions = args.regions === "none" ? null : JSON.parse(await readFile(args.regions, "utf8")).model.regions;
  report.detail = { method: "Record a full keyboard orbit, use complete view for any still-occluded surfaces, then frame the full figure and step to matching azimuths. Canvas element captures at the stated device scale factor, with focus rings blurred. Crops project inventory part boxes through the published camera.", regionsSource: args.regions, regions, views: DETAIL_VIEWS, focusViews: DETAIL_FOCUS_VIEWS, sheets: [] };
  for (const [width, height] of viewports) {
    const context = await browser.newContext({ ...contextOptions(width, height), deviceScaleFactor: args.dpr });
    const result = { width, height, deviceScaleFactor: args.dpr, checks: [], failures: [], unverified: [], captures: [], crops: [], focus: [] };
    const page = await context.newPage();
    const observed = diagnostics(page);
    await installInteractionJournal(page);
    try {
      await page.goto(viewerUrl(), { waitUntil: "networkidle" });
      await waitForViewer(page);
      const initial = await snapshot(page);
      result.quality = initial.quality;
      if (!regions && initial.dataset?.regions) {
        regions = JSON.parse(initial.dataset.regions);
        report.detail.regions = regions;
        report.detail.regionsSource = "viewer dataset (manifest regions)";
      }
      initialMeshEvidence(result, initial, width);
      result.captures.push(await detailCapture(page, width, "initial-partial", regions));
      await focusControlEvidence(page, width, height, result);
      await pressAndDraw(page, "Home");
      await focusCanvas(page);
      for (let step = 0; step < 46; step += 1) await cameraChange(page, () => page.keyboard.press("ArrowRight"));
      const orbited = await snapshot(page);
      addCheck(result, "A full keyboard orbit retains all discovered source surfaces", constructionRetained(initial, orbited), { initial, orbited });
      await completeControlEvidence(page, result);
      const built = await snapshot(page);
      await pressAndDraw(page, "Home");
      const opening = await detailCapture(page, width, "reference-built", regions);
      result.captures.push(opening);
      await page.locator("[data-fit-figure]").click();
      await waitForDraw(page);
      const home = await detailCapture(page, width, "full-figure-built", regions);
      result.captures.push(home);
      addCheck(result, "Full figure contains the completed sculpture", home.fit?.inside && home.stats.edgePixels === 0, { fit: home.fit, edgePixels: home.stats.edgePixels });
      for (const [name, steps] of DETAIL_VIEWS) {
        await page.locator("[data-fit-figure]").click();
        await waitForDraw(page);
        await stepAzimuth(page, steps);
        result.captures.push(await detailCapture(page, width, name, regions));
      }
      await page.locator("[data-fit-figure]").click();
      await waitForDraw(page);
      let zoomSteps = 0;
      for (; zoomSteps < 16; zoomSteps += 1) {
        const before = await snapshot(page);
        await pressAndDraw(page, "+");
        if (Math.abs((await snapshot(page)).distance - before.distance) < 1e-6) break;
      }
      const zoomHome = await detailCapture(page, width, "zoom-max-home", regions);
      await stepAzimuth(page, 16);
      const zoomRear = await detailCapture(page, width, "zoom-max-rear-three-quarter-shield", regions);
      result.captures.push(zoomHome, zoomRear);
      addCheck(result, "Available zoom and completed orbit preserve every discovered cell, area and mounted quality", [zoomHome, zoomRear].every((capture) => capture.revealed === built.revealed && Math.abs(capture.revealedArea - built.revealedArea) <= 1e-6 && capture.total === built.total && capture.quality === built.quality), { built, zoomHome, zoomRear });
      result.availableZoom = {
        presses: zoomSteps,
        distanceRatio: zoomHome.camera && home.camera ? zoomHome.camera.distance / home.camera.distance : null,
        regionsFullyVisible: zoomHome.regions ? Object.fromEntries(Object.entries(zoomHome.regions).map(([id, rect]) => [id, { inside: rect.inside, heightShare: rect.heightShare }])) : null,
      };
      const buttons = await page.locator(selectors.focusButtons).evaluateAll((elements) => elements.map((element) => ({ id: element.dataset.detailFocus, label: element.getAttribute("aria-label") || element.textContent.trim(), pressed: element.getAttribute("aria-pressed"), disabled: element.disabled })));
      result.focusControls = buttons;
      if (!regions) result.unverified.push("Projected detail-focus framing needs --regions with the current source inventory; keyboard, pressed-state and construction checks still run.");
      for (const button of buttons) {
        for (const [view, steps] of DETAIL_FOCUS_VIEWS[button.id] ?? [["focus", 0]]) {
          await pressAndDraw(page, "Home");
          await page.locator(`[data-detail-focus="${button.id}"]`).click();
          await waitForDraw(page);
          await stepAzimuth(page, steps);
          const capture = await detailCapture(page, width, `focus-${button.id}-${view}`, regions);
          const rect = capture.regions?.[button.id];
          result.focus.push({ ...capture, button });
          const focused = await snapshot(page);
          const pressed = await page.locator(selectors.focusButtons).evaluateAll((elements) => elements.map((element) => ({ id: element.dataset.detailFocus, pressed: element.getAttribute("aria-pressed") })));
          addCheck(result, `Detail focus retains the completed sculpture and matches ${button.id} (${view}) pressed state`, capture.target === button.id && constructionRetained(built, focused, { unchanged: true }) && pressed.every((control) => control.pressed === (control.id === button.id ? "true" : "false")), { capture, focused, pressed });
          if (regions) addCheck(result, `Detail focus frames ${button.id} (${view}) inside the view at inspection scale`, capture.target === button.id && rect?.inside && rect.heightShare >= 0.3, { target: capture.target, rect, camera: capture.camera });
        }
        await pressAndDraw(page, "Home");
        await waitForDraw(page);
        const reset = await snapshot(page);
        const cleared = await page.locator(selectors.focusButtons).evaluateAll((elements) => elements.map((element) => ({ id: element.dataset.detailFocus, pressed: element.getAttribute("aria-pressed") })));
        addCheck(result, `Reset after ${button.id} focus restores the reference view and keeps discovery`, reset.detailFocus === "figure" && sameCamera(reset, opening.camera) && sameTarget(reset, opening.camera) && constructionRetained(built, reset, { unchanged: true }) && cleared.every((control) => control.pressed === "false"), { reset, opening: opening.camera, cleared });
      }
      if (regions && width === Math.max(...requestedWidths)) for (const capture of [...result.captures, ...result.focus]) result.crops.push(...await cropRegions(capture, width));
      const sheet = await contactSheet(result.captures.map((capture) => capture.file), `${width}-views-sheet.png`, { columns: width >= 768 ? 4 : 5, height: width >= 768 ? 360 : 420 });
      const focusSheet = await contactSheet(result.focus.map((capture) => capture.file), `${width}-focus-sheet.png`, { columns: 4, height: 360 });
      result.sheets = [sheet, focusSheet].filter(Boolean);
      for (const region of regions ? Object.keys(regions) : []) {
        const regionSheet = await contactSheet(result.crops.filter((crop) => crop.region === region).map((crop) => crop.file), `${width}-${region}-crops-sheet.png`, { columns: 5, height: 300 });
        if (regionSheet) result.sheets.push(regionSheet);
      }
      report.detail.sheets.push(...result.sheets);
      addCheck(result, "Detail captures have no page errors, console errors or failed requests", observed.pageErrors.length === 0 && observed.consoleErrors.length === 0 && observed.failedRequests.length === 0, { diagnostics: observed });
    } catch (error) {
      result.failures.push(`Detail audit could not complete: ${error.stack || error.message}`);
      try {
        await page.screenshot({ path: path.join(args.out, `${width}-detail-failure.png`), fullPage: true });
        result.failureState = await snapshot(page);
      } catch (captureError) {
        result.unverified.push(`Failure screenshot/state unavailable: ${captureError.message}`);
      }
    } finally {
      result.diagnostics = observed;
      report.viewports[width] = result;
      report.failures.push(...result.failures.map((failure) => `${width}: ${failure}`));
      report.unverified.push(...result.unverified.map((finding) => `${width}: ${finding}`));
      await context.close();
      await writeFile(reportPath, JSON.stringify(report, null, 2));
      console.log(`${width} detail: ${result.failures.length ? `${result.failures.length} failure(s)` : "pass"}; ${result.captures.length + result.focus.length} captures, ${result.crops.length} crops`);
    }
  }
}

// --- Performance pass ------------------------------------------------------
async function installPerformanceProbe(page) {
  await page.addInitScript(() => {
    const audit = { longTasks: [], frames: [], inputs: [], ready: null, readyDataset: null, gpu: { supported: null, pending: [], results: [] } };
    window.agamemnonPerformanceAudit = audit;
    if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) audit.longTasks.push({ start: entry.startTime, duration: entry.duration });
      }).observe({ type: "longtask", buffered: true });
    }
    const viewer = () => document.querySelector(".agamemnon-3d-canvas");
    const counters = { draws: 0, instancedDraws: 0, instances: 0, uploadCalls: 0, uploadBytes: 0, allocations: 0, allocationBytes: 0 };
    audit.counters = counters;
    const prototype = WebGL2RenderingContext.prototype;
    const wrap = (name, observe) => {
      const original = prototype[name];
      prototype[name] = function (...values) {
        if (this.canvas === viewer()) observe(values);
        return original.apply(this, values);
      };
    };
    wrap("drawElements", () => { counters.draws += 1; });
    wrap("drawArrays", () => { counters.draws += 1; });
    wrap("drawElementsInstanced", (values) => { counters.draws += 1; counters.instancedDraws += 1; counters.instances += values[4]; });
    wrap("drawArraysInstanced", (values) => { counters.draws += 1; counters.instancedDraws += 1; counters.instances += values[3]; });
    wrap("bufferSubData", (values) => {
      const data = values[2];
      const element = data?.BYTES_PER_ELEMENT ?? 1;
      counters.uploadCalls += 1;
      counters.uploadBytes += values[4] ? values[4] * element : (data?.byteLength ?? 0) - (values[3] ?? 0) * element;
    });
    wrap("bufferData", (values) => {
      counters.allocations += 1;
      counters.allocationBytes += typeof values[1] === "number" ? values[1] : values[1]?.byteLength ?? 0;
    });
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => raf((timestamp) => {
      const canvas = viewer();
      const renders = canvas?.dataset.renders;
      const before = { ...counters };
      let gl = null;
      let query = null;
      // Use the renderer's existing context only after it is ready; calling
      // getContext earlier could create the canvas context first.
      if (canvas?.dataset.ready === "true" && audit.gpu.supported !== false) {
        gl = canvas.getContext("webgl2");
        const extension = gl?.getExtension("EXT_disjoint_timer_query_webgl2");
        audit.gpu.supported = !!extension;
        if (extension) {
          query = gl.createQuery();
          gl.beginQuery(extension.TIME_ELAPSED_EXT, query);
          audit.gpu.extension = extension;
        }
      }
      const started = performance.now();
      try {
        callback(timestamp);
      } finally {
        const ended = performance.now();
        if (query) gl.endQuery(audit.gpu.extension.TIME_ELAPSED_EXT);
        const after = viewer();
        if (canvas && after === canvas && after.dataset.renders !== renders) {
          const frame = {
            started, ended, duration: ended - started, timestamp, revealed: Number(after.dataset.revealed),
            draws: counters.draws - before.draws, instancedDraws: counters.instancedDraws - before.instancedDraws,
            instances: counters.instances - before.instances, uploadBytes: counters.uploadBytes - before.uploadBytes,
            allocationBytes: counters.allocationBytes - before.allocationBytes, gpuMs: null,
          };
          audit.frames.push(frame);
          if (query) audit.gpu.pending.push({ query, frame, gl });
        } else if (query) gl.deleteQuery(query);
      }
    });
    audit.collectGpu = () => {
      audit.gpu.pending = audit.gpu.pending.filter(({ query, frame, gl }) => {
        if (gl.isContextLost()) return false;
        if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return true;
        if (!gl.getParameter(audit.gpu.extension.GPU_DISJOINT_EXT)) frame.gpuMs = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        gl.deleteQuery(query);
        return false;
      });
      return audit.gpu.pending.length;
    };
    for (const type of ["pointermove", "wheel", "touchmove", "keydown"]) {
      window.addEventListener(type, (event) => {
        if (event.target === viewer()) audit.inputs.push({ type, timeStamp: event.timeStamp });
      }, { capture: true, passive: true });
    }
    new MutationObserver(() => {
      const canvas = viewer();
      if (audit.ready === null && canvas?.dataset.ready === "true") {
        audit.ready = performance.now();
        audit.readyDataset = { ...canvas.dataset };
      }
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-ready"] });
  });
}

const statistics = (values) => {
  const finite = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!finite.length) return { count: 0, median: null, p95: null, max: null };
  const pick = (share) => Number(finite[Math.min(finite.length - 1, Math.floor(share * finite.length))].toFixed(2));
  return { count: finite.length, median: pick(0.5), p95: pick(0.95), max: Number(finite.at(-1).toFixed(2)) };
};

async function measuredPhase(page, name, operation) {
  const before = await snapshot(page);
  const start = await page.evaluate(() => performance.now());
  await operation();
  await page.waitForTimeout(300);
  await waitForDraw(page);
  const end = await page.evaluate(() => performance.now());
  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (!(await page.evaluate(() => window.agamemnonPerformanceAudit.collectGpu()))) break;
    await page.waitForTimeout(100);
  }
  const raw = await page.evaluate(({ start, end }) => {
    const audit = window.agamemnonPerformanceAudit;
    const frames = audit.frames.filter((frame) => frame.started >= start && frame.started <= end);
    const inputs = audit.inputs.filter((input) => input.timeStamp >= start && input.timeStamp <= end);
    return {
      frames: frames.map(({ started, ended, duration, revealed, draws, instancedDraws, instances, uploadBytes, allocationBytes, gpuMs }) => ({ started, ended, duration, revealed, draws, instancedDraws, instances, uploadBytes, allocationBytes, gpuMs })),
      // Inputs that change nothing (for example a pinch at a zoom bound) draw
      // nothing; pair an input only with a draw that starts within 100 ms.
      latencies: inputs.map((input) => {
        const frame = frames.find((candidate) => candidate.started >= input.timeStamp);
        return frame && frame.started - input.timeStamp <= 100 ? frame.ended - input.timeStamp : null;
      }),
      inputTimes: inputs.map((input) => input.timeStamp),
      inputs: inputs.length,
      longTasks: audit.longTasks.filter((task) => task.start >= start && task.start <= end),
    };
  }, { start, end });
  const gaps = raw.frames.slice(1).map((frame, index) => frame.started - raw.frames[index].started);
  return {
    name,
    before,
    after: await snapshot(page),
    durationMs: Number((end - start).toFixed(1)),
    frames: raw.frames.length,
    inputs: raw.inputs,
    inputsWithoutDrawWithin100Ms: raw.latencies.filter((value) => value === null).length,
    callbackMs: statistics(raw.frames.map((frame) => frame.duration)),
    frameGapMs: statistics(gaps),
    inputToDrawMs: statistics(raw.latencies.filter((value) => value !== null)),
    gpuMs: statistics(raw.frames.map((frame) => frame.gpuMs)),
    drawsPerFrame: statistics(raw.frames.map((frame) => frame.draws)),
    instancedDrawsPerFrame: statistics(raw.frames.map((frame) => frame.instancedDraws)),
    instancesPerFrame: statistics(raw.frames.map((frame) => frame.instances)),
    uploadBytes: raw.frames.reduce((sum, frame) => sum + frame.uploadBytes, 0),
    allocationBytes: raw.frames.reduce((sum, frame) => sum + frame.allocationBytes, 0),
    revealedBefore: raw.frames[0]?.revealed ?? null,
    revealedAfter: raw.frames.at(-1)?.revealed ?? null,
    longTasks: raw.longTasks,
    longTasksOver50: raw.longTasks.filter((task) => task.duration > 50).length,
    raw: {
      frames: raw.frames.map((frame) => [Number(frame.started.toFixed(2)), Number(frame.duration.toFixed(2)), frame.gpuMs === null ? null : Number(frame.gpuMs.toFixed(3)), frame.uploadBytes, frame.revealed]),
      frameColumns: ["started", "callbackMs", "gpuMs", "uploadBytes", "revealed"],
      inputTimes: raw.inputTimes.map((value) => Number(value.toFixed(2))),
    },
  };
}

async function performanceRun(configuration, run) {
  const context = await browser.newContext({ ...contextOptions(configuration.width, configuration.height), deviceScaleFactor: args.dpr });
  const page = await context.newPage();
  const observed = diagnostics(page);
  await installPerformanceProbe(page);
  const session = await context.newCDPSession(page);
  const result = { configuration: configuration.name, run, checks: [], failures: [], unverified: [] };
  try {
    if (configuration.throttle > 1) await session.send("Emulation.setCPUThrottlingRate", { rate: configuration.throttle });
    await page.goto(viewerUrl(), { waitUntil: "load" });
    await page.waitForFunction(() => window.agamemnonPerformanceAudit?.ready !== null, null, { timeout: 120000 });
    await page.waitForTimeout(750);
    result.startup = await page.evaluate(() => {
      const audit = window.agamemnonPerformanceAudit;
      const windowEnd = audit.ready + 750;
      const tasks = audit.longTasks.filter((task) => task.start <= windowEnd);
      return {
        readyMs: audit.ready,
        firstFrameCallbackMs: audit.frames[0]?.duration ?? null,
        firstFrameUploadBytes: audit.frames[0] ? audit.frames[0].allocationBytes + audit.frames[0].uploadBytes : null,
        longTasks: tasks,
        longTaskCount: tasks.length,
        longestTaskMs: tasks.reduce((max, task) => Math.max(max, task.duration), 0),
        longTaskTotalMs: tasks.reduce((sum, task) => sum + task.duration, 0),
        viewer: { quality: audit.readyDataset?.quality, total: audit.readyDataset?.total, revealed: audit.readyDataset?.revealed, revealedArea: audit.readyDataset?.revealedArea, totalArea: audit.readyDataset?.totalArea, coverage: audit.readyDataset?.coverage, prepareMs: audit.readyDataset?.prepareMs ?? null, firstDrawMs: audit.readyDataset?.firstDrawMs ?? null,
          finish: audit.readyDataset?.finish ?? null, triangles: audit.readyDataset?.triangles ?? null, draws: audit.readyDataset?.draws ?? null,
          manifestMs: audit.readyDataset?.manifestMs ?? null, assetsMs: audit.readyDataset?.assetsMs ?? null,
          halftone: audit.readyDataset?.halftone ? JSON.parse(audit.readyDataset.halftone) : null },
        gpu: audit.gpu.supported,
      };
    });
    await page.locator(selectors.stage).evaluate((stage) => stage.scrollIntoView({ block: "center", behavior: "instant" }));
    await waitForDraw(page);
    result.initial = await snapshot(page);
    initialMeshEvidence(result, result.initial, configuration.width);
    const box = await page.locator(selectors.canvas).boundingBox();
    const y = box.y + box.height * 0.5;
    const from = box.x + box.width * 0.18;
    const to = box.x + box.width * 0.82;
    const moves = 48;
    const touchDrag = async (start, end) => {
      await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: start, y, id: 1 }] });
      for (let index = 1; index <= moves; index += 1) {
        await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: start + (end - start) * index / moves, y, id: 1 }] });
        await page.waitForTimeout(16);
      }
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const mouseDrag = async (start, end) => {
      await page.mouse.move(start, y);
      await page.mouse.down();
      for (let index = 1; index <= moves; index += 1) {
        await page.mouse.move(start + (end - start) * index / moves, y);
        await page.waitForTimeout(16);
      }
      await page.mouse.up();
    };
    const drag = configuration.touch ? touchDrag : mouseDrag;
    const zoom = configuration.touch ? async () => {
      const x = box.x + box.width / 2;
      for (const [first, last] of [[26, 96], [96, 26]]) {
        await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x - first, y, id: 1 }, { x: x + first, y, id: 2 }] });
        for (let index = 1; index <= 24; index += 1) {
          const spread = first + (last - first) * index / 24;
          await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - spread, y, id: 1 }, { x: x + spread, y, id: 2 }] });
          await page.waitForTimeout(16);
        }
        await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      }
    } : async () => {
      await page.mouse.move(box.x + box.width / 2, y);
      for (const delta of [-60, 60]) for (let index = 0; index < 20; index += 1) {
        await page.mouse.wheel(0, delta);
        await page.waitForTimeout(16);
      }
    };
    // Input faster than the display can draw: frames are then paced by the
    // renderer and vsync, not by the harness's 16 ms move cadence.
    const saturatedDrag = async () => {
      const ended = Date.now() + 1500;
      let step = 0;
      if (configuration.touch) await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from, y, id: 1 }] });
      else { await page.mouse.move(from, y); await page.mouse.down(); }
      while (Date.now() < ended) {
        step += 1;
        const phase = (step % 120) / 120;
        const x = from + (to - from) * (phase < 0.5 ? phase * 2 : 2 - phase * 2);
        if (configuration.touch) await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y, id: 1 }] });
        else await page.mouse.move(x, y);
      }
      if (configuration.touch) await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      else await page.mouse.up();
    };
    result.phases = [
      await measuredPhase(page, "building drag (new angles)", () => drag(from, to)),
      await measuredPhase(page, "built drag (returning over visited angles)", () => drag(to, from)),
      await measuredPhase(page, "zoom in and out", zoom),
      await measuredPhase(page, "saturated drag (input faster than frames)", saturatedDrag),
      await measuredPhase(page, "idle", () => page.waitForTimeout(args.idleMs)),
    ];
    const interaction = result.phases.slice(0, 4);
    const idle = result.phases[4];
    const saturated = result.phases[3];
    // Plan targets (initial, verified in O5): desktop 18/33 ms, mobile 34/50 ms.
    const target = configuration.touch ? { median: 34, p95: 50 } : { median: 18, p95: 33 };
    result.targets = { saturatedDrag: { target, frameGapMs: saturated.frameGapMs, callbackMs: saturated.callbackMs, gpuMs: saturated.gpuMs, met: saturated.frameGapMs.median !== null && saturated.frameGapMs.median <= target.median && saturated.frameGapMs.p95 <= target.p95 } };
    addCheck(result, "Sustained drag and zoom draw on demand with no recurring long tasks over 50 ms", interaction.every((phase) => phase.frames > 0) && interaction.reduce((sum, phase) => sum + phase.longTasksOver50, 0) < 2, { longTasks: interaction.map((phase) => ({ phase: phase.name, over50: phase.longTasksOver50, tasks: phase.longTasks })) });
    if (result.initial.dataset?.discovery === "complete") {
      addCheck(result, "Drag and zoom upload no geometry or texture data after the first frame", interaction.every((phase) => phase.uploadBytes === 0 && phase.allocationBytes === 0), { interaction: interaction.map((phase) => ({ name: phase.name, uploadBytes: phase.uploadBytes, allocationBytes: phase.allocationBytes })) });
    } else {
      addCheck(result, "Revisited angles upload no new patch data", interaction[1].uploadBytes === 0 && interaction[1].revealedAfter === interaction[1].revealedBefore, { built: interaction[1] });
    }
    addCheck(result, "Drag and zoom retain mounted quality and area-weighted discovery", interaction.every((phase) => constructionRetained(phase.before, phase.after, { unchanged: false })), { interaction });
    addCheck(result, "Idle performs no renders or construction", idle.frames === 0 && constructionRetained(idle.before, idle.after, { unchanged: true }), { idle });
    addCheck(result, "Performance run has no page errors, console errors or failed requests", observed.pageErrors.length === 0 && observed.consoleErrors.length === 0 && observed.failedRequests.length === 0, { diagnostics: observed });
  } catch (error) {
    result.failures.push(`Performance run could not complete: ${error.stack || error.message}`);
    // Distinguish a hung or crashed page from a missing element.
    const started = Date.now();
    const probe = await Promise.race([
      page.evaluate(() => ({ responsive: true, url: window.location.href, stage: !!document.querySelector(".agamemnon-stage"), canvas: { ...document.querySelector(".agamemnon-3d-canvas")?.dataset } })).catch((reason) => ({ responsive: false, error: String(reason?.message ?? reason) })),
      new Promise((resolve) => setTimeout(() => resolve({ responsive: false, error: "No response within 5 s" }), 5000)),
    ]);
    result.failureProbe = { ...probe, probeMs: Date.now() - started, crashes: observed.crashes };
  } finally {
    result.diagnostics = observed;
    await session.detach().catch(() => {});
    const closing = Date.now();
    await context.close();
    result.contextCloseMs = Date.now() - closing;
  }
  return result;
}

const PROFILED_FUNCTIONS = ["createAgamemnonVoxelModel", "buildAgamemnonVoxels", "createAgamemnonModel", "revealAgamemnonVoxels", "WebGLRenderer", "compile", "render"];

/**
 * One extra, unscored startup with the V8 sampling profiler. Inclusive time
 * counts each sample once per named function on its stack. Development
 * builds keep function names; minified exports may not, which is recorded.
 */
async function startupProfile(configuration) {
  const context = await browser.newContext({ ...contextOptions(configuration.width, configuration.height), deviceScaleFactor: args.dpr });
  const page = await context.newPage();
  await installPerformanceProbe(page);
  const session = await context.newCDPSession(page);
  try {
    if (configuration.throttle > 1) await session.send("Emulation.setCPUThrottlingRate", { rate: configuration.throttle });
    await session.send("Profiler.enable");
    await session.send("Profiler.setSamplingInterval", { interval: 200 });
    await session.send("Profiler.start");
    await page.goto(viewerUrl(), { waitUntil: "load" });
    await page.waitForFunction(() => window.agamemnonPerformanceAudit?.ready !== null, null, { timeout: 120000 });
    await page.waitForTimeout(300);
    const { profile } = await session.send("Profiler.stop");
    const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
    const parents = new Map();
    for (const node of profile.nodes) for (const child of node.children ?? []) parents.set(child, node.id);
    const inclusive = Object.fromEntries(PROFILED_FUNCTIONS.map((name) => [name, 0]));
    const self = new Map();
    profile.samples.forEach((id, index) => {
      const duration = (profile.timeDeltas[index + 1] ?? 0) / 1000;
      const leaf = nodes.get(id)?.callFrame;
      const key = `${leaf?.functionName || "(anonymous)"} ${leaf?.url ? new URL(leaf.url, "http://local").pathname.split("/").pop() : ""}`.trim();
      self.set(key, (self.get(key) ?? 0) + duration);
      const seen = new Set();
      for (let current = id; current !== undefined; current = parents.get(current)) {
        const name = nodes.get(current)?.callFrame.functionName;
        if (name in inclusive && !seen.has(name)) { inclusive[name] += duration; seen.add(name); }
      }
    });
    const ready = await page.evaluate(() => window.agamemnonPerformanceAudit.ready);
    return {
      configuration: configuration.name,
      readyMs: ready,
      samplingIntervalUs: 200,
      inclusiveMs: Object.fromEntries(Object.entries(inclusive).map(([name, value]) => [name, Number(value.toFixed(1))])),
      namesFound: Object.entries(inclusive).filter(([, value]) => value > 0).map(([name]) => name),
      topSelfMs: [...self].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([name, value]) => [name, Number(value.toFixed(1))]),
      note: "Profiler overhead inflates this run; it is excluded from timing statistics.",
    };
  } catch (error) {
    return { configuration: configuration.name, error: error.stack || error.message };
  } finally {
    await session.detach().catch(() => {});
    await context.close();
  }
}

async function performancePass() {
  const configurations = [
    { name: "desktop-1440", width: 1440, height: 900, touch: false, throttle: 1 },
    { name: "mobile-390", width: 390, height: 844, touch: true, throttle: 1 },
    { name: `mobile-390-cpu${args.throttle}x`, width: 390, height: 844, touch: true, throttle: args.throttle },
  ].filter((configuration) => requestedWidths.includes(configuration.width));
  report.performance = {
    method: "Fresh browser context per run after one unmeasured warm-up navigation. A requestAnimationFrame wrapper times only callbacks that increment the viewer's render counter; WebGL2 wrappers count draws, instances and buffer bytes on that canvas; EXT_disjoint_timer_query_webgl2 supplies GPU time when available. Input-to-draw is from the event timestamp to the end of the next render callback, before compositor presentation. CPU throttling is emulation, not a physical-phone measurement.",
    renderer: null,
    configurations: {},
  };
  const warm = await browser.newContext(contextOptions(1440, 900));
  try {
    const page = await warm.newPage();
    await page.goto(viewerUrl(), { waitUntil: "networkidle" });
    await waitForViewer(page);
    report.performance.renderer = await page.evaluate(() => {
      const probe = document.createElement("canvas").getContext("webgl2");
      const extension = probe?.getExtension("WEBGL_debug_renderer_info");
      const value = extension ? { vendor: probe.getParameter(extension.UNMASKED_VENDOR_WEBGL), renderer: probe.getParameter(extension.UNMASKED_RENDERER_WEBGL) } : null;
      probe?.getExtension("WEBGL_lose_context")?.loseContext();
      return value;
    });
  } finally {
    await warm.close();
  }
  for (const configuration of configurations) {
    const runs = [];
    const profiled = await startupProfile(configuration);
    console.log(`${configuration.name} profiled startup: ${JSON.stringify(profiled.inclusiveMs ?? profiled.error)}`);
    for (let run = 1; run <= args.runs; run += 1) {
      const result = await performanceRun(configuration, run);
      runs.push(result);
      report.failures.push(...result.failures.map((failure) => `${configuration.name} run ${run}: ${failure}`));
      report.unverified.push(...result.unverified.map((finding) => `${configuration.name} run ${run}: ${finding}`));
      await writeFile(reportPath, JSON.stringify(report, null, 2));
      const drag = result.phases?.[0];
      console.log(`${configuration.name} run ${run}: ${result.failures.length ? `${result.failures.length} failure(s)` : "pass"}; ready ${result.startup?.readyMs?.toFixed(0)} ms; longest startup task ${result.startup?.longestTaskMs?.toFixed(0)} ms; drag callback median ${drag?.callbackMs.median} ms`);
    }
    const phaseNames = runs[0]?.phases?.map((phase) => phase.name) ?? [];
    const configurationEvidence = { checks: [], failures: [] };
    const interactionLongTasks = runs.flatMap((run) => (run.phases ?? []).filter((phase) => phase.name !== "idle")
      .flatMap((phase) => phase.longTasks.filter((task) => task.duration > 50).map((task) => ({ run: run.run, phase: phase.name, ...task }))));
    addCheck(configurationEvidence, "Interaction tasks over 50 ms do not recur across the measured runs or phases", interactionLongTasks.length < 2, { allowedTransientTasks: 1, interactionLongTasks });
    report.failures.push(...configurationEvidence.failures.map((failure) => `${configuration.name}: ${failure}`));
    report.performance.configurations[configuration.name] = {
      configuration,
      checks: configurationEvidence.checks,
      failures: configurationEvidence.failures,
      profiledStartup: profiled,
      runs,
      summary: {
        readyMs: statistics(runs.map((run) => run.startup?.readyMs)),
        startupLongestTaskMs: statistics(runs.map((run) => run.startup?.longestTaskMs)),
        startupLongTaskTotalMs: statistics(runs.map((run) => run.startup?.longTaskTotalMs)),
        firstFrameCallbackMs: statistics(runs.map((run) => run.startup?.firstFrameCallbackMs)),
        preparationMs: statistics(runs.map((run) => run.startup?.viewer.prepareMs == null ? null : Number(run.startup.viewer.prepareMs))),
        firstDrawMs: statistics(runs.map((run) => run.startup?.viewer.firstDrawMs == null ? null : Number(run.startup.viewer.firstDrawMs))),
        interactionLongTasksOver50: interactionLongTasks.length,
        phases: Object.fromEntries(phaseNames.map((name) => {
          const phases = runs.map((run) => run.phases?.find((phase) => phase.name === name)).filter(Boolean);
          return [name, {
            callbackMedianMs: statistics(phases.map((phase) => phase.callbackMs.median)),
            callbackP95Ms: statistics(phases.map((phase) => phase.callbackMs.p95)),
            frameGapMedianMs: statistics(phases.map((phase) => phase.frameGapMs.median)),
            inputToDrawMedianMs: statistics(phases.map((phase) => phase.inputToDrawMs.median)),
            inputToDrawP95Ms: statistics(phases.map((phase) => phase.inputToDrawMs.p95)),
            gpuMedianMs: statistics(phases.map((phase) => phase.gpuMs.median)),
            drawsPerFrameMedian: statistics(phases.map((phase) => phase.drawsPerFrame.median)),
            longTasksOver50: phases.reduce((sum, phase) => sum + phase.longTasksOver50, 0),
            uploadBytes: statistics(phases.map((phase) => phase.uploadBytes)),
          }];
        })),
      },
    };
    await writeFile(reportPath, JSON.stringify(report, null, 2));
  }
}

// --- Composition pass ------------------------------------------------------
// Ported from the retired field-preview-audit.mjs BRONZE pass, without palettes.
const CONTRAST_SELECTORS = [
  ".agamemnon-home__name", ".agamemnon-home__prose p", ".agamemnon-home__prose a", ".agamemnon-home__socials a",
  ".agamemnon-rail > span > span", ".agamemnon-viewer__instructions", ".agamemnon-viewer__controls button",
  ".agamemnon-viewer__focus button", ".agamemnon-viewer__notice",
];

const measureContrast = (page) => page.evaluate(({ main: mainSelector, selectors: list }) => {
  const main = document.querySelector(mainSelector);
  const rootStyle = getComputedStyle(main);
  const decoder = document.createElement("canvas").getContext("2d");
  const rgba = (value) => {
    decoder.clearRect(0, 0, 1, 1);
    decoder.fillStyle = value;
    decoder.fillRect(0, 0, 1, 1);
    return [...decoder.getImageData(0, 0, 1, 1).data];
  };
  const backgrounds = [rgba(rootStyle.getPropertyValue("--agamemnon-background").trim() || rootStyle.backgroundColor)];
  for (const value of rootStyle.backgroundImage.match(/rgba?\([^)]+\)/g) ?? []) backgrounds.push(rgba(value));
  const luminance = (channels) => channels.slice(0, 3).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const ratio = (foreground, opacity) => Math.min(...backgrounds.map((background) => {
    const alpha = foreground[3] / 255 * opacity;
    const ink = foreground.slice(0, 3).map((value, index) => value * alpha + background[index] * (1 - alpha));
    const a = luminance(ink);
    const b = luminance(background);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }));
  const samples = [];
  for (const selector of list) {
    for (const element of main.querySelectorAll(selector)) {
      const style = getComputedStyle(element);
      if (style.visibility === "hidden" || style.display === "none") continue;
      let opacity = 1;
      for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) opacity *= Number(getComputedStyle(ancestor).opacity);
      const large = Number.parseFloat(style.fontSize) >= 24 || (Number.parseFloat(style.fontSize) >= 18.66 && Number(style.fontWeight) >= 700);
      // Disabled controls are exempt from WCAG 1.4.3; record them without failing.
      samples.push({ selector, text: element.textContent.trim(), foreground: style.color, ratio: ratio(rgba(style.color), opacity), minimum: large ? 3 : 4.5, exempt: element.disabled === true });
    }
  }
  return { backgrounds, samples };
}, { main: selectors.main, selectors: CONTRAST_SELECTORS });

async function compositionPass() {
  report.composition = { method: "One fresh context per width at DPR 1; waits for the viewer's first draw and fonts; measures boxes in document coordinates; full-page screenshot plus a stage crop from it.", viewports: {} };
  for (const [width, height] of viewports) {
    const context = await browser.newContext(contextOptions(width, height));
    const result = { width, height, checks: [], failures: [], unverified: [] };
    const page = await context.newPage();
    const observed = diagnostics(page);
    try {
      await page.goto(viewerUrl(), { waitUntil: "networkidle" });
      await waitForViewer(page);
      const measured = await page.evaluate((selected) => {
        const main = document.querySelector(selected.main);
        const root = main.getBoundingClientRect();
        const box = (element) => {
          if (!element) return null;
          const rect = element.getBoundingClientRect();
          return { x: rect.x - root.x, y: rect.y - root.y, width: rect.width, height: rect.height };
        };
        const clippedDecorations = [];
        const overflows = [...main.querySelectorAll("*")].flatMap((element) => {
          const computed = getComputedStyle(element);
          if (computed.visibility === "hidden" || computed.display === "none" || element.classList.contains("agamemnon-home__description")) return [];
          const rect = element.getBoundingClientRect();
          if (!rect.width || (rect.left >= -1 && rect.right <= document.documentElement.clientWidth + 1)) return [];
          const visible = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
          for (let ancestor = element.parentElement; ancestor && ancestor !== main; ancestor = ancestor.parentElement) {
            const style = getComputedStyle(ancestor);
            const bounds = ancestor.getBoundingClientRect();
            if (["clip", "hidden", "scroll", "auto"].includes(style.overflowX)) { visible.left = Math.max(visible.left, bounds.left); visible.right = Math.min(visible.right, bounds.right); }
            if (["clip", "hidden", "scroll", "auto"].includes(style.overflowY)) { visible.top = Math.max(visible.top, bounds.top); visible.bottom = Math.min(visible.bottom, bounds.bottom); }
          }
          const detail = { tag: element.tagName.toLowerCase(), className: element.getAttribute("class") ?? "", bounds: rect.toJSON(), visible };
          if (visible.right <= visible.left || visible.bottom <= visible.top || (visible.left >= -1 && visible.right <= document.documentElement.clientWidth + 1)) {
            clippedDecorations.push(detail);
            return [];
          }
          return [detail];
        });
        const stage = box(document.querySelector(selected.stage));
        const copy = box(document.querySelector(selected.copy));
        const panel = box(document.querySelector(selected.panel));
        const canvasElement = document.querySelector(selected.canvas);
        const canvas = box(canvasElement);
        const rail = box(document.querySelector(selected.rail));
        const inside = (inner, outer) => inner && outer && inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.width <= outer.x + outer.width + 1 && inner.y + inner.height <= outer.y + outer.height + 1;
        const overlapWidth = Math.max(0, Math.min(stage.x + stage.width, copy.x + copy.width) - Math.max(stage.x, copy.x));
        const overlapHeight = Math.max(0, Math.min(stage.y + stage.height, copy.y + copy.height) - Math.max(stage.y, copy.y));
        const type = (selector) => {
          const style = getComputedStyle(document.querySelector(selector));
          return { family: style.fontFamily.split(",")[0].replace(/["']/g, ""), size: style.fontSize, weight: style.fontWeight, lineHeight: style.lineHeight, color: style.color };
        };
        return {
          canvas: { ...canvasElement.dataset, width: canvasElement.width, height: canvasElement.height },
          stage, copy, panel, canvasBox: canvas, rail,
          canvasInsidePanel: inside(canvas, panel),
          railInsideStage: inside(rail, stage),
          panelClip: getComputedStyle(document.querySelector(selected.panel)).overflowX,
          stageCopyOverlapArea: overlapWidth * overlapHeight,
          horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          overflows, clippedDecorations,
          typography: { name: type(".agamemnon-home__name"), prose: type(".agamemnon-home__prose p"), socials: type(".agamemnon-home__socials a") },
          description: document.querySelector(".agamemnon-stage > .agamemnon-home__description")?.textContent ?? null,
          canvasLabel: canvasElement.getAttribute("aria-label"),
          canvasHidden: canvasElement.getAttribute("aria-hidden"),
          railText: document.querySelector(selected.rail)?.textContent,
          robots: document.querySelector('meta[name="robots"]')?.content,
          liveRegions: document.querySelectorAll("[aria-live]").length,
          retiredMarkup: document.querySelectorAll('[data-field-palette-target], [class*="field-"], [data-field-preview]').length,
          links: [...main.querySelectorAll("a[href]")].map((link) => link.getAttribute("href")),
        };
      }, selectors);
      Object.assign(result, measured);
      await layoutEvidence(page, result);
      const file = `${width}-composition.png`;
      const fullPage = await page.screenshot({ fullPage: true });
      await writeFile(path.join(args.out, file), fullPage);
      const stageFile = `${width}-composition-stage.png`;
      const metadata = await sharp(fullPage).metadata();
      const left = Math.max(0, Math.floor(measured.stage.x));
      const top = Math.max(0, Math.floor(measured.stage.y));
      await sharp(fullPage).extract({ left, top, width: Math.min(Math.ceil(measured.stage.width), metadata.width - left), height: Math.min(Math.ceil(measured.stage.height), metadata.height - top) }).png().toFile(path.join(args.out, stageFile));
      result.files = { fullPage: file, stage: stageFile };
      result.contrast = await measureContrast(page);
      addCheck(result, "The viewer is ready inside its clipped panel", measured.canvas.ready === "true" && measured.canvasInsidePanel && measured.panelClip === "clip", { canvas: measured.canvas, canvasBox: measured.canvasBox, panel: measured.panel });
      addCheck(result, "The stage never overlaps the prose and contains its caption", measured.stageCopyOverlapArea <= 1 && measured.railInsideStage, { stage: measured.stage, copy: measured.copy, rail: measured.rail });
      addCheck(result, "No horizontal overflow or escaping element", measured.horizontalOverflow <= 1 && measured.overflows.length === 0, { horizontalOverflow: measured.horizontalOverflow, overflows: measured.overflows });
      addCheck(result, "Visible text and enabled controls meet WCAG AA contrast", result.contrast.samples.filter((sample) => !sample.exempt).every((sample) => sample.ratio + 0.005 >= sample.minimum), { samples: result.contrast.samples });
      addCheck(result, "The development route is noindexed", /noindex/.test(measured.robots ?? "") && /nofollow/.test(measured.robots ?? ""), { robots: measured.robots });
      addCheck(result, "The visible 3D view is named for assistive technology and the poster description steps aside", measured.canvasHidden === "false" && !!measured.canvasLabel && measured.description === null && /agamemnon/i.test(measured.railText ?? ""), { description: measured.description, canvasLabel: measured.canvasLabel, railText: measured.railText });
      addCheck(result, "A temporary fixture is never presented as the sculpture", measured.canvas.status !== "fixture" || ((/fixture/i.test(measured.railText ?? "") && /not the sculpture/i.test(measured.railText ?? "")) && /not the finished sculpture/i.test(measured.canvasLabel ?? "")), { status: measured.canvas.status, railText: measured.railText, canvasLabel: measured.canvasLabel });
      addCheck(result, "No view switch or FIELD markup remains and every portfolio link is present", measured.retiredMarkup === 0 && measured.links.length >= 11, { retiredMarkup: measured.retiredMarkup, links: measured.links });
      addCheck(result, "Cold composition load has no errors, failed requests or keyboard requests", observed.pageErrors.length === 0 && observed.consoleErrors.length === 0 && observed.failedRequests.length === 0 && observed.keyboardRequests.length === 0, { diagnostics: observed });
    } catch (error) {
      result.failures.push(`Composition audit could not complete: ${error.stack || error.message}`);
      try { await page.screenshot({ path: path.join(args.out, `${width}-composition-failure.png`), fullPage: true }); } catch { /* best effort */ }
    } finally {
      result.diagnostics = observed;
      report.composition.viewports[width] = result;
      report.failures.push(...result.failures.map((failure) => `${width}: ${failure}`));
      await context.close();
      await writeFile(reportPath, JSON.stringify(report, null, 2));
      console.log(`${width} composition: ${result.failures.length ? result.failures.join("; ") : "pass"}`);
    }
  }
}

// --- Routes pass -----------------------------------------------------------
async function routesPass() {
  const base = new URL("../", new URL(args.url));
  const context = await browser.newContext(contextOptions(1440, 900));
  const result = { base: base.href, checks: [], failures: [], unverified: [], responses: [] };
  try {
    const page = await context.newPage();
    const visit = async (relative) => {
      const target = new URL(relative, base).href;
      const response = await page.goto(target, { waitUntil: "load" });
      const entry = { path: relative, url: target, status: response?.status() ?? null, robots: await page.locator('meta[name="robots"]').getAttribute("content").catch(() => null) };
      result.responses.push(entry);
      return { entry, response };
    };
    for (const retired of ["field/", "field/bronze/", "field/?palette=field", "field/bronze/?palette=bronze"]) {
      const { entry } = await visit(retired);
      addCheck(result, `Retired ${retired} is a real 404`, entry.status === 404, entry);
    }
    const { entry: shell } = await visit("agamemnon/");
    addCheck(result, "The development route serves with noindex, nofollow", shell.status === 200 && /noindex/.test(shell.robots ?? "") && /nofollow/.test(shell.robots ?? ""), shell);
    const { entry: home } = await visit("");
    addCheck(result, "The published home page still serves", home.status === 200, home);
    const { response: sitemapResponse } = await visit("sitemap.xml");
    const sitemap = await sitemapResponse.text();
    result.sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    addCheck(result, "The sitemap lists neither the development route nor FIELD", sitemapResponse.status() === 200 && result.sitemapUrls.length === 3 && result.sitemapUrls.every((url) => !/\/(?:agamemnon|field)\b/.test(new URL(url).pathname)), { sitemapUrls: result.sitemapUrls });
  } catch (error) {
    result.failures.push(`Routes audit could not complete: ${error.stack || error.message}`);
  } finally {
    report.routes = result;
    report.failures.push(...result.failures.map((failure) => `routes: ${failure}`));
    await context.close();
    await writeFile(reportPath, JSON.stringify(report, null, 2));
    console.log(`routes: ${result.failures.length ? result.failures.join("; ") : "pass"}`);
  }
}

// --- Reference calibration pass ----------------------------------------------
// The finished halftone must reproduce the canonical poster's screen. With
// ?finish=reference the viewer screens the canonical illustration itself, so
// any difference from the poster is the GPU screen's, not the sculpture's.
const CANONICAL_POSTER = "public/images/odyssey/agamemnon-bronze-poster-960.webp";
const CANONICAL_ILLUSTRATION = "public/images/odyssey/agamemnon-bronze.webp";
const GROUND = [11, 10, 8];
const rampColor = (coverage) => [20, 18, 16].map((shadow, channel) => (Math.max(0, Math.min(255, Math.round(shadow * coverage + [245, 215, 157][channel] * (1 - coverage)))) >> 4) * 17);
const RAMP = Array.from({ length: 101 }, (_, step) => rampColor(Math.max(0.001, step / 100)));
/** Distance from the nearest ground-to-ramp antialiasing blend. */
function paletteDistance(color) {
  let best = Infinity;
  for (const ink of RAMP) {
    const direction = ink.map((value, channel) => value - GROUND[channel]);
    const length = direction.reduce((sum, value) => sum + value * value, 0);
    const t = length ? Math.max(0, Math.min(1, direction.reduce((sum, value, channel) => sum + value * (color[channel] - GROUND[channel]), 0) / length)) : 0;
    best = Math.min(best, Math.hypot(...color.map((value, channel) => value - (GROUND[channel] + direction[channel] * t))));
  }
  return best;
}

async function referencePass() {
  report.reference = {
    method: "Viewer at ?finish=reference (canonical illustration through the GPU screen) captured at the stated device scale factor. The canonical poster is resampled to the same poster-frame rectangle and both are compared inside the canvas: blurred luma (σ = one dot pitch) for tone and structure, raw luma for dot placement, palette conformity, ink share, and lattice phase coherence at the published pitch versus ±1–4%. The silhouette tone thresholds are Astra's proposed A0 targets (docs/agamemnon-source-reference.md); the others are Opus's calibration bounds, not agreed tolerances.",
    thresholds: { blurredPearson: 0.96, blurredMaeLuma: 4, inkShareDifference: 0.03, paletteConformity: 0.995, latticePeakRatio: 3, silhouetteMeanLuma: 5, silhouetteBrightShare: 0.015 },
    viewports: {},
  };
  for (const [width, height] of viewports) {
    const context = await browser.newContext({ ...contextOptions(width, height), deviceScaleFactor: args.dpr });
    const result = { width, height, deviceScaleFactor: args.dpr, checks: [], failures: [], unverified: [] };
    const page = await context.newPage();
    const observed = diagnostics(page);
    try {
      const url = new URL(viewerUrl());
      url.searchParams.set("finish", "reference");
      await page.goto(url.href, { waitUntil: "networkidle" });
      await waitForViewer(page);
      await page.evaluate(() => document.activeElement?.blur());
      await page.evaluate(() => new Promise((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve))));
      const state = await snapshot(page);
      const halftone = JSON.parse(state.dataset.halftone);
      result.halftone = halftone;
      const shot = await page.locator(selectors.canvas).screenshot();
      const meta = await sharp(shot).metadata();
      const frame = { x: halftone.origin[0], y: halftone.origin[1], width: halftone.frame.width * halftone.pixelRatio, height: halftone.frame.height * halftone.pixelRatio };
      const x0 = Math.max(0, Math.ceil(frame.x));
      const y0 = Math.max(0, Math.ceil(frame.y));
      const x1 = Math.min(meta.width, Math.floor(frame.x + frame.width));
      const y1 = Math.min(meta.height, Math.floor(frame.y + frame.height));
      const w = x1 - x0;
      const h = y1 - y0;
      result.window = { x0, y0, width: w, height: h, frame, clippedRows: Math.round(frame.height - h), canvasDevice: [meta.width, meta.height] };
      const rendered = await sharp(shot).extract({ left: x0, top: y0, width: w, height: h }).removeAlpha().raw().toBuffer();
      const fullWidth = Math.round(frame.width);
      const fullHeight = Math.round(frame.height);
      const posterFull = await sharp(CANONICAL_POSTER).resize(fullWidth, fullHeight, { kernel: "cubic", fit: "fill" }).removeAlpha().raw().toBuffer();
      const poster = Buffer.alloc(w * h * 3);
      for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
        const sx = Math.min(fullWidth - 1, Math.round(x + x0 - frame.x));
        const sy = Math.min(fullHeight - 1, Math.round(y + y0 - frame.y));
        for (let channel = 0; channel < 3; channel += 1) poster[(y * w + x) * 3 + channel] = posterFull[(sy * fullWidth + sx) * 3 + channel];
      }
      const luma = (buffer) => Float64Array.from({ length: w * h }, (_, index) => 0.2126 * buffer[index * 3] + 0.7152 * buffer[index * 3 + 1] + 0.0722 * buffer[index * 3 + 2]);
      const blurred = async (buffer) => luma(await sharp(buffer, { raw: { width: w, height: h, channels: 3 } }).blur(Math.max(0.3, halftone.pitchDevice)).raw().toBuffer());
      const pearson = (a, b) => {
        const meanA = a.reduce((sum, value) => sum + value, 0) / a.length;
        const meanB = b.reduce((sum, value) => sum + value, 0) / b.length;
        let numerator = 0; let varianceA = 0; let varianceB = 0;
        for (let index = 0; index < a.length; index += 1) {
          numerator += (a[index] - meanA) * (b[index] - meanB);
          varianceA += (a[index] - meanA) ** 2;
          varianceB += (b[index] - meanB) ** 2;
        }
        return numerator / Math.sqrt(varianceA * varianceB);
      };
      const mae = (a, b) => a.reduce((sum, value, index) => sum + Math.abs(value - b[index]), 0) / a.length;
      const [renderedLuma, posterLuma] = [luma(rendered), luma(poster)];
      const [renderedBlur, posterBlur] = [await blurred(rendered), await blurred(poster)];
      // Astra's A0 tone metric: encoded Rec. 601 luma inside the illustration
      // silhouette (minimum RGB < 240), resampled to the same frame window.
      const illustrationFull = await sharp(CANONICAL_ILLUSTRATION).resize(fullWidth, fullHeight, { kernel: "cubic", fit: "fill" }).removeAlpha().raw().toBuffer();
      const mask = new Uint8Array(w * h);
      for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
        const sx = Math.min(fullWidth - 1, Math.round(x + x0 - frame.x));
        const sy = Math.min(fullHeight - 1, Math.round(y + y0 - frame.y));
        const offset = (sy * fullWidth + sx) * 3;
        mask[y * w + x] = Math.min(illustrationFull[offset], illustrationFull[offset + 1], illustrationFull[offset + 2]) < 240 ? 1 : 0;
      }
      const masked = (buffer) => {
        let sum = 0; let count = 0; let bright = 0;
        for (let index = 0; index < w * h; index += 1) {
          if (!mask[index]) continue;
          const value = 0.299 * buffer[index * 3] + 0.587 * buffer[index * 3 + 1] + 0.114 * buffer[index * 3 + 2];
          sum += value; count += 1; if (value > 80) bright += 1;
        }
        return { meanLuma: Number((sum / Math.max(1, count)).toFixed(3)), shareAbove80: Number((bright / Math.max(1, count)).toFixed(5)), pixels: count };
      };
      const ink = (values) => values.filter((value) => value > 14).length / values.length;
      let conforming = 0;
      for (let index = 0; index < w * h; index += 1) if (paletteDistance([rendered[index * 3], rendered[index * 3 + 1], rendered[index * 3 + 2]]) <= 8) conforming += 1;
      // Lattice phase: brightness at the published dot centres minus at the
      // cell corners. It peaks sharply only when the assumed lattice is the
      // printed one. (Luma autocorrelation under-reads the pitch by ~3% even on
      // the poster itself, so it is not used.)
      const origin = [frame.x - x0, frame.y - y0];
      const coherence = (values, scale) => {
        const p = halftone.pitchDevice * scale;
        let centre = 0; let corner = 0; let n = 0;
        for (let j = 0; origin[1] + (j + 0.5) * p < h - 1; j += 1) {
          const cy = origin[1] + (j + 0.5) * p;
          if (cy < 1) continue;
          for (let i = 0; origin[0] + (i + 0.5) * p < w - 1; i += 1) {
            const cx = origin[0] + (i + 0.5) * p;
            const kx = Math.round(origin[0] + i * p);
            const ky = Math.round(origin[1] + j * p);
            if (cx < 1 || kx < 0 || ky < 0) continue;
            centre += values[Math.round(cy) * w + Math.round(cx)];
            corner += values[ky * w + kx];
            n += 1;
          }
        }
        return n ? (centre - corner) / n : 0;
      };
      const scales = [0.96, 0.98, 0.99, 1, 1.01, 1.02, 1.04];
      const lattice = Object.fromEntries([["screen", renderedLuma], ["poster", posterLuma]].map(([name, values]) => [name, Object.fromEntries(scales.map((scale) => [scale, Number(coherence(values, scale).toFixed(2))]))]));
      result.metrics = {
        blurred: { pearson: Number(pearson(renderedBlur, posterBlur).toFixed(4)), maeLuma: Number(mae(renderedBlur, posterBlur).toFixed(2)) },
        raw: { pearson: Number(pearson(renderedLuma, posterLuma).toFixed(4)), maeLuma: Number(mae(renderedLuma, posterLuma).toFixed(2)) },
        inkShare: { rendered: Number(ink(renderedLuma).toFixed(4)), poster: Number(ink(posterLuma).toFixed(4)) },
        meanLuma: { rendered: Number((renderedLuma.reduce((sum, value) => sum + value, 0) / renderedLuma.length).toFixed(2)), poster: Number((posterLuma.reduce((sum, value) => sum + value, 0) / posterLuma.length).toFixed(2)) },
        paletteConformity: Number((conforming / (w * h)).toFixed(5)),
        pitchDevicePixels: Number(halftone.pitchDevice.toFixed(3)),
        lattice,
        silhouetteTone: { screen: masked(rendered), poster: masked(poster) },
      };
      const t = report.reference.thresholds;
      const m = result.metrics;
      addCheck(result, "The GPU screen reproduces the poster's tone and structure (blurred luma)", m.blurred.pearson >= t.blurredPearson && m.blurred.maeLuma <= t.blurredMaeLuma, { blurred: m.blurred, thresholds: t });
      addCheck(result, "The GPU screen prints the poster's ink share", Math.abs(m.inkShare.rendered - m.inkShare.poster) <= t.inkShareDifference, { inkShare: m.inkShare });
      addCheck(result, "Every printed pixel is the ground, a two-ink ramp colour or their antialiased blend", m.paletteConformity >= t.paletteConformity, { paletteConformity: m.paletteConformity });
      const peaked = (record) => {
        const others = Object.entries(record).filter(([scale]) => Number(scale) !== 1).map(([, value]) => value);
        return record[1] > 0 && record[1] >= t.latticePeakRatio * Math.max(0.1, ...others);
      };
      addCheck(result, "Dots lie on the published 106-column lattice, in phase with the poster's dots", peaked(m.lattice.screen) && peaked(m.lattice.poster), { lattice: m.lattice, pitchDevicePixels: m.pitchDevicePixels });
      const tone = m.silhouetteTone;
      addCheck(result, "Inside the illustration silhouette the screen meets Astra's A0 tone targets (mean luma within 5/255, share above 80 within 1.5 points)", Math.abs(tone.screen.meanLuma - tone.poster.meanLuma) <= t.silhouetteMeanLuma && Math.abs(tone.screen.shareAbove80 - tone.poster.shareAbove80) <= t.silhouetteBrightShare, { silhouetteTone: tone });
      const files = {
        screen: `${width}-reference-screen.png`,
        poster: `${width}-reference-poster.png`,
      };
      await sharp(rendered, { raw: { width: w, height: h, channels: 3 } }).png().toFile(path.join(args.out, files.screen));
      await sharp(poster, { raw: { width: w, height: h, channels: 3 } }).png().toFile(path.join(args.out, files.poster));
      // Side-by-side crops at the plan's comparison areas: poster left, GPU screen right.
      const areas = { helmet: [0.22, 0.0, 0.42, 0.26], chest: [0.25, 0.22, 0.45, 0.22], shield: [0.6, 0.3, 0.4, 0.42], swordHand: [0.0, 0.5, 0.38, 0.4], cloth: [0.15, 0.7, 0.55, 0.3] };
      result.pairs = [];
      for (const [name, [u, v, du, dv]] of Object.entries(areas)) {
        const left = Math.max(0, Math.round(frame.width * u - (x0 - frame.x)));
        const top = Math.max(0, Math.round(frame.height * v - (y0 - frame.y)));
        const cropWidth = Math.min(w - left, Math.round(frame.width * du));
        const cropHeight = Math.min(h - top, Math.round(frame.height * dv));
        if (cropWidth < 16 || cropHeight < 16) continue;
        const scale = Math.max(1, Math.floor(480 / Math.max(cropWidth, cropHeight)));
        const piece = async (buffer) => sharp(buffer, { raw: { width: w, height: h, channels: 3 } }).extract({ left, top, width: cropWidth, height: cropHeight }).resize(cropWidth * scale, cropHeight * scale, { kernel: "nearest" }).png().toBuffer();
        const file = `${width}-reference-pair-${name}.png`;
        await sharp({ create: { width: cropWidth * scale * 2 + 12, height: cropHeight * scale, channels: 3, background: "#262626" } })
          .composite([{ input: await piece(poster), left: 0, top: 0 }, { input: await piece(rendered), left: cropWidth * scale + 12, top: 0 }]).png().toFile(path.join(args.out, file));
        result.pairs.push({ name, file, left: "canonical poster", right: "GPU screen of the canonical illustration", devicePixels: { left, top, width: cropWidth, height: cropHeight } });
      }
      result.files = files;
      addCheck(result, "Reference capture has no page errors, console errors or failed requests", observed.pageErrors.length === 0 && observed.consoleErrors.length === 0 && observed.failedRequests.length === 0, { diagnostics: observed });
    } catch (error) {
      result.failures.push(`Reference audit could not complete: ${error.stack || error.message}`);
    } finally {
      result.diagnostics = observed;
      report.reference.viewports[width] = result;
      report.failures.push(...result.failures.map((failure) => `${width}: ${failure}`));
      await context.close();
      await writeFile(reportPath, JSON.stringify(report, null, 2));
      console.log(`${width} reference: ${result.failures.length ? result.failures.join("; ") : "pass"} ${JSON.stringify(result.metrics ?? {})}`);
    }
  }
}

// --- Network pass ----------------------------------------------------------
/** Classify a request by the asset role it plays for the sculpture route. */
function assetRole(pathname, resourceType) {
  if (/\/fields\/keyboard-preview[^/]*$/.test(pathname)) return "keyboard";
  if (/\/fields\/agamemnon-(?:compact|detailed)\.bin$/.test(pathname)) return "voxel-field";
  if (/\/agamemnon(?:-fixture)?\/.*\.glb$/.test(pathname)) return "sculpture-mesh";
  if (/\/agamemnon(?:-fixture)?\/.*\.(?:ktx2|hdr|exr)$/.test(pathname) || /\/agamemnon(?:-fixture)?\/.*\/(?:textures|environment)\//.test(pathname)) return "sculpture-texture";
  if (/\/agamemnon(?:-fixture)?\/.*\.json$/.test(pathname)) return "sculpture-manifest";
  if (/\/images\/odyssey\/agamemnon-bronze(?:-640)?\.webp$/.test(pathname)) return "reference-illustration";
  if (/agamemnon[^/]*poster[^/]*\.webp$/.test(pathname) || /\/agamemnon\/.*poster[^/]*\.webp$/.test(pathname)) return "poster";
  if (/\/images\/marks\//.test(pathname)) return "mark";
  if (resourceType === "document") return "document";
  if (resourceType === "script") return "script";
  if (resourceType === "font") return "font";
  if (resourceType === "stylesheet") return "stylesheet";
  if (resourceType === "image") return "image";
  return resourceType;
}

async function networkPass() {
  report.network = {
    method: "One fresh browser context per width (empty HTTP cache). Every finished request is recorded with Playwright request.sizes(); script bodies are inspected for the Three.js WebGLRenderer to identify 3D chunks. Bytes are the response bodies served by the local server, which does not compress; GitHub Pages compression would reduce text transfer.",
    viewports: {},
  };
  for (const [width, height] of viewports) {
    const context = await browser.newContext(contextOptions(width, height));
    const result = { width, height, checks: [], failures: [], unverified: [], requests: [] };
    const page = await context.newPage();
    const observed = diagnostics(page);
    const pending = [];
    page.on("requestfinished", (request) => {
      pending.push((async () => {
        const url = new URL(request.url());
        const response = await request.response();
        const sizes = await request.sizes().catch(() => null);
        let containsThree = false;
        if (request.resourceType() === "script" && response) {
          const body = await response.body().catch(() => null);
          containsThree = !!body && body.includes("WebGLRenderer");
        }
        result.requests.push({
          path: url.pathname, query: url.search, method: request.method(), resourceType: request.resourceType(),
          role: assetRole(url.pathname, request.resourceType()), status: response?.status() ?? null,
          bodyBytes: sizes?.responseBodySize ?? null, containsThree,
        });
      })());
    });
    try {
      await page.goto(viewerUrl(), { waitUntil: "networkidle" });
      await waitForViewer(page);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(args.idleMs);
      await Promise.all(pending);
      const state = await snapshot(page);
      result.viewer = { quality: state.quality, ready: state.ready, dataset: state.dataset };
      const byRole = {};
      for (const request of result.requests) {
        byRole[request.role] ??= { count: 0, bytes: 0, paths: [] };
        byRole[request.role].count += 1;
        byRole[request.role].bytes += request.bodyBytes ?? 0;
        byRole[request.role].paths.push(request.path);
      }
      const keyOf = (request) => `${request.method} ${request.path}${request.query}`;
      const counts = new Map();
      for (const request of result.requests) counts.set(keyOf(request), (counts.get(keyOf(request)) ?? 0) + 1);
      result.duplicates = [...counts].filter(([, count]) => count > 1).map(([key, count]) => ({ key, count }));
      result.threeChunks = result.requests.filter((request) => request.containsThree).map((request) => ({ path: request.path, bytes: request.bodyBytes }));
      result.byRole = byRole;
      result.totalBytes = result.requests.reduce((sum, request) => sum + (request.bodyBytes ?? 0), 0);
      const sculpture = result.requests.filter((request) => ["voxel-field", "sculpture-mesh", "sculpture-texture", "sculpture-manifest"].includes(request.role));
      result.sculptureBytes = sculpture.reduce((sum, request) => sum + (request.bodyBytes ?? 0), 0);
      addCheck(result, "No keyboard specimen request", !byRole.keyboard, { keyboard: byRole.keyboard ?? null });
      if (result.viewer.dataset?.engine?.startsWith("three.js")) {
        const meshes = byRole["sculpture-mesh"]?.paths ?? [];
        const other = result.viewer.quality === "compact" ? "detailed" : "compact";
        addCheck(result, "One manifest and exactly the mounted profile's mesh; the other profile is never requested", (byRole["sculpture-manifest"]?.count ?? 0) === 1 && meshes.length === 1 && meshes[0].includes(result.viewer.quality) && !meshes.some((url) => url.includes(other)), { quality: result.viewer.quality, meshes, manifests: byRole["sculpture-manifest"] ?? null });
        addCheck(result, "The finished view never downloads the reference illustration or a voxel field", !byRole["reference-illustration"] && !byRole["voxel-field"], { reference: byRole["reference-illustration"] ?? null, voxel: byRole["voxel-field"] ?? null });
      }
      addCheck(result, "No asset is requested twice during a cold load", result.duplicates.length === 0, { duplicates: result.duplicates });
      addCheck(result, "Cold load has no page errors, console errors or failed requests", observed.pageErrors.length === 0 && observed.consoleErrors.length === 0 && observed.failedRequests.length === 0, { diagnostics: observed });
    } catch (error) {
      result.failures.push(`Network audit could not complete: ${error.stack || error.message}`);
    } finally {
      result.diagnostics = observed;
      report.network.viewports[width] = result;
      report.failures.push(...result.failures.map((failure) => `${width}: ${failure}`));
      report.unverified.push(...result.unverified.map((finding) => `${width}: ${finding}`));
      await context.close();
      await writeFile(reportPath, JSON.stringify(report, null, 2));
      console.log(`${width} network: ${result.failures.length ? `${result.failures.length} failure(s)` : "pass"}; ${result.requests.length} requests, ${result.totalBytes} bytes, sculpture ${result.sculptureBytes} bytes, quality ${result.viewer?.quality}`);
    }
  }
}

async function motionPass() {
  report.motion = { method: "Browser video of native keyboard input: full-figure orbit with accumulating surface discovery, complete-control activation, a second orbit, and manual Home reset. Video capture is excluded from performance evidence.", viewports: {} };
  for (const [width, height] of viewports) {
    const context = await browser.newContext({ ...contextOptions(width, height), recordVideo: { dir: path.join(args.out, "video-temp"), size: { width, height } } });
    const page = await context.newPage();
    const video = page.video();
    const observed = diagnostics(page);
    const result = { checks: [], failures: [], unverified: [], phases: [] };
    try {
      await page.goto(viewerUrl(), { waitUntil: "load" });
      await waitForViewer(page);
      result.initial = await snapshot(page);
      initialMeshEvidence(result, result.initial, width);
      const opening = result.initial;
      const orbit = async (name) => {
        await page.locator("[data-fit-figure]").click();
        await waitForDraw(page);
        await page.locator(selectors.canvas).focus();
        const start = await snapshot(page);
        const samples = [start];
        let radians = 0;
        for (let step = 0; step < 64 && radians < Math.PI * 2; step += 1) {
          const change = await cameraChange(page, () => page.keyboard.press("ArrowRight"));
          radians += angleDifference(change.before.azimuth, change.after.azimuth);
          samples.push(change.after);
          await page.waitForTimeout(80);
        }
        const phase = { name, radians, samples };
        result.phases.push(phase);
        addCheck(result, `${name} traverses the complete azimuth while preserving discovered source surfaces`, radians >= Math.PI * 2 && samples.slice(1).every((state, index) => constructionRetained(samples[index], state) && areaProgressConsistent(state)), phase);
        addCheck(result, `${name} retains the selected rendering finish`, samples.every((state) => state.dataset.finish === start.dataset.finish), { finish: start.dataset.finish });
        return samples.at(-1);
      };
      const discovered = await orbit("Discovery orbit");
      const completeButton = page.locator("[data-complete-sculpture]");
      if (!(await completeButton.isDisabled())) {
        await completeButton.click();
        await waitForDraw(page);
      }
      result.completed = await snapshot(page);
      addCheck(result, "Complete view fills all patches without changing the orbit camera or finish", result.completed.coverage === 1 && sameCamera(discovered, result.completed) && result.completed.dataset.finish === discovered.dataset.finish, { discovered, completed: result.completed });
      await orbit("Completed orbit");
      await page.keyboard.press("Home");
      await waitForDraw(page);
      result.reset = await snapshot(page);
      addCheck(result, "Manual reset restores the opening crop and retains the complete sculpture", sameCamera(opening, result.reset) && result.reset.coverage === 1, { opening, reset: result.reset });
      await page.waitForTimeout(500);
      addCheck(result, "Recorded motion has no console, page or request errors", !observed.pageErrors.length && !observed.consoleErrors.length && !observed.failedRequests.length, { diagnostics: observed });
    } catch (error) {
      result.failures.push(`Motion audit could not complete: ${error.stack || error.message}`);
    } finally {
      await context.close();
      const filename = `${width}-orbit.webm`;
      await video.saveAs(path.join(args.out, filename));
      await video.delete();
      result.video = filename;
      result.diagnostics = observed;
      report.motion.viewports[width] = result;
      report.failures.push(...result.failures.map((finding) => `${width}: ${finding}`));
      await writeFile(reportPath, JSON.stringify(report, null, 2));
      console.log(`${width} motion: ${result.failures.length ? result.failures.join("; ") : "pass"}`);
    }
  }
}

let browser;
if (["all", "composition", "routes", "reference", "detail", "performance", "network", "motion"].includes(args.pass)) {
  const launched = await launchBrowser({ headless: args.headless === "yes" });
  browser = launched.browser;
  report.browser = { channel: launched.channel, version: browser.version(), chromeLaunchError: launched.chromeLaunchError };
}
try {
  if (args.pass === "composition") await compositionPass();
  if (args.pass === "routes") await routesPass();
  if (args.pass === "reference") await referencePass();
  if (args.pass === "detail") await detailPass();
  if (args.pass === "performance") await performancePass();
  if (args.pass === "network") await networkPass();
  if (args.pass === "motion") await motionPass();
  if (args.pass === "all") for (const [width, height] of viewports) {
    const context = await browser.newContext(contextOptions(width, height));
    const result = { width, height, mobile: width !== 1440, checks: [], failures: [], unverified: [] };
    const page = await context.newPage();
    const observed = diagnostics(page);
    await installInteractionJournal(page);
    try {
      await page.goto(viewerUrl(), { waitUntil: "networkidle" });
      await waitForViewer(page);
      result.initial = await snapshot(page);
      addCheck(result, "Viewer publishes a finite camera and render count", ["azimuth", "polar", "distance", "renders"].every((key) => Number.isFinite(result.initial[key])) && result.initial.distance > 0 && result.initial.renders > 0, { initial: result.initial });
      initialMeshEvidence(result, result.initial, width);
      await layoutEvidence(page, result);
      const fullPageFile = `${width}-full-page.png`;
      await page.screenshot({ path: path.join(args.out, fullPageFile), fullPage: true });
      result.fullPageFile = fullPageFile;
      await idleEvidence(page, "Default view has no idle camera changes or renders", result);
      const defaultCamera = await keyboardViews(page, width, result);
      await manualPointer(page, context, width, result);
      addCheck(result, "Home shortcut returns to the same initial camera", sameCamera(defaultCamera, await snapshot(page)), { expected: defaultCamera, observed: await snapshot(page) });
      await idleEvidence(page, "Released pointer interactions do not continue orbiting or repainting", result);
      await focusControlEvidence(page, width, height, result);
      await completeControlEvidence(page, result);
      await reducedMotion(page, result);
      await offscreenLifecycle(page, result);
      await hiddenLifecycle(page, context, result);
      await remountTeardown(page, result, observed);
      addCheck(result, "No keyboard specimen asset is requested", observed.keyboardRequests.length === 0, { keyboardRequests: observed.keyboardRequests });
      if (width === 390) await contextLoss(page, width, result);
      addCheck(result, "Normal interaction has no page errors, console errors or failed requests", observed.pageErrors.length === 0 && observed.consoleErrors.length === 0 && observed.failedRequests.length === 0, { diagnostics: observed });
    } catch (error) {
      result.failures.push(`Audit could not complete: ${error.stack || error.message}`);
      try {
        const file = `${width}-failure.png`;
        await page.screenshot({ path: path.join(args.out, file), fullPage: true });
        result.failureFile = file;
        result.failureState = await snapshot(page);
      } catch (captureError) {
        result.unverified.push(`Failure screenshot/state unavailable: ${captureError.message}`);
      }
    } finally {
      result.diagnostics = observed;
      report.viewports[width] = result;
      report.failures.push(...result.failures.map((failure) => `${width}: ${failure}`));
      report.unverified.push(...result.unverified.map((finding) => `${width}: ${finding}`));
      await context.close();
      await writeFile(reportPath, JSON.stringify(report, null, 2));
      console.log(`${width}: ${result.failures.length ? `${result.failures.length} failure(s)` : "pass"}; ${result.checks.length} checks`);
    }
  }
  if (args.pass === "all") for (const [width, height] of viewports) {
    for (const mode of ["no-js", "no-webgl"]) {
      const item = await fallbackEvidence(browser, mode, width, height);
      report.fallbacks.push(item);
      report.failures.push(...item.failures.map((failure) => `${width} ${mode}: ${failure}`));
      report.unverified.push(...item.unverified.map((finding) => `${width} ${mode}: ${finding}`));
      await writeFile(reportPath, JSON.stringify(report, null, 2));
      console.log(`${width} ${mode}: ${item.failures.length ? `${item.failures.length} failure(s)` : "pass"}`);
    }
  }
  if (args.nativeVisibility === "yes" || args.pass === "visibility") {
    report.nativeVisibility = { viewports: {} };
    for (const [width, height] of viewports) {
      const native = await nativeWindowVisibility(width, height);
      report.nativeVisibility.viewports[width] = native;
      report.failures.push(...native.failures.map((failure) => `Native visibility ${width}: ${failure}`));
      report.unverified.push(...native.unverified.map((finding) => `Native visibility ${width}: ${finding}`));
      await writeFile(reportPath, JSON.stringify(report, null, 2));
    }
  }
} finally {
  if (browser) await browser.close();
  report.passed = report.failures.length === 0;
  report.complete = report.passed && report.unverified.length === 0;
  await writeFile(reportPath, JSON.stringify(report, null, 2));
}
console.log(JSON.stringify({ reportPath, passed: report.passed, failures: report.failures, unverified: report.unverified }, null, 2));
if (!report.passed) process.exitCode = 1;
