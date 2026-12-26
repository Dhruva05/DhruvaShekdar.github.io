import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  HalfFloatType,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  type PerspectiveCamera,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  type Texture,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from "three";
import { AGAMEMNON_HALFTONE, halftoneTargetBytes, type HalftoneLayout, type HalftoneParameters } from "./agamemnon-halftone";
import { composeViewerView } from "./agamemnon-camera";

export type HalftoneToneMapping = "aces" | "agx" | "neutral" | "none";
const TONE_MAPPING_IDS: Record<HalftoneToneMapping, number> = { none: 0, aces: 1, agx: 2, neutral: 3 };

export type HalftoneInput =
  | { kind: "scene"; scene: Scene; camera: PerspectiveCamera; toneMapping: HalftoneToneMapping; clipToReferenceFrame?: boolean }
  /** Audit diagnostic: screen the canonical illustration instead of the 3D render. */
  | { kind: "reference"; texture: Texture; sourceWidth: number };

const FULLSCREEN_VERTEX = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/**
 * One fragment per cell. Each scene texel is tone-mapped and encoded first,
 * then averaged, because the poster's sampler averaged encoded pixels. Empty
 * texels are the illustration's white paper, which prints no dot.
 */
const REDUCE_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
// three.js prefixes every ShaderMaterial with the colour-space functions, and
// adds tone mapping only when drawing to the screen; this pass draws to a target.
#include <tonemapping_pars_fragment>
uniform sampler2D sceneTexture;
uniform sampler2D referenceTexture;
uniform int mode;
uniform int supersample;
uniform int toneMappingMode;
uniform bool clipToReferenceFrame;
uniform ivec2 firstCell;
uniform ivec2 cellCount;
uniform float pitch;
uniform vec2 frameSize;
uniform float referenceLod;

uniform vec3 shadowInk;
uniform vec3 highlightInk;
uniform float inkFloor;
uniform float gammaExponent;
uniform float minimumCoverage;
uniform float dotScale;

vec3 quantize(vec3 color) {
  return floor(clamp(floor(color * 255.0 + 0.5), 0.0, 255.0) / 16.0) * 17.0 / 255.0;
}

vec3 displayEncode(vec3 linear) {
  vec3 mapped = linear;
  if (toneMappingMode == 1) mapped = ACESFilmicToneMapping(linear);
  else if (toneMappingMode == 2) mapped = AgXToneMapping(linear);
  else if (toneMappingMode == 3) mapped = NeutralToneMapping(linear);
  else mapped = clamp(linear * toneMappingExposure, 0.0, 1.0);
  return sRGBTransferOETF(vec4(clamp(mapped, 0.0, 1.0), 1.0)).rgb;
}

void main() {
  ivec2 texel = ivec2(gl_FragCoord.xy);
  vec3 encoded = vec3(0.0);
  float modelAlpha = 0.0;
  if (mode == 0) {
    for (int b = 0; b < 4; b++) {
      if (b >= supersample) break;
      for (int a = 0; a < 4; a++) {
        if (a >= supersample) break;
        // Preserve the authored crop, including its paper beyond the frame.
        // Full-figure/detail inspection disables this crop.
        vec2 framePoint = vec2(
          float(texel.x + firstCell.x) + (float(a) + 0.5) / float(supersample),
          float(cellCount.y - texel.y + firstCell.y) - (float(b) + 0.5) / float(supersample)
        ) * pitch;
        if (clipToReferenceFrame && (framePoint.x < 0.0 || framePoint.y < 0.0 || framePoint.x > frameSize.x || framePoint.y > frameSize.y)) {
          encoded += vec3(1.0);
          continue;
        }
        vec4 sampleValue = texelFetch(sceneTexture, texel * supersample + ivec2(a, b), 0);
        float alpha = clamp(sampleValue.a, 0.0, 1.0);
        modelAlpha += alpha;
        encoded += mix(vec3(1.0), displayEncode(sampleValue.rgb), alpha);
      }
    }
    encoded /= float(supersample * supersample);
    modelAlpha /= float(supersample * supersample);
  } else {
    // A box average over the cell's footprint in the illustration, as the
    // poster's sampler took: 8 × 8 taps at the mip level matching their spacing.
    int row = cellCount.y - 1 - texel.y;
    vec2 corner = vec2(float(texel.x + firstCell.x), float(row + firstCell.y)) * pitch / frameSize;
    vec2 span = vec2(pitch) / frameSize;
    for (int b = 0; b < 8; b++) {
      for (int a = 0; a < 8; a++) {
        vec2 frameUv = corner + (vec2(float(a), float(b)) + 0.5) / 8.0 * span;
        bool paper = frameUv.x < 0.0 || frameUv.y < 0.0 || frameUv.x > 1.0 || frameUv.y > 1.0;
        encoded += paper ? vec3(1.0) : textureLod(referenceTexture, vec2(frameUv.x, 1.0 - frameUv.y), referenceLod).rgb;
      }
    }
    encoded /= 64.0;
  }
  float luma = dot(encoded, vec3(${AGAMEMNON_HALFTONE.luma.join(", ")}));
  float raw = 1.0 - luma;
  if (mode == 0 ? (modelAlpha < 0.001) : (raw <= inkFloor)) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
  } else {
    float coverage = min(1.0, pow(max(0.0, raw - inkFloor) / (1.0 - inkFloor), gammaExponent));
    float radius = sqrt(max(coverage, minimumCoverage)) * dotScale * pitch;
    vec3 rampInk = mix(highlightInk, shadowInk, coverage);
    vec3 ink;
    if (mode == 0) {
      // In 3D mode, preserve the chromatic richness and material definition of the artwork
      // (warm vascular skin on arms, antique gold on winged lions and belt, crimson drapery, steel blade)
      float lumaRamp = dot(rampInk, vec3(${AGAMEMNON_HALFTONE.luma.join(", ")}));
      float lumaEncoded = max(0.001, dot(encoded, vec3(${AGAMEMNON_HALFTONE.luma.join(", ")})));
      vec3 modelTint = encoded * (lumaRamp / lumaEncoded);
      ink = quantize(mix(rampInk, modelTint, 0.55));
    } else {
      ink = quantize(rampInk);
    }
    gl_FragColor = vec4(ink, radius);
  }
}
`;

/**
 * One round dot per cell on the dark ground, antialiased over a device pixel.
 * Large dots overlap their neighbours, so each pixel checks a 3 × 3 block and
 * keeps the most opaque dot. Output is display-encoded; no conversion follows.
 *
 * Cell radius and quantized ink color are precalculated once per cell in the
 * reduction pass, eliminating millions of pow, sqrt, and quantization calls.
 */
const SCREEN_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
uniform sampler2D cellTexture;
uniform vec2 origin;
uniform float pitch;
uniform float deviceHeight;
uniform ivec2 firstCell;
uniform ivec2 cellCount;
uniform vec3 background;

void main() {
  vec2 point = vec2(gl_FragCoord.x, deviceHeight - gl_FragCoord.y);
  ivec2 home = ivec2(floor((point - origin) / pitch));
  float best = 0.0;
  vec3 ink = background;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      ivec2 cell = home + ivec2(dx, dy);
      ivec2 local = cell - firstCell;
      if (local.x < 0 || local.y < 0 || local.x >= cellCount.x || local.y >= cellCount.y) continue;
      vec4 cellData = texelFetch(cellTexture, ivec2(local.x, cellCount.y - 1 - local.y), 0);
      float radius = cellData.a;
      if (radius <= 0.0) continue;
      vec2 center = origin + (vec2(cell) + 0.5) * pitch;
      float alpha = clamp(radius - distance(point, center) + 0.5, 0.0, 1.0);
      if (alpha > best) {
        best = alpha;
        ink = cellData.rgb;
      }
    }
  }
  gl_FragColor = vec4(mix(background, ink, best), 1.0);
}
`;

const rgb = (value: readonly number[]) => new Vector3(value[0] / 255, value[1] / 255, value[2] / 255);

/**
 * The persistent fine-dot finish. The 3D scene renders into a bounded linear
 * target (a few texels per cell), a reduction pass averages each cell, and the
 * screen pass prints the dots. Everything stays on the GPU: no readback.
 */
export class AgamemnonHalftonePass {
  private readonly renderer: WebGLRenderer;
  private readonly sceneTarget: WebGLRenderTarget;
  private readonly cellTarget: WebGLRenderTarget;
  private readonly geometry: BufferGeometry;
  private readonly reduceMaterial: ShaderMaterial;
  private readonly screenMaterial: ShaderMaterial;
  private readonly reduceScene = new Scene();
  private readonly screenScene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly clearColor = new Color();
  private layout: HalftoneLayout | null = null;
  private disposed = false;

  constructor(renderer: WebGLRenderer, parameters: HalftoneParameters = AGAMEMNON_HALFTONE) {
    this.renderer = renderer;
    const targetOptions = { type: HalfFloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false } as const;
    this.sceneTarget = new WebGLRenderTarget(1, 1, { ...targetOptions, depthBuffer: true, stencilBuffer: false });
    this.cellTarget = new WebGLRenderTarget(1, 1, { ...targetOptions, depthBuffer: false, stencilBuffer: false });
    this.sceneTarget.texture.name = "Agamemnon halftone scene target";
    this.cellTarget.texture.name = "Agamemnon halftone cell target";
    this.geometry = new BufferGeometry();
    this.geometry.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const shared = { depthTest: false, depthWrite: false, toneMapped: false } as const;
    this.reduceMaterial = new ShaderMaterial({
      ...shared,
      name: "Agamemnon halftone cell reduction",
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: REDUCE_FRAGMENT,
      uniforms: {
        sceneTexture: { value: this.sceneTarget.texture },
        // Never leave a sampler null: three would bind its module-level
        // fallback texture, which no viewer can dispose.
        referenceTexture: { value: this.sceneTarget.texture },
        mode: { value: 0 },
        supersample: { value: 2 },
        toneMappingMode: { value: TONE_MAPPING_IDS.aces },
        clipToReferenceFrame: { value: false },
        firstCell: { value: new Vector2() },
        cellCount: { value: new Vector2(1, 1) },
        pitch: { value: 1 },
        frameSize: { value: new Vector2(1, 1) },
        referenceLod: { value: 0 },
        shadowInk: { value: rgb(parameters.shadow) },
        highlightInk: { value: rgb(parameters.highlight) },
        inkFloor: { value: parameters.inkFloor },
        gammaExponent: { value: parameters.gamma },
        minimumCoverage: { value: parameters.minimumCoverage },
        dotScale: { value: parameters.dotScale },
      },
    });
    this.screenMaterial = new ShaderMaterial({
      ...shared,
      name: "Agamemnon halftone screen",
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: SCREEN_FRAGMENT,
      uniforms: {
        cellTexture: { value: this.cellTarget.texture },
        origin: { value: new Vector2() },
        pitch: { value: 1 },
        deviceHeight: { value: 1 },
        firstCell: { value: new Vector2() },
        cellCount: { value: new Vector2(1, 1) },
        background: { value: rgb(parameters.background) },
      },
    });
    const reduceMesh = new Mesh(this.geometry, this.reduceMaterial);
    const screenMesh = new Mesh(this.geometry, this.screenMaterial);
    reduceMesh.frustumCulled = false;
    screenMesh.frustumCulled = false;
    this.reduceScene.add(reduceMesh);
    this.screenScene.add(screenMesh);
  }

  /** Reallocates the targets only when the lattice size changes. */
  setLayout(layout: HalftoneLayout): void {
    if (this.disposed) return;
    this.layout = layout;
    if (this.sceneTarget.width !== layout.sceneWidth || this.sceneTarget.height !== layout.sceneHeight) this.sceneTarget.setSize(layout.sceneWidth, layout.sceneHeight);
    if (this.cellTarget.width !== layout.columns || this.cellTarget.height !== layout.rows) this.cellTarget.setSize(layout.columns, layout.rows);
    const reduce = this.reduceMaterial.uniforms;
    reduce.supersample.value = layout.supersample;
    (reduce.firstCell.value as Vector2).set(layout.firstCell[0], layout.firstCell[1]);
    (reduce.cellCount.value as Vector2).set(layout.columns, layout.rows);
    reduce.pitch.value = layout.pitchDevice;
    (reduce.frameSize.value as Vector2).set(Math.max(1, layout.frame.width * layout.pixelRatio), Math.max(1, layout.frame.height * layout.pixelRatio));
    const screen = this.screenMaterial.uniforms;
    (screen.origin.value as Vector2).set(layout.origin[0], layout.origin[1]);
    screen.pitch.value = layout.pitchDevice;
    screen.deviceHeight.value = layout.deviceHeight;
    (screen.firstCell.value as Vector2).set(layout.firstCell[0], layout.firstCell[1]);
    (screen.cellCount.value as Vector2).set(layout.columns, layout.rows);
  }

  get memoryBytes(): number {
    return this.layout ? halftoneTargetBytes(this.layout) : 0;
  }

  render(input: HalftoneInput): void {
    const layout = this.layout;
    if (this.disposed || !layout) return;
    const renderer = this.renderer;
    const previousTarget = renderer.getRenderTarget();
    renderer.getClearColor(this.clearColor);
    const previousAlpha = renderer.getClearAlpha();
    const reduce = this.reduceMaterial.uniforms;
    try {
      if (input.kind === "scene") {
        const { scene, camera } = input;
        const background = scene.background;
        const originalView = camera.view;
        const savedView = originalView ? { ...originalView } : null;
        const aspect = camera.aspect;
        const view = composeViewerView(savedView?.enabled ? savedView : null, layout.deviceWidth, layout.deviceHeight, layout.sceneRect);
        try {
          scene.background = null;
          camera.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX, view.offsetY, view.width, view.height);
          renderer.setRenderTarget(this.sceneTarget);
          renderer.setClearColor(0x000000, 0);
          renderer.render(scene, camera);
        } finally {
          if (originalView && savedView) Object.assign(originalView, savedView);
          camera.view = originalView;
          camera.aspect = aspect;
          camera.updateProjectionMatrix();
          scene.background = background;
        }
        reduce.mode.value = 0;
        reduce.clipToReferenceFrame.value = input.clipToReferenceFrame ?? false;
        reduce.toneMappingMode.value = TONE_MAPPING_IDS[input.toneMapping];
        reduce.referenceTexture.value = this.sceneTarget.texture;
      } else {
        reduce.mode.value = 1;
        reduce.referenceTexture.value = input.texture;
        // Each of the 8 × 8 taps reads a mip whose texels match the tap spacing.
        const sourcePixelsPerCell = layout.pitchDevice * input.sourceWidth / Math.max(1, layout.frame.width * layout.pixelRatio);
        reduce.referenceLod.value = Math.max(0, Math.log2(sourcePixelsPerCell / 8));
      }
      renderer.setRenderTarget(this.cellTarget);
      renderer.render(this.reduceScene, this.camera);
      renderer.setRenderTarget(null);
      renderer.render(this.screenScene, this.camera);
    } finally {
      renderer.setRenderTarget(previousTarget);
      renderer.setClearColor(this.clearColor, previousAlpha);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.sceneTarget.dispose();
    this.cellTarget.dispose();
    this.reduceMaterial.dispose();
    this.screenMaterial.dispose();
    this.geometry.dispose();
    this.reduceScene.clear();
    this.screenScene.clear();
  }
}
