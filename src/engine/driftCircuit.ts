import * as THREE from "three";
import type { CircuitGateDef, CircuitPhase, ObstacleOBB } from "../types/arena.ts";

const BEST_STORAGE_KEY = "prinson_drift_circuit_best_v1";

interface BestRecord {
  bestLapMs: number | null;
  bestDriftPts: number;
}

function loadBestRecord(): BestRecord {
  if (typeof window === "undefined") return { bestLapMs: null, bestDriftPts: 0 };
  try {
    const raw = localStorage.getItem(BEST_STORAGE_KEY);
    if (!raw) return { bestLapMs: null, bestDriftPts: 0 };
    const parsed = JSON.parse(raw) as Partial<BestRecord>;
    return {
      bestLapMs: typeof parsed.bestLapMs === "number" && parsed.bestLapMs > 0 ? parsed.bestLapMs : null,
      bestDriftPts: typeof parsed.bestDriftPts === "number" ? parsed.bestDriftPts : 0,
    };
  } catch {
    return { bestLapMs: null, bestDriftPts: 0 };
  }
}

function saveBestRecord(rec: BestRecord): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(BEST_STORAGE_KEY, JSON.stringify(rec));
  } catch {}
}

export const CIRCUIT_WAYPOINTS: ReadonlyArray<{ x: number; z: number }> = [
  { x: 28, z: 46 },  // Gate 0: Start/Finish (South Rally Bend, clear of Zone 01)
  { x: 74, z: -18 }, // Gate 1: East Meadow Sweeper (clear of About & Work)
  { x: 50, z: -68 }, // Gate 2: North-East Socials Bend
  { x: 10, z: -70 }, // Gate 3: North Rally Backstretch
  { x: -38, z: -88 },// Gate 4: North-West Contact Loop
  { x: -65, z: -36 },// Gate 5: West Pines Hairpin (clear of Stack)
  { x: -66, z: 24 }, // Gate 6: West Parking Sweeper (clear of Paddock & Cubes)
];

export const CIRCUIT_GATES: CircuitGateDef[] = CIRCUIT_WAYPOINTS.map((pt, i) => {
  const next = CIRCUIT_WAYPOINTS[(i + 1) % CIRCUIT_WAYPOINTS.length];
  return {
    index: i,
    x: pt.x,
    z: pt.z,
    heading: Math.atan2(next.x - pt.x, next.z - pt.z),
    halfWidth: 5.4,
  };
});

export interface CircuitTelemetryUpdate {
  phase: CircuitPhase;
  nearStart: boolean;
  elapsedMs: number;
  currentGate: number;
  totalGates: number;
  driftPoints: number;
  bestLapMs: number | null;
  bestDriftPts: number;
  countdownStep: number; // 3, 2, 1, 0(GO)
}

export interface CircuitCallbacks {
  onStartCountdown?: () => void;
  onGo?: () => void;
  onCheckpoint?: (gateIdx: number, total: number) => void;
  onFinish?: (lapMs: number, driftPts: number, isNewBest: boolean) => void;
}

/**
 * Original White-Studio Gymkhana Timed Drift Circuit (Zone 11) with start gantry,
 * active-gate beacon highlighting, flying-lap or standing countdown starts, and drift multiplier scoring.
 */
export class DriftCircuitSystem {
  readonly group = new THREE.Group();
  readonly gates = CIRCUIT_GATES;

  private phase: CircuitPhase = "idle";
  private countdownTimer = 0;
  private countdownStep = 3;
  private elapsedMs = 0;
  private nextGateIdx = 1;
  private driftPoints = 0;
  private best = loadBestRecord();

  private lightBulbs: THREE.MeshBasicMaterial[] = [];
  private activeBeacon: THREE.Group;
  private activeRingMat: THREE.MeshBasicMaterial;
  private startPadRingMat: THREE.MeshBasicMaterial;
  private lastGatePassAt = 0;
  private wasInsideStart = false;

  constructor(scene: THREE.Scene, obstacles: ObstacleOBB[]) {
    this.group.name = "GymkhanaDriftCircuit";

    // 1. Sleek continuous closed dashed racing line on white studio floor (1 single mesh!)
    const curvePts = CIRCUIT_WAYPOINTS.map((p) => new THREE.Vector3(p.x, 0.011, p.z));
    const spline = new THREE.CatmullRomCurve3(curvePts, true, "catmullrom", 0.45);
    const segs = 140;
    const sampled = spline.getSpacedPoints(segs);
    const trackPositions: number[] = [];
    const trackUvs: number[] = [];
    const halfRibbon = 0.24;

    for (let i = 0; i < sampled.length - 1; i++) {
      // Leave small crisp dash gaps every 3rd segment for clean motorsport telemetry aesthetic
      if (i % 3 === 2) continue;
      const a = sampled[i];
      const b = sampled[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.max(0.001, Math.hypot(dx, dz));
      const nx = (-dz / len) * halfRibbon;
      const nz = (dx / len) * halfRibbon;

      trackPositions.push(
        a.x - nx, 0.011, a.z - nz,
        a.x + nx, 0.011, a.z + nz,
        b.x - nx, 0.011, b.z - nz,
        a.x + nx, 0.011, a.z + nz,
        b.x + nx, 0.011, b.z + nz,
        b.x - nx, 0.011, b.z - nz
      );
      trackUvs.push(0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1);
    }

    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute("position", new THREE.Float32BufferAttribute(trackPositions, 3));
    ribbonGeo.setAttribute("uv", new THREE.Float32BufferAttribute(trackUvs, 2));
    const ribbonMat = new THREE.MeshBasicMaterial({
      color: 0x1e293b,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      side: THREE.DoubleSide,
    });
    const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbonMesh.matrixAutoUpdate = false;
    ribbonMesh.updateMatrix();
    ribbonMesh.renderOrder = 1;
    this.group.add(ribbonMesh);

    // 2. Subtle gate threshold ground strips & static dark graphite side markers
    const postMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    const redMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
    const gateStripMat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const gateStripGeo = new THREE.PlaneGeometry(10.8, 0.65);
    gateStripGeo.rotateX(-Math.PI / 2);
    const pylonGeo = new THREE.BoxGeometry(0.42, 2.2, 0.42);
    const capGeo = new THREE.BoxGeometry(0.48, 0.36, 0.48);

    for (const g of CIRCUIT_GATES) {
      const strip = new THREE.Mesh(gateStripGeo, gateStripMat);
      strip.position.set(g.x, 0.012, g.z);
      strip.rotation.y = g.heading;
      strip.matrixAutoUpdate = false;
      strip.updateMatrix();
      this.group.add(strip);

      const cosH = Math.cos(g.heading);
      const sinH = Math.sin(g.heading);
      for (const sideSign of [-1, 1] as const) {
        const px = g.x + sideSign * (g.halfWidth + 0.45) * cosH;
        const pz = g.z - sideSign * (g.halfWidth + 0.45) * sinH;

        const post = new THREE.Mesh(pylonGeo, postMat);
        post.position.set(px, 1.1, pz);
        post.rotation.y = g.heading;
        post.matrixAutoUpdate = false;
        post.updateMatrix();
        this.group.add(post);

        const cap = new THREE.Mesh(capGeo, g.index === 0 ? redMat : postMat);
        cap.position.set(px, 2.38, pz);
        cap.rotation.y = g.heading;
        cap.matrixAutoUpdate = false;
        cap.updateMatrix();
        this.group.add(cap);

        obstacles.push({
          x: px,
          z: pz,
          heading: g.heading,
          hx: 0.32,
          hz: 0.32,
          active: true,
          aiKeepOut: true,
        });
      }
    }

    // 3. Start / Finish Gantry Overhead Arch & Countdown Lights at Gate 0
    const g0 = CIRCUIT_GATES[0];
    const gantry = new THREE.Group();
    gantry.position.set(g0.x, 0, g0.z);
    gantry.rotation.y = g0.heading;

    const pillarGeo = new THREE.BoxGeometry(0.5, 4.6, 0.5);
    for (const sideSign of [-1, 1] as const) {
      const pillar = new THREE.Mesh(pillarGeo, postMat);
      pillar.position.set(sideSign * (g0.halfWidth + 0.45), 2.3, 0);
      pillar.castShadow = true;
      gantry.add(pillar);
    }
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry((g0.halfWidth + 0.7) * 2, 0.72, 0.65), postMat);
    crossBeam.position.set(0, 4.65, 0);
    crossBeam.castShadow = true;
    gantry.add(crossBeam);

    // Three telemetry signal bulbs on front & rear faces of gantry
    const bulbGeo = new THREE.SphereGeometry(0.22, 10, 8);
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x334155 });
      this.lightBulbs.push(mat);
      const bulb = new THREE.Mesh(bulbGeo, mat);
      bulb.position.set((i - 1) * 1.15, 4.65, 0);
      bulb.scale.set(1, 1, 1.85);
      gantry.add(bulb);
    }

    // Ground Start trigger pad highlight ring
    const startPadGeo = new THREE.RingGeometry(2.8, 3.25, 28);
    startPadGeo.rotateX(-Math.PI / 2);
    this.startPadRingMat = new THREE.MeshBasicMaterial({
      color: 0xdc2626,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const startPadRing = new THREE.Mesh(startPadGeo, this.startPadRingMat);
    startPadRing.position.set(0, 0.015, 0);
    gantry.add(startPadRing);
    this.group.add(gantry);

    // 4. Shared Next-Checkpoint Active Gate Marker (1 moving helper placed at nextGateIdx!)
    this.activeBeacon = new THREE.Group();
    const chevronPlane = new THREE.RingGeometry(4.4, 5.15, 24);
    chevronPlane.rotateX(-Math.PI / 2);
    this.activeRingMat = new THREE.MeshBasicMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const targetRing = new THREE.Mesh(chevronPlane, this.activeRingMat);
    targetRing.position.y = 0.022;
    this.activeBeacon.add(targetRing);

    const sideGlowGeo = new THREE.BoxGeometry(0.18, 3.1, 0.18);
    const sideGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    for (const sx of [-5.85, 5.85]) {
      const bar = new THREE.Mesh(sideGlowGeo, sideGlowMat);
      bar.position.set(sx, 1.55, 0);
      this.activeBeacon.add(bar);
    }
    this.placeBeaconAtGate(1);
    this.activeBeacon.visible = false;
    this.group.add(this.activeBeacon);

    scene.add(this.group);
  }

  private placeBeaconAtGate(gateIdx: number): void {
    const g = CIRCUIT_GATES[gateIdx % CIRCUIT_GATES.length];
    this.activeBeacon.position.set(g.x, 0, g.z);
    this.activeBeacon.rotation.y = g.heading;
    this.activeRingMat.color.setHex(gateIdx === 0 ? 0xdc2626 : 0x0284c7);
  }

  private setLightColors(c0: number, c1: number, c2: number): void {
    this.lightBulbs[0]?.color.setHex(c0);
    this.lightBulbs[1]?.color.setHex(c1);
    this.lightBulbs[2]?.color.setHex(c2);
  }

  triggerStart(standingCountdown = true, cb?: CircuitCallbacks): void {
    this.elapsedMs = 0;
    this.driftPoints = 0;
    this.nextGateIdx = 1;
    this.lastGatePassAt = performance.now();
    this.placeBeaconAtGate(1);
    this.activeBeacon.visible = true;

    if (standingCountdown) {
      this.phase = "countdown";
      this.countdownTimer = 0;
      this.countdownStep = 3;
      this.setLightColors(0xef4444, 0x334155, 0x334155);
      cb?.onStartCountdown?.();
    } else {
      this.phase = "running";
      this.countdownStep = 0;
      this.setLightColors(0x10b981, 0x10b981, 0x10b981);
      cb?.onGo?.();
    }
  }

  reset(): void {
    this.phase = "idle";
    this.elapsedMs = 0;
    this.driftPoints = 0;
    this.nextGateIdx = 1;
    this.activeBeacon.visible = false;
    this.wasInsideStart = false;
    this.setLightColors(0x334155, 0x334155, 0x334155);
  }

  update(
    dt: number,
    timeSec: number,
    carPos: THREE.Vector3,
    speedKmh: number,
    yawDeg: number,
    isDrifting: boolean,
    cb?: CircuitCallbacks
  ): CircuitTelemetryUpdate {
    const g0 = CIRCUIT_GATES[0];
    const distStart = Math.hypot(carPos.x - g0.x, carPos.z - g0.z);
    const nearStart = distStart <= 7.2;

    if (this.phase === "idle" || this.phase === "finished") {
      this.startPadRingMat.opacity = nearStart
        ? 0.78 + 0.18 * Math.sin(timeSec * 5.0)
        : 0.30 + 0.14 * Math.sin(timeSec * 2.2);

      // Flying lap auto-start when tearing cleanly through Start Gate at speed!
      if (nearStart && !this.wasInsideStart && speedKmh > 18) {
        this.wasInsideStart = true;
        this.triggerStart(false, cb);
      } else if (!nearStart) {
        this.wasInsideStart = false;
      }
    } else if (this.phase === "countdown") {
      this.countdownTimer += dt;
      const step = this.countdownTimer < 0.38 ? 3 : this.countdownTimer < 0.76 ? 2 : this.countdownTimer < 1.12 ? 1 : 0;
      if (step !== this.countdownStep) {
        this.countdownStep = step;
        if (step === 2) {
          this.setLightColors(0xef4444, 0xf59e0b, 0x334155);
          cb?.onStartCountdown?.();
        } else if (step === 1) {
          this.setLightColors(0xef4444, 0xf59e0b, 0xf59e0b);
          cb?.onStartCountdown?.();
        } else if (step === 0) {
          this.phase = "running";
          this.setLightColors(0x10b981, 0x10b981, 0x10b981);
          cb?.onGo?.();
        }
      }
    } else if (this.phase === "running") {
      this.elapsedMs += dt * 1000;
      if (isDrifting && speedKmh > 10) {
        this.driftPoints += Math.round((speedKmh * Math.min(48, Math.abs(yawDeg)) * dt) * 0.28);
      }

      const targetGate = CIRCUIT_GATES[this.nextGateIdx];
      const dx = carPos.x - targetGate.x;
      const dz = carPos.z - targetGate.z;
      const cosH = Math.cos(targetGate.heading);
      const sinH = Math.sin(targetGate.heading);
      // Transform car into gate local coordinates: localX lateral across gate, localZ along gate travel
      const localX = dx * cosH - dz * sinH;
      const localZ = dx * sinH + dz * cosH;

      const nowMs = performance.now();
      if (Math.abs(localX) <= targetGate.halfWidth + 1.0 && Math.abs(localZ) <= 3.6 && nowMs - this.lastGatePassAt > 500) {
        this.lastGatePassAt = nowMs;
        if (this.nextGateIdx === 0) {
          // Completed full circuit lap!
          this.phase = "finished";
          this.activeBeacon.visible = false;
          this.wasInsideStart = true;
          const finalMs = Math.round(this.elapsedMs);
          const isNewBest = this.best.bestLapMs === null || finalMs < this.best.bestLapMs;
          if (isNewBest) this.best.bestLapMs = finalMs;
          if (this.driftPoints > this.best.bestDriftPts) this.best.bestDriftPts = this.driftPoints;
          saveBestRecord(this.best);
          this.setLightColors(0x38bdf8, 0x38bdf8, 0x38bdf8);
          cb?.onFinish?.(finalMs, this.driftPoints, isNewBest);
        } else {
          const passed = this.nextGateIdx;
          this.nextGateIdx = (this.nextGateIdx + 1) % CIRCUIT_GATES.length;
          this.placeBeaconAtGate(this.nextGateIdx);
          cb?.onCheckpoint?.(passed, CIRCUIT_GATES.length - 1);
        }
      }
    }

    if (this.activeBeacon.visible) {
      this.activeRingMat.opacity = 0.45 + 0.35 * (0.5 + 0.5 * Math.sin(timeSec * 5.2));
    }

    return {
      phase: this.phase,
      nearStart,
      elapsedMs: Math.round(this.elapsedMs),
      currentGate: this.phase === "running" ? (this.nextGateIdx === 0 ? CIRCUIT_GATES.length : this.nextGateIdx) : 0,
      totalGates: CIRCUIT_GATES.length,
      driftPoints: this.driftPoints,
      bestLapMs: this.best.bestLapMs,
      bestDriftPts: this.best.bestDriftPts,
      countdownStep: this.countdownStep,
    };
  }
}
