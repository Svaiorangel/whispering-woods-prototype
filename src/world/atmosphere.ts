import * as THREE from 'three';
import { getTerrainHeight } from './terrain';

export interface AtmosphereSystem {
  update: (elapsed: number, litFraction: number) => void;
  dispose: () => void;
}

function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 245, 200, 1)');
    grad.addColorStop(0.35, 'rgba(255, 198, 102, 0.75)');
    grad.addColorStop(1, 'rgba(255, 170, 60, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(canvas);
}

/**
 * Drifting forest fireflies & spores updated in-place with zero per-frame allocations.
 */
export function createForestAtmosphere(scene: THREE.Scene, count = 110): AtmosphereSystem {
  const baseX = new Float32Array(count);
  const baseY = new Float32Array(count);
  const baseZ = new Float32Array(count);
  const phases = new Float32Array(count);
  const radii = new Float32Array(count);
  const positions = new Float32Array(count * 3);

  let seed = 7711;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < count; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 1.5 + Math.sqrt(rand()) * 21.5;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const y = getTerrainHeight(x, z) + 0.65 + rand() * 3.4;

    baseX[i] = x;
    baseY[i] = y;
    baseZ[i] = z;
    phases[i] = rand() * Math.PI * 2;
    radii[i] = 0.35 + rand() * 0.9;

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);

  const spriteTex = createGlowSpriteTexture();
  const material = new THREE.PointsMaterial({
    map: spriteTex,
    color: '#ffd27a',
    size: 0.42,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'forest_fireflies';
  scene.add(points);

  const update = (elapsed: number, litFraction: number): void => {
    const lift = litFraction * 0.45;
    const speed = 0.75 + litFraction * 0.35;
    for (let i = 0; i < count; i++) {
      const p = phases[i];
      const r = radii[i];
      positions[i * 3] = baseX[i] + Math.cos(elapsed * speed + p) * r;
      positions[i * 3 + 1] = baseY[i] + lift + Math.sin(elapsed * (speed * 1.4) + p * 1.7) * 0.42;
      positions[i * 3 + 2] = baseZ[i] + Math.sin(elapsed * (speed * 0.85) + p) * r;
    }
    posAttr.needsUpdate = true;
    material.opacity = 0.62 + litFraction * 0.28 + Math.sin(elapsed * 2.2) * 0.06;
    material.size = 0.38 + litFraction * 0.14;
  };

  const dispose = (): void => {
    geometry.dispose();
    material.dispose();
    spriteTex.dispose();
  };

  return { update, dispose };
}
