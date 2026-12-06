import type { AssetManifest, ModelManifestEntry } from '../types';

export const MANIFEST_URL = './models/manifest.json';

export function validateManifest(raw: unknown): AssetManifest {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Asset manifest must be a JSON object.');
  }
  const candidate = raw as Partial<AssetManifest>;
  if (!Array.isArray(candidate.models)) {
    throw new Error('Asset manifest must define a models array.');
  }

  const seenIds = new Set<string>();
  const models: ModelManifestEntry[] = candidate.models.map((entry, idx) => {
    if (!entry || typeof entry !== 'object') {
      throw new Error(`Invalid manifest model entry at index ${idx}.`);
    }
    if (typeof entry.id !== 'string' || entry.id.trim().length === 0) {
      throw new Error(`Manifest entry at index ${idx} is missing a valid id.`);
    }
    if (seenIds.has(entry.id)) {
      throw new Error(`Duplicate manifest model id: ${entry.id}`);
    }
    seenIds.add(entry.id);

    if (entry.type !== 'glb' && entry.type !== 'placeholder_primitive') {
      throw new Error(`Manifest entry ${entry.id} has invalid type.`);
    }
    if (entry.type === 'glb' && (!entry.path || !entry.path.startsWith('./models/'))) {
      throw new Error(`Manifest glb entry ${entry.id} must reference a local ./models/ path.`);
    }
    if (typeof entry.targetHeight !== 'number' || entry.targetHeight <= 0) {
      throw new Error(`Manifest entry ${entry.id} must have a positive targetHeight.`);
    }
    return entry as ModelManifestEntry;
  });

  return {
    version: typeof candidate.version === 'number' ? candidate.version : 1,
    project: typeof candidate.project === 'string' ? candidate.project : 'whispering-woods',
    models,
  };
}

export async function loadAssetManifest(url: string = MANIFEST_URL): Promise<AssetManifest> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch asset manifest (${response.status}): ${url}`);
  }
  const data: unknown = await response.json();
  return validateManifest(data);
}
