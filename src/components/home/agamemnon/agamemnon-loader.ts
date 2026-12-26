/**
 * Fetches the Agamemnon delivery for one viewer mount (contract "Runtime
 * loading"). Requests are shared by URL for the page's lifetime, so React
 * StrictMode's double mount and a later remount never repeat a download; a
 * failed request is forgotten so a retry fetches again. Only the selected
 * profile's mesh and environment are ever requested.
 */

import { assetPath } from "@/lib/paths";
import { glbExtensionProblems, readGlb } from "./agamemnon-glb";
import {
  AgamemnonManifestError,
  parseAgamemnonManifest,
  selectAgamemnonQuality,
  type AgamemnonManifest,
  type AgamemnonQuality,
} from "./agamemnon-manifest";

export type AgamemnonLoadStage = "manifest" | "mesh" | "environment";

export class AgamemnonLoadError extends Error {
  readonly stage: AgamemnonLoadStage;
  readonly problems: readonly string[];
  constructor(stage: AgamemnonLoadStage, message: string, problems: readonly string[] = []) {
    super(`Agamemnon ${stage} could not load: ${message}`);
    this.name = "AgamemnonLoadError";
    this.stage = stage;
    this.problems = problems;
  }
}

export type AgamemnonFetcher = (url: string) => Promise<Pick<Response, "ok" | "status" | "arrayBuffer">>;

const requests = new Map<string, Promise<ArrayBuffer>>();

/** One in-flight or settled request per resolved URL; failures are evicted. */
export function requestAgamemnonBytes(url: string, fetcher: AgamemnonFetcher): Promise<ArrayBuffer> {
  const cached = requests.get(url);
  if (cached) return cached;
  const pending = fetcher(url).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
    return response.arrayBuffer();
  }).catch((reason: unknown) => {
    requests.delete(url);
    throw reason;
  });
  requests.set(url, pending);
  return pending;
}

/** For tests: forget every shared request. */
export function resetAgamemnonRequests(): void {
  requests.clear();
}

export type AgamemnonAssetBytes = {
  readonly manifest: AgamemnonManifest;
  readonly quality: AgamemnonQuality;
  readonly glb: ArrayBuffer;
  readonly environment: ArrayBuffer | null;
  readonly timings: { readonly manifestMs: number; readonly assetsMs: number };
};

export type AgamemnonLoadOptions = {
  manifestUrl: string;
  search: string;
  innerWidth: number;
  fetcher?: AgamemnonFetcher;
  resolve?: (path: string) => string;
  now?: () => number;
};

async function atStage<T>(stage: AgamemnonLoadStage, operation: () => Promise<T> | T): Promise<T> {
  try {
    return await operation();
  } catch (reason) {
    if (reason instanceof AgamemnonLoadError) throw reason;
    if (reason instanceof AgamemnonManifestError) throw new AgamemnonLoadError(stage, reason.message, reason.problems);
    throw new AgamemnonLoadError(stage, reason instanceof Error ? reason.message : String(reason));
  }
}

function expectBytes(stage: AgamemnonLoadStage, bytes: ArrayBuffer, expected: number, url: string): ArrayBuffer {
  if (bytes.byteLength !== expected) throw new AgamemnonLoadError(stage, `${url} is ${bytes.byteLength} bytes; the manifest says ${expected}`);
  return bytes;
}

export type AgamemnonManifestSelection = { readonly manifest: AgamemnonManifest; readonly quality: AgamemnonQuality; readonly manifestMs: number };

/** Step one: the validated manifest and this mount's fixed quality. */
export async function loadAgamemnonManifest(options: AgamemnonLoadOptions): Promise<AgamemnonManifestSelection> {
  const fetcher = options.fetcher ?? ((url: string) => fetch(url));
  const resolve = options.resolve ?? assetPath;
  const now = options.now ?? (() => performance.now());
  const started = now();
  const manifest = await atStage("manifest", async () => {
    const bytes = await requestAgamemnonBytes(resolve(options.manifestUrl), fetcher);
    return parseAgamemnonManifest(JSON.parse(new TextDecoder().decode(bytes)));
  });
  return { manifest, quality: selectAgamemnonQuality(options.search, options.innerWidth), manifestMs: now() - started };
}

/** Step two: only the selected profile's mesh and environment, checked against the manifest. */
export async function loadAgamemnonProfile(
  selection: Pick<AgamemnonManifestSelection, "manifest" | "quality">,
  options: Pick<AgamemnonLoadOptions, "fetcher" | "resolve">,
): Promise<{ glb: ArrayBuffer; environment: ArrayBuffer | null }> {
  const fetcher = options.fetcher ?? ((url: string) => fetch(url));
  const resolve = options.resolve ?? assetPath;
  const profile = selection.manifest.profiles[selection.quality];
  const environmentFile = profile.environment ? selection.manifest.environments[profile.environment] : null;
  const [glb, environment] = await Promise.all([
    atStage("mesh", async () => {
      const bytes = expectBytes("mesh", await requestAgamemnonBytes(resolve(profile.glb.url), fetcher), profile.glb.bytes, profile.glb.url);
      // three.js only warns on unknown extensions; the contract fails closed.
      const problems = glbExtensionProblems(readGlb(bytes).json);
      if (problems.length) throw new AgamemnonLoadError("mesh", problems.join("; "), problems);
      return bytes;
    }),
    environmentFile ? atStage("environment", async () => expectBytes("environment",
      await requestAgamemnonBytes(resolve(environmentFile.url), fetcher), environmentFile.bytes, environmentFile.url)) : null,
  ]);
  return { glb, environment };
}

export async function loadAgamemnonAsset(options: AgamemnonLoadOptions): Promise<AgamemnonAssetBytes> {
  const now = options.now ?? (() => performance.now());
  const selection = await loadAgamemnonManifest(options);
  const started = now();
  const { glb, environment } = await loadAgamemnonProfile(selection, options);
  return { manifest: selection.manifest, quality: selection.quality, glb, environment, timings: { manifestMs: selection.manifestMs, assetsMs: now() - started } };
}

export type AgamemnonFinish = "halftone" | "pbr" | "reference" | "clay" | "wireframe";

/**
 * The finished view is always the halftone. `?finish=pbr` shows the unfiltered
 * PBR render and `?finish=reference` screens the canonical illustration; both
 * are audit diagnostics, not presentations.
 * `clay` and `wireframe` are UI-only modes toggled by the switcher; they are
 * not exposed via URL query param.
 */
export function selectAgamemnonFinish(search: string): AgamemnonFinish {
  const requested = new URLSearchParams(search).get("finish");
  return requested === "pbr" || requested === "reference" ? requested : "halftone";
}
