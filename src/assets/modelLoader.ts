import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AssetManifest, ModelManifestEntry } from '../types';

export interface LoadedAsset {
  entry: ModelManifestEntry;
  template: THREE.Group;
  animations: THREE.AnimationClip[];
  usedFallback: boolean;
}

export class ModelLibrary {
  private readonly loader = new GLTFLoader();
  private readonly assets = new Map<string, LoadedAsset>();

  public async loadAll(
    manifest: AssetManifest,
    onProgress?: (loaded: number, total: number, label: string) => void,
  ): Promise<void> {
    const glbEntries = manifest.models.filter((m) => m.type === 'glb');
    const total = Math.max(1, glbEntries.length);
    let completed = 0;

    for (const entry of manifest.models) {
      if (entry.type === 'placeholder_primitive') {
        this.assets.set(entry.id, {
          entry,
          template: createFallbackPrimitive(entry),
          animations: [],
          usedFallback: true,
        });
        continue;
      }

      try {
        const loaded = await this.loadGlbEntry(entry);
        this.assets.set(entry.id, loaded);
      } catch (err) {
        console.warn(`[ModelLibrary] Falling back to primitive for "${entry.id}":`, err);
        this.assets.set(entry.id, {
          entry,
          template: createFallbackPrimitive(entry),
          animations: [],
          usedFallback: true,
        });
      }

      completed += 1;
      onProgress?.(completed, total, entry.label);
    }
  }

  public get(id: string): LoadedAsset | undefined {
    return this.assets.get(id);
  }

  /**
   * Instantiates a static model reusing GPU geometries and materials from the template.
   */
  public instantiateStatic(id: string): THREE.Group {
    const asset = this.assets.get(id);
    if (!asset) {
      return createFallbackPrimitive({
        id,
        label: id,
        type: 'placeholder_primitive',
        targetHeight: 1.5,
        pivot: 'bottom_center',
        fallbackShape: 'box',
        fallbackColor: '#7a6f66',
      });
    }
    return asset.template.clone(true);
  }

  private async loadGlbEntry(entry: ModelManifestEntry): Promise<LoadedAsset> {
    if (!entry.path) {
      throw new Error(`Missing path for GLB entry ${entry.id}`);
    }
    const gltf = await this.loader.loadAsync(entry.path);
    const rawRoot = gltf.scene;

    rawRoot.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = !entry.animated;
        tuneClayMaterial(obj.material);
      }
    });

    rawRoot.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(rawRoot);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    bounds.getSize(size);
    bounds.getCenter(center);

    const safeHeight = size.y > 0.001 ? size.y : 1;
    const scale = entry.targetHeight / safeHeight;

    const wrapper = new THREE.Group();
    wrapper.name = `asset_${entry.id}`;
    rawRoot.scale.setScalar(scale);
    rawRoot.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    wrapper.add(rawRoot);
    wrapper.updateMatrixWorld(true);

    return {
      entry,
      template: wrapper,
      animations: gltf.animations ?? [],
      usedFallback: false,
    };
  }
}

function tuneClayMaterial(material: THREE.Material | THREE.Material[]): void {
  const list = Array.isArray(material) ? material : [material];
  for (const mat of list) {
    if (mat instanceof THREE.MeshStandardMaterial) {
      // Preserve clay's handcrafted matte finish instead of glossy plastic speculars.
      mat.roughness = Math.max(mat.roughness, 0.72);
      mat.metalness = Math.min(mat.metalness, 0.14);
      mat.needsUpdate = true;
    }
  }
}

export function createFallbackPrimitive(entry: ModelManifestEntry): THREE.Group {
  const group = new THREE.Group();
  group.name = `fallback_${entry.id}`;
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(entry.fallbackColor),
    roughness: 0.88,
    metalness: 0.04,
  });

  const h = entry.targetHeight;
  let mesh: THREE.Mesh;
  if (entry.fallbackShape === 'capsule') {
    const radius = Math.max(0.18, h * 0.22);
    const cylLen = Math.max(0.2, h - radius * 2);
    mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, cylLen, 6, 12), mat);
    mesh.position.y = h * 0.5;
  } else if (entry.fallbackShape === 'cylinder') {
    const radius = Math.max(0.18, h * 0.18);
    mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.7, radius, h, 10), mat);
    mesh.position.y = h * 0.5;
  } else {
    mesh = new THREE.Mesh(new THREE.BoxGeometry(h * 0.75, h, h * 0.75), mat);
    mesh.position.y = h * 0.5;
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}
