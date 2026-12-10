import type { QualityPreset } from "../types/arena.ts";

/**
 * Adaptive resolution & render quality governor (inspired by folio-2025's Quality system).
 * Prevents sustained frame lag on laptops/integrated GPUs while preserving crisp fidelity on desktop GPUs.
 */
export class QualityGovernor {
  private preset: QualityPreset = "auto";
  private baseMaxDpr: number;
  private currentDpr: number;
  private emaFrameMs = 16.6;
  private lastAdjustAt = 0;
  private onDprChange: (dpr: number) => void;

  constructor(onDprChange: (dpr: number) => void) {
    this.onDprChange = onDprChange;
    const isMobile = typeof navigator !== "undefined" && /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const rawDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    this.baseMaxDpr = Math.min(rawDpr, isMobile ? 1.0 : 1.25);
    this.currentDpr = this.baseMaxDpr;
  }

  getDpr(): number {
    return this.currentDpr;
  }

  setPreset(preset: QualityPreset): void {
    this.preset = preset;
    const rawDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    if (preset === "high") {
      this.baseMaxDpr = Math.min(rawDpr, 1.35);
      this.applyDpr(this.baseMaxDpr);
    } else if (preset === "perf") {
      this.baseMaxDpr = Math.min(rawDpr, 0.9);
      this.applyDpr(this.baseMaxDpr);
    } else {
      const isMobile = typeof navigator !== "undefined" && /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      this.baseMaxDpr = Math.min(rawDpr, isMobile ? 1.0 : 1.25);
    }
  }

  onResize(): void {
    this.setPreset(this.preset);
  }

  sampleFrame(nowMs: number, wallDtMs: number): void {
    if (this.preset !== "auto") return;
    if (wallDtMs <= 0 || wallDtMs > 500) return;

    this.emaFrameMs = this.emaFrameMs * 0.92 + wallDtMs * 0.08;
    if (nowMs - this.lastAdjustAt < 1800) return;

    if (this.emaFrameMs > 30 && this.currentDpr > 0.78) {
      this.lastAdjustAt = nowMs;
      this.applyDpr(Math.max(0.75, Number((this.currentDpr - 0.15).toFixed(2))));
    } else if (this.emaFrameMs < 15 && this.currentDpr < this.baseMaxDpr) {
      this.lastAdjustAt = nowMs;
      this.applyDpr(Math.min(this.baseMaxDpr, Number((this.currentDpr + 0.1).toFixed(2))));
    }
  }

  private applyDpr(next: number): void {
    if (Math.abs(next - this.currentDpr) < 0.02) return;
    this.currentDpr = next;
    this.onDprChange(next);
  }
}
