export interface InputFrame {
  moveForward: number; // +1 forward (W), -1 backward (S)
  moveRight: number; // +1 right (D), -1 left (A)
  sprint: boolean;
  jumpPressed: boolean;
  interactPressed: boolean;
  pausePressed: boolean;
  perfTogglePressed: boolean;
  orbitYawDelta: number;
  orbitPitchDelta: number;
  zoomDelta: number;
  keyOrbitDir: number; // -1 Q, +1 R
}

export class InputManager {
  private readonly keys = new Set<string>();
  private readonly targetElement: HTMLElement;

  private jumpQueued = false;
  private interactQueued = false;
  private pauseQueued = false;
  private perfToggleQueued = false;

  private dragActive = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pendingMouseX = 0;
  private pendingMouseY = 0;
  private pendingZoom = 0;

  // Reusable frame output object (zero per-frame allocations)
  private readonly frame: InputFrame = {
    moveForward: 0,
    moveRight: 0,
    sprint: false,
    jumpPressed: false,
    interactPressed: false,
    pausePressed: false,
    perfTogglePressed: false,
    orbitYawDelta: 0,
    orbitPitchDelta: 0,
    zoomDelta: 0,
    keyOrbitDir: 0,
  };

  constructor(targetElement: HTMLElement) {
    this.targetElement = targetElement;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);

    this.targetElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.targetElement.addEventListener('wheel', this.onWheel, { passive: false });
    this.targetElement.addEventListener('contextmenu', this.onContextMenu);
  }

  public consumeFrame(): InputFrame {
    const f = this.frame;
    const forward = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const right = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    f.moveForward = forward;
    f.moveRight = right;
    f.sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    f.jumpPressed = this.jumpQueued;
    f.interactPressed = this.interactQueued;
    f.pausePressed = this.pauseQueued;
    f.perfTogglePressed = this.perfToggleQueued;
    f.orbitYawDelta = this.pendingMouseX;
    f.orbitPitchDelta = this.pendingMouseY;
    f.zoomDelta = this.pendingZoom;
    f.keyOrbitDir = (this.keys.has('KeyR') ? 1 : 0) - (this.keys.has('KeyQ') ? 1 : 0);

    this.jumpQueued = false;
    this.interactQueued = false;
    this.pauseQueued = false;
    this.perfToggleQueued = false;
    this.pendingMouseX = 0;
    this.pendingMouseY = 0;
    this.pendingZoom = 0;

    return f;
  }

  public clearAll(): void {
    this.keys.clear();
    this.jumpQueued = false;
    this.interactQueued = false;
    this.pauseQueued = false;
    this.dragActive = false;
    this.pendingMouseX = 0;
    this.pendingMouseY = 0;
    this.pendingZoom = 0;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);

    this.targetElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.targetElement.removeEventListener('wheel', this.onWheel);
    this.targetElement.removeEventListener('contextmenu', this.onContextMenu);
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault();
    }
    if (!e.repeat) {
      if (e.code === 'Space') this.jumpQueued = true;
      if (e.code === 'KeyE') this.interactQueued = true;
      if (e.code === 'Escape') this.pauseQueued = true;
      if (e.code === 'F3') {
        e.preventDefault();
        this.perfToggleQueued = true;
      }
    }
    this.keys.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly onBlur = (): void => {
    this.clearAll();
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.button === 0 || e.button === 2) {
      this.dragActive = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.dragActive) return;
    this.pendingMouseX += e.clientX - this.lastPointerX;
    this.pendingMouseY += e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private readonly onPointerUp = (): void => {
    this.dragActive = false;
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.pendingZoom += Math.sign(e.deltaY) * 0.65;
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };
}
