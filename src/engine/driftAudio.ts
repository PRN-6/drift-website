/**
 * 100% procedural Web Audio synthesizer for our White-Studio Drift Proving Ground.
 * Zero external MP3 dependencies: synthesizes twin-turbo exhaust note, tire slip screech,
 * impact thuds, and checkpoint telemetry chimes with automatic gesture unlock and instant mute.
 */
export class DriftAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private muted = false;
  private ready = false;
  private lastImpactAt = 0;
  private lastAirChimeAt = 0;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0.0 : 0.34, this.ctx.currentTime, 0.05);
    }
  }

  /** Must be called on a user key/pointer gesture to resume WebAudio safely. */
  unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      try {
        const ctx = new AudioCtor();
        this.ctx = ctx;

        const master = ctx.createGain();
        master.gain.value = this.muted ? 0.0 : 0.34;
        master.connect(ctx.destination);
        this.masterGain = master;

        // Sport inline-6 exhaust synth (sawtooth + sub triangle through warm lowpass filter)
        const engineFilter = ctx.createBiquadFilter();
        engineFilter.type = "lowpass";
        engineFilter.frequency.value = 185;
        engineFilter.Q.value = 2.2;

        const engineGain = ctx.createGain();
        engineGain.gain.value = 0.025;
        engineFilter.connect(engineGain);
        engineGain.connect(master);

        const oscA = ctx.createOscillator();
        oscA.type = "sawtooth";
        oscA.frequency.value = 54;
        oscA.connect(engineFilter);

        const oscB = ctx.createOscillator();
        oscB.type = "triangle";
        oscB.frequency.value = 27;
        oscB.connect(engineFilter);

        oscA.start();
        oscB.start();

        this.engineOscA = oscA;
        this.engineOscB = oscB;
        this.engineFilter = engineFilter;
        this.engineGain = engineGain;

        // Synthesized tire screech noise loop (filtered white noise scaled by drift slip)
        const noiseLen = ctx.sampleRate * 2;
        const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
        const chan = noiseBuf.getChannelData(0);
        for (let i = 0; i < noiseLen; i++) {
          chan[i] = Math.random() * 2 - 1;
        }
        const noiseSrc = ctx.createBufferSource();
        noiseSrc.buffer = noiseBuf;
        noiseSrc.loop = true;

        const tireFilter = ctx.createBiquadFilter();
        tireFilter.type = "bandpass";
        tireFilter.frequency.value = 1280;
        tireFilter.Q.value = 5.4;

        const tireGain = ctx.createGain();
        tireGain.gain.value = 0.0;

        noiseSrc.connect(tireFilter);
        tireFilter.connect(tireGain);
        tireGain.connect(master);
        noiseSrc.start();

        this.tireFilter = tireFilter;
        this.tireGain = tireGain;
        this.ready = true;
      } catch {
        this.ready = false;
      }
    }

    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  updateVehicle(speedKmh: number, smokeIntensity: number, throttle: boolean, airborne: boolean): void {
    if (!this.ready || !this.ctx || !this.engineOscA || !this.engineOscB || !this.engineFilter || !this.engineGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const speedRatio = Math.min(1, speedKmh / 155);
    const revBoost = airborne ? 0.25 : throttle ? 0.18 : 0.0;
    const baseHz = 46 + speedRatio * 108 + revBoost * 36;

    this.engineOscA.frequency.setTargetAtTime(baseHz, now, 0.06);
    this.engineOscB.frequency.setTargetAtTime(baseHz * 0.5, now, 0.06);
    this.engineFilter.frequency.setTargetAtTime(160 + speedRatio * 540 + (throttle ? 140 : 0), now, 0.07);
    this.engineGain.gain.setTargetAtTime(
      this.muted ? 0 : 0.045 + speedRatio * 0.095 + (throttle ? 0.035 : 0),
      now,
      0.08
    );

    if (this.tireGain && this.tireFilter) {
      const screech = airborne ? 0 : Math.max(0, Math.min(1, smokeIntensity));
      this.tireGain.gain.setTargetAtTime(screech * 0.14, now, 0.04);
      this.tireFilter.frequency.setTargetAtTime(1120 + screech * 520 + speedRatio * 220, now, 0.05);
    }
  }

  playImpact(strength = 1.0): void {
    if (!this.ready || !this.ctx || !this.masterGain || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastImpactAt < 90) return;
    this.lastImpactAt = nowMs;

    const now = this.ctx.currentTime;
    const clamped = Math.max(0.2, Math.min(1.4, strength));

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(130 + clamped * 45, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.14);

    gain.gain.setValueAtTime(0.16 * clamped, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playAirLaunch(): void {
    if (!this.ready || !this.ctx || !this.masterGain || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastAirChimeAt < 1200) return;
    this.lastAirChimeAt = nowMs;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.24);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playChime(pitch = 587.33, twoNote = false): void {
    if (!this.ready || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const triggerNote = (freq: number, delay: number, dur: number) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + delay);
      gain.gain.setValueAtTime(0.001, now + delay);
      gain.gain.linearRampToValueAtTime(0.11, now + delay + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    };
    triggerNote(pitch, 0, 0.16);
    if (twoNote) {
      triggerNote(pitch * 1.334, 0.09, 0.24);
    }
  }

  dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.ready = false;
    }
  }
}
