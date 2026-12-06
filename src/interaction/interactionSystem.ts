import * as THREE from 'three';
import type { DialogueMessage, InteractableStatus } from '../types';
import type { WorldInteractable } from './interactable';

export interface InteractionResult {
  triggered: boolean;
  interactableId: string | null;
  newlyLitLantern: boolean;
  dialogue: DialogueMessage | null;
  sliceJustCompleted: boolean;
}

/**
 * Pure nearest-interactable selector (unit-testable without Three.js).
 */
export function selectNearestInteractable<
  T extends { x: number; y: number; z: number; interactRadius: number },
>(items: readonly T[], playerX: number, playerY: number, playerZ: number): T | null {
  let best: T | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const dy = Math.abs(playerY - item.y);
    if (dy > 1.85) continue;

    const dx = playerX - item.x;
    const dz = playerZ - item.z;
    const distSq = dx * dx + dz * dz;
    const maxSq = item.interactRadius * item.interactRadius;

    if (distSq <= maxSq && distSq < bestDistSq) {
      bestDistSq = distSq;
      best = item;
    }
  }
  return best;
}

export class InteractionSystem {
  public readonly items: WorldInteractable[];
  public readonly totalLanterns: number;

  private litLanterns = 0;
  private sliceCompleted = false;
  private focused: WorldInteractable | null = null;
  private readonly focusRing: THREE.Mesh;

  // Reusable interaction result object (zero allocation on idle frames)
  private readonly emptyResult: InteractionResult = {
    triggered: false,
    interactableId: null,
    newlyLitLantern: false,
    dialogue: null,
    sliceJustCompleted: false,
  };

  constructor(scene: THREE.Scene, items: WorldInteractable[]) {
    this.items = items;
    this.totalLanterns = items.filter((item) => item.kind === 'lantern').length;

    const ringGeo = new THREE.RingGeometry(0.68, 0.86, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ffca6b',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.focusRing = new THREE.Mesh(ringGeo, ringMat);
    this.focusRing.visible = false;
    this.focusRing.name = 'interact_focus_ring';
    scene.add(this.focusRing);
  }

  public getLitLanterns(): number {
    return this.litLanterns;
  }

  public getLitFraction(): number {
    return this.totalLanterns > 0 ? this.litLanterns / this.totalLanterns : 0;
  }

  public isSliceCompleted(): boolean {
    return this.sliceCompleted;
  }

  public getActivePrompt(): string | null {
    return this.focused ? this.focused.getPrompt(this.litLanterns, this.totalLanterns) : null;
  }

  public getObjectiveText(): string {
    if (this.sliceCompleted) {
      return 'Tüm Fısıltı Fenerleri uyandı! Ormanı keşfet veya Atkılı Canavarla kutla.';
    }
    if (this.litLanterns === 0) {
      return 'Fener Bekçisi ile konuş ve karanlıktaki 3 Fısıltı Fenerini yak';
    }
    const remaining = this.totalLanterns - this.litLanterns;
    return `Ormandaki kalan ${remaining} Fısıltı Fenerini yak`;
  }

  public getStatusSnapshot(): InteractableStatus[] {
    return this.items.map((item) => ({
      id: item.id,
      kind: item.kind,
      name: item.name,
      prompt: item.getPrompt(this.litLanterns, this.totalLanterns),
      activated: item.activated,
      x: item.x,
      y: item.y,
      z: item.z,
      radius: item.interactRadius,
    }));
  }

  public reset(): void {
    this.litLanterns = 0;
    this.sliceCompleted = false;
    this.focused = null;
    this.focusRing.visible = false;
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].reset();
    }
  }

  public update(
    dt: number,
    elapsed: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    interactPressed: boolean,
  ): InteractionResult {
    this.focused = selectNearestInteractable(this.items, playerX, playerY, playerZ);

    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      item.updateVisual(dt, elapsed, this.litLanterns, this.totalLanterns, item === this.focused);
    }

    if (this.focused) {
      this.focusRing.visible = true;
      this.focusRing.position.set(this.focused.x, this.focused.y + 0.06, this.focused.z);
      const pulse = 1 + Math.sin(elapsed * 4.5) * 0.08;
      this.focusRing.scale.setScalar(pulse);
      this.focusRing.rotation.z = elapsed * 0.5;
    } else {
      this.focusRing.visible = false;
    }

    if (interactPressed && this.focused) {
      const outcome = this.focused.trigger(this.litLanterns, this.totalLanterns);
      let sliceJustCompleted = false;
      if (outcome.newlyLitLantern) {
        this.litLanterns += 1;
        if (this.litLanterns >= this.totalLanterns && !this.sliceCompleted) {
          this.sliceCompleted = true;
          sliceJustCompleted = true;
        }
      }
      return {
        triggered: true,
        interactableId: this.focused.id,
        newlyLitLantern: outcome.newlyLitLantern,
        dialogue: outcome.dialogue,
        sliceJustCompleted,
      };
    }

    return this.emptyResult;
  }
}
