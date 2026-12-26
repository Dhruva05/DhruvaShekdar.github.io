#!/usr/bin/env node
/* global window, MutationObserver */
/**
 * Panel close-ups at each target viewport.
 *
 * The four-viewport audit screenshots the visible viewport, and on the narrow
 * layouts the panel sits below the fold — so its dot pitch and the metadata rail
 * never appear in that evidence. This scrolls the panel into view, measures the
 * rail against the panel box, and captures the panel on its own.
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";
import { requireNewReport } from "./scene-strip.mjs";

const VIEWPORTS = [
  { name: "mobile-320", width: 320, height: 568, mobile: true },
  { name: "mobile-390", width: 390, height: 844, mobile: true },
  { name: "tablet-768", width: 768, height: 1024, mobile: true },
  { name: "desktop-1440", width: 1440, height: 900, mobile: false },
];

const url = process.argv.includes("--url")
  ? process.argv[process.argv.indexOf("--url") + 1]
  : "http://localhost:3001";
const out = process.argv.includes("--out")
  ? process.argv[process.argv.indexOf("--out") + 1]
  : "audit-artifacts/panel";
const reference = process.argv.includes("--reference");
const allScenes = process.argv.includes("--all-scenes");
const timeline = process.argv.includes("--timeline");
const interactions = process.argv.includes("--interactions");
const viewportName = process.argv.includes("--viewport")
  ? process.argv[process.argv.indexOf("--viewport") + 1]
  : null;
const panelSelector = reference ? "canvas" : ".editorial-home__visual";
const nextSelector = reference ? 'button[aria-label^="Next scene"]' : ".editorial-refresh";

async function waitForPanel(page) {
  await page.locator(panelSelector).evaluate((panel) => panel.scrollIntoView({ block: "end", behavior: "instant" }));
  if (reference) {
    await page.waitForFunction(() => [...document.querySelectorAll("video")]
      .some((video) => video.readyState >= 2 && !video.paused && video.currentTime > 0));
  } else {
    await page.waitForFunction(() => ["running", "paused", "reduced", "error"]
      .includes(document.querySelector(".editorial-halftone")?.dataset.motion));
    if (await page.locator('.editorial-halftone[data-motion="error"]').count()) {
      throw new Error("Canvas failed before panel capture");
    }
  }
  // Readiness above gates the capture; this delay only completes the reveal.
  await page.waitForTimeout(1000);
}

async function mediaState(page) {
  return page.evaluate(() => [...document.querySelectorAll("video")].map((video) => ({
    currentTime: video.currentTime,
    duration: Number.isFinite(video.duration) ? video.duration : null,
    paused: video.paused,
    readyState: video.readyState,
  })));
}

// Reference media is observed through the rendered page. It is never saved,
// sought, or reused. These checkpoints follow its native playback clock.
async function captureReferenceTimeline(page, prefix, mobile) {
  const state = (await mediaState(page)).find((video) => !video.paused && video.duration > 0);
  if (!state) throw new Error("Reference has no playing finite-duration media");
  const duration = state.duration;
  const captures = [];
  let previous = state.currentTime;
  let wraps = 0;
  const phases = [0, 0.25, 0.5, 0.75, Math.max(0, (duration - 0.12) / duration), 1];
  for (const phase of phases) {
    const target = duration * (1 + phase);
    const deadline = Date.now() + (duration * 2 + 10) * 1000;
    let current;
    do {
      const active = (await mediaState(page)).find((video) => !video.paused && video.duration === duration);
      if (!active) throw new Error("Reference media stopped during timeline capture");
      current = active.currentTime;
      if (current + 0.5 < previous) wraps += 1;
      previous = current;
      if (wraps * duration + current >= target) break;
      if (Date.now() > deadline) throw new Error("Reference timeline did not advance");
      await page.waitForTimeout(20);
    } while (wraps * duration + current < target);
    const file = `${prefix}-phase-${phase.toFixed(3)}.png`;
    await page.locator(panelSelector).screenshot({ path: path.join(out, file) });
    captures.push({ phase, observedTimeBeforeScreenshot: current, mediaAfterScreenshot: await mediaState(page), file });
  }
  if (!mobile) {
    const box = await page.locator(panelSelector).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(350);
    await page.locator(panelSelector).screenshot({ path: path.join(out, `${prefix}-pointer-entry.png`) });
    await page.mouse.move(10, 10);
    await page.waitForTimeout(700);
    await page.locator(panelSelector).screenshot({ path: path.join(out, `${prefix}-pointer-departure.png`) });
  }
  return { duration, clock: "native media currentTime; screenshots have capture latency", captures, pointer: mobile ? "touch emulation; hover omitted" : "entry and departure captured" };
}

async function launchBrowser() {
  try {
    return await chromium.launch({ channel: "chrome" });
  } catch {
    return chromium.launch();
  }
}

/** Real pointer/keyboard paths; the live region is observed separately from copy. */
async function captureInteractions(browser) {
  const reportPath = path.join(out, "interaction-report.json");
  await requireNewReport(reportPath);
  const report = { viewports: {}, failures: [] };
  try {
    for (const viewport of VIEWPORTS.filter((item) => !viewportName || item.name === viewportName)) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        isMobile: viewport.mobile, hasTouch: viewport.mobile, deviceScaleFactor: 1,
      });
      try {
        const page = await context.newPage();
        await page.goto(url, { waitUntil: "networkidle" });
        await page.waitForFunction(() => document.querySelector(".editorial-halftone")?.dataset.ready === "true" ||
          document.querySelector(".editorial-halftone")?.dataset.motion === "offscreen");
        const links = page.locator("[data-scene-target]");
        if (!await links.count()) throw new Error("No scene-linked entities; G6 is not wired");
        await page.evaluate(() => {
          window.automataAnnouncements = [];
          const region = document.querySelector("[data-scene-announcement]");
          if (!region) throw new Error("Dedicated scene announcement region is missing");
          new MutationObserver(() => {
            if (region.textContent.trim()) window.automataAnnouncements.push(region.textContent);
          }).observe(region, { childList: true, subtree: true, characterData: true });
        });
        const entries = [];
        const current = () => page.locator(".editorial-halftone").getAttribute("data-scene");
        for (const method of ["hover", "focus"]) {
          for (let i = 0; i < await links.count(); i += 1) {
            const link = links.nth(i);
            const target = await link.getAttribute("data-scene-target");
            const before = await current();
            if (method === "hover") await link.hover();
            else {
              // Walk the actual tab order until this entity receives focus.
              await page.locator(".editorial-refresh").focus();
              for (let step = 0; step < 40; step += 1) {
                await page.keyboard.press("Tab");
                if (await link.evaluate((element) => element === document.activeElement)) break;
              }
              if (!await link.evaluate((element) => element === document.activeElement)) throw new Error("Entity is absent from the keyboard order");
            }
            if (viewport.mobile) await page.waitForTimeout(220);
            else await page.waitForFunction((scene) => document.querySelector(".editorial-halftone")?.dataset.scene === scene, target);
            const after = await current();
            if (after !== (viewport.mobile ? before : target)) report.failures.push(`${viewport.name} ${method} ${target}: unexpected scene ${after}`);
            await page.mouse.move(0, 0);
            if (method === "focus") await page.locator(".editorial-refresh").focus();
            await page.waitForTimeout(180);
            const afterDeparture = await current();
            if (afterDeparture !== after) report.failures.push(`${viewport.name} ${target}: scene did not latch`);
            if (!viewport.mobile) await page.waitForFunction(() => document.querySelector(".editorial-halftone")?.dataset.transition === "1.000000");
            const file = `${viewport.name}-${method}-${target}.png`;
            await page.screenshot({ path: path.join(out, file), fullPage: true });
            entries.push({ method, target, before, after, afterDeparture, departureWaitMs: 180,
              focusMovedToControl: method === "focus", file,
              active: await link.evaluate((element) => element.classList.contains("editorial-link--active")) });
          }
        }
        const quiet = await page.evaluate(() => window.automataAnnouncements);
        if (quiet.length) report.failures.push(`${viewport.name}: hover/focus announced ${quiet.length} changes`);
        const control = page.locator(".editorial-refresh");
        const count = Number((await control.innerText()).match(/\/\s*(\d+)/)?.[1]);
        if (!Number.isInteger(count) || count < 2) throw new Error("Numbered control has no scene count");
        const initialScene = await current();
        const controlCycle = [initialScene];
        for (let step = 0; step < count; step += 1) {
          const beforeControl = await current();
          const visibleLabel = (await control.innerText()).trim();
          if (!(await control.getAttribute("aria-label"))?.startsWith(visibleLabel)) report.failures.push(`${viewport.name}: accessible control name omits its visible counter`);
          await control.click();
          await page.waitForFunction((previous) => document.querySelector(".editorial-halftone")?.dataset.scene !== previous, beforeControl);
          controlCycle.push(await current());
          const totalAnnouncements = await page.evaluate(() => window.automataAnnouncements.length);
          if (totalAnnouncements !== step + 1) report.failures.push(`${viewport.name}: control step ${step + 1} produced ${totalAnnouncements} total announcements`);
        }
        if (controlCycle.at(-1) !== initialScene || new Set(controlCycle.slice(0, -1)).size !== count) report.failures.push(`${viewport.name}: control did not cycle every scene and wrap`);
        const announcements = await page.evaluate(() => window.automataAnnouncements);
        report.viewports[viewport.name] = { entries, quietAnnouncements: quiet, controlCycle, controlAnnouncements: announcements };
      } finally {
        await context.close();
      }
    }
  } catch (error) {
    report.failures.push(error.stack ?? String(error));
  }
  report.passed = report.failures.length === 0;
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ reportPath, passed: report.passed, failures: report.failures }, null, 2));
  if (!report.passed) process.exitCode = 1;
}

async function main() {
  await mkdir(out, { recursive: true });
  const browser = await launchBrowser();
  if (interactions) {
    try { await captureInteractions(browser); } finally { await browser.close(); }
    return;
  }
  await requireNewReport(path.join(out, "panel-report.json"));
  const report = {};

  try {
  for (const viewport of VIEWPORTS.filter((viewport) => !viewportName || viewport.name === viewportName)) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      isMobile: viewport.mobile,
      hasTouch: viewport.mobile,
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url, { waitUntil: "networkidle" });
    const countText = await page.locator(nextSelector).count() ? await page.locator(nextSelector).innerText() : "1 / 1";
    const sceneCount = allScenes ? Number(countText.match(/\/\s*(\d+)/)?.[1] ?? 1) : 1;

    for (let sceneIndex = 0; sceneIndex < sceneCount; sceneIndex += 1) {
      await waitForPanel(page);
      const scene = reference
        ? `reference-${sceneIndex + 1}`
        : await page.locator(".editorial-halftone").getAttribute("data-scene");
      const prefix = `${viewport.name}-${scene}`;

      const measured = await page.evaluate(({ panelSelector, reference }) => {
        const box = (selector) => {
          const element = document.querySelector(selector);
          if (!element) return null;
          const rect = element.getBoundingClientRect();
          return {
            left: Math.round(rect.left),
            top: Math.round(rect.top),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          };
        };
        const panel = box(panelSelector);
        const railSelector = document.querySelector(".agamemnon-rail") ? ".agamemnon-rail" : ".editorial-panel__rail";
        const rail = box(railSelector);
        const canvas = document.querySelector(reference ? "canvas" : ".editorial-halftone");
        const rule = box(".editorial-panel__rule");

        // Ink coverage, to prove the dot field is actually painting here.
        let inkFraction = null;
        let dotPitch = null;
        if (canvas && !reference) {
          const probe = document.createElement("canvas");
          probe.width = canvas.width;
          probe.height = canvas.height;
          const ctx = probe.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(canvas, 0, 0);
          const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
          const ground = [...data.slice(0, 3)];
          let inked = 0;
          // Bronze screens use a dark opaque ground; counting dark pixels as
          // ink would report the empty background as a nearly complete figure.
          for (let i = 0; i < data.length; i += 4) if (Math.max(...ground.map((channel, index) => Math.abs(data[i + index] - channel))) > 24) inked += 1;
          inkFraction = +(inked / (probe.width * probe.height)).toFixed(4);
          dotPitch = canvas.dataset.pitch
            ? Number(canvas.dataset.pitch)
            : panel ? +(panel.width / Math.round(panel.width / 3.4)).toFixed(2) : null;
        }

        const railStyle = document.querySelector(railSelector)
          ? getComputedStyle(document.querySelector(railSelector))
          : null;

        return {
          panel,
          rail,
          rule,
          inkFraction,
          dotPitch,
          railFont: railStyle
            ? {
                family: railStyle.fontFamily.split(",")[0].replace(/["']/g, ""),
                size: railStyle.fontSize,
                tracking: railStyle.letterSpacing,
                pointerEvents: railStyle.pointerEvents,
              }
            : null,
          railText: document
            .querySelector(railSelector)
            ?.innerText.replace(/\s+/g, " ")
            .trim(),
        };
      }, { panelSelector, reference });

      // Rail must sit inside the panel with clearance on every side.
      const inset = measured.rail && measured.panel
        ? {
            left: measured.rail.left - measured.panel.left,
            right:
              measured.panel.left +
              measured.panel.width -
              (measured.rail.left + measured.rail.width),
            bottom:
              measured.panel.top +
              measured.panel.height -
              (measured.rail.top + measured.rail.height),
          }
        : null;

      report[prefix] = { ...measured, inset, errors, media: reference ? await mediaState(page) : undefined };

      if (measured.panel) {
        // Mobile element screenshots can include unpainted pixels below the
        // visual viewport. Crop the actual full-page screenshot instead.
        const region = await page.locator(panelSelector).evaluate((panel) => {
          const rect = panel.getBoundingClientRect();
          return { left: Math.round(rect.left + document.documentElement.scrollLeft), top: Math.round(rect.top + document.documentElement.scrollTop), width: Math.round(rect.width), height: Math.round(rect.height) };
        });
        const buffer = await sharp(await page.screenshot({ fullPage: true })).extract(region).png().toBuffer();
        await writeFile(path.join(out, `${prefix}-panel.png`), buffer);
      }
      if (timeline && reference) report[prefix].timeline = await captureReferenceTimeline(page, prefix, viewport.mobile);
      await writeFile(path.join(out, "panel-report.json"), `${JSON.stringify(report, null, 2)}\n`);
      console.log(`captured ${prefix}`);
      if (sceneIndex + 1 < sceneCount) await page.locator(nextSelector).click();
    }
    await context.close();
  }

  await writeFile(
    path.join(out, "panel-report.json"),
    `${JSON.stringify(report, null, 2)}\n`,
  );

  for (const [name, value] of Object.entries(report)) {
    process.stdout.write(
      `${name.padEnd(14)} panel=${value.panel.width}x${value.panel.height} ` +
        `pitch=${value.dotPitch}px ink=${value.inkFraction} ` +
        `rail="${value.railText}" inset=${JSON.stringify(value.inset)} ` +
        `font=${value.railFont?.family ?? "n/a"}/${value.railFont?.size ?? "n/a"} pe=${value.railFont?.pointerEvents ?? "n/a"}\n`,
    );
  }

  if (Object.values(report).some((value) => value.errors.length ||
    (value.inset && Object.values(value.inset).some((inset) => inset < 0)))) {
    process.exitCode = 1;
  }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.stack ?? error}\n`);
  process.exitCode = 1;
});
