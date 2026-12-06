import './ui/styles.css';
import * as THREE from 'three';
import { loadAssetManifest } from './assets/manifest';
import { ModelLibrary } from './assets/modelLoader';
import { GameLoop } from './engine/gameLoop';
import { buildWorldInteractables } from './interaction/interactable';
import { InteractionSystem } from './interaction/interactionSystem';
import { CameraRig } from './player/cameraRig';
import { InputManager } from './player/inputManager';
import { PlayerController } from './player/playerController';
import type { GamePhase, HudSnapshot, InteractableStatus } from './types';
import { HudController } from './ui/hudController';
import { createForestAtmosphere } from './world/atmosphere';
import { buildForestWorld } from './world/forestScene';

interface WhisperingWoodsDebugHandle {
  getPhase: () => GamePhase;
  getPlayerState: () => {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    grounded: boolean;
    motionState: string;
  };
  getProgress: () => {
    litLanterns: number;
    totalLanterns: number;
    sliceCompleted: boolean;
    activePrompt: string | null;
  };
  getInteractables: () => InteractableStatus[];
  getPerf: () => { avgFrameMs: number; drawCalls: number; triangles: number };
  teleportPlayerForTest: (x: number, y: number, z: number) => void;
  setLoopPaused: (paused: boolean) => void;
  captureWebGLDataUrl: () => string;
}

declare global {
  interface Window {
    __WHISPERING_WOODS__?: WhisperingWoodsDebugHandle;
  }
}

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('Missing #game-canvas element.');
  }

  // 1. Renderer setup with warm stop-motion ACES tone mapping
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;

  const scene = new THREE.Scene();
  const cameraRig = new CameraRig(window.innerWidth / Math.max(1, window.innerHeight));
  const input = new InputManager(canvas);

  let phase: GamePhase = 'loading';
  let completionDismissed = false;
  let player: PlayerController | null = null;
  let interactions: InteractionSystem | null = null;

  const hudSnapshot: HudSnapshot = {
    phase,
    motionState: 'idle',
    grounded: true,
    litLanterns: 0,
    totalLanterns: 3,
    objectiveText: '',
    activePrompt: null,
    stopMotion12Fps: true,
    sliceCompleted: false,
    completionDismissed: false,
  };

  const focusCanvas = (): void => {
    if (document.activeElement instanceof HTMLElement && document.activeElement !== canvas) {
      document.activeElement.blur();
    }
    canvas.focus({ preventScroll: true });
  };

  const hud = new HudController({
    onStart: () => {
      if (phase !== 'title') return;
      phase = 'playing';
      focusCanvas();
      hud.showDialogue({
        speaker: 'Fısıltı Ormanı',
        text: 'Fener Bekçisi patikanın ilerisinde bekliyor. [WASD] ile yürü, [Space] ile zıpla, [E] ile etkileşime geç.',
        durationS: 5.5,
      });
    },
    onResume: () => {
      if (phase === 'paused') {
        phase = 'playing';
        focusCanvas();
      }
    },
    onRestart: () => {
      completionDismissed = false;
      player?.reset();
      interactions?.reset();
      cameraRig.reset();
      input.clearAll();
      hud.clearDialogue();
      phase = 'playing';
      focusCanvas();
      hud.showDialogue({
        speaker: 'Fısıltı Ormanı',
        text: 'Sahne sıfırlandı. Üç Fısıltı Fenerini yeniden uyandır.',
        durationS: 4.0,
      });
    },
    onToggleStopMotion: (enabled) => {
      player?.setStopMotion12Fps(enabled);
      hudSnapshot.stopMotion12Fps = enabled;
    },
    onSensitivityChange: (val) => {
      cameraRig.setSensitivity(val);
    },
    onDismissCompletion: () => {
      completionDismissed = true;
    },
  });

  // 2. Load manifest & optimized local GLB models
  const manifest = await loadAssetManifest();
  const modelLibrary = new ModelLibrary();
  await modelLibrary.loadAll(manifest, (loaded, total, label) => {
    hud.setLoadingProgress(loaded, total, label);
  });

  // 3. Assemble world, interactables, player, and atmosphere
  const world = buildForestWorld(scene, modelLibrary);
  const interactableList = buildWorldInteractables(scene, modelLibrary, world.platforms, world.colliders);
  interactions = new InteractionSystem(scene, interactableList);

  player = new PlayerController(modelLibrary.get('clay_boy'));
  scene.add(player.root);

  const atmosphere = createForestAtmosphere(scene, 110);

  const loadedGlbCount = manifest.models.filter((m) => m.type === 'glb').length;
  hud.markAssetsReady(loadedGlbCount);
  phase = 'title';

  // Reusable scratch vectors (zero per-frame heap allocations)
  const camForward = new THREE.Vector3();
  const camRight = new THREE.Vector3();

  // 4. Main game loop
  const loop = new GameLoop((dt, elapsed, avgFrameMs) => {
    const frameInput = input.consumeFrame();

    if (frameInput.perfTogglePressed) {
      hud.togglePerfOverlay();
    }

    if (frameInput.pausePressed) {
      if (phase === 'playing') {
        phase = 'paused';
        input.clearAll();
      } else if (phase === 'paused') {
        phase = 'playing';
      }
    }

    if (player && interactions) {
      cameraRig.getForwardXZ(camForward);
      cameraRig.getRightXZ(camRight);

      if (phase === 'playing') {
        player.update(
          dt,
          frameInput.moveForward,
          frameInput.moveRight,
          frameInput.sprint,
          frameInput.jumpPressed,
          camForward.x,
          camForward.z,
          camRight.x,
          camRight.z,
          world.colliders,
          world.platforms,
        );
      } else if (phase === 'title') {
        // Keep subtle clay idle animation alive on the title diorama
        player.update(dt, 0, 0, false, false, camForward.x, camForward.z, camRight.x, camRight.z, world.colliders, world.platforms);
      }

      const interactionOutcome = interactions.update(
        dt,
        elapsed,
        player.body.x,
        player.body.y,
        player.body.z,
        phase === 'playing' && frameInput.interactPressed,
      );

      if (interactionOutcome.triggered && interactionOutcome.dialogue) {
        hud.showDialogue(interactionOutcome.dialogue);
      }

      const litFraction = interactions.getLitFraction();
      world.updateAtmosphere(dt, elapsed, litFraction);
      atmosphere.update(elapsed, litFraction);

      cameraRig.update(
        dt,
        phase,
        player.body.x,
        player.body.y,
        player.body.z,
        frameInput.orbitYawDelta,
        frameInput.orbitPitchDelta,
        frameInput.keyOrbitDir,
        frameInput.zoomDelta,
      );

      // Update HUD snapshot in place (zero allocation)
      hudSnapshot.phase = phase;
      hudSnapshot.motionState = player.body.motionState;
      hudSnapshot.grounded = player.body.grounded;
      hudSnapshot.litLanterns = interactions.getLitLanterns();
      hudSnapshot.totalLanterns = interactions.totalLanterns;
      hudSnapshot.objectiveText = interactions.getObjectiveText();
      hudSnapshot.activePrompt = interactions.getActivePrompt();
      hudSnapshot.stopMotion12Fps = player.isStopMotion12Fps();
      hudSnapshot.sliceCompleted = interactions.isSliceCompleted();
      hudSnapshot.completionDismissed = completionDismissed;

      hud.sync(hudSnapshot, dt, avgFrameMs);
    }

    renderer.render(scene, cameraRig.camera);
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    renderer.setSize(w, h, false);
    cameraRig.setAspect(w / h);
  });

  window.__WHISPERING_WOODS__ = {
    getPhase: () => phase,
    getPlayerState: () => {
      if (!player) {
        return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grounded: true, motionState: 'idle' };
      }
      const b = player.body;
      return {
        x: b.x,
        y: b.y,
        z: b.z,
        vx: b.vx,
        vy: b.vy,
        vz: b.vz,
        grounded: b.grounded,
        motionState: b.motionState,
      };
    },
    getProgress: () => ({
      litLanterns: interactions?.getLitLanterns() ?? 0,
      totalLanterns: interactions?.totalLanterns ?? 3,
      sliceCompleted: interactions?.isSliceCompleted() ?? false,
      activePrompt: interactions?.getActivePrompt() ?? null,
    }),
    getInteractables: () => interactions?.getStatusSnapshot() ?? [],
    getPerf: () => ({
      avgFrameMs: loop.getAverageFrameMs(),
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
    teleportPlayerForTest: (x: number, y: number, z: number) => {
      if (!player) return;
      player.body.x = x;
      player.body.y = y;
      player.body.z = z;
      player.body.vx = 0;
      player.body.vy = 0;
      player.body.vz = 0;
    },
    setLoopPaused: (paused: boolean) => {
      if (paused) {
        loop.stop();
        renderer.render(scene, cameraRig.camera);
      } else {
        loop.start();
      }
    },
    captureWebGLDataUrl: () => {
      renderer.render(scene, cameraRig.camera);
      return canvas.toDataURL('image/png');
    },
  };

  loop.start();
}

bootstrap().catch((err) => {
  console.error('[WhisperingWoods] Fatal bootstrap error:', err);
  const statusEl = document.getElementById('load-status');
  if (statusEl) {
    statusEl.textContent = `Başlatma hatası: ${err instanceof Error ? err.message : String(err)}`;
  }
});
