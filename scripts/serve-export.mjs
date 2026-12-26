#!/usr/bin/env node
/**
 * Quiet local server for a built static export, for export audits only.
 *
 * Emulates the GitHub Pages behaviour the audits depend on: the production
 * base path, directory index files, a trailing-slash redirect for directories,
 * and `404.html` served with a real 404 status for unknown paths (so retired
 * routes are observable as genuine 404s rather than as an SPA fallback).
 *
 *   node scripts/serve-export.mjs --root out --port 3200 \
 *     --basePath /DhruvaShekdar.github.io --log /tmp/export-access.jsonl
 *
 * Binds to 127.0.0.1 only and has no authentication; it is not a deployment
 * server. `--log` appends one JSON line per request so network evidence can be
 * read from the server side as well as from the browser.
 */

import { Buffer } from "node:buffer";
import { appendFile, readFile, stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { parseArgs } from "./scene-strip.mjs";

const args = parseArgs(process.argv, {
  root: "out",
  port: 3200,
  basePath: "",
  log: "",
  cache: "no-cache",
});
const root = path.resolve(args.root);
const basePath = args.basePath.replace(/\/$/, "");
if (basePath && !basePath.startsWith("/")) throw new Error("--basePath must start with /");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
  ".bin": "application/octet-stream",
  ".glb": "model/gltf-binary",
  ".ktx2": "image/ktx2",
  ".hdr": "image/vnd.radiance",
};

async function fileAt(candidate) {
  try {
    const info = await stat(candidate);
    return info;
  } catch {
    return null;
  }
}

async function respond(request, response) {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  let name = decodeURIComponent(url.pathname);
  const record = { at: new Date().toISOString(), method: request.method, path: url.pathname, query: url.search };
  const finish = async (status, headers, body) => {
    response.writeHead(status, headers);
    response.end(request.method === "HEAD" ? undefined : body);
    if (args.log) await appendFile(args.log, `${JSON.stringify({ ...record, status, bytes: body?.length ?? 0 })}\n`);
  };
  const notFound = async () => {
    const page = await readFile(path.join(root, "404.html")).catch(() => Buffer.from("Not found"));
    await finish(404, { "Content-Type": TYPES[".html"], "Cache-Control": args.cache }, page);
  };
  if (basePath) {
    if (name !== basePath && !name.startsWith(`${basePath}/`)) return notFound();
    name = name.slice(basePath.length) || "/";
  }
  const file = path.resolve(root, `.${name}`);
  if (file !== root && !file.startsWith(`${root}${path.sep}`)) return finish(403, { "Content-Type": "text/plain" }, Buffer.from("Forbidden"));
  const info = await fileAt(file);
  if (!info) return notFound();
  if (info.isDirectory()) {
    if (!url.pathname.endsWith("/")) return finish(301, { Location: `${url.pathname}/${url.search}` }, Buffer.alloc(0));
    const index = path.join(file, "index.html");
    if (!(await fileAt(index))) return notFound();
    return finish(200, { "Content-Type": TYPES[".html"], "Cache-Control": args.cache }, await readFile(index));
  }
  const body = await readFile(file);
  return finish(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream", "Cache-Control": args.cache, "Content-Length": body.length }, body);
}

http.createServer((request, response) => {
  respond(request, response).catch((error) => {
    response.writeHead(500, { "Content-Type": "text/plain" });
    response.end(String(error?.message ?? error));
  });
}).listen(args.port, "127.0.0.1", () => {
  console.log(`Serving ${root} at http://127.0.0.1:${args.port}${basePath}/`);
});
