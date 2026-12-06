export type GamePhase = 'loading' | 'title' | 'playing' | 'paused';

export type MotionState = 'idle' | 'walk' | 'run' | 'jump' | 'fall';

export type AssetSourceType = 'glb' | 'placeholder_primitive';

export interface ModelManifestEntry {
  id: string;
  label: string;
  type: AssetSourceType;
  path?: string;
  source?: string;
  meshyTaskId?: string;
  targetHeight: number;
  pivot: 'bottom_center';
  animated?: boolean;
  animations?: string[];
  fallbackShape: 'capsule' | 'box' | 'cylinder';
  fallbackColor: string;
  notes?: string;
}

export interface AssetManifest {
  version: number;
  project: string;
  models: ModelManifestEntry[];
}

export interface CylinderCollider {
  id: string;
  x: number;
  z: number;
  radius: number;
  maxY: number;
}

export interface BoxPlatform {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
  baseY: number;
}

export type InteractableKind = 'lantern' | 'npc';

export interface InteractableStatus {
  id: string;
  kind: InteractableKind;
  name: string;
  prompt: string;
  activated: boolean;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface DialogueMessage {
  speaker: string;
  text: string;
  durationS: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  motionState: MotionState;
  grounded: boolean;
  litLanterns: number;
  totalLanterns: number;
  objectiveText: string;
  activePrompt: string | null;
  stopMotion12Fps: boolean;
  sliceCompleted: boolean;
  completionDismissed: boolean;
}

export const WORLD_CONFIG = {
  radius: 34,
  playableRadius: 27.5,
  terrainSize: 80,
  terrainSegments: 96,
} as const;

export const PLAYER_CONFIG = {
  radius: 0.42,
  height: 1.55,
  walkSpeed: 4.4,
  runSpeed: 7.4,
  jumpSpeed: 8.4,
  gravity: 23.0,
  maxFallSpeed: 24.0,
  groundAccelLambda: 14.0,
  airAccelLambda: 5.5,
  turnLambda: 12.0,
  coyoteTimeS: 0.1,
  jumpBufferS: 0.12,
  stepHeight: 0.42,
  stopMotionStepFps: 12,
} as const;

export const CAMERA_CONFIG = {
  defaultYaw: 0.25,
  defaultPitch: 0.34,
  minPitch: 0.14,
  maxPitch: 1.02,
  defaultDistance: 7.2,
  minDistance: 4.5,
  maxDistance: 12.0,
  followLambda: 10.5,
  lookLambda: 14.0,
  targetHeightOffset: 1.18,
  keyOrbitSpeed: 1.9,
  mouseSensitivityBase: 0.0055,
} as const;
