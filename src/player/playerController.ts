import * as THREE from 'three';
import type { LoadedAsset } from '../assets/modelLoader';
import { damp } from '../math/damping';
import {
  PLAYER_CONFIG,
  type BoxPlatform,
  type CylinderCollider,
  type MotionState,
} from '../types';
import { getTerrainHeight } from '../world/terrain';
import {
  createInitialBodyState,
  stepPlayerPhysics,
  type PhysicsStepInput,
  type PlayerBodyState,
} from './physics';

const SPAWN_X = 0;
const SPAWN_Z = 9.2;

export class PlayerController {
  public readonly root = new THREE.Group();
  public readonly body: PlayerBodyState;

  private readonly visualRig = new THREE.Group();
  private readonly shadowDisc: THREE.Mesh;
  private readonly personalGlow: THREE.PointLight;
  private readonly mixer: THREE.AnimationMixer | null = null;
  private readonly actions = new Map<string, THREE.AnimationAction>();

  private activeActionKey = 'idle';
  private stopMotion12Fps = true;
  private stopMotionAccum = 0;
  private visualElapsed = 0;
  private squashY = 1.0;

  // Reusable scratch objects (zero per-frame allocations)
  private readonly stepInput: PhysicsStepInput = {
    wishDirX: 0,
    wishDirZ: 0,
    sprint: false,
    jumpPressed: false,
  };

  constructor(playerAsset: LoadedAsset | undefined) {
    this.root.name = 'player_root';
    this.visualRig.name = 'player_visual_rig';
    this.root.add(this.visualRig);

    const spawnY = getTerrainHeight(SPAWN_X, SPAWN_Z);
    this.body = createInitialBodyState(SPAWN_X, SPAWN_Z, spawnY);

    // Attach the loaded clay_boy.glb directly (preserves SkinnedMesh skeleton binding!)
    if (playerAsset) {
      this.visualRig.add(playerAsset.template);
      if (playerAsset.animations.length > 0) {
        this.mixer = new THREE.AnimationMixer(playerAsset.template);
        this.setupAnimationClips(playerAsset.animations);
      }
    }

    // Soft contact shadow disc directly under feet (crucial for jump depth reading)
    const shadowGeo = new THREE.CircleGeometry(0.46, 18);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#05080f',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowDisc.position.y = 0.03;
    this.root.add(this.shadowDisc);

    // Warm subtle pocket glow so Button-Eyed Clay Boy's face stays charmingly visible in dark woods
    this.personalGlow = new THREE.PointLight('#ffcf96', 1.35, 6.0, 1.8);
    this.personalGlow.position.set(0, 1.35, 0.55);
    this.visualRig.add(this.personalGlow);

    this.syncTransform(0);
  }

  public setStopMotion12Fps(enabled: boolean): void {
    this.stopMotion12Fps = enabled;
    this.stopMotionAccum = 0;
  }

  public isStopMotion12Fps(): boolean {
    return this.stopMotion12Fps;
  }

  public reset(): void {
    const spawnY = getTerrainHeight(SPAWN_X, SPAWN_Z);
    this.body.x = SPAWN_X;
    this.body.y = spawnY;
    this.body.z = SPAWN_Z;
    this.body.vx = 0;
    this.body.vy = 0;
    this.body.vz = 0;
    this.body.facingYaw = Math.PI;
    this.body.grounded = true;
    this.body.timeSinceGrounded = 0;
    this.body.timeSinceJumpPressed = 999;
    this.body.motionState = 'idle';
    this.squashY = 1.0;
    this.switchAction('idle');
    this.syncTransform(0);
  }

  public update(
    dt: number,
    moveForward: number,
    moveRight: number,
    sprint: boolean,
    jumpPressed: boolean,
    camForwardX: number,
    camForwardZ: number,
    camRightX: number,
    camRightZ: number,
    colliders: readonly CylinderCollider[],
    platforms: readonly BoxPlatform[],
  ): void {
    this.stepInput.wishDirX = camForwardX * moveForward + camRightX * moveRight;
    this.stepInput.wishDirZ = camForwardZ * moveForward + camRightZ * moveRight;
    this.stepInput.sprint = sprint;
    this.stepInput.jumpPressed = jumpPressed;

    stepPlayerPhysics(this.body, this.stepInput, dt, colliders, platforms);

    if (this.body.justJumped) {
      this.squashY = 1.16;
    } else if (this.body.justLanded) {
      this.squashY = 0.84;
    }
    this.squashY = damp(this.squashY, 1.0, 14.0, dt);

    this.updateAnimation(dt, this.body.motionState);
    this.syncTransform(dt);
  }

  private setupAnimationClips(clips: THREE.AnimationClip[]): void {
    if (!this.mixer) return;

    const walkClip = clips.find((c) => c.name.toLowerCase().includes('walk')) ?? clips[0];
    const runClip = clips.find((c) => c.name.toLowerCase().includes('run')) ?? walkClip;

    const walkAction = this.mixer.clipAction(walkClip);
    walkAction.setEffectiveTimeScale(1.15);
    this.actions.set('walk', walkAction);

    const runAction = this.mixer.clipAction(runClip);
    runAction.setEffectiveTimeScale(1.08);
    this.actions.set('run', runAction);

    // Synthesize natural standing Idle clip from Walking passing-pose tracks so arms rest at sides (zero T-pose!)
    const idleClip = synthesizePoseClip('SynthesizedIdle', walkClip, (trackName) => {
      if (trackName.includes('LeftUpLeg') || trackName.includes('LeftLeg') || trackName.includes('LeftFoot')) {
        return 0.667;
      }
      if (trackName.includes('RightUpLeg') || trackName.includes('RightLeg') || trackName.includes('RightFoot')) {
        return 0.4;
      }
      return 0.533;
    });
    const idleAction = this.mixer.clipAction(idleClip);
    this.actions.set('idle', idleAction);

    // Synthesize expressive mid-air Jump pose from Running stride apex
    const jumpClip = synthesizePoseClip('SynthesizedJump', runClip, () => 0.14);
    const jumpAction = this.mixer.clipAction(jumpClip);
    this.actions.set('jump', jumpAction);

    idleAction.reset().play();
    this.activeActionKey = 'idle';
    this.mixer.update(0.016);
  }

  private switchAction(nextKey: string): void {
    if (!this.mixer || nextKey === this.activeActionKey) return;
    const prev = this.actions.get(this.activeActionKey);
    const next = this.actions.get(nextKey);
    if (!next) return;

    next.reset().setEffectiveWeight(1).play();
    if (prev) {
      prev.crossFadeTo(next, 0.16, false);
    }
    this.activeActionKey = nextKey;
  }

  private updateAnimation(dt: number, state: MotionState): void {
    this.visualElapsed += dt;

    const desiredKey = state === 'jump' || state === 'fall' ? 'jump' : state;
    this.switchAction(desiredKey);

    if (!this.mixer) return;

    if (this.stopMotion12Fps) {
      const step = 1 / PLAYER_CONFIG.stopMotionStepFps;
      this.stopMotionAccum += dt;
      if (this.stopMotionAccum >= step) {
        const steps = Math.floor(this.stopMotionAccum / step);
        this.mixer.update(steps * step);
        this.stopMotionAccum -= steps * step;
      }
    } else {
      this.mixer.update(dt);
    }
  }

  private syncTransform(_dt: number): void {
    this.root.position.set(this.body.x, this.body.y, this.body.z);
    this.visualRig.rotation.y = this.body.facingYaw;

    // Tactile stop-motion clay breathing & jump squash-stretch (stepped at 12 FPS when enabled)
    const sampleTime = this.stopMotion12Fps
      ? Math.floor(this.visualElapsed * PLAYER_CONFIG.stopMotionStepFps) / PLAYER_CONFIG.stopMotionStepFps
      : this.visualElapsed;

    const idleBreath = this.body.motionState === 'idle' ? Math.sin(sampleTime * 2.4) * 0.018 : 0;
    const sy = this.squashY + idleBreath;
    const sXZ = 1 / Math.sqrt(Math.max(0.65, sy));
    this.visualRig.scale.set(sXZ, sy, sXZ);

    // Subtle pitch tilt when leaping or falling
    const airTilt = !this.body.grounded ? Math.max(-0.18, Math.min(0.18, -this.body.vy * 0.018)) : 0;
    this.visualRig.rotation.x = airTilt;

    // Ground contact shadow stays anchored near the surface underneath feet
    const groundUnder = getTerrainHeight(this.body.x, this.body.z);
    const airGap = Math.max(0, this.body.y - groundUnder);
    this.shadowDisc.position.y = Math.max(-airGap + 0.03, -2.5);
    const shadowScale = Math.max(0.45, 1 - airGap * 0.18);
    this.shadowDisc.scale.setScalar(shadowScale);
    (this.shadowDisc.material as THREE.MeshBasicMaterial).opacity = Math.max(0.12, 0.48 - airGap * 0.12);
  }
}

/**
 * Samples a single static-pose AnimationClip from an existing Mixamo clip by reading
 * each KeyframeTrack at a chosen timestamp so idle/jump poses inherit real Mixamo bone axes.
 */
function synthesizePoseClip(
  name: string,
  sourceClip: THREE.AnimationClip,
  timeForTrack: (trackName: string) => number,
): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = [];

  for (let i = 0; i < sourceClip.tracks.length; i++) {
    const src = sourceClip.tracks[i];
    const times = src.times;
    const values = src.values;
    const stride = src.getValueSize();
    if (times.length === 0 || stride <= 0) continue;

    const targetT = timeForTrack(src.name);
    let bestIdx = 0;
    let bestDiff = Math.abs(times[0] - targetT);
    for (let j = 1; j < times.length; j++) {
      const diff = Math.abs(times[j] - targetT);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = j;
      }
    }

    const sampled = new Float32Array(stride * 2);
    for (let k = 0; k < stride; k++) {
      const v = values[bestIdx * stride + k];
      sampled[k] = v;
      sampled[stride + k] = v;
    }

    const outTimes = new Float32Array([0, 1]);
    if (src instanceof THREE.QuaternionKeyframeTrack) {
      tracks.push(new THREE.QuaternionKeyframeTrack(src.name, outTimes, sampled));
    } else if (src instanceof THREE.VectorKeyframeTrack) {
      tracks.push(new THREE.VectorKeyframeTrack(src.name, outTimes, sampled));
    } else {
      tracks.push(new THREE.NumberKeyframeTrack(src.name, outTimes, sampled));
    }
  }

  return new THREE.AnimationClip(name, 1.0, tracks);
}
