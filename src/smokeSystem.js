import * as THREE from "three";

function createSoftSmokeTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, size, size);
  // Multi-lobe radial puff so tire smoke looks wispy rather than a hard circle
  const lobes = [
    [64, 64, 60, 0.55],
    [48, 56, 38, 0.35],
    [80, 58, 36, 0.35],
    [62, 76, 40, 0.32],
  ];
  for (const [cx, cy, r, alpha] of lobes) {
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
    grad.addColorStop(0.45, `rgba(248,242,235,${alpha * 0.45})`);
    grad.addColorStop(1, "rgba(248,242,235,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lightweight GPU sprite pool for real-time volumetric-style drifting tire smoke.
 */
export class DriftSmokeSystem {
  constructor(scene, maxParticles = 240) {
    this.group = new THREE.Group();
    this.group.name = "DriftSmokeSystem";
    scene.add(this.group);

    this.texture = createSoftSmokeTexture();
    this.particles = [];
    this.cursor = 0;
    this.tintColor = new THREE.Color(0xb6becb);

    for (let i = 0; i < maxParticles; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.texture,
        color: this.tintColor.clone(),
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.group.add(sprite);

      this.particles.push({
        sprite,
        mat,
        age: 999,
        life: 1.5,
        vel: new THREE.Vector3(),
        startScale: 0.7,
        endScale: 4.5,
        peakOpacity: 0.25,
      });
    }

    this._emitAccum = 0;
    this._tmpWorld = new THREE.Vector3();
  }

  setMood(isTwilight) {
    this.tintColor.setHex(isTwilight ? 0x9aa8c4 : 0xb6becb);
  }

  clear() {
    for (const p of this.particles) {
      p.age = p.life + 1;
      p.sprite.visible = false;
    }
  }

  emitFromRearTires(carRig, intensity) {
    if (intensity <= 0.08) return;
    for (const corner of ["RL", "RR"]) {
      const w = carRig.wheels[corner];
      if (!w) continue;
      this._tmpWorld.set(0, -0.18, -0.35);
      w.steerPivot.localToWorld(this._tmpWorld);
      this._tmpWorld.y += 0.18;

      const p = this.particles[this.cursor];
      this.cursor = (this.cursor + 1) % this.particles.length;

      p.age = 0;
      p.life = 1.2 + Math.random() * 0.85;
      p.startScale = 0.65 + Math.random() * 0.35;
      p.endScale = 3.8 + Math.random() * 2.2;
      p.peakOpacity = (0.28 + Math.random() * 0.14) * Math.min(1.0, intensity);
      p.vel.set(
        (Math.random() - 0.5) * 1.1,
        0.7 + Math.random() * 0.9,
        (Math.random() - 0.5) * 1.1
      );
      p.sprite.position.copy(this._tmpWorld);
      p.sprite.scale.setScalar(p.startScale);
      p.mat.color.copy(this.tintColor);
      p.mat.rotation = Math.random() * Math.PI * 2;
      p.sprite.visible = true;
    }
  }

  update(dt, activeCarsWithSmoke) {
    if (dt > 0) {
      this._emitAccum += dt;
      if (this._emitAccum >= 0.045) {
        this._emitAccum = 0;
        for (const [carRig, intensity] of activeCarsWithSmoke) {
          this.emitFromRearTires(carRig, intensity);
        }
      }
    }

    for (const p of this.particles) {
      if (!p.sprite.visible) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.sprite.visible = false;
        continue;
      }
      const t = p.age / p.life;
      p.sprite.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(Math.max(0.85, 1 - dt * 0.8));

      const sc = p.startScale + (p.endScale - p.startScale) * Math.pow(t, 0.72);
      p.sprite.scale.setScalar(sc);
      p.mat.rotation += dt * 0.35;

      // Quick fade-in, long soft dissipation
      const fadeIn = Math.min(1, t / 0.14);
      const fadeOut = Math.pow(1 - t, 1.5);
      p.mat.opacity = p.peakOpacity * fadeIn * fadeOut;
    }
  }
}
