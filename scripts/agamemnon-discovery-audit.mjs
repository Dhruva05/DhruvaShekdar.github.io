#!/usr/bin/env node
/* global window, WebGL2RenderingContext */
/**
 * Focused O4 proof that needs fresh mounts rather than the general audit's
 * already completed sculpture: live reduced-motion completion, reduced initial
 * mount, repeated-angle mask uploads, and partial offscreen preservation.
 * Uses the same Chrome-first launch and mobile emulation as the existing audit.
 * No GPU pixel readback. Each mask upload is observed on this viewer's context.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { contextOptions, launchBrowser, parseArgs, requireNewReport } from "./scene-strip.mjs";

const args = parseArgs(process.argv, { url: "http://127.0.0.1:3000/agamemnon/", out: "audit-artifacts/agamemnon-realism/browser/o4-fresh-discovery", widths: "320,390,768,1440" });
const origin = new URL(args.url);
if (!["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname)) throw new Error("Use a local preview origin");
if (origin.searchParams.get("finish") === "reference" || origin.searchParams.has("discovery")) throw new Error("Use real mesh discovery, without reference/complete diagnostics");
const sizes = [[320, 568], [390, 844], [768, 1024], [1440, 900]].filter(([width]) => args.widths.split(",").map(Number).includes(width));
if (!sizes.length) throw new Error("Choose target widths 320,390,768,1440");
const file = path.join(args.out, "report.json");
await requireNewReport(file);
await mkdir(args.out, { recursive: true });
const report = { kind: "Fresh source-patch discovery and actual mask-upload proof; fixture behavior is not artwork acceptance", url: args.url, viewports: {}, failures: [] };
const { browser } = await launchBrowser({ headless: true });
const selector = ".agamemnon-3d-canvas";
const state = (page) => page.locator(selector).evaluate((canvas) => ({ ...canvas.dataset, maskGpuUploads: window.agamemnonPatchUploads.calls, maskGpuBytes: window.agamemnonPatchUploads.bytes, completeDisabled: document.querySelector("[data-complete-sculpture]").disabled }));
const settled = (page) => page.waitForFunction((selector) => {
  const data = document.querySelector(selector)?.dataset;
  return data?.ready === "true" && data.motion === "idle" && data.pendingRaf === "0";
}, selector);
async function open(width, height, reducedMotion) {
  const context = await browser.newContext({ ...contextOptions(width, height), reducedMotion });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("requestfailed", (request) => errors.push(`${request.url()}: ${request.failure()?.errorText}`));
  await page.addInitScript(() => {
    window.agamemnonPatchUploads = { calls: 0, bytes: 0 };
    for (const name of ["texImage2D", "texSubImage2D"]) {
      const original = WebGL2RenderingContext.prototype[name];
      WebGL2RenderingContext.prototype[name] = function (...args) {
        const result = original.apply(this, args);
        const height = args[name === "texImage2D" ? 4 : 5];
        if (this.canvas?.classList.contains("agamemnon-3d-canvas") && height === 1 && args[6] === this.RED) {
          window.agamemnonPatchUploads.calls += 1;
          window.agamemnonPatchUploads.bytes += args[8]?.byteLength ?? 0;
        }
        return result;
      };
    }
  });
  await page.goto(args.url, { waitUntil: "networkidle" });
  await page.locator(".agamemnon-stage").scrollIntoViewIfNeeded();
  await settled(page);
  return { context, page, errors };
}
async function key(page, key) {
  const before = Number((await state(page)).renders);
  await page.keyboard.press(key);
  await page.waitForFunction(({ selector, before }) => Number(document.querySelector(selector)?.dataset.renders) > before, { selector, before });
  await settled(page);
}
const retained = (before, after) => Number(after.revealed) >= Number(before.revealed) && Number(after.revealedArea) >= Number(before.revealedArea);
const sameMask = (before, after) => before.revealed === after.revealed && before.revealedArea === after.revealedArea && before.discoveryUploads === after.discoveryUploads && before.maskGpuUploads === after.maskGpuUploads;
try {
  for (const [width, height] of sizes) {
    const result = { checks: [], states: {}, errors: [] };
    const check = (name, passed) => { result.checks.push({ name, passed: !!passed }); if (!passed) report.failures.push(`${width}: ${name}`); };
    let session;
    try {
      session = await open(width, height, "no-preference");
      const page = session.page;
      const initial = result.states.initial = await state(page);
      check("Fresh normal mount starts partial source-area discovery", initial.discovery === "surface-patches" && Number(initial.coverage) > 0 && Number(initial.coverage) < 1 && !initial.completeDisabled);
      await page.locator(selector).focus();
      for (let i = 0; i < 12; i += 1) await key(page, "ArrowRight");
      const side = result.states.side = await state(page);
      check("New viewing directions expose additional source patches", retained(initial, side) && Number(side.revealed) > Number(initial.revealed));
      await key(page, "Home");
      const beforeRepeat = result.states.beforeRepeat = await state(page);
      for (let i = 0; i < 12; i += 1) await key(page, "ArrowRight");
      await key(page, "Home");
      const afterRepeat = result.states.afterRepeat = await state(page);
      check("Repeating the same camera path changes neither discovered area nor actual mask uploads", sameMask(beforeRepeat, afterRepeat));
      check("The GPU upload probe observed real mask traffic before repetition", initial.maskGpuUploads > 0 && side.maskGpuUploads > initial.maskGpuUploads);
      await page.evaluate(() => { const spacer = document.createElement("div"); spacer.id = "patch-audit-spacer"; spacer.style.height = "300vh"; document.body.append(spacer); window.scrollTo(0, document.documentElement.scrollHeight); });
      await page.waitForFunction((selector) => document.querySelector(selector)?.dataset.motion === "offscreen", selector);
      const offscreen = result.states.offscreen = await state(page);
      await page.waitForTimeout(400);
      const held = result.states.offscreenHeld = await state(page);
      check("Partial offscreen discovery schedules no frames, queries or mask uploads", Number(offscreen.coverage) < 1 && sameMask(offscreen, held) && offscreen.renders === held.renders && offscreen.discoveryQueries === held.discoveryQueries && held.pendingRaf === "0");
      result.errors.push(...session.errors);
      await session.context.close();
      session = await open(width, height, "no-preference");
      const live = result.states.beforeLiveReduce = await state(session.page);
      check("Live-preference proof begins with a separate fresh partial mount", Number(live.coverage) > 0 && Number(live.coverage) < 1);
      await session.page.emulateMedia({ reducedMotion: "reduce" });
      await session.page.waitForFunction((selector) => document.querySelector(selector)?.dataset.coverage === "1" && document.querySelector(selector)?.dataset.reducedMotion === "true", selector);
      await settled(session.page);
      const reduced = result.states.afterLiveReduce = await state(session.page);
      check("Live reduced motion completes every patch without moving the camera or changing the finish", reduced.revealed === reduced.total && reduced.completeDisabled && reduced.camera === live.camera && reduced.finish === live.finish && Number(reduced.discoveryUploads) === Number(live.discoveryUploads) + 1);
      await session.page.emulateMedia({ reducedMotion: "no-preference" });
      await session.page.waitForFunction((selector) => document.querySelector(selector)?.dataset.reducedMotion === "false", selector);
      const restored = result.states.preferenceRestored = await state(session.page);
      check("Removing reduced motion retains the completed discovery", restored.coverage === "1" && sameMask(reduced, restored));
      await session.page.waitForTimeout(400);
      const idle = result.states.reducedSettledIdle = await state(session.page);
      check("Completion leaves no recurring frames, queries or mask uploads", restored.renders === idle.renders && sameMask(restored, idle) && restored.discoveryQueries === idle.discoveryQueries && idle.pendingRaf === "0");
      result.errors.push(...session.errors);
      await session.context.close();
      session = await open(width, height, "reduce");
      const initialReduced = result.states.initialReduced = await state(session.page);
      check("A fresh reduced-motion mount starts fully revealed with zero visibility queries", initialReduced.coverage === "1" && initialReduced.revealed === initialReduced.total && initialReduced.reducedMotion === "true" && initialReduced.discoveryQueries === "0" && initialReduced.completeDisabled);
      await session.page.locator(selector).focus();
      await key(session.page, "ArrowRight");
      const manual = result.states.reducedManualOrbit = await state(session.page);
      check("Reduced motion keeps deliberate manual orbit and the completed mask", manual.azimuth !== initialReduced.azimuth && sameMask(initialReduced, manual));
      result.errors.push(...session.errors);
      check("All fresh mounts have zero shader, console, page or request errors", result.errors.length === 0);
    } catch (error) { report.failures.push(`${width}: ${error.stack ?? error.message}`); }
    finally { await session?.context.close(); }
    report.viewports[width] = result;
    console.log(`${width}: ${result.checks.filter((check) => !check.passed).length} failed checks`);
  }
} finally {
  await browser.close();
  await writeFile(file, `${JSON.stringify(report, null, 2)}\n`);
}
console.log(JSON.stringify({ file, failures: report.failures }, null, 2));
if (report.failures.length) process.exitCode = 1;
