import * as THREE from 'three';
import type { ModelLibrary } from '../assets/modelLoader';
import type { BoxPlatform, CylinderCollider } from '../types';
import { createForestPlatforms } from './platforms';
import { createForestTerrain, getTerrainHeight } from './terrain';

interface TreePlacement {
  modelId: 'clay_tree_a' | 'clay_tree_b' | 'clay_tree_c';
  x: number;
  z: number;
  scale: number;
  rotY: number;
  trunkRadius: number;
}

const TREE_PLACEMENTS: TreePlacement[] = [
  // Inner landmark clay trees framing the clearing without obstructing trails
  { modelId: 'clay_tree_a', x: -10.8, z: 6.2, scale: 1.05, rotY: 0.4, trunkRadius: 0.85 },
  { modelId: 'clay_tree_b', x: -12.4, z: -2.6, scale: 1.12, rotY: 1.9, trunkRadius: 0.9 },
  { modelId: 'clay_tree_c', x: -10.5, z: -11.4, scale: 1.15, rotY: 3.1, trunkRadius: 0.88 },
  { modelId: 'clay_tree_a', x: -4.2, z: -16.8, scale: 1.08, rotY: 4.5, trunkRadius: 0.85 },
  { modelId: 'clay_tree_b', x: 5.8, z: -16.2, scale: 1.15, rotY: 2.3, trunkRadius: 0.9 },
  { modelId: 'clay_tree_c', x: 13.8, z: -10.5, scale: 1.1, rotY: 0.9, trunkRadius: 0.85 },
  { modelId: 'clay_tree_a', x: 15.2, z: -1.8, scale: 1.05, rotY: 5.2, trunkRadius: 0.85 },
  { modelId: 'clay_tree_b', x: 11.4, z: 7.4, scale: 1.12, rotY: 1.2, trunkRadius: 0.9 },
  { modelId: 'clay_tree_c', x: 6.6, z: 12.8, scale: 1.0, rotY: 3.7, trunkRadius: 0.82 },
  { modelId: 'clay_tree_a', x: -6.8, z: 13.0, scale: 1.05, rotY: 2.8, trunkRadius: 0.85 },
  { modelId: 'clay_tree_b', x: -3.2, z: -2.4, scale: 0.92, rotY: 0.7, trunkRadius: 0.75 },
  { modelId: 'clay_tree_c', x: 4.5, z: -7.5, scale: 0.96, rotY: 4.1, trunkRadius: 0.78 },

  // Outer dense dark-forest silhouette ring
  { modelId: 'clay_tree_b', x: -20.5, z: 12.0, scale: 1.32, rotY: 0.2, trunkRadius: 1.1 },
  { modelId: 'clay_tree_c', x: -22.8, z: 2.5, scale: 1.38, rotY: 2.1, trunkRadius: 1.1 },
  { modelId: 'clay_tree_a', x: -21.0, z: -8.5, scale: 1.35, rotY: 4.0, trunkRadius: 1.1 },
  { modelId: 'clay_tree_b', x: -16.5, z: -19.2, scale: 1.4, rotY: 5.5, trunkRadius: 1.15 },
  { modelId: 'clay_tree_c', x: -7.5, z: -23.5, scale: 1.36, rotY: 1.6, trunkRadius: 1.1 },
  { modelId: 'clay_tree_a', x: 3.2, z: -24.0, scale: 1.42, rotY: 3.3, trunkRadius: 1.15 },
  { modelId: 'clay_tree_b', x: 14.5, z: -21.2, scale: 1.35, rotY: 0.8, trunkRadius: 1.1 },
  { modelId: 'clay_tree_c', x: 22.0, z: -12.5, scale: 1.4, rotY: 2.7, trunkRadius: 1.15 },
  { modelId: 'clay_tree_a', x: 23.8, z: -2.0, scale: 1.34, rotY: 4.8, trunkRadius: 1.1 },
  { modelId: 'clay_tree_b', x: 21.2, z: 9.8, scale: 1.36, rotY: 1.1, trunkRadius: 1.1 },
  { modelId: 'clay_tree_c', x: 14.0, z: 19.5, scale: 1.32, rotY: 3.9, trunkRadius: 1.05 },
  { modelId: 'clay_tree_a', x: 2.0, z: 22.0, scale: 1.28, rotY: 5.7, trunkRadius: 1.05 },
  { modelId: 'clay_tree_b', x: -11.5, z: 20.4, scale: 1.35, rotY: 2.5, trunkRadius: 1.1 },
];

export interface ForestWorld {
  fog: THREE.FogExp2;
  moonLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  colliders: CylinderCollider[];
  platforms: BoxPlatform[];
  updateAtmosphere: (dt: number, elapsed: number, litFraction: number) => void;
}

export function buildForestWorld(scene: THREE.Scene, models: ModelLibrary): ForestWorld {
  const skyColor = new THREE.Color('#0c1526');
  scene.background = skyColor;

  const fog = new THREE.FogExp2('#0e1729', 0.032);
  scene.fog = fog;

  // 1. Lighting: Moonlit twilight + warm diorama bounce so clay details read crisply
  const hemiLight = new THREE.HemisphereLight('#5c82b8', '#222b20', 1.15);
  scene.add(hemiLight);

  const moonLight = new THREE.DirectionalLight('#9ec5ff', 1.65);
  moonLight.position.set(-16, 26, 14);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  moonLight.shadow.camera.near = 2;
  moonLight.shadow.camera.far = 65;
  const shadowHalf = 24;
  moonLight.shadow.camera.left = -shadowHalf;
  moonLight.shadow.camera.right = shadowHalf;
  moonLight.shadow.camera.top = shadowHalf;
  moonLight.shadow.camera.bottom = -shadowHalf;
  moonLight.shadow.bias = -0.0008;
  scene.add(moonLight);

  // Subtle amber rim light from the south clearing entrance so spawn feels inviting
  const spawnFill = new THREE.PointLight('#ffbd73', 4.5, 16, 1.8);
  spawnFill.position.set(1.5, getTerrainHeight(1.5, 8.5) + 3.0, 8.5);
  scene.add(spawnFill);

  // 2. Handmade clay moon & subtle star dome in the upper night sky
  addClayMoonAndStars(scene);

  // 3. Terrain + Jumpable Clay Platforms
  const terrain = createForestTerrain();
  scene.add(terrain);

  const platformSystem = createForestPlatforms();
  scene.add(platformSystem.group);

  // 4. Clay stop-motion trees + cylinder trunk colliders
  const colliders: CylinderCollider[] = [];
  const swayingTrees: Array<{ obj: THREE.Object3D; phase: number; baseRotZ: number }> = [];

  for (let i = 0; i < TREE_PLACEMENTS.length; i++) {
    const tp = TREE_PLACEMENTS[i];
    const tree = models.instantiateStatic(tp.modelId);
    const groundY = getTerrainHeight(tp.x, tp.z);
    tree.position.set(tp.x, groundY - 0.14, tp.z);
    tree.rotation.y = tp.rotY;
    tree.scale.setScalar(tp.scale);

    // Distant silhouette trees in outer fog don't need real-time directional shadow passes
    if (Math.hypot(tp.x, tp.z) > 18.5) {
      tree.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.castShadow = false;
        }
      });
    }

    scene.add(tree);

    swayingTrees.push({ obj: tree, phase: i * 1.17, baseRotZ: 0 });
    colliders.push({
      id: `tree_${i}`,
      x: tp.x,
      z: tp.z,
      radius: tp.trunkRadius * tp.scale,
      maxY: groundY + 4.5 * tp.scale,
    });
  }

  const baseFogColor = new THREE.Color('#0e1729');
  const warmFogColor = new THREE.Color('#192438');

  const updateAtmosphere = (dt: number, elapsed: number, litFraction: number): void => {
    const targetDensity = 0.032 - litFraction * 0.011;
    const alpha = 1 - Math.exp(-2.0 * dt);
    fog.density += (targetDensity - fog.density) * alpha;
    fog.color.copy(baseFogColor).lerp(warmFogColor, litFraction * 0.7);
    scene.background = fog.color;

    moonLight.intensity += (1.65 + litFraction * 0.45 - moonLight.intensity) * alpha;
    hemiLight.intensity += (1.15 + litFraction * 0.35 - hemiLight.intensity) * alpha;

    // Gentle wind rustle on clay trees (zero allocations)
    for (let i = 0; i < swayingTrees.length; i++) {
      const entry = swayingTrees[i];
      entry.obj.rotation.z = entry.baseRotZ + Math.sin(elapsed * 0.65 + entry.phase) * 0.012;
    }
  };

  return {
    fog,
    moonLight,
    hemiLight,
    colliders,
    platforms: platformSystem.platforms,
    updateAtmosphere,
  };
}

function addClayMoonAndStars(scene: THREE.Scene): void {
  const moonMat = new THREE.MeshBasicMaterial({ color: '#e6e0c8', fog: false });
  const moon = new THREE.Mesh(new THREE.SphereGeometry(2.8, 16, 14), moonMat);
  moon.position.set(-28, 34, -36);
  scene.add(moon);

  const haloMat = new THREE.MeshBasicMaterial({
    color: '#7da5e8',
    transparent: true,
    opacity: 0.14,
    fog: false,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(new THREE.SphereGeometry(5.2, 16, 12), haloMat);
  halo.position.copy(moon.position);
  scene.add(halo);

  const starCount = 140;
  const starPositions = new Float32Array(starCount * 3);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < starCount; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = 0.18 + rand() * 0.85;
    const r = 68;
    starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    starPositions[i * 3 + 1] = Math.cos(phi) * r + 6;
    starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({
    color: '#d8e5ff',
    size: 0.55,
    transparent: true,
    opacity: 0.72,
    fog: false,
  });
  scene.add(new THREE.Points(starGeo, starMat));
}
