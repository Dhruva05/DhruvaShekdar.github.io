"use client";

import { Minus, Plus, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { memo, useEffect, useId, useRef, useState } from "react";
import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  Box3,
  Color,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NeutralToneMapping,
  NoColorSpace,
  NoToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  REVISION,
  Scene,
  Sphere,
  Spherical,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  type ToneMapping,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { agamemnonAsset, agamemnonCanonical, agamemnonStudies, agamemnonViewerContent } from "@/content/agamemnon";
import { assetPath } from "@/lib/paths";
import { fitDetailViewerDistance, fitViewerDistance, referenceViewerPose, referenceViewerView, viewerCameraPose, type ViewerFraming } from "./agamemnon-camera";
import { halftoneLayout, halftoneTargetBytes, type HalftoneLayout } from "./agamemnon-halftone";
import { PatchDiscoveryState } from "./agamemnon-discovery";
import { AgamemnonPatchMask } from "./agamemnon-patch-mask";
import { preparePatchVisibility, type PatchVisibility } from "./agamemnon-patch-visibility";
import { AgamemnonHalftonePass } from "./agamemnon-halftone-pass";
import { AgamemnonParticleField } from "./agamemnon-particles";
import { azimuthQuadrant, normalizeAzimuthDegrees } from "./agamemnon-astrolabe-math";
import { AgamemnonAstrolabe } from "./agamemnon-astrolabe";
import { bronzeAudio } from "@/lib/audio/bronze-audio";
import { AgamemnonLoadError, loadAgamemnonManifest, loadAgamemnonProfile, selectAgamemnonFinish } from "./agamemnon-loader";
import type { AgamemnonInspectionRegion, AgamemnonManifest, AgamemnonToneMapping } from "./agamemnon-manifest";
import {
  applyAgamemnonLighting,
  disposeAgamemnonObject,
  parseAgamemnonEnvironment,
  parseAgamemnonGlb,
  prepareAgamemnonModel,
  type AgamemnonLighting,
  type AgamemnonModel,
} from "./agamemnon-scene";
import { boundZoom, viewerCanDraw, viewerKeyAction, viewerMotion, ZOOM_STEP } from "./agamemnon-viewer-state";

export type AgamemnonViewerStatus = {
  readonly state: "loading" | "ready" | "failed";
  /** The fixture notice while the temporary fixture is shown; otherwise null. */
  readonly notice: string | null;
};

type ViewerActions = {
  zoom: (inward: boolean) => void;
  reset: () => void;
  fitFigure: () => void;
  complete: () => void;
  focus: (region: AgamemnonInspectionRegion) => void;
  requestDraw: () => void;
};

const MAX_PIXEL_RATIO = 2;
const REGIONS = ["helmet", "swordHand", "shield"] as const;
const TONE_MAPPINGS: Record<AgamemnonToneMapping, ToneMapping> = {
  aces: ACESFilmicToneMapping, agx: AgXToneMapping, neutral: NeutralToneMapping, none: NoToneMapping,
};
let instanceCounter = 0;

export const Agamemnon3DViewer = memo(function Agamemnon3DViewer({
  interactive,
  selectedRegion = "figure",
  hoverRegion,
  cameraAngle,
  muted = true,
  onToggleSound,
  onFocusChange,
  onStatus,
  onCameraChange,
}: {
  interactive: boolean;
  selectedRegion?: AgamemnonInspectionRegion | "figure";
  hoverRegion?: AgamemnonInspectionRegion | null;
  cameraAngle?: { readonly azimuth: number; readonly polar: number; readonly visitedQuadrants: readonly boolean[] };
  muted?: boolean;
  onToggleSound?: () => void;
  onFocusChange?: (region: AgamemnonInspectionRegion | "figure") => void;
  onStatus?: (status: AgamemnonViewerStatus) => void;
  onCameraChange?: (state: { azimuth: number; polar: number; visitedQuadrants: readonly boolean[] }) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const actionsRef = useRef<ViewerActions | null>(null);
  const statusRef = useRef(onStatus);
  const onFocusChangeRef = useRef(onFocusChange);
  const onCameraChangeRef = useRef(onCameraChange);
  const appliedRegionRef = useRef<AgamemnonInspectionRegion | "figure">("figure");
  const visitedQuadrantsRef = useRef<boolean[]>([true, false, false, false]);
  const instructionsId = useId();
  const keyboardId = useId();
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [progress, setProgress] = useState({ area: 0, total: 1, complete: true });
  const [showCompleteAction, setShowCompleteAction] = useState(false);
  const [detailFocus, setDetailFocus] = useState<AgamemnonInspectionRegion | "figure">("figure");

  useEffect(() => { statusRef.current = onStatus; }, [onStatus]);
  useEffect(() => { onFocusChangeRef.current = onFocusChange; }, [onFocusChange]);
  useEffect(() => { onCameraChangeRef.current = onCameraChange; }, [onCameraChange]);

  const targetRegion: AgamemnonInspectionRegion | "figure" = hoverRegion ?? selectedRegion;
  useEffect(() => {
    if (!ready) return;
    if (targetRegion === appliedRegionRef.current) return;
    if (targetRegion !== "figure") {
      actionsRef.current?.focus(targetRegion);
    } else {
      actionsRef.current?.reset();
    }
  }, [targetRegion, ready]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!interactive || !host || !canvas) return;
    const setupStarted = performance.now();
    const instance = String(++instanceCounter);
    const search = window.location.search;
    const finish = selectAgamemnonFinish(search);
    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = reducedQuery.matches;
    const isPartial = new URLSearchParams(search).get("discovery") === "surface-patches";
    const diagnosticComplete = !isPartial;
    const report = (state: AgamemnonViewerStatus["state"], fixtureNotice: string | null) => statusRef.current?.({ state, notice: fixtureNotice });
    for (const key of Object.keys(canvas.dataset)) if (key !== "scene") delete canvas.dataset[key];
    Object.assign(canvas.dataset, {
      ready: "false", renders: "0", motion: "loading", instance, disposed: "false", pendingRaf: "0",
      finish, discovery: reduced || diagnosticComplete ? "complete" : "surface-patches", reducedMotion: String(reduced), discoveryUploads: "0", discoveryQueries: "0", revealSettlementMs: "0", engine: `three.js r${REVISION}`,
    });
    setReady(false);
    setFailed(false);
    setNotice(null);
    setShowCompleteAction(isPartial && !reduced);
    setProgress({ area: 0, total: 1, complete: reduced || diagnosticComplete });
    appliedRegionRef.current = "figure";
    setDetailFocus("figure");
    report("loading", null);

    let renderer: WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let pass: AgamemnonHalftonePass | null = null;
    let model: AgamemnonModel | null = null;
    let discovery: PatchDiscoveryState | null = null;
    let patchMask: AgamemnonPatchMask | null = null;
    let patchVisibility: PatchVisibility | null = null;
    let manifest: AgamemnonManifest | null = null;
    let lighting: AgamemnonLighting | null = null;
    let referenceTexture: Texture | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let intersectionObserver: IntersectionObserver | null = null;
    let layout: HalftoneLayout | null = null;
    let frame: number | null = null;
    let disposed = false;
    let failedState = false;
    let modelReady = false;
    let sized = false;
    let firstDraw = false;
    let interacting = false;
    let visible = !document.hidden;
    const rect = host.getBoundingClientRect();
    let intersecting = rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
    let fitDistance = 1;
    let renderCount = 0;
    let zoomRange = { min: 0.5, max: 1.8 };
    let opening = { azimuth: 0.18, polar: 1.36, fov: 36 };
    let focusedRegion: AgamemnonInspectionRegion | "figure" = "figure";
    let framing: ViewerFraming = "reference";
    // Grazing light: target direction is driven by pointer NDC; current lerps toward it each draw.
    const grazingTarget = new Vector3(0, 1, 0);
    const grazingCurrent = new Vector3(0, 1, 0);
    const pointerNdc = { x: 0, y: 0 };
    let lastFrameTime = 0;
    let particleField: AgamemnonParticleField | null = null;
    const scene = new Scene();
    const camera = new PerspectiveCamera(36, 1, 0.01, 100);
    const focusBounds = new Box3();
    const target = new Vector3();
    const offset = new Vector3();
    const spherical = new Spherical();

    const gates = () => ({ failed: failedState, ready: firstDraw, visible, intersecting, interacting });
    const publishMotion = () => { canvas.dataset.motion = viewerMotion(gates()); };
    const canInteract = () => !disposed && !failedState && firstDraw && visible && intersecting;
    function cancelFrame() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      canvas!.dataset.pendingRaf = "0";
    }
    let lastCameraEmitTime = 0;
    let lastAzimuth = 0;
    let lastPolar = 0;
    function recordCamera() {
      const azimuth = controls?.getAzimuthalAngle() ?? 0;
      const polar = controls?.getPolarAngle() ?? 0;
      const distance = camera.position.distanceTo(target);
      Object.assign(canvas!.dataset, {
        azimuth: String(azimuth), polar: String(polar), distance: String(distance), detailFocus: focusedRegion,
        camera: JSON.stringify({ position: camera.position.toArray(), target: target.toArray(), distance, azimuth, polar, fov: camera.fov, aspect: camera.aspect, view: camera.view, framing }),
      });
      const deg = normalizeAzimuthDegrees(azimuth);
      const q = azimuthQuadrant(deg);
      visitedQuadrantsRef.current[q] = true;

      // Throttle camera events to max 12 updates/sec and skip if angle hasn't changed
      const now = performance.now();
      if (now - lastCameraEmitTime > 80 && (Math.abs(azimuth - lastAzimuth) > 0.01 || Math.abs(polar - lastPolar) > 0.01)) {
        lastCameraEmitTime = now;
        lastAzimuth = azimuth;
        lastPolar = polar;
        onCameraChangeRef.current?.({
          azimuth,
          polar,
          visitedQuadrants: visitedQuadrantsRef.current,
        });
      }

      if (interacting) {
        bronzeAudio.playOrbitShimmer();
      }
    }
    function publishDiscovery() {
      if (!discovery) return;
      Object.assign(canvas!.dataset, {
        revealed: String(discovery.revealed), total: String(discovery.mask.length),
        revealedArea: String(discovery.revealedArea), totalArea: String(discovery.totalArea), coverage: String(discovery.coverage),
        discoveryUploads: String(patchMask?.uploads ?? 0), discoveryQueries: String(patchVisibility?.queries ?? 0),
      });
      setProgress({ area: discovery.revealedArea, total: discovery.totalArea, complete: discovery.complete });
    }
    function discoverVisiblePatches() {
      if (!discovery || !patchMask || !patchVisibility || discovery.complete) return;
      const crop = framing === "reference" && manifest?.reference && layout ? {
        left: layout.frame.x / host!.clientWidth * 2 - 1,
        right: (layout.frame.x + layout.frame.width) / host!.clientWidth * 2 - 1,
        top: 1 - layout.frame.y / host!.clientHeight * 2,
        bottom: 1 - (layout.frame.y + layout.frame.height) / host!.clientHeight * 2,
      } : undefined;
      patchVisibility.discover(camera, discovery, crop);
      if (patchMask.sync()) publishDiscovery();
      canvas!.dataset.discoveryQueries = String(patchVisibility.queries);
    }
    function complete() {
      if (!canInteract() || !discovery) return;
      if (discovery.showComplete()) {
        canvas!.dataset.completionReason = "button";
        publishDiscovery();
        bronzeAudio.playBronzeGong(1.1, 3.2);
        requestDraw();
      }
    }
    function onReducedMotion() {
      reduced = reducedQuery.matches;
      canvas!.dataset.reducedMotion = String(reduced);
      if (reduced && discovery?.showComplete()) {
        canvas!.dataset.completionReason = "reduced-motion";
        publishDiscovery();
        // Hidden/offscreen preferences settle CPU state; the next visible draw
        // uploads the mask. There is no hidden GPU work or catch-up animation.
        requestDraw();
      }
    }
    function draw() {
      if (!renderer || !model || !manifest) return;
      // Grazing light: damp current toward target each frame.
      if (lighting && !reduced) {
        grazingCurrent.lerp(grazingTarget, 0.06);
        const gl = lighting.grazingLight;
        gl.position.copy(grazingCurrent);
        const radius = model.bounds.getBoundingSphere(new Sphere()).radius * 3 || 3;
        const dist = Math.min(1, Math.hypot(grazingTarget.x, grazingTarget.z) / radius);
        gl.intensity = 0.45 + dist * 0.85;
      }
      if (particleField) {
        const now = performance.now();
        const delta = lastFrameTime > 0 ? (now - lastFrameTime) / 1000 : 0.016;
        lastFrameTime = now;
        particleField.update(delta, pointerNdc, layout?.pixelRatio ?? 1, reduced);
      }
      if (referenceTexture) {
        pass?.render({ kind: "reference", texture: referenceTexture, sourceWidth: agamemnonCanonical.illustration.width });
      } else if (finish === "pbr") {
        renderer.render(scene, camera);
      } else {
        pass?.render({ kind: "scene", scene, camera, toneMapping: manifest.lookDevelopment.toneMapping, clipToReferenceFrame: framing === "reference" && !!manifest.reference });
      }
    }
    function requestDraw() {
      if (disposed || failedState) return;
      publishMotion();
      if (!viewerCanDraw(gates()) || !modelReady || !sized) { cancelFrame(); return; }
      if (frame !== null) return;
      canvas!.dataset.pendingRaf = "1";
      frame = requestAnimationFrame(() => {
        frame = null;
        canvas!.dataset.pendingRaf = "0";
        if (disposed || failedState || !visible || !intersecting || !renderer) return;
        try {
          if (renderer.getContext().isContextLost()) throw new Error("WebGL context is unavailable");
          discoverVisiblePatches();
          draw();
          if (renderer.getContext().isContextLost()) throw new Error("WebGL context was lost");
          renderCount += 1;
          canvas!.dataset.renders = String(renderCount);
          recordCamera();
          if (!firstDraw) {
            firstDraw = true;
            canvas!.dataset.firstDrawMs = String(performance.now() - setupStarted);
            canvas!.dataset.ready = "true";
            setReady(true);
            const fixtureNotice = manifest?.status === "fixture" ? manifest.provenance.notice ?? null : null;
            setNotice(fixtureNotice);
            report("ready", fixtureNotice);
          }
          if (controls) controls.enabled = canInteract();
          publishMotion();
        } catch (reason) { fail(reason); }
      });
    }
    function updateGates() {
      visible = !document.hidden;
      if (!visible || !intersecting) interacting = false;
      if (controls) controls.enabled = canInteract();
      publishMotion();
      if (visible && intersecting) requestDraw();
      else cancelFrame();
    }
    const onStart = () => { interacting = true; publishMotion(); };
    const onEnd = () => { interacting = false; publishMotion(); };
    const focusCanvas = () => { if (canInteract()) canvas!.focus({ preventScroll: true }); };
    function updateProjection() {
      if (!layout) return;
      camera.clearViewOffset();
      camera.aspect = layout.deviceWidth / layout.deviceHeight;
      if (framing === "reference" && manifest?.reference) {
        const view = referenceViewerView(layout.frame, host!.clientWidth, host!.clientHeight);
        camera.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX, view.offsetY, view.width, view.height);
      }
      camera.updateProjectionMatrix();
    }
    function updateDistanceLimits() {
      if (!controls || !model) return;
      controls.minDistance = fitDistance * zoomRange.min;
      controls.maxDistance = fitDistance * zoomRange.max;
      const radius = model.bounds.getBoundingSphere(new Sphere()).radius;
      camera.near = Math.max(0.005, radius * 0.02);
      // The reference target need not be the model's bounds center.
      camera.far = controls.maxDistance + radius * 4 + target.distanceTo(model.bounds.getCenter(new Vector3()));
    }
    function frameBounds() {
      if (!controls || !manifest || !layout) return;
      const pose = viewerCameraPose(focusBounds, opening, manifest.reference?.camera ?? null, framing, layout.deviceWidth / layout.deviceHeight);
      target.set(pose.target.x, pose.target.y, pose.target.z);
      fitDistance = pose.distance;
      camera.fov = pose.fov;
      updateDistanceLimits();
      updateProjection();
      spherical.set(fitDistance, pose.polar, pose.azimuth);
      camera.position.copy(target).add(offset.setFromSpherical(spherical));
      controls.target.copy(target);
      controls.update();
      requestDraw();
    }
    function zoom(inward: boolean) {
      if (!canInteract() || !controls) return;
      offset.copy(camera.position).sub(target);
      offset.setLength(boundZoom(offset.length() * (inward ? 1 / ZOOM_STEP : ZOOM_STEP), fitDistance, zoomRange));
      camera.position.copy(target).add(offset);
      controls.update();
    }
    function reset() {
      if (!canInteract() || !controls || !model) return;
      focusedRegion = "figure";
      framing = "reference";
      appliedRegionRef.current = "figure";
      setDetailFocus("figure");
      onFocusChangeRef.current?.("figure");
      focusBounds.copy(model.bounds);
      resize();
      frameBounds();
    }
    function fitFigure() {
      if (!canInteract() || !controls || !model) return;
      focusedRegion = "figure";
      framing = "figure";
      appliedRegionRef.current = "figure";
      setDetailFocus("figure");
      onFocusChangeRef.current?.("figure");
      focusBounds.copy(model.bounds);
      resize();
      frameBounds();
    }
    function focus(region: AgamemnonInspectionRegion) {
      if (!canInteract() || !model) return;
      focusedRegion = region;
      framing = "detail";
      appliedRegionRef.current = region;
      setDetailFocus(region);
      onFocusChangeRef.current?.(region);
      focusBounds.copy(model.regions[region]);
      resize();
      frameBounds();
    }
    function onKey(event: KeyboardEvent) {
      if (!canInteract() || !controls) return;
      const action = viewerKeyAction(event.key, { alt: event.altKey, ctrl: event.ctrlKey, meta: event.metaKey });
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      if (action.kind === "reset") reset();
      else if (action.kind === "zoom") zoom(action.inward);
      else {
        spherical.setFromVector3(offset.copy(camera.position).sub(target));
        spherical.theta += action.azimuth;
        spherical.phi = Math.max(controls.minPolarAngle, Math.min(controls.maxPolarAngle, spherical.phi + action.polar));
        camera.position.copy(target).add(offset.setFromSpherical(spherical));
        controls.update();
      }
    }
    /**
     * Converts the pointer's canvas position to a grazing light target direction.
     * NDC x/z drive the azimuth; y is fixed at 45° elevation so the light never
     * dips below the figure. The radius from centre governs intensity in draw().
     */
    function onPointerMove(event: PointerEvent) {
      if (!firstDraw || disposed) return;
      const w = host!.clientWidth;
      const h = host!.clientHeight;
      if (w <= 0 || h <= 0) return;
      // NDC: -1 (left/top) … +1 (right/bottom)
      const nx = (event.clientX - host!.getBoundingClientRect().left) / w * 2 - 1;
      const ny = 1 - (event.clientY - host!.getBoundingClientRect().top) / h * 2;
      pointerNdc.x = nx;
      pointerNdc.y = ny;
      // Map to a hemisphere offset: x/z are the cursor axes, y holds the elevation.
      const radius = model ? model.bounds.getBoundingSphere(new Sphere()).radius * 3 : 3;
      grazingTarget.set(nx * radius, radius * 0.8, -ny * radius).normalize().multiplyScalar(radius);
      requestDraw();
    }
    function onContextLost(event: Event) { event.preventDefault(); fail(new Error("WebGL context was lost")); }
    function resize() {
      if (disposed || !renderer || !controls || !model) return;
      const width = host!.clientWidth;
      const height = host!.clientHeight;
      if (width <= 0 || height <= 0) { sized = false; cancelFrame(); return; }
      const relativeZoom = sized ? camera.position.distanceTo(target) / fitDistance : 1;
      if (sized) spherical.setFromVector3(offset.copy(camera.position).sub(target));
      else spherical.set(1, opening.polar, opening.azimuth);
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      const panel = host!.parentElement;
      const pitchMultiplier = framing === "detail" ? 1.6 : 1.25;
      layout = halftoneLayout({
        canvasWidth: width, canvasHeight: height, canvasLeft: host!.offsetLeft, canvasTop: host!.offsetTop,
        panelWidth: panel?.clientWidth ?? width, panelHeight: panel?.clientHeight ?? height, pixelRatio: ratio,
      }, undefined, pitchMultiplier);
      pass?.setLayout(layout);
      const aspect = layout.deviceWidth / layout.deviceHeight;
      if (framing === "reference" && manifest?.reference) {
        fitDistance = referenceViewerPose(manifest.reference.camera).distance;
      } else {
        fitDistance = framing === "detail"
          ? fitDetailViewerDistance(focusBounds, opening.fov, aspect, spherical.phi)
          : fitViewerDistance(focusBounds, opening.fov, aspect, spherical.theta, spherical.phi);
      }
      updateDistanceLimits();
      spherical.radius = boundZoom(fitDistance * relativeZoom, fitDistance, zoomRange);
      camera.position.copy(target).add(offset.setFromSpherical(spherical));
      updateProjection();
      canvas!.dataset.halftone = JSON.stringify(finish === "pbr" ? null : {
        pixelRatio: ratio, pitchCss: layout.pitchCss, pitchDevice: layout.pitchDevice, columns: layout.columns, rows: layout.rows,
        supersample: layout.supersample, sceneTarget: [layout.sceneWidth, layout.sceneHeight], cellTarget: [layout.columns, layout.rows],
        targetBytes: halftoneTargetBytes(layout), frame: layout.frame, origin: layout.origin,
      });
      sized = true;
      controls.update();
      requestDraw();
    }
    function release() {
      if (disposed) return;
      disposed = true;
      modelReady = false;
      cancelFrame();
      actionsRef.current = null;
      canvas!.removeEventListener("keydown", onKey);
      canvas!.removeEventListener("pointerdown", focusCanvas);
      canvas!.removeEventListener("pointermove", onPointerMove);
      canvas!.removeEventListener("webglcontextlost", onContextLost);
      document.removeEventListener("visibilitychange", updateGates);
      reducedQuery.removeEventListener("change", onReducedMotion);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      controls?.removeEventListener("change", requestDraw);
      controls?.removeEventListener("start", onStart);
      controls?.removeEventListener("end", onEnd);
      controls?.dispose();
      // three.js shares one DFG lookup texture between renderers; it is
      // released with the context, not by this viewer.
      const shared = new Set<Texture>();
      if (renderer && model) model.root.traverse((object) => {
        if (!(object instanceof Mesh) || !renderer) return;
        const lookup = (renderer.properties.get(object.material) as { uniforms?: { dfgLUT?: { value?: Texture } } }).uniforms?.dfgLUT?.value;
        if (lookup) shared.add(lookup);
      });
      patchMask?.dispose();
      patchMask = null;
      patchVisibility = null;
      discovery = null;
      if (model) {
        scene.remove(model.root);
        disposeAgamemnonObject(model.root);
        model = null;
      }
      if (particleField) {
        scene.remove(particleField.points);
        particleField.dispose();
        particleField = null;
      }
      for (const light of lighting?.lights ?? []) {
        light.shadow.dispose();
        scene.remove(light, light.target);
      }
      if (lighting?.grazingLight) {
        scene.remove(lighting.grazingLight, lighting.grazingLight.target);
      }
      lighting?.environment?.dispose();
      scene.environment = null;
      referenceTexture?.dispose();
      pass?.dispose();
      if (renderer) {
        renderer.renderLists.dispose();
        const uploadedShared = [...shared].filter((texture) => (renderer!.properties.get(texture) as { __webglTexture?: unknown }).__webglTexture !== undefined).length;
        canvas!.dataset.retainedGeometries = String(renderer.info.memory.geometries);
        canvas!.dataset.retainedTextures = String(renderer.info.memory.textures - uploadedShared);
        canvas!.dataset.sharedTextures = String(uploadedShared);
        renderer.dispose();
      }
      canvas!.dataset.disposed = "true";
      // Strict Mode can immediately set up another renderer on this canvas.
      // Release the context only if no newer setup has taken ownership.
      const releasedRenderer = renderer;
      queueMicrotask(() => {
        if (canvas!.dataset.instance === instance && canvas!.dataset.disposed === "true") releasedRenderer?.forceContextLoss();
      });
    }
    function fail(reason: unknown) {
      if (disposed) return;
      failedState = true;
      canvas!.dataset.error = reason instanceof Error ? reason.message : String(reason);
      canvas!.dataset.errorStage = reason instanceof AgamemnonLoadError ? reason.stage : "render";
      canvas!.dataset.ready = "false";
      publishMotion();
      setReady(false);
      setFailed(true);
      setNotice(null);
      report("failed", null);
      release();
    }
    async function initialize() {
      try {
        const selection = await loadAgamemnonManifest({ manifestUrl: agamemnonAsset.manifest, search, innerWidth: window.innerWidth });
        if (disposed) return;
        manifest = selection.manifest;
        const look = manifest.lookDevelopment;
        Object.assign(canvas!.dataset, { quality: selection.quality, status: manifest.status, manifestMs: String(selection.manifestMs) });
        // Create the context before downloading the mesh: without WebGL the
        // poster stays and no profile bytes are spent.
        renderer = new WebGLRenderer({ canvas: canvas!, antialias: finish === "pbr", alpha: false, powerPreference: "high-performance" });
        renderer.debug.onShaderError = (gl, _program, vertexShader, fragmentShader) => {
          const log = [gl.getShaderInfoLog(vertexShader), gl.getShaderInfoLog(fragmentShader)].filter(Boolean).join(" ").trim();
          throw new Error(`A 3D shader could not compile${log ? `: ${log.slice(0, 240)}` : ""}`);
        };
        renderer.outputColorSpace = SRGBColorSpace;
        // The halftone tone-maps once, in its reduction; only the PBR diagnostic uses the renderer's.
        renderer.toneMapping = finish === "pbr" ? TONE_MAPPINGS[look.toneMapping] : NoToneMapping;
        renderer.toneMappingExposure = look.exposure;
        renderer.shadowMap.enabled = look.lights.some((light) => light.castShadow);
        renderer.shadowMap.type = PCFShadowMap;
        scene.background = finish === "pbr" ? new Color(look.background) : null;
        const assetsStarted = performance.now();
        const asset = await loadAgamemnonProfile(selection, {});
        if (disposed) return;
        canvas!.dataset.assetsMs = String(performance.now() - assetsStarted);
        const prepareStarted = performance.now();
        const root = await parseAgamemnonGlb(asset.glb);
        if (disposed) { disposeAgamemnonObject(root); return; }
        model = prepareAgamemnonModel(root, manifest, selection.quality);
        scene.add(model.root);
        particleField = new AgamemnonParticleField({ bounds: model.bounds });
        scene.add(particleField.points);
        discovery = new PatchDiscoveryState(manifest.reveal.patches.areas);
        if (reduced || diagnosticComplete) discovery.showComplete();
        patchVisibility = preparePatchVisibility(model.root);
        patchMask = new AgamemnonPatchMask(model.root, discovery);
        patchMask.sync();
        canvas!.dataset.discoveryGeometryBytes = String(patchVisibility.geometryBytes);
        canvas!.dataset.discoverySampleCount = String(patchVisibility.samples.length);
        publishDiscovery();
        const environment = asset.environment ? parseAgamemnonEnvironment(asset.environment) : null;
        const pmrem = environment ? new PMREMGenerator(renderer) : null;
        lighting = applyAgamemnonLighting(scene, manifest, model.bounds, environment, pmrem);
        grazingTarget.copy(lighting.grazingLight.position);
        grazingCurrent.copy(lighting.grazingLight.position);
        environment?.dispose();
        pmrem?.dispose();
        if (finish !== "pbr") {
          // The screen renders the scene into a half-float target. Without that
          // capability it would print black, so keep the poster instead.
          if (!renderer.extensions.has("EXT_color_buffer_float") && !renderer.extensions.has("EXT_color_buffer_half_float")) {
            throw new Error("Half-float render targets are unavailable");
          }
          pass = new AgamemnonHalftonePass(renderer);
        }
        if (finish === "reference") {
          const texture = await new TextureLoader().loadAsync(assetPath(agamemnonCanonical.illustration.url));
          // Raw encoded values, so mipmaps average encoded pixels like the poster's sampler.
          texture.colorSpace = NoColorSpace;
          texture.generateMipmaps = true;
          texture.minFilter = LinearMipmapLinearFilter;
          texture.magFilter = LinearFilter;
          if (disposed) { texture.dispose(); return; }
          referenceTexture = texture;
        }
        opening = { azimuth: manifest.camera.azimuth, polar: manifest.camera.polar, fov: manifest.camera.fovDegrees };
        if (manifest.reference) opening = referenceViewerPose(manifest.reference.camera);
        zoomRange = manifest.camera.zoom;
        camera.fov = opening.fov;
        focusBounds.copy(model.bounds);
        const pose = viewerCameraPose(model.bounds, opening, manifest.reference?.camera ?? null, framing, 1);
        target.set(pose.target.x, pose.target.y, pose.target.z);
        Object.assign(canvas!.dataset, {
          bounds: JSON.stringify({ min: model.bounds.min.toArray(), max: model.bounds.max.toArray() }),
          triangles: String(model.triangles), draws: String(model.draws), materials: model.materials.join(","),
          textures: JSON.stringify(model.textures),
          regions: JSON.stringify(Object.fromEntries(REGIONS.map((name) => [name, { min: model!.regions[name].min.toArray(), max: model!.regions[name].max.toArray() }]))),
          prepareMs: String(performance.now() - prepareStarted),
        });
        controls = new OrbitControls(camera, canvas!);
        controls.enablePan = false;
        controls.enableDamping = false;
        controls.autoRotate = false;
        controls.rotateSpeed = 0.65;
        controls.zoomSpeed = 0.75;
        controls.minPolarAngle = Math.min(manifest.camera.minPolar, opening.polar);
        controls.maxPolarAngle = Math.max(manifest.camera.maxPolar, opening.polar);
        controls.enabled = false;
        controls.target.copy(target);
        controls.addEventListener("change", requestDraw);
        controls.addEventListener("start", onStart);
        controls.addEventListener("end", onEnd);
        canvas!.addEventListener("keydown", onKey);
        canvas!.addEventListener("pointerdown", focusCanvas);
        canvas!.addEventListener("pointermove", onPointerMove);
        canvas!.addEventListener("webglcontextlost", onContextLost);
        document.addEventListener("visibilitychange", updateGates);
        reducedQuery.addEventListener("change", onReducedMotion);
        onReducedMotion();
        resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(host!);
        intersectionObserver = new IntersectionObserver((entries) => {
          if (disposed) return;
          intersecting = entries.some((entry) => entry.isIntersecting);
          updateGates();
        });
        intersectionObserver.observe(host!);
        modelReady = true;
        actionsRef.current = { zoom, reset, fitFigure, complete, focus, requestDraw };
        resize();
      } catch (reason) { if (!disposed) fail(reason); }
    }
    void initialize();
    return release;
  }, [interactive, attempt]);

  const description = notice ? agamemnonViewerContent.fixtureDescription : agamemnonViewerContent.description;
  const activeRegion = hoverRegion ?? detailFocus;
  return (
    <div className="agamemnon-viewer" ref={hostRef}>
      <div className="agamemnon-viewer__focus" role="group" aria-label={agamemnonViewerContent.inspect}>
        <button type="button" data-fit-figure data-active={activeRegion === "figure" ? "true" : "false"}
          aria-label={agamemnonViewerContent.fitFigure.label}
          title={agamemnonStudies.overviewTooltip}
          disabled={!ready || !interactive} onClick={() => actionsRef.current?.fitFigure()}>
          {agamemnonViewerContent.fitFigure.text}
        </button>
        {REGIONS.map((region) => {
          const study = agamemnonStudies.items.find((item) => item.region === region);
          return (
            <button key={region} type="button" data-detail-focus={region}
              data-hovered={hoverRegion === region ? "true" : undefined}
              aria-label={agamemnonViewerContent.focus[region].label} aria-pressed={detailFocus === region}
              title={study?.tooltip}
              disabled={!ready || !interactive} onClick={() => actionsRef.current?.focus(region)}>
              {agamemnonViewerContent.focus[region].text}
            </button>
          );
        })}
      </div>
      <canvas key={attempt} className="agamemnon-3d-canvas" ref={canvasRef} tabIndex={ready ? 0 : -1}
        role="img" aria-label={description} aria-describedby={`${instructionsId} ${keyboardId}`}
        aria-hidden={!ready} data-scene="agamemnon" data-ready={ready} />
      {showCompleteAction && !progress.complete && (
        <button type="button" className="agamemnon-viewer__complete" data-complete-sculpture
          disabled={!ready || !interactive || progress.complete} onClick={() => actionsRef.current?.complete()}>
          {agamemnonViewerContent.completeSculpture}
        </button>
      )}
      <div className="agamemnon-viewer__controls" role="group" aria-label="Sculpture camera and audio controls">
        {/* After a failure the camera has nothing to move; a fresh mount is the one useful action. */}
        {failed ? (
          <button type="button" data-viewer-retry aria-label={agamemnonViewerContent.retry.label} onClick={() => setAttempt((value) => value + 1)}>
            {agamemnonViewerContent.retry.text}
          </button>
        ) : <>
          {cameraAngle && (
            <>
              <AgamemnonAstrolabe
                azimuth={cameraAngle.azimuth}
                polar={cameraAngle.polar}
                visitedQuadrants={cameraAngle.visitedQuadrants}
                size={24}
                showLabel={false}
              />
              <span className="agamemnon-viewer__divider" aria-hidden="true" />
            </>
          )}
          <button type="button" aria-label={agamemnonViewerContent.zoomOut} title={agamemnonViewerContent.zoomOut}
            disabled={!ready || !interactive} onClick={() => actionsRef.current?.zoom(false)}>
            <Minus aria-hidden="true" />
          </button>
          <button type="button" aria-label={agamemnonViewerContent.zoomIn} title={agamemnonViewerContent.zoomIn}
            disabled={!ready || !interactive} onClick={() => actionsRef.current?.zoom(true)}>
            <Plus aria-hidden="true" />
          </button>
          <button type="button" aria-label={agamemnonViewerContent.reset} title={agamemnonViewerContent.reset}
            disabled={!ready || !interactive} onClick={() => actionsRef.current?.reset()}>
            <RotateCcw aria-hidden="true" />
          </button>
          {onToggleSound && (
            <>
              <span className="agamemnon-viewer__divider" aria-hidden="true" />
              <button
                type="button"
                className="agamemnon-audio-toggle"
                aria-label={muted ? "Unmute bronze resonator sound" : "Mute bronze resonator sound"}
                aria-pressed={!muted}
                disabled={!ready || !interactive}
                onClick={onToggleSound}
                title={muted ? "Unmute bronze audio" : "Mute bronze audio"}
              >
                {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
              </button>
            </>
          )}
        </>}
      </div>
      <progress className="agamemnon-viewer__progress agamemnon-home__description" value={progress.area} max={progress.total}
        aria-label={agamemnonViewerContent.discoveryProgress} />
      <p className="agamemnon-viewer__instructions" id={instructionsId}>
        <span className="agamemnon-viewer__pointer-hint">{agamemnonViewerContent.instructions}</span>
        <span className="agamemnon-viewer__keyboard-hint">{agamemnonViewerContent.keyboardHint}</span>
      </p>
      <p className="agamemnon-viewer__keyboard agamemnon-home__description" id={keyboardId}>{agamemnonViewerContent.keyboardInstructions}</p>
      <p className="agamemnon-viewer__status" role="status">{failed ? agamemnonViewerContent.unavailable : ""}</p>
    </div>
  );
});
