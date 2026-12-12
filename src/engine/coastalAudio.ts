export type AudioEnterKind = "start" | "open" | "travel";
export type AudioCollisionKind = "prop" | "heavy";

export interface CoastalAudioTelemetry {
  dt: number;
  drivingActive: boolean;
  paused: boolean;
  speedMs: number;
  throttle: boolean;
  airborne: boolean;
  gravelIntensity: number;
  waterIntensity: number;
  mudIntensity: number;
  coastProximity: number;
  meadowAmount: number;
}

/**
 * Self-contained Web Audio soundscape for the coastal rally island:
 * - Nature layer: ocean shoreline waves, meadow breeze shimmer & periodic songbirds
 * - Wind layer: gentle modulated gusts swelling into airflow rush at speed & jumps
 * - Vehicle layer: warm trophy-truck V8 rumble + gravel/sand roost + off-throttle burble
 * - Wet layer: continuous water/mud wheel churn + instant plunger splash & bubble bursts
 * - Tactile layer: rate-limited collision knocks/thuds + UI clicks & Enter/travel feedback
 */
export class CoastalAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private worldGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Nature & wind nodes
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private surfFilter: BiquadFilterNode | null = null;
  private surfGain: GainNode | null = null;
  private meadowGain: GainNode | null = null;

  // Vehicle nodes
  private engineSubOsc: OscillatorNode | null = null;
  private engineMainOsc: OscillatorNode | null = null;
  private engineHarmOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private gravelFilter: BiquadFilterNode | null = null;
  private gravelGain: GainNode | null = null;

  // Water & mud continuous splash nodes
  private waterFilter: BiquadFilterNode | null = null;
  private waterGain: GainNode | null = null;
  private mudFilter: BiquadFilterNode | null = null;
  private mudGain: GainNode | null = null;

  private muted = false;
  private ready = false;
  private disposed = false;
  private listeners = new Set<() => void>();

  private elapsed = 0;
  private nextBirdAt = 1.6;
  private prevThrottle = false;
  private prevSpeedMs = 0;
  private lastImpactAt = -1000;
  private lastSplashAt = -1000;
  private lastPingAt = -1000;
  private lastClickAt = -1000;

  isMuted(): boolean {
    return this.muted;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  setMuted(mute: boolean): void {
    if (this.muted === mute) return;
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.42, this.ctx.currentTime, 0.05);
    }
    this.emit();
  }

  toggleMuted(): boolean {
    const next = !this.muted;
    this.setMuted(next);
    if (!next) {
      this.unlock();
      this.playClick();
    }
    return next;
  }

  private createPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.095;
        b6 = white * 0.115926;
        data[i] = Math.max(-0.98, Math.min(0.98, sample));
      }
      // Crossfade the final 1024 samples with the start so 4s looping is completely seamless
      const fade = 1024;
      for (let i = 0; i < fade; i++) {
        const t = i / fade;
        const idx = length - fade + i;
        data[idx] = data[idx] * (1 - t) + data[i] * t;
      }
    }
    return buffer;
  }

  private makeLoopingNoise(ctx: AudioContext, rate = 1): AudioBufferSourceNode {
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.playbackRate.value = rate;
    src.start();
    return src;
  }

  private createSaturationCurve(drive = 2.4): Float32Array<ArrayBuffer> {
    const samples = 256;
    const buffer = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
    const curve = new Float32Array(buffer);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((1 + drive) * x) / (1 + drive * Math.abs(x));
    }
    return curve;
  }

  unlock(): void {
    if (this.disposed || typeof window === "undefined") return;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      try {
        const ctx = new AudioCtor();
        this.ctx = ctx;

        const master = ctx.createGain();
        master.gain.value = this.muted ? 0 : 0.42;
        master.connect(ctx.destination);
        this.masterGain = master;

        const worldGain = ctx.createGain();
        worldGain.gain.value = 1;
        worldGain.connect(master);
        this.worldGain = worldGain;

        this.noiseBuffer = this.createPinkNoiseBuffer(ctx);

        // 1. Coastal wind breeze
        const windSrc = this.makeLoopingNoise(ctx, 1.0);
        const windFilter = ctx.createBiquadFilter();
        windFilter.type = "bandpass";
        windFilter.frequency.value = 340;
        windFilter.Q.value = 0.9;
        const windGain = ctx.createGain();
        windGain.gain.value = 0.04;
        windSrc.connect(windFilter);
        windFilter.connect(windGain);
        windGain.connect(worldGain);
        this.windFilter = windFilter;
        this.windGain = windGain;

        // 2. Ocean surf / coastal water lap
        const surfSrc = this.makeLoopingNoise(ctx, 0.85);
        const surfFilter = ctx.createBiquadFilter();
        surfFilter.type = "lowpass";
        surfFilter.frequency.value = 260;
        surfFilter.Q.value = 0.7;
        const surfGain = ctx.createGain();
        surfGain.gain.value = 0.03;
        surfSrc.connect(surfFilter);
        surfFilter.connect(surfGain);
        surfGain.connect(worldGain);
        this.surfFilter = surfFilter;
        this.surfGain = surfGain;

        // 3. Soft meadow leaf rustle / outdoor nature air shimmer
        const meadowSrc = this.makeLoopingNoise(ctx, 1.35);
        const meadowFilter = ctx.createBiquadFilter();
        meadowFilter.type = "bandpass";
        meadowFilter.frequency.value = 3900;
        meadowFilter.Q.value = 1.6;
        const meadowGain = ctx.createGain();
        meadowGain.gain.value = 0.012;
        meadowSrc.connect(meadowFilter);
        meadowFilter.connect(meadowGain);
        meadowGain.connect(worldGain);
        this.meadowGain = meadowGain;

        // 4. Trophy-truck V8 engine voice (silent until entered into the island)
        const engineShaper = ctx.createWaveShaper();
        engineShaper.curve = this.createSaturationCurve(1.8);
        engineShaper.oversample = "2x";

        const engineFilter = ctx.createBiquadFilter();
        engineFilter.type = "lowpass";
        engineFilter.frequency.value = 180;
        engineFilter.Q.value = 1.8;

        const engineGain = ctx.createGain();
        engineGain.gain.value = 0;

        engineShaper.connect(engineFilter);
        engineFilter.connect(engineGain);
        engineGain.connect(worldGain);

        const subOsc = ctx.createOscillator();
        subOsc.type = "triangle";
        subOsc.frequency.value = 36;
        const subLevel = ctx.createGain();
        subLevel.gain.value = 0.55;
        subOsc.connect(subLevel);
        subLevel.connect(engineShaper);

        const mainOsc = ctx.createOscillator();
        mainOsc.type = "sawtooth";
        mainOsc.frequency.value = 72;
        const mainLevel = ctx.createGain();
        mainLevel.gain.value = 0.45;
        mainOsc.connect(mainLevel);
        mainLevel.connect(engineShaper);

        const harmOsc = ctx.createOscillator();
        harmOsc.type = "sawtooth";
        harmOsc.frequency.value = 108;
        const harmLevel = ctx.createGain();
        harmLevel.gain.value = 0.22;
        harmOsc.connect(harmLevel);
        harmLevel.connect(engineShaper);

        subOsc.start();
        mainOsc.start();
        harmOsc.start();

        this.engineSubOsc = subOsc;
        this.engineMainOsc = mainOsc;
        this.engineHarmOsc = harmOsc;
        this.engineFilter = engineFilter;
        this.engineGain = engineGain;

        // 5. Sand & gravel tire roost loop
        const gravelSrc = this.makeLoopingNoise(ctx, 1.15);
        const gravelFilter = ctx.createBiquadFilter();
        gravelFilter.type = "bandpass";
        gravelFilter.frequency.value = 780;
        gravelFilter.Q.value = 1.25;
        const gravelGain = ctx.createGain();
        gravelGain.gain.value = 0;
        gravelSrc.connect(gravelFilter);
        gravelFilter.connect(gravelGain);
        gravelGain.connect(worldGain);
        this.gravelFilter = gravelFilter;
        this.gravelGain = gravelGain;

        // 6. Lagoon water spray & mud churn continuous splash loops
        const waterSrc = this.makeLoopingNoise(ctx, 1.42);
        const waterFilter = ctx.createBiquadFilter();
        waterFilter.type = "bandpass";
        waterFilter.frequency.value = 1150;
        waterFilter.Q.value = 1.35;
        const waterGain = ctx.createGain();
        waterGain.gain.value = 0;
        waterSrc.connect(waterFilter);
        waterFilter.connect(waterGain);
        waterGain.connect(worldGain);
        this.waterFilter = waterFilter;
        this.waterGain = waterGain;

        const mudSrc = this.makeLoopingNoise(ctx, 0.72);
        const mudFilter = ctx.createBiquadFilter();
        mudFilter.type = "bandpass";
        mudFilter.frequency.value = 460;
        mudFilter.Q.value = 1.5;
        const mudGain = ctx.createGain();
        mudGain.gain.value = 0;
        mudSrc.connect(mudFilter);
        mudFilter.connect(mudGain);
        mudGain.connect(worldGain);
        this.mudFilter = mudFilter;
        this.mudGain = mudGain;

        this.ready = true;
      } catch {
        this.ready = false;
      }
    }

    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  private playBirdChirp(): void {
    if (!this.ready || !this.ctx || !this.worldGain || this.muted || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    const baseFreq = 2050 + Math.random() * 1150;
    const notes = 2 + Math.floor(Math.random() * 2);

    let out: AudioNode = this.worldGain;
    if (typeof this.ctx.createStereoPanner === "function") {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.random() * 1.4 - 0.7;
      panner.connect(this.worldGain);
      out = panner;
    }

    for (let i = 0; i < notes; i++) {
      const start = now + i * (0.095 + Math.random() * 0.045);
      const dur = 0.065 + Math.random() * 0.045;
      const f0 = baseFreq * (1 + i * 0.12 + (Math.random() - 0.5) * 0.08);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f0, start);
      osc.frequency.exponentialRampToValueAtTime(f0 * (1.16 + Math.random() * 0.14), start + dur * 0.55);
      osc.frequency.exponentialRampToValueAtTime(f0 * 0.94, start + dur);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.026 + Math.random() * 0.012, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    }
  }

  private playExhaustBurble(): void {
    if (!this.ready || !this.ctx || !this.worldGain || this.muted || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.075;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(92 - i * 16, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.06);
      gain.gain.setValueAtTime(0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
      osc.connect(gain);
      gain.connect(this.worldGain);
      osc.start(t);
      osc.stop(t + 0.075);
    }
  }

  updateFrame(tel: CoastalAudioTelemetry): void {
    if (!this.ready || !this.ctx || this.disposed) return;
    const dt = Math.max(0, Math.min(0.1, tel.dt));
    this.elapsed += dt;

    const now = this.ctx.currentTime;
    const running = !this.muted && this.ctx.state === "running";
    const worldScale = tel.paused ? 0.32 : 1;

    if (this.worldGain) {
      this.worldGain.gain.setTargetAtTime(running ? worldScale : 0, now, 0.06);
    }

    const speedRatio = Math.min(1, tel.speedMs / 24);

    // 1. Gentle coastal wind breeze + high-speed/airborne wind rush
    if (this.windFilter && this.windGain) {
      const gust = 0.5 + 0.35 * Math.sin(this.elapsed * 0.55) + 0.15 * Math.sin(this.elapsed * 1.23);
      const speedRush = tel.drivingActive ? speedRatio * (tel.airborne ? 0.78 : 0.45) : 0;
      const windLevel = 0.028 + gust * 0.034 + speedRush * 0.095;
      const windHz = 230 + gust * 250 + speedRush * 680;
      this.windGain.gain.setTargetAtTime(windLevel, now, 0.14);
      this.windFilter.frequency.setTargetAtTime(windHz, now, 0.16);
    }

    // 2. Ocean shoreline wave cycle scaled gently by distance to water
    if (this.surfFilter && this.surfGain) {
      const wave = 0.5 + 0.5 * Math.sin(this.elapsed * 0.82);
      const waveSmooth = wave * wave;
      const coastWeight = 0.32 + 0.68 * Math.max(0, Math.min(1, tel.coastProximity));
      this.surfGain.gain.setTargetAtTime((0.022 + waveSmooth * 0.055) * coastWeight, now, 0.18);
      this.surfFilter.frequency.setTargetAtTime(160 + waveSmooth * 250, now, 0.2);
    }

    // 3. Meadow breeze rustle
    if (this.meadowGain) {
      const breeze = 0.6 + 0.4 * Math.sin(this.elapsed * 0.9 + 1.4);
      const meadowWeight = Math.max(0.25, Math.min(1, tel.meadowAmount));
      this.meadowGain.gain.setTargetAtTime(0.008 * breeze * meadowWeight, now, 0.16);
    }

    // Periodic ambient songbirds
    if (running && !tel.paused && this.elapsed >= this.nextBirdAt) {
      this.playBirdChirp();
      this.nextBirdAt = this.elapsed + 3.2 + Math.random() * 5.2;
    }

    // 4. Trophy truck V8 note + sand roost
    if (this.engineSubOsc && this.engineMainOsc && this.engineHarmOsc && this.engineFilter && this.engineGain) {
      if (!tel.drivingActive || tel.paused) {
        this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      } else {
        const revBoost = tel.airborne ? 0.28 : tel.throttle ? 0.18 : 0;
        const gearCycle = speedRatio > 0.08 ? (speedRatio * 3.1) % 1 : speedRatio;
        const rpmNorm = Math.min(1, speedRatio * 0.72 + gearCycle * 0.14 + revBoost);
        const hz = 44 + rpmNorm * 78;
        this.engineSubOsc.frequency.setTargetAtTime(hz * 0.5, now, 0.055);
        this.engineMainOsc.frequency.setTargetAtTime(hz, now, 0.055);
        this.engineHarmOsc.frequency.setTargetAtTime(hz * 1.498, now, 0.055);
        this.engineFilter.frequency.setTargetAtTime(155 + rpmNorm * 560 + (tel.throttle ? 120 : 0), now, 0.065);
        this.engineGain.gain.setTargetAtTime(0.065 + rpmNorm * 0.095 + (tel.throttle ? 0.032 : 0), now, 0.075);

        if (this.prevThrottle && !tel.throttle && this.prevSpeedMs > 11 && !tel.airborne) {
          this.playExhaustBurble();
        }
      }
      this.prevThrottle = tel.throttle;
      this.prevSpeedMs = tel.speedMs;
    }

    if (this.gravelFilter && this.gravelGain) {
      const gravel = !tel.drivingActive || tel.paused || tel.airborne ? 0 : Math.max(0, Math.min(1, tel.gravelIntensity));
      this.gravelGain.gain.setTargetAtTime(gravel * 0.13, now, 0.05);
      this.gravelFilter.frequency.setTargetAtTime(520 + gravel * 560 + speedRatio * 240, now, 0.06);
    }

    // 5. Continuous water & mud splash churn while driving wet terrain
    if (this.waterFilter && this.waterGain) {
      const water = !tel.drivingActive || tel.paused || tel.airborne ? 0 : Math.max(0, Math.min(1, tel.waterIntensity));
      const wobble = 1 + 0.16 * Math.sin(this.elapsed * 21);
      this.waterGain.gain.setTargetAtTime(water * 0.18, now, 0.04);
      this.waterFilter.frequency.setTargetAtTime((820 + water * 640 + speedRatio * 360) * wobble, now, 0.05);
    }

    if (this.mudFilter && this.mudGain) {
      const mud = !tel.drivingActive || tel.paused || tel.airborne ? 0 : Math.max(0, Math.min(1, tel.mudIntensity));
      const squelch = 1 + 0.24 * Math.sin(this.elapsed * 16.5);
      this.mudGain.gain.setTargetAtTime(mud * 0.17, now, 0.045);
      this.mudFilter.frequency.setTargetAtTime((330 + mud * 260 + speedRatio * 140) * squelch, now, 0.05);
    }
  }

  playSplashBurst(strength = 0.8, watery = 0.7): void {
    if (!this.ready || !this.ctx || !this.worldGain || !this.noiseBuffer || this.muted || this.ctx.state !== "running") {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastSplashAt < 140) return;
    this.lastSplashAt = nowMs;

    const now = this.ctx.currentTime;
    const s = Math.max(0.25, Math.min(1.2, strength));
    const w = Math.max(0, Math.min(1, watery));

    // Wet plunge thud
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = "sine";
    subOsc.frequency.setValueAtTime(105 - (1 - w) * 24, now);
    subOsc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    subGain.gain.setValueAtTime(0.14 * s, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    subOsc.connect(subGain);
    subGain.connect(this.worldGain);
    subOsc.start(now);
    subOsc.stop(now + 0.22);

    // Foaming spray burst
    const spraySrc = this.ctx.createBufferSource();
    spraySrc.buffer = this.noiseBuffer;
    const sprayFilter = this.ctx.createBiquadFilter();
    sprayFilter.type = "bandpass";
    sprayFilter.frequency.setValueAtTime(620 + w * 920, now);
    sprayFilter.frequency.exponentialRampToValueAtTime(320 + w * 480, now + 0.42);
    sprayFilter.Q.value = 1.1;
    const sprayGain = this.ctx.createGain();
    sprayGain.gain.setValueAtTime(0.001, now);
    sprayGain.gain.linearRampToValueAtTime(0.24 * s, now + 0.014);
    sprayGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);
    spraySrc.connect(sprayFilter);
    sprayFilter.connect(sprayGain);
    sprayGain.connect(this.worldGain);
    spraySrc.start(now, Math.random() * 1.5, 0.5);

    // Rising droplet / mud bubble pops
    const pops = 3 + Math.floor(s * 2);
    for (let i = 0; i < pops; i++) {
      const t = now + 0.04 + i * (0.042 + Math.random() * 0.03);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const baseHz = (240 + w * 210) + Math.random() * 180;
      osc.type = "sine";
      osc.frequency.setValueAtTime(baseHz, t);
      osc.frequency.exponentialRampToValueAtTime(baseHz * 1.95, t + 0.055);
      gain.gain.setValueAtTime(0.032 * s, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      osc.connect(gain);
      gain.connect(this.worldGain);
      osc.start(t);
      osc.stop(t + 0.07);
    }
  }

  playCollision(strength = 0.7, kind: AudioCollisionKind = "prop"): void {
    if (!this.ready || !this.ctx || !this.worldGain || this.muted || this.ctx.state !== "running") return;
    const nowMs = performance.now();
    if (nowMs - this.lastImpactAt < 72) return;
    this.lastImpactAt = nowMs;

    const now = this.ctx.currentTime;
    const s = Math.max(0.18, Math.min(1.4, strength));
    const heavy = kind === "heavy";

    // Low impact thump / chassis bump
    const thudOsc = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thudOsc.type = heavy ? "triangle" : "sine";
    thudOsc.frequency.setValueAtTime(heavy ? 115 + s * 28 : 168 + s * 45, now);
    thudOsc.frequency.exponentialRampToValueAtTime(heavy ? 30 : 48, now + (heavy ? 0.16 : 0.10));
    thudGain.gain.setValueAtTime((heavy ? 0.24 : 0.16) * Math.min(1.1, s), now);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + (heavy ? 0.18 : 0.12));
    thudOsc.connect(thudGain);
    thudGain.connect(this.worldGain);
    thudOsc.start(now);
    thudOsc.stop(now + 0.2);

    // Crisp contact knock transient
    if (this.noiseBuffer) {
      const hitSrc = this.ctx.createBufferSource();
      hitSrc.buffer = this.noiseBuffer;
      const hitFilter = this.ctx.createBiquadFilter();
      hitFilter.type = "bandpass";
      hitFilter.frequency.value = heavy ? 420 : 960;
      hitFilter.Q.value = heavy ? 1.0 : 2.1;
      const hitGain = this.ctx.createGain();
      hitGain.gain.setValueAtTime(0.12 * Math.min(1, s), now);
      hitGain.gain.exponentialRampToValueAtTime(0.0001, now + (heavy ? 0.11 : 0.07));
      hitSrc.connect(hitFilter);
      hitFilter.connect(hitGain);
      hitGain.connect(this.worldGain);
      hitSrc.start(now, Math.random() * 1.5, 0.14);
    }
  }

  playReefNote(frequency: number): void {
    if (!this.ready || !this.ctx || !this.worldGain || this.muted || this.ctx.state !== "running") return;
    const ctx = this.ctx, now = ctx.currentTime;
    // A short fourth harmonic gives the wooden bar its struck attack.
    for (const [ratio, volume, decay] of [[1, 0.31, 0.52], [4, 0.075, 0.13]]) {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.value = frequency * ratio;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      osc.connect(gain);
      gain.connect(this.worldGain);
      osc.start(now);
      osc.stop(now + decay + 0.01);
    }
  }

  playClick(): void {
    this.unlock();
    if (!this.ready || !this.ctx || !this.masterGain || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastClickAt < 32) return;
    this.lastClickAt = nowMs;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.032);
    gain.gain.setValueAtTime(0.10, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.042);
  }

  playEnter(kind: AudioEnterKind = "open"): void {
    this.unlock();
    if (!this.ready || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Tactile confirm switch
    const clickOsc = this.ctx.createOscillator();
    const clickGain = this.ctx.createGain();
    clickOsc.type = "triangle";
    clickOsc.frequency.setValueAtTime(760, now);
    clickOsc.frequency.exponentialRampToValueAtTime(280, now + 0.038);
    clickGain.gain.setValueAtTime(0.12, now);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);
    clickOsc.connect(clickGain);
    clickGain.connect(this.masterGain);
    clickOsc.start(now);
    clickOsc.stop(now + 0.048);

    const notes = kind === "start" ? [329.63, 440, 659.25] : kind === "travel" ? [440, 587.33, 880] : [493.88, 659.25];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.055;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.095, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.24);
    });

    if (kind === "start" || kind === "travel") {
      if (this.noiseBuffer) {
        const whoosh = this.ctx.createBufferSource();
        whoosh.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(320, now);
        filter.frequency.exponentialRampToValueAtTime(1450, now + 0.28);
        filter.Q.value = 1.4;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.14, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
        whoosh.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        whoosh.start(now, 0.2, 0.4);
      }
    }
  }

  playZonePing(): void {
    if (!this.ready || !this.ctx || !this.masterGain || this.muted || this.ctx.state !== "running") return;
    const nowMs = performance.now();
    if (nowMs - this.lastPingAt < 650) return;
    this.lastPingAt = nowMs;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(659.25, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.05, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  silenceDriving(): void {
    if (!this.ready || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, now, 0.04);
    this.gravelGain?.gain.setTargetAtTime(0, now, 0.04);
    this.waterGain?.gain.setTargetAtTime(0, now, 0.04);
    this.mudGain?.gain.setTargetAtTime(0, now, 0.04);
  }

  dispose(): void {
    this.disposed = true;
    this.ready = false;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const coastalAudio = new CoastalAudioEngine();
