#!/usr/bin/env node
/**
 * Visual audit for the portfolio.
 *
 * Captures screenshots at the project's target viewports and reports the
 * measurements that visual regressions actually show up in: horizontal
 * overflow, console errors, failed requests, and computed type styles.
 *
 * Usage:
 *   node scripts/visual-audit.mjs                       # audit local dev
 *   node scripts/visual-audit.mjs --url https://...      # audit any origin
 *   node scripts/visual-audit.mjs --out audit-artifacts/screenshots/after
 *   node scripts/visual-audit.mjs --path /projects/mini-dlss/
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, devices } from "playwright";

const VIEWPORTS = [
  { name: "mobile-320", width: 320, height: 568, mobile: true },
  { name: "mobile-390", width: 390, height: 844, mobile: true },
  { name: "tablet-768", width: 768, height: 1024, mobile: true },
  { name: "desktop-1440", width: 1440, height: 900, mobile: false },
];

/** Elements whose computed type we compare against the reference. */
const PROBES = [
  { label: "name", selector: ".editorial-name" },
  { label: "prose", selector: ".editorial-prose p" },
  { label: "link", selector: ".editorial-link" },
  { label: "socials", selector: ".editorial-socials a" },
  { label: "panel", selector: ".editorial-home__visual" },
];

// Rendered DOM only: the reference is evidence, not an implementation source.
const REFERENCE_PROBES = [
  { label: "name", selector: "h1" },
  { label: "prose", selector: "p" },
  { label: "link", selector: "p a" },
  { label: "socials", selector: 'a[href="https://github.com/lance116"]' },
  { label: "panel", selector: "canvas" },
];

function parseArgs(argv) {
  const args = {
    url: "http://localhost:3000",
    out: "audit-artifacts/screenshots/current",
    path: "/",
    settleMs: 2600,
    reference: false,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const key = argv[i].replace(/^--/, "");
    if (key === "reference") {
      args.reference = true;
      continue;
    }
    if (key in args) {
      const value = argv[i + 1];
      args[key] = key === "settleMs" ? Number(value) : value;
      i += 1;
    }
  }
  return args;
}

async function measure(page, reference) {
  return page.evaluate((probes) => {
    const doc = document.documentElement;
    const styles = {};
    for (const { label, selector } of probes) {
      const element = document.querySelector(selector);
      if (!element) continue;
      const computed = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      styles[label] = {
        fontFamily: computed.fontFamily.split(",")[0].replace(/["']/g, ""),
        fontSize: computed.fontSize,
        fontWeight: computed.fontWeight,
        lineHeight: computed.lineHeight,
        color: computed.color,
        width: Math.round(rect.width),
      };
    }

    // Anything wider than the viewport is a horizontal-overflow bug.
    const offenders = [];
    for (const element of document.querySelectorAll("body *")) {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      if (rect.right > doc.clientWidth + 1 || rect.left < -1) {
        offenders.push({
          tag: element.tagName.toLowerCase(),
          className:
            typeof element.className === "string" ? element.className : "",
          left: Math.round(rect.left),
          right: Math.round(rect.right),
        });
      }
    }

    return {
      layoutWidth: doc.clientWidth,
      scrollWidth: doc.scrollWidth,
      scrollHeight: doc.scrollHeight,
      horizontalOverflow: doc.scrollWidth - doc.clientWidth,
      overflowingElements: offenders.slice(0, 8),
      styles,
    };
  }, reference ? REFERENCE_PROBES : PROBES);
}

/**
 * Prefers the locally installed Chrome so the audit works without downloading
 * Playwright's bundled browser, and falls back to the bundle when present.
 */
async function launch() {
  try {
    return await chromium.launch({ channel: "chrome" });
  } catch {
    return chromium.launch();
  }
}

async function main() {
  const args = parseArgs(process.argv);
  const outDir = path.resolve(args.out);
  await mkdir(outDir, { recursive: true });

  const browser = await launch();
  const report = { url: args.url, path: args.path, viewports: {} };

  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: 1,
      isMobile: viewport.mobile,
      hasTouch: viewport.mobile,
      ...(viewport.mobile ? { userAgent: devices["iPhone 13"].userAgent } : {}),
    });

    const consoleErrors = [];
    const failedRequests = [];
    const page = await context.newPage();
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(error.message));
    page.on("requestfailed", (request) => {
      failedRequests.push(`${request.method()} ${request.url()}`);
    });
    page.on("response", (response) => {
      if (response.status() >= 400) {
        failedRequests.push(`${response.status()} ${response.url()}`);
      }
    });

    const target = new URL(args.path, args.url).toString();
    await page.goto(target, { waitUntil: "networkidle" });
    if (await page.locator(".editorial-halftone").count()) {
      await page.waitForFunction(() => {
        const motion = document.querySelector(".editorial-halftone")?.dataset.motion;
        return ["running", "offscreen", "paused", "reduced", "error"].includes(motion);
      });
    }
    // Let the halftone reveal sweep finish before capturing.
    await page.waitForTimeout(args.settleMs);

    const measurements = await measure(page, args.reference);
    const file = path.join(outDir, `${viewport.name}.png`);
    await page.screenshot({ path: file });

    report.viewports[viewport.name] = {
      ...measurements,
      consoleErrors,
      failedRequests,
      screenshot: path.relative(process.cwd(), file),
    };

    await context.close();
  }

  await browser.close();

  const reportPath = path.join(outDir, "report.json");
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  let failed = false;
  for (const [name, result] of Object.entries(report.viewports)) {
    const problems = [];
    if (result.horizontalOverflow > 1) {
      problems.push(`overflow ${result.horizontalOverflow}px`);
    }
    if (result.consoleErrors.length) {
      problems.push(`${result.consoleErrors.length} console error(s)`);
    }
    if (result.failedRequests.length) {
      problems.push(`${result.failedRequests.length} failed request(s)`);
    }
    const status = problems.length ? `FAIL ${problems.join(", ")}` : "ok";
    console.log(`${name.padEnd(14)} ${status}`);
    if (problems.length) {
      failed = true;
      for (const offender of result.overflowingElements) {
        console.log(`    overflowing <${offender.tag} class="${offender.className}"> right=${offender.right}`);
      }
      for (const error of result.consoleErrors.slice(0, 3)) {
        console.log(`    console: ${error}`);
      }
      for (const request of result.failedRequests.slice(0, 3)) {
        console.log(`    request: ${request}`);
      }
    }
  }

  console.log(`\nreport: ${path.relative(process.cwd(), reportPath)}`);
  process.exitCode = failed ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
