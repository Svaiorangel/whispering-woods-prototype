import type * as THREE from 'three';

/**
 * Framerate-independent exponential decay (Freya Holmer formula).
 * Converges identically across 30, 60, 120+ FPS for any positive lambda.
 */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  if (dt <= 0) return current;
  const alpha = 1 - Math.exp(-lambda * dt);
  return current + (target - current) * alpha;
}

/**
 * Wraps an angle in radians to the [-PI, PI] interval.
 */
export function wrapAngle(angle: number): number {
  let a = (angle + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

/**
 * Shortest-arc framerate-independent angular damping.
 */
export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  if (dt <= 0) return current;
  const delta = wrapAngle(target - current);
  const alpha = 1 - Math.exp(-lambda * dt);
  return wrapAngle(current + delta * alpha);
}

/**
 * In-place framerate-independent Vector3 damping (zero heap allocation).
 */
export function dampVec3(
  current: THREE.Vector3,
  target: THREE.Vector3,
  lambda: number,
  dt: number,
): THREE.Vector3 {
  if (dt <= 0) return current;
  const alpha = 1 - Math.exp(-lambda * dt);
  current.x += (target.x - current.x) * alpha;
  current.y += (target.y - current.y) * alpha;
  current.z += (target.z - current.z) * alpha;
  return current;
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
