import * as THREE from "three";
import type { CarRig, WheelCorner } from "../types/arena.ts";

interface SplashDrop {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  age: number;
  life: number;
  splatTime: number;
  colorHex: number;
}

const MUD_TONES = [0x241309, 0x341c0d, 0x452613, 0x56321a];
const WATER_MUD_TONES = [0x4c3521, 0x624933, 0x7b654c, 0x3b2615];

/**
 * Single-draw-call ballistic 3D mud & muddy-water splash particle system.
 * Throws chunky wet mud globs from all four wheel arches and erupts splash
 * fountains when slamming through pit holes, mud bogs, and jump landings.
 */
export class MudSplashSystem {
  readonly mesh: THREE.InstancedMesh;
  private readonly pool: SplashDrop[] = [];
  private readonly maxCount: number;
  private activeCount = 0;
  private wheelAccum = 0;
  private colorDirty = false;
  private readonly _dummy = new THREE.Object3D();
  private readonly _color = new THREE.Color();
  private readonly _tmpPos = new THREE.Vector3();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly groundHeight: (x: number, z: number) => number,
    maxParticles = 360
  ) {
    this.maxCount = maxParticles;
    const geo = new THREE.IcosahedronGeometry(0.115, 0);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(geo, mat, maxParticles);
    this.mesh.name = "MudSplashParticles";
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.count = 0;

    // Seed an initial instanceColor buffer before dynamic updates
    for (let i = 0; i < maxParticles; i++) {
      this._color.setHex(MUD_TONES[i % MUD_TONES.length]);
      this.mesh.setColorAt(i, this._color);
      this.pool.push({
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        spin: new THREE.Vector3(),
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1,
        age: 0,
        life: 0.5,
        splatTime: -1,
        colorHex: MUD_TONES[i % MUD_TONES.length],
      });
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.scene.add(this.mesh);
  }

  private spawn(
    px: number,
    py: number,
    pz: number,
    vx: number,
    vy: number,
    vz: number,
    scale: number,
    life: number,
    wetMix: number
  ): void {
    let idx: number;
    if (this.activeCount < this.maxCount) {
      idx = this.activeCount++;
    } else {
      idx = Math.floor(Math.random() * this.maxCount);
    }
    const d = this.pool[idx];
    d.pos.set(px, py, pz);
    d.vel.set(vx, vy, vz);
    d.rot.set(Math.random() * Math.PI * 2, Math.random() * Math.PI * 2, Math.random() * Math.PI * 2);
    d.spin.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
    d.scaleX = scale * (0.72 + Math.random() * 0.65);
    d.scaleY = scale * (0.68 + Math.random() * 0.58);
    d.scaleZ = scale * (0.85 + Math.random() * 0.72);
    d.age = 0;
    d.life = life;
    d.splatTime = -1;

    const palette = Math.random() < wetMix * 0.65 ? WATER_MUD_TONES : MUD_TONES;
    d.colorHex = palette[Math.floor(Math.random() * palette.length)];
    this._color.setHex(d.colorHex);
    this.mesh.setColorAt(idx, this._color);
    this.colorDirty = true;
  }

  emitWheelSplash(
    carRig: CarRig,
    moveSpeed: number,
    heading: number,
    carVx: number,
    carVz: number,
    intensity: number,
    wetMix: number,
    dt: number
  ): void {
    if (intensity <= 0.04 || moveSpeed < 1.0) {
      this.wheelAccum = 0;
      return;
    }

    const rate = 42 + intensity * 135;
    this.wheelAccum = Math.min(28, this.wheelAccum + rate * dt);
    const fwdX = Math.sin(heading);
    const fwdZ = Math.cos(heading);
    const leftX = Math.cos(heading);
    const leftZ = -Math.sin(heading);

    const corners: WheelCorner[] = ["FL", "FR", "RL", "RR"];
    while (this.wheelAccum >= 4) {
      this.wheelAccum -= 4;
      for (const corner of corners) {
        const w = carRig.wheels[corner];
        if (!w) continue;
        const isRear = corner === "RL" || corner === "RR";
        const sideSign = corner === "FL" || corner === "RL" ? 1 : -1;

        this._tmpPos.set(0, -w.radius * 0.25, isRear ? -0.22 : -0.1);
        w.steerPivot.localToWorld(this._tmpPos);
        const gy = this.groundHeight(this._tmpPos.x, this._tmpPos.z);

        const throwSpeed = (2.1 + moveSpeed * 0.24) * (isRear ? 1.25 : 0.92);
        const sideFling = sideSign * (0.85 + Math.random() * 2.15 + intensity * 1.4);
        const upFling = (2.3 + intensity * 4.4 + moveSpeed * 0.14) * (0.68 + Math.random() * 0.65);

        this.spawn(
          this._tmpPos.x + (Math.random() - 0.5) * 0.24,
          Math.max(gy + 0.12, this._tmpPos.y + 0.06),
          this._tmpPos.z + (Math.random() - 0.5) * 0.24,
          carVx * 0.25 - fwdX * throwSpeed + leftX * sideFling + (Math.random() - 0.5) * 1.4,
          upFling,
          carVz * 0.25 - fwdZ * throwSpeed + leftZ * sideFling + (Math.random() - 0.5) * 1.4,
          0.62 + intensity * 0.88,
          0.48 + Math.random() * 0.34,
          wetMix
        );
      }
    }
  }

  emitSplashBurst(
    x: number,
    y: number,
    z: number,
    carVx: number,
    carVz: number,
    strength: number,
    wetMix = 0.75
  ): void {
    const count = Math.min(34, Math.max(8, Math.round(strength * 28)));
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const radial = (2.2 + strength * 4.4) * (0.55 + Math.random() * 0.75);
      const vy = (3.4 + strength * 5.2) * (0.65 + Math.random() * 0.65);
      this.spawn(
        x + Math.cos(ang) * (0.45 + Math.random() * 0.75),
        y + 0.18 + Math.random() * 0.15,
        z + Math.sin(ang) * (0.45 + Math.random() * 0.75),
        carVx * 0.22 + Math.cos(ang) * radial,
        vy,
        carVz * 0.22 + Math.sin(ang) * radial,
        0.78 + strength * 0.92,
        0.55 + Math.random() * 0.36,
        wetMix
      );
    }
  }

  update(dt: number): void {
    if (this.activeCount === 0) return;

    for (let i = 0; i < this.activeCount; ) {
      const d = this.pool[i];
      d.age += dt;
      if (d.age >= d.life || (d.splatTime >= 0 && d.age - d.splatTime > 0.1)) {
        const last = --this.activeCount;
        if (i < last) {
          const tail = this.pool[last];
          this.pool[last] = d;
          this.pool[i] = tail;
          this._color.setHex(tail.colorHex);
          this.mesh.setColorAt(i, this._color);
          this.colorDirty = true;
        }
        continue;
      }

      if (d.splatTime < 0) {
        d.vel.y -= 18.5 * dt;
        d.vel.x *= Math.exp(-1.4 * dt);
        d.vel.z *= Math.exp(-1.4 * dt);
        d.pos.addScaledVector(d.vel, dt);
        d.rot.x += d.spin.x * dt;
        d.rot.y += d.spin.y * dt;
        d.rot.z += d.spin.z * dt;

        if (d.vel.y < 0) {
          const gy = this.groundHeight(d.pos.x, d.pos.z);
          if (d.pos.y <= gy + 0.04) {
            d.pos.y = gy + 0.03;
            d.vel.set(0, 0, 0);
            d.splatTime = d.age;
          }
        }
      }

      const lifeFade = 1 - THREE.MathUtils.smoothstep(d.age / d.life, 0.7, 1.0);
      const splatFlat = d.splatTime >= 0 ? 1.35 : 1.0;
      const splatThin = d.splatTime >= 0 ? 0.32 : 1.0;
      this._dummy.position.copy(d.pos);
      this._dummy.rotation.copy(d.rot);
      this._dummy.scale.set(
        d.scaleX * splatFlat * lifeFade,
        d.scaleY * splatThin * lifeFade,
        d.scaleZ * splatFlat * lifeFade
      );
      this._dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this._dummy.matrix);
      i++;
    }

    this.mesh.count = this.activeCount;
    if (this.activeCount > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.colorDirty && this.mesh.instanceColor) {
        this.mesh.instanceColor.needsUpdate = true;
        this.colorDirty = false;
      }
    }
  }

  clear(): void {
    this.activeCount = 0;
    this.wheelAccum = 0;
    this.mesh.count = 0;
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
