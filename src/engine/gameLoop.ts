const MAX_DT_S = 0.05;
const SAMPLE_WINDOW = 30;

export type TickCallback = (dt: number, elapsed: number, avgFrameMs: number) => void;

/**
 * Clean requestAnimationFrame game loop with dt clamping (prevents physics spikes
 * on tab switch) and a zero-allocation rolling frame-time ring buffer.
 */
export class GameLoop {
  private readonly onTick: TickCallback;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedS = 0;
  private running = false;

  private readonly frameSamples = new Float32Array(SAMPLE_WINDOW);
  private sampleIndex = 0;
  private sampleCount = 0;
  private sampleSum = 0;

  constructor(onTick: TickCallback) {
    this.onTick = onTick;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.step);
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public getAverageFrameMs(): number {
    return this.sampleCount > 0 ? this.sampleSum / this.sampleCount : 16.67;
  }

  private readonly step = (now: number): void => {
    if (!this.running) return;

    const rawMs = Math.max(0.1, now - this.lastTimestamp);
    this.lastTimestamp = now;

    // Update rolling ring buffer in O(1) without allocating
    if (this.sampleCount < SAMPLE_WINDOW) {
      this.frameSamples[this.sampleIndex] = rawMs;
      this.sampleSum += rawMs;
      this.sampleCount += 1;
    } else {
      this.sampleSum -= this.frameSamples[this.sampleIndex];
      this.frameSamples[this.sampleIndex] = rawMs;
      this.sampleSum += rawMs;
    }
    this.sampleIndex = (this.sampleIndex + 1) % SAMPLE_WINDOW;

    const dt = Math.min(MAX_DT_S, rawMs / 1000);
    this.elapsedS += dt;

    this.onTick(dt, this.elapsedS, this.getAverageFrameMs());
    this.rafId = requestAnimationFrame(this.step);
  };
}
