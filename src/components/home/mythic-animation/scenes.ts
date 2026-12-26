import { MYTHIC_CONFIG, type MythicScene } from "./config";
import {
  applyForce,
  applyPointerRepulsion,
  body,
  clamp,
  createParticle,
  integrate,
  seededNoise,
  stepSpring,
  vector,
  type Body,
  type ForcePointer,
  type Particle,
  type SpringNumber,
} from "./physics";

type BaseSceneState = {
  kind: MythicScene;
  width: number;
  height: number;
  time: number;
  pointer: ForcePointer;
};

export type SisyphusState = BaseSceneState & {
  kind: "sisyphus";
  rock: Body & { radius: number; rotation: number };
  hillTravel: SpringNumber;
  lean: SpringNumber;
  frontKnee: SpringNumber;
  backKnee: SpringNumber;
  shoulder: SpringNumber;
  gait: number;
  footfallClock: number;
  dust: Particle[];
};

export type IcarusState = BaseSceneState & {
  kind: "icarus";
  figure: Body;
  wingFold: SpringNumber;
  trailingWingDrag: SpringNumber;
  torsoRotation: SpringNumber;
  armLag: SpringNumber;
  featherClock: number;
  cycle: number;
  feathers: Particle[];
};

export type NorthStarState = BaseSceneState & {
  kind: "northstar";
  ship: Body;
  pitch: SpringNumber;
  sailFlex: SpringNumber;
  starPulse: SpringNumber;
  waveTravel: SpringNumber;
  foamClock: number;
  foam: Particle[];
};

export type MythicSceneState =
  | SisyphusState
  | IcarusState
  | NorthStarState;

const inactivePointer = (): ForcePointer => ({
  active: false,
  position: vector(-100, -100),
  velocity: vector(),
});

export function hillY(state: SisyphusState, x: number) {
  const sceneSize = Math.min(state.width, state.height);
  const isLandscape = state.height < state.width * 0.9;
  const broadSlope = isLandscape
    ? state.height * 1.04 - x * 0.55
    : Math.max(0, (state.height - sceneSize) * 0.18) +
      sceneSize * (1.22 - x / sceneSize);
  const stoneTexture =
    Math.sin(x * 0.105) * 1.45 + Math.sin(x * 0.037) * 0.95;
  return broadSlope + stoneTexture;
}

export function northStarWaveY(
  state: NorthStarState,
  x: number,
  layer = 0,
) {
  const baseline = state.height * (0.72 + layer * 0.045);
  const phase = state.waveTravel.value * (0.5 + layer * 0.07);
  return (
    baseline +
    Math.sin(x * (0.13 - layer * 0.008) + phase) * (2.4 - layer * 0.18) +
    Math.sin(x * 0.047 - phase * 0.63 + layer) * 1.25
  );
}

function createSisyphus(width: number, height: number): SisyphusState {
  const radius = clamp(Math.min(width * 0.22, height * 0.28), 17, 32);
  const rockX = width * 0.66;
  const state: SisyphusState = {
    kind: "sisyphus",
    width,
    height,
    time: 0,
    pointer: inactivePointer(),
    rock: {
      ...body(rockX, height * 0.4),
      radius,
      rotation: 0,
    },
    hillTravel: { value: 0, velocity: 0 },
    lean: { value: -0.34, velocity: 0 },
    frontKnee: { value: 0.25, velocity: 0 },
    backKnee: { value: -0.2, velocity: 0 },
    shoulder: { value: 0, velocity: 0 },
    gait: 0,
    footfallClock: 0,
    dust: [],
  };
  state.rock.position.y = hillY(state, rockX) - radius;
  return state;
}

function createIcarus(width: number, height: number): IcarusState {
  const figure = body(width * 0.58, height * 0.36);
  figure.velocity = vector(-0.35, height * 0.00122);
  return {
    kind: "icarus",
    width,
    height,
    time: 0,
    pointer: inactivePointer(),
    figure,
    wingFold: { value: 1, velocity: 0 },
    trailingWingDrag: { value: 0.72, velocity: 0 },
    torsoRotation: { value: -0.08, velocity: 0 },
    armLag: { value: 0.1, velocity: 0 },
    featherClock: 0,
    cycle: 0,
    feathers: [],
  };
}

function createNorthStar(width: number, height: number): NorthStarState {
  const state: NorthStarState = {
    kind: "northstar",
    width,
    height,
    time: 0,
    pointer: inactivePointer(),
    ship: body(width * 0.29, height * 0.68),
    pitch: { value: 0, velocity: 0 },
    sailFlex: { value: 0, velocity: 0 },
    starPulse: { value: 1, velocity: 0 },
    waveTravel: { value: 0, velocity: 0 },
    foamClock: 0,
    foam: [],
  };
  state.ship.position.y = northStarWaveY(state, state.ship.position.x) - 3;
  return state;
}

export function createMythicScene(
  kind: MythicScene,
  width: number,
  height: number,
): MythicSceneState {
  if (kind === "sisyphus") return createSisyphus(width, height);
  if (kind === "icarus") return createIcarus(width, height);
  return createNorthStar(width, height);
}

export function setScenePointer(
  state: MythicSceneState,
  pointer: ForcePointer,
) {
  state.pointer = pointer;
}

export function resizeMythicScene(
  state: MythicSceneState,
  width: number,
  height: number,
) {
  const scaleX = width / Math.max(state.width, 1);
  const scaleY = height / Math.max(state.height, 1);
  state.width = width;
  state.height = height;

  if (state.kind === "sisyphus") {
    state.rock.position.x *= scaleX;
    state.rock.position.y = hillY(state, state.rock.position.x) - state.rock.radius;
  } else if (state.kind === "icarus") {
    state.figure.position.x *= scaleX;
    state.figure.position.y *= scaleY;
  } else {
    state.ship.position.x *= scaleX;
    state.ship.position.y =
      northStarWaveY(state, state.ship.position.x) - 3;
  }
}

function updateDust(state: SisyphusState, delta: number) {
  for (const particle of state.dust) {
    particle.age += delta;
    const curl = Math.sin(state.time * 1.8 + particle.seed * 5.3) * 0.75;
    applyForce(particle, { x: curl, y: 2.6 });
    applyPointerRepulsion(
      particle,
      state.pointer,
      MYTHIC_CONFIG.pointerRadius,
      34,
    );
    integrate(particle, delta, 0.965);
  }
  state.dust = state.dust.filter((particle) => particle.age < particle.life);
}

function spawnFootfall(state: SisyphusState) {
  const hipX = state.rock.position.x - state.rock.radius - 8;
  const footX = hipX - 2 + Math.sin(state.gait) * 3;
  const ground = hillY(state, footX) - 0.5;
  for (let index = 0; index < 5; index += 1) {
    const seed = state.time * 11 + index * 1.73;
    state.dust.push(
      createParticle(
        footX + seededNoise(seed, 1) * 1.4,
        ground,
        -2.2 - Math.abs(seededNoise(seed, 2)) * 2.5,
        -1.1 - Math.abs(seededNoise(seed, 3)) * 2.2,
        0.65 + Math.abs(seededNoise(seed, 4)) * 0.65,
        index % 3 === 0 ? 1.1 : 0.65,
        seed,
      ),
    );
  }
  if (state.dust.length > MYTHIC_CONFIG.maxDust) {
    state.dust.splice(0, state.dust.length - MYTHIC_CONFIG.maxDust);
  }
}

function updateSisyphus(state: SisyphusState, delta: number) {
  state.time += delta;
  const fatigueWave =
    Math.sin(state.time * 0.71) * 0.14 +
    seededNoise(state.time * 0.08, 8) * 0.06;
  const effort = 0.88 + fatigueWave;
  state.gait += delta * (1.65 + effort * 0.7);

  const travelTarget = 5.2 + effort * 2.4 + Math.sin(state.gait) * 0.55;
  state.hillTravel.velocity +=
    (travelTarget - state.hillTravel.velocity) * 2.2 * delta;
  state.hillTravel.velocity *= Math.pow(0.985, delta * 60);
  state.hillTravel.value += state.hillTravel.velocity * delta;

  const pushPulse = Math.max(0, Math.sin(state.gait - 0.35));
  const targetX = state.width * 0.66 + Math.sin(state.time * 0.55) * 1.25;
  const targetY = hillY(state, state.rock.position.x) - state.rock.radius;
  applyForce(state.rock, {
    x:
      (targetX - state.rock.position.x) * 7.5 +
      pushPulse * 5.5 -
      1.95,
    y: (targetY - state.rock.position.y) * 12,
  });
  applyPointerRepulsion(
    state.rock,
    state.pointer,
    MYTHIC_CONFIG.pointerRadius * 1.4,
    7,
  );
  integrate(state.rock, delta, 0.92);
  state.rock.position.x = clamp(
    state.rock.position.x,
    state.width * 0.56,
    state.width * 0.73,
  );
  state.rock.rotation +=
    (state.rock.velocity.x + state.hillTravel.velocity * 0.2) *
    delta /
    state.rock.radius;

  stepSpring(
    state.lean,
    -0.42 - pushPulse * 0.12 + fatigueWave * 0.25,
    18,
    0.78,
    delta,
  );
  stepSpring(
    state.frontKnee,
    0.32 + Math.sin(state.gait) * 0.16,
    23,
    0.73,
    delta,
  );
  stepSpring(
    state.backKnee,
    -0.2 + Math.sin(state.gait + Math.PI) * 0.14,
    19,
    0.76,
    delta,
  );
  stepSpring(
    state.shoulder,
    pushPulse * 0.3 + Math.sin(state.gait * 0.5) * 0.08,
    16,
    0.8,
    delta,
  );

  state.footfallClock += delta;
  if (state.footfallClock > 0.38 && Math.sin(state.gait) < -0.72) {
    state.footfallClock = 0;
    spawnFootfall(state);
  }
  updateDust(state, delta);
}

function resetIcarus(state: IcarusState) {
  state.cycle += 1;
  state.figure.position.x =
    state.width * (0.58 + seededNoise(state.cycle, 2) * 0.045);
  state.figure.position.y = state.height * 0.35;
  state.figure.velocity.x = -0.45 + seededNoise(state.cycle, 5) * 0.5;
  state.figure.velocity.y = state.height * 0.00122;
  state.wingFold.value = 1;
  state.wingFold.velocity = 0;
  state.trailingWingDrag.value = 0.72;
  state.trailingWingDrag.velocity = 0;
}

function spawnFeather(state: IcarusState) {
  const side = seededNoise(state.time * 7.2, 6) > 0 ? 1 : -1;
  const figureScale = clamp(state.width * 0.13, 13, 18) / 10;
  const wingX =
    side < 0
      ? -27 * (0.7 + state.wingFold.value * 0.34) * figureScale
      : 18 * (0.72 + state.trailingWingDrag.value * 0.34) * figureScale;
  const wingY = side < 0 ? -12 * figureScale : 27 * figureScale;
  const seed = state.time * 13.7 + state.cycle * 19;
  state.feathers.push(
    createParticle(
      state.figure.position.x + wingX + seededNoise(seed, 1) * 2,
      state.figure.position.y + wingY + seededNoise(seed, 2) * 3,
      state.figure.velocity.x + side * (1.2 + Math.abs(seededNoise(seed, 2)) * 2),
      state.figure.velocity.y * 0.25 - 1.8 - Math.abs(seededNoise(seed, 3)),
      3.5 + Math.abs(seededNoise(seed, 4)) * 3,
      0.8 + Math.abs(seededNoise(seed, 5)) * 1.2,
      seed,
    ),
  );
  if (state.feathers.length > MYTHIC_CONFIG.maxFeathers) {
    state.feathers.splice(0, state.feathers.length - MYTHIC_CONFIG.maxFeathers);
  }
}

function updateFeathers(state: IcarusState, delta: number) {
  for (const feather of state.feathers) {
    feather.age += delta;
    const curlX =
      Math.sin(feather.position.y * 0.09 + state.time * 1.1 + feather.seed) *
      1.6;
    const curlY = Math.cos(feather.position.x * 0.08 - state.time) * 0.45;
    applyForce(feather, { x: curlX, y: 2.1 + curlY });
    applyPointerRepulsion(
      feather,
      state.pointer,
      MYTHIC_CONFIG.pointerRadius,
      29,
    );
    integrate(feather, delta, 0.978);
    feather.spin += feather.velocity.x * delta * 0.12;
  }
  state.feathers = state.feathers.filter(
    (feather) =>
      feather.age < feather.life && feather.position.y < state.height + 12,
  );
}

function updateIcarus(state: IcarusState, delta: number) {
  state.time += delta;
  const progress = clamp(
    (state.figure.position.y + state.height * 0.1) / (state.height * 1.1),
    0,
    1,
  );
  const curlForce =
    Math.sin(state.figure.position.y * 0.045 + state.time * 0.75) * 1.35;
  applyForce(state.figure, {
    x: curlForce,
    y: state.height * 0.018 - state.figure.velocity.y * 0.12,
  });
  applyPointerRepulsion(
    state.figure,
    state.pointer,
    MYTHIC_CONFIG.pointerRadius * 1.25,
    13,
  );
  integrate(state.figure, delta, 0.994);

  const wingTarget = 0.96 - progress * 0.2 + Math.sin(state.time * 1.7) * 0.045;
  stepSpring(state.wingFold, wingTarget, 7.5, 0.86, delta);
  const trailingTarget =
    0.7 + progress * 0.22 + Math.sin(state.time * 1.1 + 0.9) * 0.05;
  stepSpring(state.trailingWingDrag, trailingTarget, 4.6, 0.9, delta);
  stepSpring(
    state.torsoRotation,
    -0.08 + Math.sin(state.time * 0.82) * 0.07 + progress * 0.06,
    6,
    0.88,
    delta,
  );
  stepSpring(
    state.armLag,
    -state.figure.velocity.x * 0.08 + Math.sin(state.time * 1.25) * 0.18,
    8,
    0.84,
    delta,
  );

  state.featherClock += delta;
  const featherInterval = 0.22 - progress * 0.07;
  if (state.featherClock > featherInterval) {
    state.featherClock = 0;
    spawnFeather(state);
  }
  updateFeathers(state, delta);

  if (state.figure.position.y > state.height * 0.96) resetIcarus(state);
}

function spawnFoam(state: NorthStarState) {
  const bowX = state.ship.position.x + clamp(state.width * 0.08, 8, 14);
  const waterY = northStarWaveY(state, bowX);
  for (let index = 0; index < 3; index += 1) {
    const seed = state.time * 17 + index * 4.7;
    state.foam.push(
      createParticle(
        bowX + seededNoise(seed, 1) * 1.2,
        waterY + seededNoise(seed, 2),
        2.1 + Math.abs(seededNoise(seed, 3)) * 2.4,
        -2.4 - Math.abs(seededNoise(seed, 4)) * 2.8,
        1.2 + Math.abs(seededNoise(seed, 5)) * 1.3,
        0.7 + Math.abs(seededNoise(seed, 6)) * 0.8,
        seed,
      ),
    );
  }
  if (state.foam.length > MYTHIC_CONFIG.maxDust) {
    state.foam.splice(0, state.foam.length - MYTHIC_CONFIG.maxDust);
  }
}

function updateFoam(state: NorthStarState, delta: number) {
  for (const particle of state.foam) {
    particle.age += delta;
    const curl = Math.sin(particle.seed + state.time * 1.4) * 0.7;
    applyForce(particle, { x: curl, y: 4.3 });
    applyPointerRepulsion(
      particle,
      state.pointer,
      MYTHIC_CONFIG.pointerRadius,
      26,
    );
    integrate(particle, delta, 0.97);
  }
  state.foam = state.foam.filter(
    (particle) => particle.age < particle.life,
  );
}

function updateNorthStar(state: NorthStarState, delta: number) {
  state.time += delta;

  const waveSpeedTarget =
    2.1 + Math.sin(state.time * 0.37) * 0.25 + seededNoise(state.time * 0.06, 3) * 0.08;
  state.waveTravel.velocity +=
    (waveSpeedTarget - state.waveTravel.velocity) * 1.7 * delta;
  state.waveTravel.velocity *= Math.pow(0.992, delta * 60);
  state.waveTravel.value += state.waveTravel.velocity * delta;

  const targetX = state.width * 0.29 + Math.sin(state.time * 0.23) * 0.8;
  const targetY = northStarWaveY(state, state.ship.position.x) - 3;
  applyForce(state.ship, {
    x: (targetX - state.ship.position.x) * 5.5,
    y: (targetY - state.ship.position.y) * 12,
  });
  applyPointerRepulsion(
    state.ship,
    state.pointer,
    MYTHIC_CONFIG.pointerRadius * 1.35,
    5,
  );
  integrate(state.ship, delta, 0.9);

  const slope =
    (northStarWaveY(state, state.ship.position.x + 1) -
      northStarWaveY(state, state.ship.position.x - 1)) /
    2;
  stepSpring(
    state.pitch,
    slope * 0.24 + Math.sin(state.time * 0.61) * 0.025,
    9,
    0.84,
    delta,
  );
  const pointerWind = state.pointer.active
    ? clamp(state.pointer.velocity.x * 0.0025, -0.25, 0.25)
    : 0;
  stepSpring(
    state.sailFlex,
    Math.sin(state.time * 0.73) * 0.12 + pointerWind,
    6.5,
    0.88,
    delta,
  );
  stepSpring(
    state.starPulse,
    1 + Math.sin(state.time * 0.82) * 0.07,
    5.5,
    0.9,
    delta,
  );

  state.foamClock += delta;
  if (state.foamClock > 0.16) {
    state.foamClock = 0;
    spawnFoam(state);
  }
  updateFoam(state, delta);
}

export function updateMythicScene(state: MythicSceneState, delta: number) {
  if (state.kind === "sisyphus") updateSisyphus(state, delta);
  else if (state.kind === "icarus") updateIcarus(state, delta);
  else updateNorthStar(state, delta);
}
