import { clamp, damp, dampAngle } from '../math/damping';
import {
  PLAYER_CONFIG,
  WORLD_CONFIG,
  type BoxPlatform,
  type CylinderCollider,
  type MotionState,
} from '../types';
import { sampleSupportHeight } from '../world/platforms';

export interface PlayerBodyState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facingYaw: number;
  grounded: boolean;
  timeSinceGrounded: number;
  timeSinceJumpPressed: number;
  motionState: MotionState;
  justJumped: boolean;
  justLanded: boolean;
}

export interface PhysicsStepInput {
  wishDirX: number;
  wishDirZ: number;
  sprint: boolean;
  jumpPressed: boolean;
}

export function createInitialBodyState(spawnX: number, spawnZ: number, spawnY: number): PlayerBodyState {
  return {
    x: spawnX,
    y: spawnY,
    z: spawnZ,
    vx: 0,
    vy: 0,
    vz: 0,
    facingYaw: Math.PI, // Facing north (-Z) into the clearing
    grounded: true,
    timeSinceGrounded: 0,
    timeSinceJumpPressed: 999,
    motionState: 'idle',
    justJumped: false,
    justLanded: false,
  };
}

/**
 * Pure, zero-allocation kinematic physics step for the player character.
 * Implements exponential-decay acceleration, Coyote Time (100ms),
 * Jump Input Buffering (120ms), platform top/side collision, and
 * smooth sliding cylinder collision.
 */
export function stepPlayerPhysics(
  body: PlayerBodyState,
  input: PhysicsStepInput,
  dt: number,
  colliders: readonly CylinderCollider[],
  platforms: readonly BoxPlatform[],
): void {
  body.justJumped = false;
  body.justLanded = false;

  if (dt <= 0) return;

  // 1. Update jump input buffer & coyote timers (ms-based, never frame-count based)
  if (input.jumpPressed) {
    body.timeSinceJumpPressed = 0;
  } else {
    body.timeSinceJumpPressed = Math.min(999, body.timeSinceJumpPressed + dt);
  }

  if (body.grounded) {
    body.timeSinceGrounded = 0;
  } else {
    body.timeSinceGrounded = Math.min(999, body.timeSinceGrounded + dt);
  }

  // 2. Horizontal target velocity with framerate-independent damping
  const wishLen = Math.hypot(input.wishDirX, input.wishDirZ);
  const hasInput = wishLen > 0.001;
  const normX = hasInput ? input.wishDirX / wishLen : 0;
  const normZ = hasInput ? input.wishDirZ / wishLen : 0;
  const maxSpeed = input.sprint ? PLAYER_CONFIG.runSpeed : PLAYER_CONFIG.walkSpeed;

  const targetVx = normX * maxSpeed;
  const targetVz = normZ * maxSpeed;
  const accelLambda = body.grounded ? PLAYER_CONFIG.groundAccelLambda : PLAYER_CONFIG.airAccelLambda;

  body.vx = damp(body.vx, targetVx, accelLambda, dt);
  body.vz = damp(body.vz, targetVz, accelLambda, dt);

  if (Math.hypot(body.vx, body.vz) < 0.02 && !hasInput) {
    body.vx = 0;
    body.vz = 0;
  }

  // 3. Smooth facing yaw toward movement direction (+Z forward convention for Mixamo rig)
  if (hasInput) {
    const targetYaw = Math.atan2(normX, normZ);
    body.facingYaw = dampAngle(body.facingYaw, targetYaw, PLAYER_CONFIG.turnLambda, dt);
  }

  // 4. Consume buffered jump if within Coyote Time window
  if (
    body.timeSinceJumpPressed <= PLAYER_CONFIG.jumpBufferS &&
    body.timeSinceGrounded <= PLAYER_CONFIG.coyoteTimeS
  ) {
    body.vy = PLAYER_CONFIG.jumpSpeed;
    body.grounded = false;
    body.timeSinceJumpPressed = 999;
    body.timeSinceGrounded = 999;
    body.justJumped = true;
  }

  // 5. Gravity & integration
  const prevY = body.y;
  const prevVy = body.vy;
  const wasGrounded = body.grounded;

  body.vy = Math.max(-PLAYER_CONFIG.maxFallSpeed, body.vy - PLAYER_CONFIG.gravity * dt);
  body.x += body.vx * dt;
  body.z += body.vz * dt;
  body.y += body.vy * dt;

  // 6. Platform side collision (only blocks if player's feet cannot step onto the platform)
  resolvePlatformSides(body, prevY, platforms);

  // 7. Tree & NPC cylinder sliding collision
  resolveCylinderCollisions(body, colliders);

  // 8. Soft playable clearing boundary clamp
  const distFromOrigin = Math.hypot(body.x, body.z);
  if (distFromOrigin > WORLD_CONFIG.playableRadius) {
    const scale = WORLD_CONFIG.playableRadius / distFromOrigin;
    body.x *= scale;
    body.z *= scale;
  }

  // 9. Ground & platform landing check
  const supportY = sampleSupportHeight(
    body.x,
    body.z,
    prevY,
    PLAYER_CONFIG.radius,
    PLAYER_CONFIG.stepHeight,
    platforms,
  );

  if (body.y <= supportY && body.vy <= 0) {
    body.y = supportY;
    body.vy = 0;
    body.grounded = true;
    body.timeSinceGrounded = 0;
    if (!wasGrounded && prevVy < -2.2) {
      body.justLanded = true;
    }
  } else if (wasGrounded && !body.justJumped && body.vy <= 0 && body.y - supportY <= 0.16 && body.y >= supportY) {
    // Gentle downhill ground snap so walking down clay slopes stays grounded
    body.y = supportY;
    body.vy = 0;
    body.grounded = true;
    body.timeSinceGrounded = 0;
  } else {
    body.grounded = false;
  }

  // 10. Classify locomotion state for animation & HUD
  const horizSpeed = Math.hypot(body.vx, body.vz);
  if (!body.grounded) {
    body.motionState = body.vy > 0.35 ? 'jump' : 'fall';
  } else if (horizSpeed > PLAYER_CONFIG.walkSpeed + 0.9) {
    body.motionState = 'run';
  } else if (horizSpeed > 0.35) {
    body.motionState = 'walk';
  } else {
    body.motionState = 'idle';
  }
}

function resolvePlatformSides(
  body: PlayerBodyState,
  prevFootY: number,
  platforms: readonly BoxPlatform[],
): void {
  const r = PLAYER_CONFIG.radius;
  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    // If player is high enough to land on or step over this platform, don't push out horizontally
    if (prevFootY + PLAYER_CONFIG.stepHeight >= p.topY) continue;
    if (body.y + PLAYER_CONFIG.height <= p.baseY) continue;

    const closestX = clamp(body.x, p.minX, p.maxX);
    const closestZ = clamp(body.z, p.minZ, p.maxZ);
    const dx = body.x - closestX;
    const dz = body.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < r * r) {
      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = r - dist;
        body.x += (dx / dist) * push;
        body.z += (dz / dist) * push;
      } else {
        // Center is inside AABB — push along shallowest edge
        const penLeft = Math.abs(body.x - p.minX);
        const penRight = Math.abs(p.maxX - body.x);
        const penFront = Math.abs(body.z - p.minZ);
        const penBack = Math.abs(p.maxZ - body.z);
        const minPen = Math.min(penLeft, penRight, penFront, penBack);
        if (minPen === penLeft) body.x = p.minX - r;
        else if (minPen === penRight) body.x = p.maxX + r;
        else if (minPen === penFront) body.z = p.minZ - r;
        else body.z = p.maxZ + r;
      }
    }
  }
}

function resolveCylinderCollisions(
  body: PlayerBodyState,
  colliders: readonly CylinderCollider[],
): void {
  const r = PLAYER_CONFIG.radius;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (body.y >= c.maxY) continue;

    const dx = body.x - c.x;
    const dz = body.z - c.z;
    const minDist = r + c.radius;
    const distSq = dx * dx + dz * dz;

    if (distSq < minDist * minDist) {
      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = minDist - dist;
        body.x += (dx / dist) * push;
        body.z += (dz / dist) * push;
      } else {
        body.x += minDist;
      }
    }
  }
}
