import * as THREE from 'three';
import { WORLD_CONFIG } from '../types';

/**
 * Deterministic analytical heightfield for the Whispering Woods clearing.
 * O(1) lookup with zero allocations — keeps the central clearing gentle while
 * raising organic stop-motion diorama banks around the forest rim.
 */
export function getTerrainHeight(x: number, z: number): number {
  const distSq = x * x + z * z;
  const dist = Math.sqrt(distSq);

  // Subtle hand-sculpted clay ripples across the forest floor
  const undulation =
    Math.sin(x * 0.18) * Math.cos(z * 0.16) * 0.28 +
    Math.sin(x * 0.42 + z * 0.31) * 0.09 +
    Math.cos(x * 0.09 - z * 0.12) * 0.18;

  // Flatten slightly along the central clearing trail for comfortable footing
  const clearingBlend = Math.min(1, Math.max(0, (dist - 4.0) / 14.0));
  const floorHeight = undulation * (0.35 + 0.65 * clearingBlend);

  // Outer diorama embankment rim beyond playable radius
  let rimHeight = 0;
  if (dist > 22.0) {
    const t = Math.min(1, (dist - 22.0) / 14.0);
    rimHeight = t * t * 3.8;
  }

  return floorHeight + rimHeight;
}

/**
 * Computes approximate terrain normal into an existing Vector3 (zero allocation).
 */
export function getTerrainNormal(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  const eps = 0.25;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  return out.set(hL - hR, 2 * eps, hD - hU).normalize();
}

/**
 * Distance to the winding hand-pressed clay dirt trail connecting spawn,
 * Lantern Keeper, three Whispering Lanterns, Fox, and Scarf Monster.
 */
export function getTrailDistance(x: number, z: number): number {
  const segments: Array<[number, number, number, number]> = [
    [0, 10, 1.5, 4.5],
    [1.5, 4.5, -1.0, 0.0],
    [-1.0, 0.0, -7.5, 1.5], // West lantern branch
    [-1.0, 0.0, 7.5, -1.5], // East fox & stepping stones branch
    [-1.0, 0.0, -4.5, -7.5], // North-west log branch
    [-4.5, -7.5, -5.5, -11.5], // North lantern branch
    [-1.0, 0.0, 0.5, -14.5], // Northern hollow to Scarf Monster
  ];

  let minD = Number.POSITIVE_INFINITY;
  for (let i = 0; i < segments.length; i++) {
    const [ax, az, bx, bz] = segments[i];
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / lenSq)) : 0;
    const px = ax + abx * t;
    const pz = az + abz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < minD) minD = d;
  }
  return minD;
}

function createClayGrainTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    // Deterministic pseudo-random tactile thumbprint / clay grain speckles
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 1600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 2 + rand() * 8;
      const shade = Math.floor(96 + rand() * 68);
      ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.18)`;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.55 + rand() * 0.45), rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  return tex;
}

export function createForestTerrain(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'forest_terrain';

  const geo = new THREE.PlaneGeometry(
    WORLD_CONFIG.terrainSize,
    WORLD_CONFIG.terrainSize,
    WORLD_CONFIG.terrainSegments,
    WORLD_CONFIG.terrainSegments,
  );
  geo.rotateX(-Math.PI / 2);

  const posAttr = geo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const mossColor = new THREE.Color('#23372a');
  const deepMossColor = new THREE.Color('#17231e');
  const trailColor = new THREE.Color('#5a4332');
  const clearingMossColor = new THREE.Color('#2d4533');
  const workColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getTerrainHeight(x, z);
    posAttr.setY(i, y);

    const trailDist = getTrailDistance(x, z);
    const radial = Math.hypot(x, z);
    const trailFactor = Math.max(0, 1 - trailDist / 2.25);
    const rimFactor = Math.max(0, Math.min(1, (radial - 18) / 14));
    const noiseTint = 0.5 + 0.5 * Math.sin(x * 0.7 + z * 0.5);

    workColor.copy(mossColor).lerp(clearingMossColor, noiseTint * 0.45);
    workColor.lerp(deepMossColor, rimFactor * 0.8);
    workColor.lerp(trailColor, trailFactor * trailFactor * 0.92);

    colors[i * 3] = workColor.r;
    colors[i * 3 + 1] = workColor.g;
    colors[i * 3 + 2] = workColor.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const bumpMap = createClayGrainTexture();
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
    bumpMap,
    bumpScale: 0.08,
  });

  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // Instanced stop-motion clay grass tufts & woodland mushrooms (only 3 draw calls!)
  addInstancedFoliageDetails(group);

  return group;
}

function addInstancedFoliageDetails(parent: THREE.Group): void {
  let seed = 9187;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 1. Hand-sculpted rounded clay moss mounds & pebbles (blends seamlessly with clay trees)
  const tuftCount = 130;
  const tuftGeo = new THREE.DodecahedronGeometry(0.24, 0);
  tuftGeo.scale(1.15, 0.55, 1.0);
  tuftGeo.translate(0, 0.08, 0);
  const tuftMat = new THREE.MeshStandardMaterial({
    color: '#2e4e38',
    roughness: 0.94,
    metalness: 0.02,
  });
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
  tufts.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  let placed = 0;
  let attempts = 0;
  while (placed < tuftCount && attempts < 1000) {
    attempts += 1;
    const angle = rand() * Math.PI * 2;
    const radius = 2.8 + rand() * 23.0;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (getTrailDistance(x, z) < 1.7) continue;

    const y = getTerrainHeight(x, z);
    dummy.position.set(x, y - 0.03, z);
    dummy.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25);
    const sx = 0.75 + rand() * 0.85;
    const sy = 0.65 + rand() * 0.9;
    dummy.scale.set(sx, sy, sx);
    dummy.updateMatrix();
    tufts.setMatrixAt(placed, dummy.matrix);

    tint.setHSL(0.36 + (rand() - 0.5) * 0.05, 0.28, 0.2 + rand() * 0.08);
    tufts.setColorAt(placed, tint);
    placed += 1;
  }
  tufts.count = placed;
  tufts.instanceMatrix.needsUpdate = true;
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
  parent.add(tufts);

  // 2. Hand-sculpted clay woodland mushrooms (stems + caps)
  const mushCount = 34;
  const stemGeo = new THREE.CylinderGeometry(0.045, 0.065, 0.22, 6);
  stemGeo.translate(0, 0.11, 0);
  const capGeo = new THREE.SphereGeometry(0.14, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.58);
  capGeo.translate(0, 0.2, 0);

  const stemMat = new THREE.MeshStandardMaterial({ color: '#c8bca6', roughness: 0.9 });
  const capMat = new THREE.MeshStandardMaterial({
    color: '#c25236',
    emissive: '#3a1409',
    emissiveIntensity: 0.35,
    roughness: 0.82,
  });

  const stems = new THREE.InstancedMesh(stemGeo, stemMat, mushCount);
  const caps = new THREE.InstancedMesh(capGeo, capMat, mushCount);
  stems.castShadow = true;
  caps.castShadow = true;

  let mPlaced = 0;
  attempts = 0;
  while (mPlaced < mushCount && attempts < 600) {
    attempts += 1;
    const angle = rand() * Math.PI * 2;
    const radius = 3.5 + rand() * 19.5;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (getTrailDistance(x, z) < 1.85) continue;

    const y = getTerrainHeight(x, z);
    const scale = 0.75 + rand() * 0.85;
    dummy.position.set(x, y - 0.02, z);
    dummy.rotation.set((rand() - 0.5) * 0.2, rand() * Math.PI * 2, (rand() - 0.5) * 0.2);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    stems.setMatrixAt(mPlaced, dummy.matrix);
    caps.setMatrixAt(mPlaced, dummy.matrix);

    const warmCap = rand() > 0.35 ? '#c45435' : '#cfa04c';
    tint.set(warmCap);
    caps.setColorAt(mPlaced, tint);
    mPlaced += 1;
  }
  stems.count = mPlaced;
  caps.count = mPlaced;
  stems.instanceMatrix.needsUpdate = true;
  caps.instanceMatrix.needsUpdate = true;
  if (caps.instanceColor) caps.instanceColor.needsUpdate = true;
  parent.add(stems, caps);
}
