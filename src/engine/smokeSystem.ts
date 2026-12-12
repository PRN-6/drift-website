import * as THREE from "three";
import type { CarRig, CarTelemetry, WheelCorner } from "../types/arena.ts";

function hash2(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);

  return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
}

function fbm2(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2(x * freq, y * freq, seed + i * 97);
    norm += amp;
    amp *= 0.52;
    freq *= 2.05;
  }
  return sum / norm;
}

function createTurbulentSmokeAtlas(): THREE.DataTexture {
  const tileSize = 128;
  const atlasSize = tileSize * 2;
  const data = new Uint8Array(atlasSize * atlasSize * 4);

  const seeds = [17, 53, 109, 211];
  for (let tileIdx = 0; tileIdx < 4; tileIdx++) {
    const ox = (tileIdx % 2) * tileSize;
    const oy = Math.floor(tileIdx / 2) * tileSize;
    const seed = seeds[tileIdx];

    for (let y = 0; y < tileSize; y++) {
      for (let x = 0; x < tileSize; x++) {
        const nx = (x / (tileSize - 1)) * 2 - 1;
        const ny = (y / (tileSize - 1)) * 2 - 1;
        const r = Math.hypot(nx, ny);

        const px = nx * 3.4 + 4.2;
        const py = ny * 3.4 + 4.2;
        const warpX = fbm2(px, py, seed, 3) - 0.5;
        const warpY = fbm2(px + 3.7, py + 1.9, seed + 13, 3) - 0.5;

        const macro = fbm2(px + warpX * 1.75, py + warpY * 1.75, seed + 31, 4);
        const wisps = fbm2(px * 2.2 + warpX * 2.4, py * 2.2 + warpY * 2.4, seed + 71, 4);

        const warpedR = Math.max(0, r + (macro - 0.5) * 0.44 + (wisps - 0.5) * 0.20);
        const radial = Math.max(0, 1 - Math.min(1, warpedR / 0.92));
        const envelope = radial * radial * (3 - 2 * radial);

        const density = Math.min(1, envelope * (0.38 + 0.88 * macro));
        const detail = Math.min(1, envelope * (0.24 + 0.95 * wisps));
        const ridge = Math.min(1, Math.max(0, macro * 0.65 + (wisps - 0.35) * 0.65));

        const ax = ox + x;
        const ay = oy + y;
        const dst = (ay * atlasSize + ax) * 4;
        data[dst + 0] = Math.round(density * 255);
        data[dst + 1] = Math.round(detail * 255);
        data[dst + 2] = Math.round(ridge * 255);
        data[dst + 3] = Math.round(envelope * 255);
      }
    }
  }

  const tex = new THREE.DataTexture(data, atlasSize, atlasSize, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

let sharedAtlas: THREE.DataTexture | undefined;
let atlasUsers = 0;

interface SmokeParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  rot: number;
  rotVel: number;
  startScale: number;
  endScale: number;
  peakOpacity: number;
  tile: number;
  brakeScatter: number;
  densityBias: number;
  curlAmp: number;
  curlFreq: number;
  phase: number;
  groundY: number;
}

export interface DriftSmokeOptions {
  plume?: boolean;
  groundHeight?: (x: number, z: number) => number;
  sunColor?: number;
  shadowColor?: number;
}

/**
 * Single-draw-call GPU instanced volumetric-style drift smoke system.
 */
export class DriftSmokeSystem {
  readonly maxParticles: number;
  readonly atlas: THREE.DataTexture;
  readonly geometry: THREE.InstancedBufferGeometry;
  readonly material: THREE.ShaderMaterial;
  readonly mesh: THREE.Mesh;

  private readonly posData: Float32Array;
  private readonly scaleRotAlpha: Float32Array;
  private readonly lifeData: Float32Array;
  private readonly posAttr: THREE.InstancedBufferAttribute;
  private readonly sraAttr: THREE.InstancedBufferAttribute;
  private readonly lifeAttr: THREE.InstancedBufferAttribute;
  private readonly pool: SmokeParticle[];
  private activeCount = 0;
  private disposed = false;
  private overwriteCursor = 0;
  private _emitAccum = 0;
  private _time = 0;
  private readonly _tmpWorld = new THREE.Vector3();

  private readonly options: DriftSmokeOptions;

  constructor(scene: THREE.Scene, maxParticles = 240, options: DriftSmokeOptions = {}) {
    this.maxParticles = maxParticles;
    this.options = options;
    this.atlas = sharedAtlas ??= createTurbulentSmokeAtlas();
    atlasUsers++;

    const baseGeo = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = baseGeo.index;
    geo.attributes.position = baseGeo.attributes.position;
    geo.attributes.uv = baseGeo.attributes.uv;

    this.posData = new Float32Array(maxParticles * 3);
    this.scaleRotAlpha = new Float32Array(maxParticles * 4);
    this.lifeData = new Float32Array(maxParticles * 4);

    this.posAttr = new THREE.InstancedBufferAttribute(this.posData, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.sraAttr = new THREE.InstancedBufferAttribute(this.scaleRotAlpha, 4);
    this.sraAttr.setUsage(THREE.DynamicDrawUsage);
    this.lifeAttr = new THREE.InstancedBufferAttribute(this.lifeData, 4);
    this.lifeAttr.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute("aInstPos", this.posAttr);
    geo.setAttribute("aSRA", this.sraAttr);
    geo.setAttribute("aLife", this.lifeAttr);
    geo.instanceCount = 0;
    this.geometry = geo;

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      uniforms: {
        uAtlas: { value: this.atlas },
        uSunDir: { value: new THREE.Vector3(22, 36, 18).normalize() },
        uSunHighlight: { value: new THREE.Color(options.sunColor ?? 0xf7edd8) },
        uCoreShadow: { value: new THREE.Color(options.shadowColor ?? 0x75634b) },
        uBrakeColor: { value: new THREE.Color(0xff2c14) },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aInstPos;
        attribute vec4 aSRA;
        attribute vec4 aLife;

        varying vec2 vAtlasUv;
        varying vec2 vLocalUv;
        varying float vOpacity;
        varying float vAgeNorm;
        varying float vBrakeScatter;
        varying float vDensityBias;
        varying float vHeightAboveGround;

        void main() {
          float scale = aSRA.x;
          float rot = aSRA.y;
          vOpacity = aSRA.z;
          float tile = aSRA.w;
          vAgeNorm = aLife.x;
          vBrakeScatter = aLife.y;
          vDensityBias = aLife.z;
          float instGroundY = aLife.w;

          if (vOpacity <= 0.002 || scale <= 0.001) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }

          float c = cos(rot);
          float s = sin(rot);
          vec2 localPos = position.xy;
          vec2 rotated = vec2(localPos.x * c - localPos.y * s, localPos.x * s + localPos.y * c) * scale;

          vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 worldPos = aInstPos + camRight * rotated.x + camUp * rotated.y;

          worldPos.y = max(instGroundY + 0.03, worldPos.y);
          vHeightAboveGround = worldPos.y - instGroundY;

          vLocalUv = uv;
          float tx = mod(tile, 2.0) * 0.5;
          float ty = floor(tile * 0.5) * 0.5;
          vAtlasUv = vec2(tx, ty) + (0.015 + uv * 0.47);

          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uAtlas;
        uniform vec3 uSunDir;
        uniform vec3 uSunHighlight;
        uniform vec3 uCoreShadow;
        uniform vec3 uBrakeColor;

        varying vec2 vAtlasUv;
        varying vec2 vLocalUv;
        varying float vOpacity;
        varying float vAgeNorm;
        varying float vBrakeScatter;
        varying float vDensityBias;
        varying float vHeightAboveGround;

        void main() {
          if (vOpacity <= 0.002) discard;

          vec4 tex = texture2D(uAtlas, vAtlasUv);
          float macro = tex.r;
          float wisps = tex.g;
          float ridge = tex.b;
          float envelope = tex.a;

          float dissolve = mix(0.01, 0.58, pow(vAgeNorm, 1.45));
          float field = mix(macro, wisps, 0.26 + 0.48 * vAgeNorm);
          float wispAlpha = smoothstep(dissolve, dissolve + 0.22, field) * pow(envelope, 0.65);

          float groundFeather = smoothstep(-0.08, 0.14, vHeightAboveGround);
          float alpha = wispAlpha * vOpacity * groundFeather;
          if (alpha <= 0.005) discard;

          vec2 centered = vLocalUv * 2.0 - 1.0;
          float verticalGrad = clamp(centered.y * 0.5 + 0.5, 0.0, 1.0);
          float lightSide = clamp(dot(normalize(vec3(centered, 0.85)), uSunDir) * 0.5 + 0.5, 0.0, 1.0);

          float thickness = clamp(macro * 0.68 + (1.0 - verticalGrad) * 0.32, 0.0, 1.0);
          float sunLit = clamp(lightSide * 0.52 + verticalGrad * 0.34 + ridge * 0.28 - thickness * 0.28, 0.0, 1.0);

          vec3 col = mix(uCoreShadow, uSunHighlight, smoothstep(0.06, 0.86, sunLit));
          col = mix(col, uCoreShadow * 0.84, vDensityBias * (1.0 - vAgeNorm) * 0.34);

          float brakeGlow = vBrakeScatter * (1.0 - smoothstep(0.0, 0.38, vAgeNorm)) * (0.45 + 0.55 * macro);
          col = mix(col, uBrakeColor, clamp(brakeGlow * 0.14, 0.0, 0.14));

          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.94));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = "VolumetricDriftSmokeMesh";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    scene.add(this.mesh);

    this.pool = [];
    for (let i = 0; i < maxParticles; i++) {
      this.pool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        life: 1.0,
        rot: 0,
        rotVel: 0,
        startScale: 0.3,
        endScale: 2.0,
        peakOpacity: 0.35,
        tile: i % 4,
        brakeScatter: 0,
        densityBias: 0.5,
        curlAmp: 0.5,
        curlFreq: 2.0,
        phase: Math.random() * Math.PI * 2,
        groundY: 0,
      });
    }
  }

  setSunDirection(dir: THREE.Vector3): void {
    (this.material.uniforms.uSunDir.value as THREE.Vector3).copy(dir).normalize();
  }

  clear(): void {
    this.activeCount = 0;
    this.overwriteCursor = 0;
    this.geometry.instanceCount = 0;
  }

  emitPlume(
    wx: number,
    wy: number,
    wz: number,
    vx = 0,
    vy = 1.15,
    vz = 0,
    life = 3.8,
    startScale = 0.55,
    endScale = 3.4,
    peakOpacity = 0.42,
    curlAmp = 0.85
  ): void {
    this._spawnPuff(wx, wy, wz, vx, vy, vz, life, startScale, endScale, peakOpacity, 0, 0.65, curlAmp);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh.parent?.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
    if (--atlasUsers === 0) {
      this.atlas.dispose();
      sharedAtlas = undefined;
    }
  }

  private _spawnPuff(
    px: number,
    py: number,
    pz: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    startScale: number,
    endScale: number,
    peakOpacity: number,
    brakeScatter: number,
    densityBias: number,
    curlAmp: number
  ): void {
    let p: SmokeParticle;
    if (this.activeCount < this.maxParticles) {
      p = this.pool[this.activeCount++];
    } else {
      p = this.pool[this.overwriteCursor];
      this.overwriteCursor = (this.overwriteCursor + 1) % this.maxParticles;
    }

    const gy = this.options.groundHeight ? this.options.groundHeight(px, pz) : 0;
    p.pos.set(px, Math.max(gy + 0.08, py), pz);
    p.groundY = gy;
    p.vel.set(vx, vy, vz);
    p.age = 0;
    p.life = life;
    p.rot = Math.random() * Math.PI * 2;
    p.rotVel = (Math.random() - 0.5) * 1.65;
    p.startScale = startScale;
    p.endScale = endScale;
    p.peakOpacity = peakOpacity;
    p.tile = Math.floor(Math.random() * 4);
    p.brakeScatter = brakeScatter;
    p.densityBias = densityBias;
    p.curlAmp = curlAmp;
    p.curlFreq = 1.8 + Math.random() * 1.4;
    p.phase = Math.random() * Math.PI * 2;
  }

  emitFromRearTires(carRig: CarRig, telemetry: CarTelemetry | null): void {
    const intensity = telemetry?.smoke ?? 0;
    if (intensity <= 0.08) return;

    const vx = telemetry?.vel?.[0] ?? 0;
    const vz = telemetry?.vel?.[2] ?? 0;
    const heading = telemetry?.heading ?? 0;
    const braking = telemetry?.braking ? 1.0 : 0.0;

    const fwdX = Math.sin(heading);
    const fwdZ = Math.cos(heading);
    const leftX = Math.cos(heading);
    const leftZ = -Math.sin(heading);

    const rearCorners: WheelCorner[] = ["RL", "RR"];
    for (const corner of rearCorners) {
      const w = carRig.wheels[corner];
      if (!w) continue;
      const sideSign = corner === "RL" ? 1 : -1;

      this._tmpWorld.set(0, -w.radius * 0.45, -0.45);
      w.steerPivot.localToWorld(this._tmpWorld);
      const gy = this.options.groundHeight ? this.options.groundHeight(this._tmpWorld.x, this._tmpWorld.z) : 0;
      const baseY = Math.max(gy + 0.18, this._tmpWorld.y + 0.08);

      // Anchor plume tightly behind the driven tire path so curves stay filled with a continuous 30-50m rally cloud
      const jetBack = 1.35 + intensity * 2.4;
      const wheelKickOut = sideSign * (0.38 + Math.random() * 0.72);
      this._spawnPuff(
        this._tmpWorld.x + (Math.random() - 0.5) * 0.26,
        baseY,
        this._tmpWorld.z + (Math.random() - 0.5) * 0.26,
        vx * 0.10 - fwdX * jetBack + leftX * wheelKickOut + (Math.random() - 0.5) * 0.85,
        0.52 + intensity * 0.42 + Math.random() * 0.35,
        vz * 0.10 - fwdZ * jetBack + leftZ * wheelKickOut + (Math.random() - 0.5) * 0.85,
        2.45 + intensity * 1.65 + Math.random() * 0.85,
        0.52 + intensity * 0.38 + Math.random() * 0.16,
        2.60 + intensity * 3.10 + Math.random() * 1.05,
        (0.40 + intensity * 0.55) * Math.min(1, 0.25 + intensity * 1.05),
        braking * 0.18,
        0.62,
        0.95
      );
    }

    // Main swirling wake puffs anchored right off the rear diffuser & spinning wheel wash
    this._tmpWorld.set(0, 0.36, -2.28);
    carRig.root.localToWorld(this._tmpWorld);
    const rearGy = this.options.groundHeight ? this.options.groundHeight(this._tmpWorld.x, this._tmpWorld.z) : 0;
    const wakeY = Math.max(rearGy + 0.32, this._tmpWorld.y);

    if (intensity > 0.18) {
      this._spawnPuff(
        this._tmpWorld.x + (Math.random() - 0.5) * 0.55,
        wakeY,
        this._tmpWorld.z + (Math.random() - 0.5) * 0.55,
        vx * 0.06 - fwdX * (1.1 + intensity * 1.8) + leftX * (Math.random() - 0.5) * 1.45,
        0.68 + intensity * 0.55 + Math.random() * 0.48,
        vz * 0.06 - fwdZ * (1.1 + intensity * 1.8) + leftZ * (Math.random() - 0.5) * 1.45,
        2.65 + intensity * 1.95 + Math.random() * 1.05,
        0.74 + intensity * 0.52 + Math.random() * 0.20,
        3.20 + intensity * 3.40 + Math.random() * 1.25,
        (0.32 + intensity * 0.62) * Math.min(1, intensity * 1.15),
        0,
        0.40,
        1.35
      );
    }

    if (intensity > 0.42) {
      this._spawnPuff(
        this._tmpWorld.x + (Math.random() - 0.5) * 0.85,
        wakeY + 0.22,
        this._tmpWorld.z + (Math.random() - 0.5) * 0.85,
        vx * 0.04 - fwdX * 0.95 + leftX * (Math.random() - 0.5) * 1.8,
        0.85 + Math.random() * 0.55,
        vz * 0.04 - fwdZ * 0.95 + leftZ * (Math.random() - 0.5) * 1.8,
        3.20 + intensity * 1.75 + Math.random() * 1.15,
        1.05 + intensity * 0.50,
        4.60 + intensity * 3.15 + Math.random() * 1.45,
        (0.34 + intensity * 0.50) * Math.min(1, intensity),
        0,
        0.34,
        1.45
      );
    }
  }

  update(dt: number, activeCars: Array<[CarRig, CarTelemetry | null]>): void {
    if (dt <= 0) return;
    this._time += dt;

    let maxIntensity = 0;
    for (const [, tel] of activeCars) {
      maxIntensity = Math.max(maxIntensity, tel?.smoke ?? 0);
    }

    if (maxIntensity > 0.08) {
      const emitInterval = maxIntensity > 0.38 ? 0.024 : 0.034;
      this._emitAccum += dt;
      while (this._emitAccum >= emitInterval) {
        this._emitAccum -= emitInterval;
        for (const [carRig, telemetry] of activeCars) {
          this.emitFromRearTires(carRig, telemetry);
        }
      }
    } else {
      this._emitAccum = 0;
    }

    if (this.activeCount === 0) {
      if (this.geometry.instanceCount !== 0) {
        this.geometry.instanceCount = 0;
      }
      return;
    }

    const drag = Math.exp((this.options.plume ? -0.22 : -2.8) * dt);
    const riseDrag = Math.exp((this.options.plume ? -0.15 : -1.95) * dt);
    for (let i = 0; i < this.activeCount; i++) {
      const p = this.pool[i];
      p.age += dt;
      if (p.age >= p.life) {
        const last = --this.activeCount;
        this.pool[i] = this.pool[last];
        this.pool[last] = p;
        i--;
        continue;
      }

      const t = p.age / p.life;
      const eddyX = Math.sin(this._time * p.curlFreq + p.phase) * p.curlAmp * dt;
      const eddyZ = Math.cos(this._time * p.curlFreq * 0.87 + p.phase) * p.curlAmp * dt;
      p.vel.x = p.vel.x * drag + eddyX;
      p.vel.z = p.vel.z * drag + eddyZ;
      p.vel.y = p.vel.y * riseDrag + 0.08 * dt;

      p.pos.addScaledVector(p.vel, dt);
      p.rot += p.rotVel * dt * (1.0 - t * 0.45);

      const grow = Math.pow(t, 0.56);
      const scale = p.startScale + (p.endScale - p.startScale) * grow;

      const fadeIn = Math.min(1, t / 0.06);
      const fadeOut = t < 0.55 ? 1.0 - t * 0.22 : Math.pow((1.0 - t) / 0.45, 1.45) * 0.879;
      const opacity = p.peakOpacity * fadeIn * fadeOut;

      const i3 = i * 3;
      const i4 = i * 4;
      this.posData[i3 + 0] = p.pos.x;
      this.posData[i3 + 1] = p.pos.y;
      this.posData[i3 + 2] = p.pos.z;

      this.scaleRotAlpha[i4 + 0] = scale;
      this.scaleRotAlpha[i4 + 1] = p.rot;
      this.scaleRotAlpha[i4 + 2] = opacity;
      this.scaleRotAlpha[i4 + 3] = p.tile;

      this.lifeData[i4 + 0] = t;
      this.lifeData[i4 + 1] = p.brakeScatter;
      this.lifeData[i4 + 2] = p.densityBias;
      this.lifeData[i4 + 3] = p.groundY;
    }

    this.geometry.instanceCount = this.activeCount;
    if (this.activeCount > 0) {
      // Hidden or culled renderers may skip an upload. Replace any pending range.
      this.posAttr.clearUpdateRanges();
      this.sraAttr.clearUpdateRanges();
      this.lifeAttr.clearUpdateRanges();
      this.posAttr.addUpdateRange(0, this.activeCount * 3);
      this.sraAttr.addUpdateRange(0, this.activeCount * 4);
      this.lifeAttr.addUpdateRange(0, this.activeCount * 4);
      this.posAttr.needsUpdate = true;
      this.sraAttr.needsUpdate = true;
      this.lifeAttr.needsUpdate = true;
    }
  }
}
