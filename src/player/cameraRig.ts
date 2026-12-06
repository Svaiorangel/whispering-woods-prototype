import * as THREE from 'three';
import { clamp, damp, dampVec3 } from '../math/damping';
import { CAMERA_CONFIG, type GamePhase } from '../types';
import { getTerrainHeight } from '../world/terrain';

export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;

  private yaw: number = CAMERA_CONFIG.defaultYaw;
  private pitch: number = CAMERA_CONFIG.defaultPitch;
  private distance: number = CAMERA_CONFIG.defaultDistance;
  private targetDistance: number = CAMERA_CONFIG.defaultDistance;
  private sensitivity = 1.0;
  private titleOrbitAngle = 0.25;

  // Pre-allocated scratch vectors (zero per-frame heap allocations)
  private readonly currentLookAt = new THREE.Vector3();
  private readonly desiredLookAt = new THREE.Vector3();
  private readonly desiredCamPos = new THREE.Vector3();
  private initialized = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.15, 130);
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public setSensitivity(multiplier: number): void {
    this.sensitivity = clamp(multiplier, 0.5, 2.0);
  }

  public reset(): void {
    this.yaw = CAMERA_CONFIG.defaultYaw;
    this.pitch = CAMERA_CONFIG.defaultPitch;
    this.distance = CAMERA_CONFIG.defaultDistance;
    this.targetDistance = CAMERA_CONFIG.defaultDistance;
    this.initialized = false;
  }

  /**
   * Writes unit camera-forward vector projected onto the XZ ground plane (zero allocation).
   */
  public getForwardXZ(out: THREE.Vector3): THREE.Vector3 {
    out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    return out.normalize();
  }

  /**
   * Writes unit camera-right vector projected onto the XZ ground plane (zero allocation).
   */
  public getRightXZ(out: THREE.Vector3): THREE.Vector3 {
    out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    return out.normalize();
  }

  public update(
    dt: number,
    phase: GamePhase,
    targetX: number,
    targetY: number,
    targetZ: number,
    orbitYawPixels: number,
    orbitPitchPixels: number,
    keyOrbitDir: number,
    zoomDelta: number,
  ): void {
    if (phase === 'title' || phase === 'loading') {
      this.titleOrbitAngle += dt * 0.14;
      const dist = 8.4;
      const pitch = 0.28;
      const horiz = Math.cos(pitch) * dist;
      this.desiredLookAt.set(targetX + 0.8, targetY + 1.25, targetZ - 1.5);
      this.desiredCamPos.set(
        this.desiredLookAt.x + Math.sin(this.titleOrbitAngle) * horiz,
        this.desiredLookAt.y + Math.sin(pitch) * dist,
        this.desiredLookAt.z + Math.cos(this.titleOrbitAngle) * horiz,
      );
    } else {
      if (phase === 'playing') {
        const sens = CAMERA_CONFIG.mouseSensitivityBase * this.sensitivity;
        this.yaw -= orbitYawPixels * sens;
        this.yaw += keyOrbitDir * CAMERA_CONFIG.keyOrbitSpeed * dt;
        this.pitch = clamp(
          this.pitch + orbitPitchPixels * sens * 0.85,
          CAMERA_CONFIG.minPitch,
          CAMERA_CONFIG.maxPitch,
        );
        this.targetDistance = clamp(
          this.targetDistance + zoomDelta,
          CAMERA_CONFIG.minDistance,
          CAMERA_CONFIG.maxDistance,
        );
      }

      this.distance = damp(this.distance, this.targetDistance, 10.0, dt);

      const horiz = Math.cos(this.pitch) * this.distance;
      const vert = Math.sin(this.pitch) * this.distance;

      this.desiredLookAt.set(targetX, targetY + CAMERA_CONFIG.targetHeightOffset, targetZ);
      this.desiredCamPos.set(
        targetX + Math.sin(this.yaw) * horiz,
        this.desiredLookAt.y + vert,
        targetZ + Math.cos(this.yaw) * horiz,
      );
    }

    // Prevent camera from dipping beneath sculpted forest terrain
    const groundAtCam = getTerrainHeight(this.desiredCamPos.x, this.desiredCamPos.z);
    if (this.desiredCamPos.y < groundAtCam + 0.85) {
      this.desiredCamPos.y = groundAtCam + 0.85;
    }

    if (!this.initialized) {
      this.currentLookAt.copy(this.desiredLookAt);
      this.camera.position.copy(this.desiredCamPos);
      this.initialized = true;
    } else {
      dampVec3(this.currentLookAt, this.desiredLookAt, CAMERA_CONFIG.lookLambda, dt);
      dampVec3(this.camera.position, this.desiredCamPos, CAMERA_CONFIG.followLambda, dt);
    }

    this.camera.lookAt(this.currentLookAt);
  }
}
