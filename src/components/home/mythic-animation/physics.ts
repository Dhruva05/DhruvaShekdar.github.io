export type Vector = {
  x: number;
  y: number;
};

export type Body = {
  position: Vector;
  velocity: Vector;
  acceleration: Vector;
};

export type SpringNumber = {
  value: number;
  velocity: number;
};

export type ForcePointer = {
  active: boolean;
  position: Vector;
  velocity: Vector;
};

export type Particle = Body & {
  age: number;
  life: number;
  size: number;
  spin: number;
  seed: number;
};

export const vector = (x = 0, y = 0): Vector => ({ x, y });

export const body = (x = 0, y = 0): Body => ({
  position: vector(x, y),
  velocity: vector(),
  acceleration: vector(),
});

export function applyForce(target: Body, force: Vector) {
  target.acceleration.x += force.x;
  target.acceleration.y += force.y;
}

export function integrate(target: Body, delta: number, damping = 0.94) {
  target.velocity.x += target.acceleration.x * delta;
  target.velocity.y += target.acceleration.y * delta;
  const frameDamping = Math.pow(damping, delta * 60);
  target.velocity.x *= frameDamping;
  target.velocity.y *= frameDamping;
  target.position.x += target.velocity.x * delta;
  target.position.y += target.velocity.y * delta;
  target.acceleration.x = 0;
  target.acceleration.y = 0;
}

export function stepSpring(
  spring: SpringNumber,
  target: number,
  stiffness: number,
  damping: number,
  delta: number,
) {
  const force = (target - spring.value) * stiffness;
  spring.velocity += force * delta;
  spring.velocity *= Math.pow(damping, delta * 60);
  spring.value += spring.velocity * delta;
}

export function applyPointerRepulsion(
  target: Body,
  pointer: ForcePointer,
  radius: number,
  strength: number,
) {
  if (!pointer.active) return;

  const dx = target.position.x - pointer.position.x;
  const dy = target.position.y - pointer.position.y;
  const distanceSquared = dx * dx + dy * dy;
  if (distanceSquared <= 0.001 || distanceSquared >= radius * radius) return;

  const distance = Math.sqrt(distanceSquared);
  const falloff = 1 - distance / radius;
  const impulse = falloff * falloff * strength;
  applyForce(target, {
    x: (dx / distance) * impulse + pointer.velocity.x * 0.025 * falloff,
    y: (dy / distance) * impulse + pointer.velocity.y * 0.025 * falloff,
  });
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function seededNoise(value: number, seed = 0) {
  const raw = Math.sin(value * 12.9898 + seed * 78.233) * 43758.5453;
  return (raw - Math.floor(raw)) * 2 - 1;
}

export function createParticle(
  x: number,
  y: number,
  velocityX: number,
  velocityY: number,
  life: number,
  size: number,
  seed: number,
): Particle {
  return {
    ...body(x, y),
    velocity: vector(velocityX, velocityY),
    age: 0,
    life,
    size,
    spin: seededNoise(seed, 4),
    seed,
  };
}

