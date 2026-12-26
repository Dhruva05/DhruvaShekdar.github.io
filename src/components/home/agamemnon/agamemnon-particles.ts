/**
 * Petals of Troy: lightweight GPU particle field of fluttering flower petals
 * falling gently from the sky around the bronze Agamemnon sculpture.
 *
 * Color palette complements the gold/bronze sculpture with classical Greek
 * pomegranate rose, crimson petals, and verdigris accents.
 *
 * Runs 100% on the GPU via ShaderMaterial with zero per-frame CPU allocations.
 * Obeys reduced-motion (freezes time) and demand-rendering lifecycles.
 */

import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  NormalBlending,
  Points,
  ShaderMaterial,
  Vector3,
} from "three";

export type AgamemnonParticleOptions = {
  readonly count?: number;
  readonly bounds?: Box3;
};

// Classical Greek palette complementing gold: deep pomegranate crimson & rose
const PETAL_PALETTE: readonly string[] = [
  "#9e2a42", // Rich pomegranate rose
  "#b83a55", // Classical crimson petal
  "#c94d68", // Vibrant rose petal
  "#7a1e32", // Deep wine shadow
  "#d6617a", // Soft rose highlight
  "#3a5a54", // Subtle antique verdigris laurel accent
];

const PARTICLES_VERTEX_SHADER = /* glsl */ `
uniform float uTime;
uniform vec2 uPointer;
uniform float uPixelRatio;

attribute vec3 aColor;
attribute float aSize;
attribute float aPhase;
attribute float aSpeed;
attribute vec3 aBasePosition;

varying vec3 vColor;
varying float vAlpha;
varying float vAngle;

void main() {
  vColor = aColor;
  
  // Downward fall wrapped within vertical span [3.5 down to -3.5]
  float heightSpan = 7.0;
  float yOffset = 3.5 - mod(aBasePosition.y + uTime * aSpeed, heightSpan);

  // Aerodynamic petal flutter: sway and tumbling drift in wind
  float flutterX = sin(uTime * 1.6 + aPhase) * 0.24 + sin(uTime * 3.0 + aPhase * 2.0) * 0.08;
  float flutterZ = cos(uTime * 1.3 + aPhase) * 0.24 + cos(uTime * 2.5 + aPhase * 2.0) * 0.08;

  vec3 pos = vec3(aBasePosition.x + flutterX, yOffset, aBasePosition.z + flutterZ);

  // Subtle 2D pointer breeze deflection in x/z plane
  vec2 toPointer = pos.xz - uPointer * 2.0;
  float pDist = length(toPointer);
  if (pDist < 1.4 && pDist > 0.001) {
    float repel = (1.4 - pDist) * 0.35;
    pos.xz += (toPointer / pDist) * repel;
  }

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  // Realistic petal size scaling with camera depth
  float dist = -mvPosition.z;
  gl_PointSize = clamp(aSize * uPixelRatio * (260.0 / max(0.5, dist)), 4.0, 36.0);

  // Tumbling orientation angle for the fragment shader
  vAngle = aPhase + uTime * (aSpeed * 4.0) + sin(uTime * 2.2 + aPhase) * 0.8;

  // Gentle opacity with distance fade
  vAlpha = clamp(1.0 - (dist / 9.0), 0.35, 0.95);
}
`;

const PARTICLES_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec3 vColor;
varying float vAlpha;
varying float vAngle;

void main() {
  vec2 coord = gl_PointCoord - vec2(0.5);

  // Rotate petal coordinates to simulate tumbling in air
  float cosA = cos(vAngle);
  float sinA = sin(vAngle);
  vec2 p = vec2(coord.x * cosA - coord.y * sinA, coord.x * sinA + coord.y * cosA);

  // Asymmetrical petal contour: tapered teardrop ellipse
  float r = (p.x * p.x) * 4.6 + (p.y * p.y) * 1.9;
  r += p.y * 0.45; // Tapers the top of the petal

  if (r > 0.24) discard;

  // Smooth anti-aliased petal boundary
  float edge = smoothstep(0.24, 0.17, r);

  // Natural surface curvature and vein shading
  float vein = 0.88 + 0.12 * cos(p.x * 24.0);
  float shade = 0.82 + 0.18 * (p.y + 0.3);

  vec3 col = vColor * vein * shade;
  gl_FragColor = vec4(col, edge * vAlpha);
}
`;

export class AgamemnonParticleField {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly geometry: BufferGeometry;
  private readonly material: ShaderMaterial;
  private time = 0;
  private disposed = false;

  constructor(options: AgamemnonParticleOptions = {}) {
    const count = options.count ?? 140;
    this.geometry = new BufferGeometry();

    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);

    const tmpColor = new Color();
    const bounds = options.bounds ?? new Box3(new Vector3(-2.2, -2, -2.2), new Vector3(2.2, 3.5, 2.2));
    const sizeVec = bounds.getSize(new Vector3());

    for (let i = 0; i < count; i += 1) {
      // Cylindrical distribution surrounding the sculpture
      const angle = Math.random() * Math.PI * 2;
      const radius = 0.6 + Math.random() * (sizeVec.x * 0.85);
      const x = Math.cos(angle) * radius;
      const y = bounds.min.y + Math.random() * sizeVec.y;
      const z = Math.sin(angle) * radius;

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      // Select complementing color from crimson/pomegranate petal palette
      const hex = PETAL_PALETTE[Math.floor(Math.random() * PETAL_PALETTE.length)];
      tmpColor.set(hex);
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;

      // Petal physical sizes: between 5.5px and 9.5px
      sizes[i] = 5.5 + Math.random() * 4.0;
      phases[i] = Math.random() * Math.PI * 2;
      // Gentle downward fall velocity
      speeds[i] = 0.18 + Math.random() * 0.22;
    }

    this.geometry.setAttribute("position", new BufferAttribute(positions, 3));
    this.geometry.setAttribute("aBasePosition", new BufferAttribute(positions.slice(), 3));
    this.geometry.setAttribute("aColor", new BufferAttribute(colors, 3));
    this.geometry.setAttribute("aSize", new BufferAttribute(sizes, 1));
    this.geometry.setAttribute("aPhase", new BufferAttribute(phases, 1));
    this.geometry.setAttribute("aSpeed", new BufferAttribute(speeds, 1));

    this.material = new ShaderMaterial({
      vertexShader: PARTICLES_VERTEX_SHADER,
      fragmentShader: PARTICLES_FRAGMENT_SHADER,
      transparent: true,
      blending: NormalBlending,
      depthWrite: false,
      depthTest: true,
      uniforms: {
        uTime: { value: 0 },
        uPointer: { value: [0, 0] },
        uPixelRatio: { value: 1.0 },
      },
    });

    this.points = new Points(this.geometry, this.material);
    this.points.frustumCulled = false;
  }

  /**
   * Advances the petal simulation.
   *
   * @param deltaSeconds Time elapsed since last frame
   * @param pointerNdc Normalized device coordinates [-1..1] of pointer
   * @param pixelRatio Viewport device pixel ratio
   * @param reducedMotion If true, petal movement is frozen
   */
  update(deltaSeconds: number, pointerNdc: { x: number; y: number }, pixelRatio = 1, reducedMotion = false): void {
    if (this.disposed) return;
    if (!reducedMotion) {
      this.time += Math.min(0.1, deltaSeconds);
    }
    const uniforms = this.material.uniforms;
    uniforms.uTime.value = this.time;
    uniforms.uPointer.value[0] = pointerNdc.x;
    uniforms.uPointer.value[1] = pointerNdc.y;
    uniforms.uPixelRatio.value = pixelRatio;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.geometry.dispose();
    this.material.dispose();
  }
}
