import type { DialogueMessage, GamePhase, HudSnapshot, MotionState } from '../types';

export interface HudCallbacks {
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onToggleStopMotion: (enabled: boolean) => void;
  onSensitivityChange: (value: number) => void;
  onDismissCompletion: () => void;
}

const MOTION_LABELS: Record<MotionState, string> = {
  idle: 'Duruyor',
  walk: 'Yürüyor',
  run: 'Koşuyor',
  jump: 'Zıplıyor',
  fall: 'Düşüyor',
};

/**
 * Event-driven HUD controller — only writes to DOM when tracked values actually change
 * (zero per-frame DOM thrashing).
 */
export class HudController {
  private readonly titleOverlay: HTMLElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly hudRoot: HTMLElement;
  private readonly btnStart: HTMLButtonElement;
  private readonly loadStatus: HTMLElement;
  private readonly titleStopMotionToggle: HTMLInputElement;
  private readonly pauseStopMotionToggle: HTMLInputElement;
  private readonly sensitivityInput: HTMLInputElement;

  private readonly objectiveEl: HTMLElement;
  private readonly lanternCountEl: HTMLElement;
  private readonly lanternDots: HTMLElement[];
  private readonly modePillEl: HTMLElement;
  private readonly motionPillEl: HTMLElement;
  private readonly perfPillEl: HTMLElement;
  private readonly interactEl: HTMLElement;
  private readonly interactLabelEl: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly toastSpeakerEl: HTMLElement;
  private readonly toastTextEl: HTMLElement;
  private readonly completeEl: HTMLElement;

  // Dirty-check cache so unchanged frames do zero DOM work
  private lastPhase: GamePhase | null = null;
  private lastMotion: MotionState | null = null;
  private lastLit = -1;
  private lastTotal = -1;
  private lastObjective = '';
  private lastPrompt: string | null | undefined = undefined;
  private lastStopMotion: boolean | null = null;
  private lastShowComplete: boolean | null = null;

  private toastTimerS = 0;
  private perfVisible = false;
  private perfAccumS = 0;

  constructor(callbacks: HudCallbacks) {
    this.titleOverlay = requireEl('title-overlay');
    this.pauseOverlay = requireEl('pause-overlay');
    this.hudRoot = requireEl('hud');
    this.btnStart = requireEl('btn-start') as HTMLButtonElement;
    this.loadStatus = requireEl('load-status');
    this.titleStopMotionToggle = requireEl('title-stopmotion-toggle') as HTMLInputElement;
    this.pauseStopMotionToggle = requireEl('pause-stopmotion-toggle') as HTMLInputElement;
    this.sensitivityInput = requireEl('camera-sensitivity') as HTMLInputElement;

    this.objectiveEl = requireEl('hud-objective');
    this.lanternCountEl = requireEl('hud-lantern-count');
    this.lanternDots = Array.from(document.querySelectorAll<HTMLElement>('.lantern-dot'));
    this.modePillEl = requireEl('hud-mode-pill');
    this.motionPillEl = requireEl('hud-motion-pill');
    this.perfPillEl = requireEl('hud-perf-pill');
    this.interactEl = requireEl('hud-interact');
    this.interactLabelEl = requireEl('hud-interact-label');
    this.toastEl = requireEl('hud-toast');
    this.toastSpeakerEl = requireEl('hud-toast-speaker');
    this.toastTextEl = requireEl('hud-toast-text');
    this.completeEl = requireEl('hud-complete');

    this.btnStart.addEventListener('click', callbacks.onStart);
    requireEl('btn-resume').addEventListener('click', callbacks.onResume);
    requireEl('btn-restart').addEventListener('click', callbacks.onRestart);
    requireEl('btn-complete-restart').addEventListener('click', callbacks.onRestart);
    requireEl('btn-continue-explore').addEventListener('click', callbacks.onDismissCompletion);

    const onToggle = (ev: Event) => {
      const checked = (ev.target as HTMLInputElement).checked;
      this.titleStopMotionToggle.checked = checked;
      this.pauseStopMotionToggle.checked = checked;
      callbacks.onToggleStopMotion(checked);
    };
    this.titleStopMotionToggle.addEventListener('change', onToggle);
    this.pauseStopMotionToggle.addEventListener('change', onToggle);

    this.sensitivityInput.addEventListener('input', () => {
      callbacks.onSensitivityChange(Number(this.sensitivityInput.value));
    });
  }

  public setLoadingProgress(loaded: number, total: number, label: string): void {
    const pct = Math.min(100, Math.round((loaded / Math.max(1, total)) * 100));
    this.loadStatus.textContent = `${label} (${pct}%)`;
  }

  public markAssetsReady(loadedCount: number): void {
    this.btnStart.disabled = false;
    this.btnStart.textContent = 'Ormana Gir (Oyna)';
    this.loadStatus.textContent = `${loadedCount} kil 3D varlık hazır`;
  }

  public showDialogue(msg: DialogueMessage): void {
    this.toastSpeakerEl.textContent = msg.speaker;
    this.toastTextEl.textContent = msg.text;
    this.toastEl.hidden = false;
    this.toastTimerS = msg.durationS;
  }

  public clearDialogue(): void {
    this.toastTimerS = 0;
    this.toastEl.hidden = true;
  }

  public togglePerfOverlay(): void {
    this.perfVisible = !this.perfVisible;
    this.perfPillEl.hidden = !this.perfVisible;
  }

  public sync(snapshot: HudSnapshot, dt: number, avgFrameMs: number): void {
    if (snapshot.phase !== this.lastPhase) {
      this.lastPhase = snapshot.phase;
      this.titleOverlay.hidden = snapshot.phase !== 'title' && snapshot.phase !== 'loading';
      this.pauseOverlay.hidden = snapshot.phase !== 'paused';
      this.hudRoot.hidden = snapshot.phase !== 'playing' && snapshot.phase !== 'paused';
    }

    if (snapshot.motionState !== this.lastMotion) {
      this.lastMotion = snapshot.motionState;
      this.motionPillEl.textContent = MOTION_LABELS[snapshot.motionState];
    }

    if (snapshot.litLanterns !== this.lastLit || snapshot.totalLanterns !== this.lastTotal) {
      this.lastLit = snapshot.litLanterns;
      this.lastTotal = snapshot.totalLanterns;
      this.lanternCountEl.textContent = `${snapshot.litLanterns} / ${snapshot.totalLanterns} Fener`;
      for (let i = 0; i < this.lanternDots.length; i++) {
        this.lanternDots[i].classList.toggle('is-lit', i < snapshot.litLanterns);
      }
    }

    if (snapshot.objectiveText !== this.lastObjective) {
      this.lastObjective = snapshot.objectiveText;
      this.objectiveEl.textContent = snapshot.objectiveText;
    }

    if (snapshot.activePrompt !== this.lastPrompt) {
      this.lastPrompt = snapshot.activePrompt;
      if (snapshot.activePrompt && snapshot.phase === 'playing') {
        this.interactLabelEl.textContent = snapshot.activePrompt;
        this.interactEl.hidden = false;
      } else {
        this.interactEl.hidden = true;
      }
    }

    if (snapshot.stopMotion12Fps !== this.lastStopMotion) {
      this.lastStopMotion = snapshot.stopMotion12Fps;
      this.titleStopMotionToggle.checked = snapshot.stopMotion12Fps;
      this.pauseStopMotionToggle.checked = snapshot.stopMotion12Fps;
      this.modePillEl.textContent = snapshot.stopMotion12Fps ? '12 FPS Stop-Motion' : 'Akıcı 60 FPS';
    }

    const showComplete =
      snapshot.phase === 'playing' && snapshot.sliceCompleted && !snapshot.completionDismissed;
    if (showComplete !== this.lastShowComplete) {
      this.lastShowComplete = showComplete;
      this.completeEl.hidden = !showComplete;
    }

    if (this.toastTimerS > 0 && snapshot.phase === 'playing') {
      this.toastTimerS -= dt;
      if (this.toastTimerS <= 0) {
        this.toastEl.hidden = true;
      }
    }

    if (this.perfVisible) {
      this.perfAccumS += dt;
      if (this.perfAccumS >= 0.45) {
        this.perfAccumS = 0;
        const fps = avgFrameMs > 0.01 ? Math.round(1000 / avgFrameMs) : 60;
        this.perfPillEl.textContent = `${fps} FPS · ${avgFrameMs.toFixed(1)} ms`;
      }
    }
  }
}

function requireEl(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required HUD element #${id}`);
  }
  return el;
}
