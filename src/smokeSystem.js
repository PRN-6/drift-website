import * as THREE from "three";

// ---------------------------------------------------------------------------
// Procedural 2x2 FBM Turbulent Smoke Atlas (generated once in <15ms)
// ---------------------------------------------------------------------------

function hash2(x, y, seed) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2(x, y, seed) {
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

  return (a + (b - a) * u) + ((c - a) + (a - b - c + d) * u) * v;
}

function fbm2(x, y, seed, octaves = 4) {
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

function createTurbulentSmokeAtlas() {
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

        // Domain-warped FBM yields curling vortex smoke tendrils
        const px = nx * 3.1 + 4.2;
        const py = ny * 3.1 + 4.2;
        const warpX = fbm2(px, py, seed, 3) - 0.5;
        const warpY = fbm2(px + 3.7, py + 1.9, seed + 13, 3) - 0.5;

        const macro = fbm2(px + warpX * 1.65, py + warpY * 1.65, seed + 31, 4);
        const wisps = fbm2(px * 2.1 + warpX * 2.2, py * 2.1 + warpY * 2.2, seed + 71, 4);

        // Domain-warped radial mask eliminates hard circular billboard boundaries
        const warpedR = Math.max(0, r + (macro - 0.5) * 0.42 + (wisps - 0.5) * 0.18);
        const radial = Math.max(0, 1 - Math.min(1, warpedR / 0.96));
        const envelope = radial * radial * (3 - 2 * radial);

        // Crisp dense body + wispy fine structure
        const density = Math.min(1, envelope * (0.42 + 0.85 * macro));
        const detail = Math.min(1, envelope * (0.28 + 0.92 * wisps));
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

/**
 * Single-draw-call GPU instanced volumetric-style drift smoke system.
 * Simulates wheel-well burnout jets, buoyant swirling plumes, directional sun self-shadowing,
 * taillight ruby scatter, and FBM filament erosion over puff lifetime.
 */
export class DriftSmokeSystem {
  constructor(scene, maxParticles = 520) {
    this.maxParticles = maxParticles;
    this.atlas = createTurbulentSmokeAtlas();

    const baseGeo = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = baseGeo.index;
    geo.attributes.position = baseGeo.attributes.position;
    geo.attributes.uv = baseGeo.attributes.uv;

    this.posData = new Float32Array(maxParticles * 3);
    this.scaleRotAlpha = new Float32Array(maxParticles * 4); // scale, rot, opacity, tile
    this.lifeData = new Float32Array(maxParticles * 4); // ageNorm, brakeScatter, densityBias, curlSeed

    this.posAttr = new THREE.InstancedBufferAttribute(this.posData, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.sraAttr = new THREE.InstancedBufferAttribute(this.scaleRotAlpha, 4);
    this.sraAttr.setUsage(THREE.DynamicDrawUsage);
    this.lifeAttr = new THREE.InstancedBufferAttribute(this.lifeData, 4);
    this.lifeAttr.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute("aInstPos", this.posAttr);
    geo.setAttribute("aSRA", this.sraAttr);
    geo.setAttribute("aLife", this.lifeAttr);
    geo.instanceCount = maxParticles;

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      uniforms: {
        uAtlas: { value: this.atlas },
        uSunDir: { value: new THREE.Vector3(24, 38, 18).normalize() },
        uSunHighlight: { value: new THREE.Color(0xf7f9fc) }, // converts hex sRGB cleanly to linear
        uCoreShadow: { value: new THREE.Color(0x5b6472) },
        uBrakeColor: { value: new THREE.Color(0xff2b14) },
        uWindTime: { value: 0 },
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
        varying float vWorldY;

        void main() {
          float scale = aSRA.x;
          float rot = aSRA.y;
          vOpacity = aSRA.z;
          float tile = aSRA.w;
          vAgeNorm = aLife.x;
          vBrakeScatter = aLife.y;
          vDensityBias = aLife.z;

          if (vOpacity <= 0.002 || scale <= 0.001) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }

          float c = cos(rot);
          float s = sin(rot);
          vec2 localPos = position.xy;
          vec2 rotated = vec2(localPos.x * c - localPos.y * s, localPos.x * s + localPos.y * c) * scale;

          // Extract world-space camera right & up axes directly from viewMatrix
          vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 worldPos = aInstPos + camRight * rotated.x + camUp * rotated.y;

          // Softly lift bottom vertices away from intersecting ground floor cleanly
          vWorldY = worldPos.y;
          worldPos.y = max(0.025, worldPos.y);

          vLocalUv = uv;
          float tx = mod(tile, 2.0) * 0.5;
          float ty = floor(tile * 0.5) * 0.5;
          // Inset UV slightly (0.015) to avoid neighbor tile bleeding under linear mipmaps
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
        varying float vWorldY;

        void main() {
          if (vOpacity <= 0.002) discard;

          vec4 tex = texture2D(uAtlas, vAtlasUv);
          float macro = tex.r;
          float wisps = tex.g;
          float ridge = tex.b;
          float envelope = tex.a;

          // Progressive wispy dissolution over puff life: core survives longest while outer tendrils break up
          float dissolve = mix(0.06, 0.58, pow(vAgeNorm, 1.15));
          float field = mix(macro, wisps, 0.45 + 0.35 * vAgeNorm);
          float wispAlpha = smoothstep(dissolve, dissolve + 0.48, field) * envelope;

          // Soft floor feather prevents planar ground cut lines
          float groundFeather = smoothstep(0.02, 0.24, vWorldY);
          float alpha = wispAlpha * vOpacity * groundFeather;
          if (alpha <= 0.004) discard;

          // Pseudo-volumetric lighting: sunlit top/windward crest vs cool dense smoke core/underside
          vec2 centered = vLocalUv * 2.0 - 1.0;
          float verticalGrad = clamp(centered.y * 0.5 + 0.5, 0.0, 1.0);
          float lightSide = clamp(dot(normalize(vec3(centered, 0.85)), normalize(uSunDir)) * 0.5 + 0.5, 0.0, 1.0);

          float thickness = clamp(macro * 0.72 + (1.0 - verticalGrad) * 0.28, 0.0, 1.0);
          float sunLit = clamp(lightSide * 0.58 + verticalGrad * 0.32 + ridge * 0.28 - thickness * 0.28, 0.0, 1.0);

          vec3 col = mix(uCoreShadow, uSunHighlight, smoothstep(0.12, 0.92, sunLit));

          // Dense fresh wheel-arch core stays cooler/darker for high contrast on white studio floor
          col = mix(col, uCoreShadow * 0.88, vDensityBias * (1.0 - vAgeNorm) * 0.32);

          // Red taillight illumination scattering inside fresh dense smoke near rear bumper
          float brakeGlow = vBrakeScatter * (1.0 - smoothstep(0.0, 0.42, vAgeNorm)) * (0.45 + 0.55 * macro);
          col = mix(col, uBrakeColor, clamp(brakeGlow * 0.55, 0.0, 0.55));

          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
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
        life: 1.5,
        rot: 0,
        rotVel: 0,
        startScale: 0.4,
        endScale: 3.5,
        peakOpacity: 0.4,
        tile: i % 4,
        brakeScatter: 0,
        densityBias: 0.5,
        curlAmp: 0.6,
        curlFreq: 2.0,
        phase: Math.random() * Math.PI * 2,
      });
    }

    this.cursor = 0;
    this._emitAccum = 0;
    this._time = 0;
    this._tmpWorld = new THREE.Vector3();
  }

  setSunDirection(dir) {
    this.material.uniforms.uSunDir.value.copy(dir).normalize();
  }

  clear() {
    for (let i = 0; i < this.maxParticles; i++) {
      this.pool[i].active = false;
      this.scaleRotAlpha[i * 4 + 2] = 0;
    }
    this.sraAttr.needsUpdate = true;
  }

  _spawnPuff(params) {
    const p = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.maxParticles;

    p.active = true;
    p.pos.copy(params.pos);
    p.vel.copy(params.vel);
    p.age = 0;
    p.life = params.life;
    p.rot = Math.random() * Math.PI * 2;
    p.rotVel = (Math.random() - 0.5) * 1.45;
    p.startScale = params.startScale;
    p.endScale = params.endScale;
    p.peakOpacity = params.peakOpacity;
    p.tile = Math.floor(Math.random() * 4);
    p.brakeScatter = params.brakeScatter;
    p.densityBias = params.densityBias;
    p.curlAmp = params.curlAmp;
    p.curlFreq = 1.6 + Math.random() * 1.4;
    p.phase = Math.random() * Math.PI * 2;
  }

  emitFromRearTires(carRig, telemetry) {
    const intensity = telemetry?.smoke ?? 0;
    if (intensity <= 0.08) return;

    const vx = telemetry?.vel?.[0] ?? 0;
    const vz = telemetry?.vel?.[2] ?? 0;
    const heading = telemetry?.heading ?? 0;
    const braking = telemetry?.braking ? 1.0 : 0.0;

    // Car forward (+Z local) and left (+X local) axes in world space
    const fwdX = Math.sin(heading);
    const fwdZ = Math.cos(heading);
    const leftX = Math.cos(heading);
    const leftZ = -Math.sin(heading);

    for (const corner of ["RL", "RR"]) {
      const w = carRig.wheels[corner];
      if (!w) continue;
      const sideSign = corner === "RL" ? 1 : -1;

      // Exact ground contact patch behind rear tire
      this._tmpWorld.set(0, -w.radius * 0.58, -0.32);
      w.steerPivot.localToWorld(this._tmpWorld);
      this._tmpWorld.y = Math.max(0.14, this._tmpWorld.y);

      // Layer A: Dense turbulent wheel-well ejection core jet
      const jetBack = 2.8 + intensity * 4.8;
      const wheelKickOut = sideSign * (0.45 + Math.random() * 0.85);
      this._spawnPuff({
        pos: new THREE.Vector3(
          this._tmpWorld.x + (Math.random() - 0.5) * 0.14,
          this._tmpWorld.y + 0.04,
          this._tmpWorld.z + (Math.random() - 0.5) * 0.14
        ),
        vel: new THREE.Vector3(
          vx * 0.44 - fwdX * jetBack + leftX * wheelKickOut + (Math.random() - 0.5) * 0.9,
          0.42 + Math.random() * 0.55,
          vz * 0.44 - fwdZ * jetBack + leftZ * wheelKickOut + (Math.random() - 0.5) * 0.9
        ),
        life: 0.95 + Math.random() * 0.55,
        startScale: 0.42 + Math.random() * 0.22,
        endScale: 2.35 + Math.random() * 1.15,
        peakOpacity: (0.46 + Math.random() * 0.16) * Math.min(1, intensity * 1.15),
        brakeScatter: braking * 0.95,
        densityBias: 0.9,
        curlAmp: 0.75,
      });

      // Layer B: Buoyant billowing wake cloud (forms lush curling drift trail)
      if (intensity > 0.24) {
        this._spawnPuff({
          pos: new THREE.Vector3(
            this._tmpWorld.x + (Math.random() - 0.5) * 0.28,
            this._tmpWorld.y + 0.12,
            this._tmpWorld.z + (Math.random() - 0.5) * 0.28
          ),
          vel: new THREE.Vector3(
            vx * 0.26 - fwdX * (1.2 + intensity * 2.2) + leftX * sideSign * 0.4 + (Math.random() - 0.5) * 1.25,
            0.78 + Math.random() * 0.82,
            vz * 0.26 - fwdZ * (1.2 + intensity * 2.2) + leftZ * sideSign * 0.4 + (Math.random() - 0.5) * 1.25
          ),
          life: 1.75 + Math.random() * 1.05,
          startScale: 0.65 + Math.random() * 0.35,
          endScale: 4.4 + Math.random() * 2.3,
          peakOpacity: (0.34 + Math.random() * 0.14) * Math.min(1, intensity * 1.05),
          brakeScatter: braking * 0.48,
          densityBias: 0.42,
          curlAmp: 1.15,
        });
      }
    }
  }

  update(dt, activeCars) {
    if (dt <= 0) return;
    this._time += dt;
    this.material.uniforms.uWindTime.value = this._time;

    let maxIntensity = 0;
    for (const [, tel] of activeCars) {
      maxIntensity = Math.max(maxIntensity, tel?.smoke ?? 0);
    }

    // Emit more densely during aggressive high-slip drifts
    const emitInterval = maxIntensity > 0.6 ? 0.022 : 0.032;
    this._emitAccum += dt;
    while (this._emitAccum >= emitInterval) {
      this._emitAccum -= emitInterval;
      for (const [carRig, telemetry] of activeCars) {
        this.emitFromRearTires(carRig, telemetry);
      }
    }

    const drag = Math.exp(-1.55 * dt);
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.pool[i];
      const i3 = i * 3;
      const i4 = i * 4;

      if (!p.active) {
        this.scaleRotAlpha[i4 + 2] = 0;
        continue;
      }

      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.scaleRotAlpha[i4 + 2] = 0;
        continue;
      }

      const t = p.age / p.life;

      // Subtle atmospheric curl eddies & thermal buoyancy
      const eddyX = Math.sin(this._time * p.curlFreq + p.phase) * p.curlAmp * dt;
      const eddyZ = Math.cos(this._time * p.curlFreq * 0.87 + p.phase) * p.curlAmp * dt;
      p.vel.x = p.vel.x * drag + eddyX;
      p.vel.z = p.vel.z * drag + eddyZ;
      p.vel.y = p.vel.y * Math.exp(-0.9 * dt) + 0.28 * dt;

      p.pos.addScaledVector(p.vel, dt);
      p.rot += p.rotVel * dt * (1.0 - t * 0.45);

      // Explosive initial wheel-arch puff expansion tapering smoothly into wide haze
      const grow = Math.pow(t, 0.58);
      const scale = p.startScale + (p.endScale - p.startScale) * grow;

      const fadeIn = Math.min(1, t / 0.09);
      const fadeOut = Math.pow(1 - t, 1.38);
      const opacity = p.peakOpacity * fadeIn * fadeOut;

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
      this.lifeData[i4 + 3] = p.phase;
    }

    this.posAttr.needsUpdate = true;
    this.sraAttr.needsUpdate = true;
    this.lifeAttr.needsUpdate = true;
  }
}
