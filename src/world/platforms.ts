import * as THREE from 'three';
import type { BoxPlatform } from '../types';
import { getTerrainHeight } from './terrain';

export interface PlatformSystem {
  group: THREE.Group;
  platforms: BoxPlatform[];
}

interface PlatformBlueprint {
  id: string;
  label: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  heightAboveGround: number;
  style: 'stone' | 'log';
}

const BLUEPRINTS: PlatformBlueprint[] = [
  // Quick hop test platform right off the south-west clearing
  {
    id: 'platform_west_stone',
    label: 'Yosunlu Kil Kaya',
    x: -4.2,
    z: 4.5,
    width: 2.3,
    depth: 2.1,
    heightAboveGround: 0.62,
    style: 'stone',
  },
  // Tiered stepping stones leading up to Lantern 2 (East Ridge)
  {
    id: 'platform_east_step_1',
    label: 'Basamak Kaya 1',
    x: 8.1,
    z: -2.0,
    width: 2.2,
    depth: 2.1,
    heightAboveGround: 0.56,
    style: 'stone',
  },
  {
    id: 'platform_east_step_2',
    label: 'Basamak Kaya 2',
    x: 9.4,
    z: -3.7,
    width: 2.2,
    depth: 2.1,
    heightAboveGround: 1.05,
    style: 'stone',
  },
  {
    id: 'platform_east_lantern_ledge',
    label: 'Kaya Ustu Fener Platformu',
    x: 10.6,
    z: -5.6,
    width: 3.4,
    depth: 3.4,
    heightAboveGround: 1.46,
    style: 'stone',
  },
  // Fallen hollow clay log along the northern roots path
  {
    id: 'platform_north_log',
    label: 'Devrilmis Kil Kutuk',
    x: -4.6,
    z: -7.2,
    width: 2.0,
    depth: 3.4,
    heightAboveGround: 0.68,
    style: 'log',
  },
];

export function createForestPlatforms(): PlatformSystem {
  const group = new THREE.Group();
  group.name = 'forest_platforms';

  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#4e5652',
    roughness: 0.92,
    metalness: 0.04,
  });
  const mossCapMat = new THREE.MeshStandardMaterial({
    color: '#34523b',
    roughness: 0.94,
    metalness: 0.02,
  });
  const logMat = new THREE.MeshStandardMaterial({
    color: '#5c4132',
    roughness: 0.93,
    metalness: 0.02,
  });

  const platforms: BoxPlatform[] = [];

  for (const bp of BLUEPRINTS) {
    const groundY = getTerrainHeight(bp.x, bp.z);
    const baseY = groundY - 0.55;
    const topY = groundY + bp.heightAboveGround;
    const totalH = topY - baseY;

    const meshGroup = new THREE.Group();
    meshGroup.name = bp.id;
    meshGroup.position.set(bp.x, baseY, bp.z);

    if (bp.style === 'stone') {
      // Sculpted octagonal clay rock slab + thick rounded moss cushion top
      const radiusTop = Math.min(bp.width, bp.depth) * 0.54;
      const radiusBot = radiusTop * 1.12;
      const bodyGeo = new THREE.CylinderGeometry(radiusTop, radiusBot, totalH - 0.1, 8);
      bodyGeo.scale(bp.width / Math.min(bp.width, bp.depth), 1, bp.depth / Math.min(bp.width, bp.depth));
      const body = new THREE.Mesh(bodyGeo, stoneMat);
      body.position.y = (totalH - 0.1) * 0.5;
      body.rotation.y = Math.PI / 8;
      body.castShadow = true;
      body.receiveShadow = true;
      meshGroup.add(body);

      const capGeo = new THREE.CylinderGeometry(radiusTop * 0.92, radiusTop * 1.0, 0.14, 8);
      capGeo.scale(bp.width / Math.min(bp.width, bp.depth), 1, bp.depth / Math.min(bp.width, bp.depth));
      const cap = new THREE.Mesh(capGeo, mossCapMat);
      cap.position.y = totalH - 0.07;
      cap.rotation.y = Math.PI / 8;
      cap.castShadow = true;
      cap.receiveShadow = true;
      meshGroup.add(cap);
    } else {
      // Sculpted clay fallen log bridge with organic moss rings (zero overlapping geometry)
      const logRadius = bp.width * 0.44;
      const logGeo = new THREE.CylinderGeometry(logRadius * 0.94, logRadius * 1.04, bp.depth, 10);
      logGeo.rotateX(Math.PI / 2);
      const log = new THREE.Mesh(logGeo, logMat);
      log.scale.set(1.08, 0.72, 1);
      log.position.y = totalH - logRadius * 0.72;
      log.castShadow = true;
      log.receiveShadow = true;
      meshGroup.add(log);

      const mossBandGeo = new THREE.CylinderGeometry(logRadius * 1.02, logRadius * 1.02, 0.48, 10);
      mossBandGeo.rotateX(Math.PI / 2);
      const mossBand = new THREE.Mesh(mossBandGeo, mossCapMat);
      mossBand.scale.set(1.08, 0.74, 1);
      mossBand.position.set(0, totalH - logRadius * 0.72, 0.4);
      mossBand.receiveShadow = true;
      meshGroup.add(mossBand);
    }

    group.add(meshGroup);
    platforms.push({
      id: bp.id,
      label: bp.label,
      minX: bp.x - bp.width * 0.5,
      maxX: bp.x + bp.width * 0.5,
      minZ: bp.z - bp.depth * 0.5,
      maxZ: bp.z + bp.depth * 0.5,
      topY,
      baseY,
    });
  }

  return { group, platforms };
}

/**
 * Samples the highest walkable surface (terrain or reachable platform top) at (x, z).
 * Pure function with zero allocations, easily unit-tested.
 */
export function sampleSupportHeight(
  x: number,
  z: number,
  currentFootY: number,
  playerRadius: number,
  stepHeight: number,
  platforms: readonly BoxPlatform[],
): number {
  let highest = getTerrainHeight(x, z);
  const footMargin = playerRadius * 0.65;

  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    if (
      x + footMargin >= p.minX &&
      x - footMargin <= p.maxX &&
      z + footMargin >= p.minZ &&
      z - footMargin <= p.maxZ
    ) {
      if (currentFootY + stepHeight >= p.topY && p.topY > highest) {
        highest = p.topY;
      }
    }
  }
  return highest;
}
