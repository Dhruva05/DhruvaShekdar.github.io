/* global window */
/** Decode/render a scratch export in the existing viewer without changing its
 * selected manifest. Request substitution applies only to this test browser.
 * --manifest <file> --public <scratch public dir> --out <evidence dir>
 * [--url http://127.0.0.1:3000/agamemnon/]
 * --cameraCheck exercises opening/full-figure/detail/reset and idle behavior.
 * --widths 320,390,768,1440 --finish halftone captures the responsive GPU finish.
 * This checks loader/camera compatibility, not sculpture fidelity or runtime budgets.
 */
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { PerspectiveCamera, Vector3 } from "three";

const { values } = parseArgs({ options: {
  manifest: { type: "string" }, public: { type: "string" }, out: { type: "string" },
  url: { type: "string", default: "http://127.0.0.1:3000/agamemnon/" },
  cameraCheck: { type: "boolean", default: false },
  finish: { type: "string", default: "pbr" },
  widths: { type: "string", default: "1440" },
  replace: { type: "string", default: "/agamemnon-fixture/manifest.json" },
} });
if (!values.manifest || !values.public || !values.out) throw new Error("Required: --manifest --public --out");
if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(values.url).hostname)) throw new Error("Use a local preview origin");
const widths = values.widths.split(",").map(Number);
const viewportHeights = { 320: 568, 390: 844, 768: 1024, 1440: 900 };
if (widths.some((width) => !viewportHeights[width])) throw new Error("Use target widths 320,390,768,1440");
if (!["pbr", "halftone"].includes(values.finish)) throw new Error("--finish must be pbr or halftone; reference is a 2D diagnostic");
const out = path.resolve(values.out);
const publicDirectory = path.resolve("public");
if (out === publicDirectory || out.startsWith(`${publicDirectory}${path.sep}`)) throw new Error("Evidence belongs outside public/");
try {
  await access(path.join(out, "report.json"));
  throw new Error("Choose a fresh evidence directory");
} catch (error) { if (error.code !== "ENOENT") throw error; }
await mkdir(out, { recursive: true });
const manifestBytes = await readFile(values.manifest);
const manifest = JSON.parse(manifestBytes);
const records = [...Object.values(manifest.profiles).map((p) => p.glb), ...Object.values(manifest.environments ?? {})];
const replacements = new Map([[values.replace, { body: manifestBytes, contentType: "application/json" }]]);
for (const record of records) {
  const file = path.resolve(values.public, `.${record.url}`);
  if (!file.startsWith(`${path.resolve(values.public)}${path.sep}`)) throw new Error("Asset escapes scratch public directory");
  replacements.set(record.url, { body: await readFile(file), contentType: record.url.endsWith(".glb") ? "model/gltf-binary" : "application/octet-stream" });
}
let browser;
try { browser = await chromium.launch({ channel: "chrome", headless: true }); }
catch { browser = await chromium.launch({ headless: true }); }
const report = { kind: "Scratch export loader smoke; assets substituted only in isolated test browser", manifest: path.resolve(values.manifest), label: manifest.label, settings: { cameraCheck: values.cameraCheck, finish: values.finish, widths }, profiles: [], failures: [] };
// Keep the exact substituted input with its evidence; a /tmp source is ephemeral.
await writeFile(path.join(out, "input-manifest.json"), manifestBytes);
try {
  for (const quality of ["compact", "detailed"]) for (const width of widths) {
    const context = await browser.newContext({ viewport: { width, height: viewportHeights[width] }, isMobile: width < 1024, hasTouch: width < 1024, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const page = await context.newPage();
    const errors = [], served = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    page.on("requestfailed", (request) => errors.push(`${request.url()}: ${request.failure()?.errorText}`));
    await page.route("**/*", async (route) => {
      const pathname = new URL(route.request().url()).pathname;
      const replacement = replacements.get(pathname);
      if (!replacement) return route.continue();
      served.push(pathname);
      await route.fulfill({ status: 200, ...replacement });
    });
    const url = new URL(values.url);
    url.searchParams.set("quality", quality);
    url.searchParams.set("finish", values.finish);
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    await page.locator(".agamemnon-stage").scrollIntoViewIfNeeded();
    let state;
    const cameraChecks = [];
    try {
      await page.waitForFunction(() => {
        const canvas = document.querySelector(".agamemnon-3d-canvas");
        return canvas?.dataset.ready === "true" && canvas.dataset.motion === "idle" && canvas.dataset.pendingRaf === "0";
      }, null, { timeout: 45000 });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(document.querySelector(".agamemnon-home")?.getAnimations({ subtree: true }).map((animation) => animation.finished.catch(() => {})) ?? []);
      });
      await page.locator(".agamemnon-stage").scrollIntoViewIfNeeded();
      state = await page.locator(".agamemnon-3d-canvas").evaluate((canvas) => ({ ...canvas.dataset }));
      await page.locator(".agamemnon-stage").screenshot({ path: path.join(out, `${quality}-${width}.png`) });
      if (values.cameraCheck) {
        const canvas = page.locator(".agamemnon-3d-canvas");
        const initial = JSON.parse(state.camera);
        const checkReference = async (label) => {
          const data = await canvas.evaluate((element) => ({ ...element.dataset }));
          const actual = JSON.parse(data.camera);
          const expected = manifest.reference?.camera;
          if (expected) {
            for (const key of ["position", "target"]) if (actual[key].some((value, axis) => Math.abs(value - expected[key][axis]) > 1e-9)) errors.push(`${label}: ${key} differs from reference camera`);
            if (actual.fov !== expected.fovDegrees || actual.framing !== "reference") errors.push(`${label}: reference lens/framing changed`);
            const frame = JSON.parse(data.halftone)?.frame;
            if (frame) {
              // Camera/layout arithmetic uses integer client dimensions, as the renderer
              // does; getBoundingClientRect can differ by a fractional CSS pixel.
              const box = await canvas.evaluate((element) => ({ width: element.clientWidth, height: element.clientHeight }));
              if (frame.x < -0.1 || frame.y < -0.1 || frame.x + frame.width > box.width + 0.1 || frame.y + frame.height > box.height + 0.1) errors.push(`${label}: authored frame clipped by canvas`);
              const source = new PerspectiveCamera(expected.fovDegrees, 2 / 3, 0.01, 100);
              source.position.fromArray(expected.position); source.lookAt(new Vector3().fromArray(expected.target)); source.updateMatrixWorld();
              const runtime = source.clone(); runtime.aspect = actual.aspect; runtime.view = actual.view; runtime.updateProjectionMatrix();
              for (const landmark of manifest.reference.landmarks) {
                const a = new Vector3().fromArray(landmark.world).project(source);
                const b = new Vector3().fromArray(landmark.world).project(runtime);
                const error = Math.hypot((b.x + 1) * box.width / 2 - frame.x - (a.x + 1) * frame.width / 2, (1 - b.y) * box.height / 2 - frame.y - (1 - a.y) * frame.height / 2);
                if (error > 0.01) errors.push(`${label}: ${landmark.name} projection deviates ${error}px`);
              }
            }
          } else if (actual.position.some((value, axis) => Math.abs(value - initial.position[axis]) > 1e-9)) errors.push(`${label}: fixture reset changed`);
          cameraChecks.push({ label, camera: actual, renders: data.renders });
        };
        const settleCamera = async () => {
          // ResizeObserver and intersection notifications can enqueue draws after
          // the first animation frame; allow layout to paint before sampling.
          await page.evaluate(() => new Promise((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve))));
          await page.waitForFunction(() => document.querySelector(".agamemnon-3d-canvas")?.dataset.pendingRaf === "0");
        };
        const clickAndDraw = async (selector) => {
          await settleCamera();
          await page.locator(selector).click();
          const region = selector.match(/data-detail-focus="([^"]+)"/)?.[1];
          const framing = region ? "detail" : selector === "[data-fit-figure]" ? "figure" : "reference";
          await page.waitForFunction(({ framing, region }) => {
            const data = document.querySelector(".agamemnon-3d-canvas")?.dataset;
            return data?.camera && JSON.parse(data.camera).framing === framing && (!region || data.detailFocus === region) && data.pendingRaf === "0";
          }, { framing, region });
        };
        await checkReference("opening");
        const beforeResize = await canvas.getAttribute("data-renders");
        // At768px the panel is capped at640px; cross that cap to exercise ResizeObserver.
        await page.setViewportSize({ width: width === 768 ? 600 : width + 20, height: viewportHeights[width] });
        await page.waitForFunction((before) => Number(document.querySelector(".agamemnon-3d-canvas")?.dataset.renders) > Number(before), beforeResize);
        await settleCamera();
        await checkReference("responsive resize");
        await page.setViewportSize({ width, height: viewportHeights[width] });
        await settleCamera();
        await checkReference("restored viewport");
        for (const selector of ["[data-fit-figure]", '[data-detail-focus="helmet"]', '[data-detail-focus="swordHand"]', '[data-detail-focus="shield"]']) {
          await clickAndDraw(selector);
          const pose = JSON.parse(await canvas.getAttribute("data-camera"));
          if (pose.view?.enabled || pose.framing === "reference") errors.push(`${selector}: inspection retained the reference crop`);
          cameraChecks.push({ label: selector, camera: pose });
          await canvas.focus();
          await page.keyboard.press("Home");
          await settleCamera();
          await checkReference(`reset after ${selector}`);
        }
        await settleCamera();
        const before = await canvas.getAttribute("data-renders");
        await page.waitForTimeout(350);
        if (await canvas.getAttribute("data-renders") !== before) errors.push("Camera transitions left recurring idle draws");
      }
    } catch (error) { errors.push(error.message); }
    const meshes = served.filter((url) => url.endsWith(".glb"));
    if (meshes.length !== 1 || meshes[0] !== manifest.profiles[quality].glb.url) errors.push("Expected only the selected profile GLB");
    report.profiles.push({ quality, width, finish: values.finish, served, state, cameraChecks, errors });
    report.failures.push(...errors.map((error) => `${quality}/${width}: ${error}`));
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(path.join(out, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
}
console.log(JSON.stringify({ out, failures: report.failures, profiles: report.profiles.map((p) => ({ quality: p.quality, ready: p.state?.ready, meshes: p.served.filter((url) => url.endsWith(".glb")) })) }, null, 2));
if (report.failures.length) process.exitCode = 1;
