import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateManifest } from '../src/assets/manifest';
import { selectNearestInteractable } from '../src/interaction/interactionSystem';
import { damp, dampAngle, wrapAngle } from '../src/math/damping';
import { createInitialBodyState, stepPlayerPhysics } from '../src/player/physics';
import { PLAYER_CONFIG, type BoxPlatform, type CylinderCollider } from '../src/types';
import { getTerrainHeight } from '../src/world/terrain';

describe('damping math (framerate independence)', () => {
  it('converges identically at 30, 60, and 120 FPS', () => {
    const simulate = (fps: number): number => {
      let val = 0;
      const dt = 1 / fps;
      for (let i = 0; i < fps; i++) {
        val = damp(val, 10, 8.5, dt);
      }
      return val;
    };

    const v30 = simulate(30);
    const v60 = simulate(60);
    const v120 = simulate(120);

    expect(Math.abs(v30 - v60)).toBeLessThan(1e-6);
    expect(Math.abs(v60 - v120)).toBeLessThan(1e-6);
    expect(v60).toBeGreaterThan(9.99);
  });

  it('dampAngle takes shortest arc across PI/-PI boundary', () => {
    const current = Math.PI - 0.1;
    const target = -Math.PI + 0.1;
    const next = dampAngle(current, target, 12, 1 / 60);
    expect(Math.abs(wrapAngle(next - target))).toBeLessThan(0.2);
  });
});

describe('player kinematic physics (movement, gravity, Coyote Time, Input Buffer, collision)', () => {
  it('moves forward smoothly and respects sprint speed', () => {
    const body = createInitialBodyState(0, 9, getTerrainHeight(0, 9));
    for (let i = 0; i < 60; i++) {
      stepPlayerPhysics(body, { wishDirX: 0, wishDirZ: -1, sprint: false, jumpPressed: false }, 1 / 60, [], []);
    }
    expect(body.z).toBeLessThan(6.0);
    expect(body.motionState).toBe('walk');

    const startZ = body.z;
    for (let i = 0; i < 60; i++) {
      stepPlayerPhysics(body, { wishDirX: 0, wishDirZ: -1, sprint: true, jumpPressed: false }, 1 / 60, [], []);
    }
    expect(startZ - body.z).toBeGreaterThan(6.0);
    expect(body.motionState).toBe('run');
  });

  it('applies jump impulse and gravity brings the player back to terrain cleanly', () => {
    const groundY = getTerrainHeight(0, 9);
    const body = createInitialBodyState(0, 9, groundY);
    stepPlayerPhysics(body, { wishDirX: 0, wishDirZ: 0, sprint: false, jumpPressed: true }, 1 / 60, [], []);
    expect(body.grounded).toBe(false);
    expect(body.vy).toBeGreaterThan(7.0);

    let peakY = body.y;
    for (let i = 0; i < 90; i++) {
      stepPlayerPhysics(body, { wishDirX: 0, wishDirZ: 0, sprint: false, jumpPressed: false }, 1 / 60, [], []);
      if (body.y > peakY) peakY = body.y;
    }
    expect(peakY).toBeGreaterThan(groundY + 1.2);
    expect(body.grounded).toBe(true);
    expect(Math.abs(body.y - groundY)).toBeLessThan(0.02);
  });

  it('supports 100ms Coyote Time after walking off a ledge', () => {
    const groundY = getTerrainHeight(0, 0);
    const body = createInitialBodyState(0, 0, groundY + 2.0);
    body.grounded = false;
    body.timeSinceGrounded = 0.07; // Within 100ms Coyote window

    stepPlayerPhysics(body, { wishDirX: 0, wishDirZ: 0, sprint: false, jumpPressed: true }, 1 / 60, [], []);
    expect(body.justJumped).toBe(true);
    expect(body.vy).toBeGreaterThan(7.0);

    // Outside Coyote window (> 100ms)
    const bodyLate = createInitialBodyState(0, 0, groundY + 2.0);
    bodyLate.grounded = false;
    bodyLate.timeSinceGrounded = 0.16;
    stepPlayerPhysics(bodyLate, { wishDirX: 0, wishDirZ: 0, sprint: false, jumpPressed: true }, 1 / 60, [], []);
    expect(bodyLate.justJumped).toBe(false);
    expect(bodyLate.vy).toBeLessThan(0);
  });

  it('supports 120ms Jump Input Buffering before touchdown', () => {
    const groundY = getTerrainHeight(0, 0);
    const body = createInitialBodyState(0, 0, groundY + 0.35);
    body.grounded = false;
    body.timeSinceGrounded = 0.5;
    body.vy = -5.5;

    // Press jump mid-air ~65ms before landing
    stepPlayerPhysics(body, { wishDirX: 0, wishDirZ: 0, sprint: false, jumpPressed: true }, 1 / 60, [], []);
    expect(body.justJumped).toBe(false);

    let triggeredBufferedJump = false;
    for (let i = 0; i < 10; i++) {
      stepPlayerPhysics(body, { wishDirX: 0, wishDirZ: 0, sprint: false, jumpPressed: false }, 1 / 60, [], []);
      if (body.justJumped) triggeredBufferedJump = true;
    }
    expect(triggeredBufferedJump).toBe(true);
  });

  it('slides cleanly around tree cylinder colliders without clipping or sticking', () => {
    const tree: CylinderCollider = { id: 'tree_test', x: 0, z: 5, radius: 1.0, maxY: 6 };
    const body = createInitialBodyState(0.25, 7.2, getTerrainHeight(0.25, 7.2));

    for (let i = 0; i < 120; i++) {
      stepPlayerPhysics(body, { wishDirX: 0, wishDirZ: -1, sprint: false, jumpPressed: false }, 1 / 60, [tree], []);
      const dist = Math.hypot(body.x - tree.x, body.z - tree.z);
      expect(dist).toBeGreaterThanOrEqual(tree.radius + PLAYER_CONFIG.radius - 0.01);
      expect(Number.isNaN(body.x)).toBe(false);
      expect(Number.isNaN(body.z)).toBe(false);
    }
    // Player should have slid past the tree trunk along +X rather than getting stuck
    expect(body.z).toBeLessThan(4.5);
  });

  it('lands on elevated platforms and blocks walking horizontally through tall walls', () => {
    const groundY = getTerrainHeight(5, 5);
    const platform: BoxPlatform = {
      id: 'p1',
      label: 'Stone',
      minX: 4,
      maxX: 6,
      minZ: 4,
      maxZ: 6,
      baseY: groundY - 0.5,
      topY: groundY + 1.1,
    };

    // Walking into tall side from ground should block X penetration
    const walker = createInitialBodyState(3.2, 5, groundY);
    for (let i = 0; i < 30; i++) {
      stepPlayerPhysics(walker, { wishDirX: 1, wishDirZ: 0, sprint: false, jumpPressed: false }, 1 / 60, [], [platform]);
    }
    expect(walker.x).toBeLessThanOrEqual(platform.minX - PLAYER_CONFIG.radius + 0.02);

    // Falling from above onto the platform should land at platform.topY
    const jumper = createInitialBodyState(5, 5, platform.topY + 0.6);
    jumper.grounded = false;
    jumper.vy = -2.0;
    for (let i = 0; i < 30; i++) {
      stepPlayerPhysics(jumper, { wishDirX: 0, wishDirZ: 0, sprint: false, jumpPressed: false }, 1 / 60, [], [platform]);
    }
    expect(jumper.grounded).toBe(true);
    expect(Math.abs(jumper.y - platform.topY)).toBeLessThan(0.02);
  });
});

describe('interaction proximity selector', () => {
  it('selects nearest interactable within radius and enforces vertical clearance', () => {
    const items = [
      { id: 'far', x: 10, y: 0, z: 0, interactRadius: 3 },
      { id: 'high', x: 0, y: 2.5, z: 0, interactRadius: 3 },
      { id: 'near', x: 1.4, y: 0.2, z: 0, interactRadius: 2.8 },
    ];
    const picked = selectNearestInteractable(items, 0, 0, 0);
    expect(picked?.id).toBe('near');

    const pickedHigh = selectNearestInteractable(items, 0, 2.4, 0);
    expect(pickedHigh?.id).toBe('high');
  });
});

describe('asset manifest & local GLB binary verification', () => {
  it('validates manifest.json, verifies every GLB file on disk, and checks placeholder markings', () => {
    const manifestPath = path.resolve(process.cwd(), 'public/models/manifest.json');
    const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
    const manifest = validateManifest(raw);

    const glbs = manifest.models.filter((m) => m.type === 'glb');
    const placeholders = manifest.models.filter((m) => m.type === 'placeholder_primitive');

    expect(glbs.length).toBe(7);
    expect(placeholders.length).toBeGreaterThanOrEqual(3);

    for (const entry of glbs) {
      const rel = entry.path!.replace(/^\.\//, '');
      const fullPath = path.resolve(process.cwd(), 'public', rel);
      expect(fs.existsSync(fullPath)).toBe(true);

      const header = Buffer.alloc(4);
      const fd = fs.openSync(fullPath, 'r');
      fs.readSync(fd, header, 0, 4, 0);
      fs.closeSync(fd);
      expect(header.toString('ascii')).toBe('glTF');
    }
  });
});
