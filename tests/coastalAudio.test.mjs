import assert from "node:assert/strict";
import test from "node:test";
import { CoastalAudioEngine } from "../src/engine/coastalAudio.ts";

class FakeParam {
  value = 0;
  calls = [];
  constructor(initial = 0) {
    this.value = initial;
  }
  setValueAtTime(v, t) { this.value = v; this.calls.push(["set", v, t]); }
  linearRampToValueAtTime(v, t) { this.value = v; this.calls.push(["lin", v, t]); }
  exponentialRampToValueAtTime(v, t) { this.value = v; this.calls.push(["exp", v, t]); }
  setTargetAtTime(v, t, tc) { this.value = v; this.calls.push(["target", v, t, tc]); }
}

class FakeNode {
  connections = [];
  connect(target) {
    this.connections.push(target);
    return target;
  }
}

class FakeAudioContext {
  sampleRate = 48000;
  currentTime = 1.0;
  state = "running";
  destination = new FakeNode();
  gains = [];
  filters = [];
  oscillators = [];
  bufferSources = [];

  createGain() {
    const node = Object.assign(new FakeNode(), { gain: new FakeParam(1) });
    this.gains.push(node);
    return node;
  }
  createBiquadFilter() {
    const node = Object.assign(new FakeNode(), {
      type: "lowpass",
      frequency: new FakeParam(350),
      Q: new FakeParam(1),
    });
    this.filters.push(node);
    return node;
  }
  createWaveShaper() {
    return Object.assign(new FakeNode(), { curve: null, oversample: "none" });
  }
  createOscillator() {
    const node = Object.assign(new FakeNode(), {
      type: "sine",
      frequency: new FakeParam(440),
      started: false,
      stopped: false,
      start() { this.started = true; },
      stop() { this.stopped = true; },
    });
    this.oscillators.push(node);
    return node;
  }
  createBuffer(channels, length, sampleRate) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      getChannelData: (ch) => data[ch],
    };
  }
  createBufferSource() {
    const node = Object.assign(new FakeNode(), {
      buffer: null,
      loop: false,
      playbackRate: new FakeParam(1),
      started: false,
      start() { this.started = true; },
    });
    this.bufferSources.push(node);
    return node;
  }
  createStereoPanner() {
    return Object.assign(new FakeNode(), { pan: new FakeParam(0) });
  }
  resume() {
    this.state = "running";
    return Promise.resolve();
  }
  close() {
    return Promise.resolve();
  }
}

test("coastalAudio stays safe when AudioContext is unavailable", () => {
  const prevWindow = globalThis.window;
  try {
    globalThis.window = {};
    const engine = new CoastalAudioEngine();
    engine.unlock();
    engine.updateFrame({
      dt: 1 / 60,
      drivingActive: true,
      paused: false,
      speedMs: 12,
      throttle: true,
      airborne: false,
      gravelIntensity: 0.4,
      waterIntensity: 0.2,
      mudIntensity: 0.3,
      coastProximity: 0.8,
      meadowAmount: 0.5,
    });
    engine.playCollision(0.8, "prop");
    engine.playSplashBurst(0.9, 0.8);
    engine.playClick();
    engine.playEnter("start");
    engine.dispose();
  } finally {
    globalThis.window = prevWindow;
  }
});

test("coastalAudio drives wind, ocean nature, car V8, mud/water splashes, collisions, and enter clicks", () => {
  const prevWindow = globalThis.window;
  let fakeCtx;
  try {
    globalThis.window = {
      AudioContext: class extends FakeAudioContext {
        constructor() {
          super();
          fakeCtx = this;
        }
      },
    };
    const audio = new CoastalAudioEngine();
    audio.unlock();
    assert.ok(fakeCtx);
    // 5 noise loops (wind, surf, meadow, gravel, water, mud = 6) + 3 V8 oscillators
    assert.equal(fakeCtx.bufferSources.length, 6);
    assert.equal(fakeCtx.oscillators.length, 3);

    // Check pink noise buffer seamlessly bounded
    const noiseData = fakeCtx.bufferSources[0].buffer.getChannelData(0);
    assert.ok(noiseData.some((v) => Math.abs(v) > 0.01));

    // Park on intro -> engine silent, wind/surf/nature active
    audio.updateFrame({
      dt: 0.1,
      drivingActive: false,
      paused: false,
      speedMs: 0,
      throttle: false,
      airborne: false,
      gravelIntensity: 0,
      waterIntensity: 0,
      mudIntensity: 0,
      coastProximity: 1,
      meadowAmount: 0.8,
    });
    const windGainNode = fakeCtx.gains[2];
    const engineGainNode = fakeCtx.gains[5];
    const waterGainNode = fakeCtx.gains[10];
    const mudGainNode = fakeCtx.gains[11];
    assert.ok(windGainNode.gain.value > 0.02);
    assert.equal(engineGainNode.gain.value, 0);

    // Fast rally drive through watery mud bog -> engine revs + wind swells + water/mud splash gains active
    audio.updateFrame({
      dt: 0.05,
      drivingActive: true,
      paused: false,
      speedMs: 18,
      throttle: true,
      airborne: false,
      gravelIntensity: 0.6,
      waterIntensity: 0.75,
      mudIntensity: 0.85,
      coastProximity: 0.9,
      meadowAmount: 0.2,
    });
    assert.ok(engineGainNode.gain.value > 0.08);
    assert.ok(waterGainNode.gain.value > 0.1);
    assert.ok(mudGainNode.gain.value > 0.1);
    assert.ok(windGainNode.gain.value > 0.06);

    // Splash burst + heavy/prop collision + UI click & Enter sequence spawn transient voices
    const oscBeforeFx = fakeCtx.oscillators.length;
    const srcBeforeFx = fakeCtx.bufferSources.length;
    audio.playSplashBurst(0.9, 0.85);
    assert.ok(fakeCtx.oscillators.length > oscBeforeFx + 2);
    assert.equal(fakeCtx.bufferSources.length, srcBeforeFx + 1);

    const oscBeforeHit = fakeCtx.oscillators.length;
    audio.playCollision(0.75, "heavy");
    assert.equal(fakeCtx.oscillators.length, oscBeforeHit + 1);

    const oscBeforeClick = fakeCtx.oscillators.length;
    audio.playClick();
    assert.equal(fakeCtx.oscillators.length, oscBeforeClick + 1);

    const oscBeforeEnter = fakeCtx.oscillators.length;
    audio.playEnter("start");
    assert.ok(fakeCtx.oscillators.length >= oscBeforeEnter + 4);

    const oscBeforeReef = fakeCtx.oscillators.length;
    audio.playReefNote(440);
    assert.equal(fakeCtx.oscillators.length, oscBeforeReef + 2);

    // Ambient bird chirp triggers cleanly over time
    const oscBeforeBird = fakeCtx.oscillators.length;
    for (let i = 0; i < 60; i++) {
      audio.updateFrame({
        dt: 0.1,
        drivingActive: true,
        paused: false,
        speedMs: 6,
        throttle: false,
        airborne: false,
        gravelIntensity: 0,
        waterIntensity: 0,
        mudIntensity: 0,
        coastProximity: 0.5,
        meadowAmount: 0.9,
      });
    }
    assert.ok(fakeCtx.oscillators.length > oscBeforeBird);

    // Mute subscription + toggle works cleanly
    let changes = 0;
    const unsub = audio.subscribe(() => { changes++; });
    assert.equal(audio.isMuted(), false);
    assert.equal(audio.toggleMuted(), true);
    assert.equal(audio.isMuted(), true);
    assert.equal(changes, 1);
    assert.equal(fakeCtx.gains[0].gain.value, 0);
    unsub();

    audio.dispose();
  } finally {
    globalThis.window = prevWindow;
  }
});
