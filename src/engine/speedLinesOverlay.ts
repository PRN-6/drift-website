import * as THREE from "three";

/**
 * Lightweight clip-space radial speed streaks activated during high-speed runs & Big Air launches.
 * Matches the bright architectural white-studio palette with subtle crisp slate/graphite motion lines.
 */
export class SpeedLinesOverlay {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private strengthUniform = { value: 0 };
  private timeUniform = { value: 0 };
  private smoothed = 0;

  constructor(scene: THREE.Scene) {
    const lineCount = 28;
    const positions = new Float32Array(lineCount * 3 * 3);
    const alphas = new Float32Array(lineCount * 3);
    const phases = new Float32Array(lineCount * 3);

    for (let i = 0; i < lineCount; i++) {
      const a = (i / lineCount) * Math.PI * 2 + (i % 3) * 0.11;
      const spread = 0.007 + (i % 4) * 0.0022;
      const outerR = 1.48;
      const innerR = 0.72 + (i % 5) * 0.07;

      const xL = Math.cos(a - spread) * outerR;
      const yL = Math.sin(a - spread) * outerR;
      const xR = Math.cos(a + spread) * outerR;
      const yR = Math.sin(a + spread) * outerR;
      const xTip = Math.cos(a) * innerR;
      const yTip = Math.sin(a) * innerR;

      const b9 = i * 9;
      positions[b9 + 0] = xL;
      positions[b9 + 1] = yL;
      positions[b9 + 2] = 0;
      positions[b9 + 3] = xTip;
      positions[b9 + 4] = yTip;
      positions[b9 + 5] = 0;
      positions[b9 + 6] = xR;
      positions[b9 + 7] = yR;
      positions[b9 + 8] = 0;

      const b3 = i * 3;
      alphas[b3 + 0] = 0.75;
      alphas[b3 + 1] = 0.0;
      alphas[b3 + 2] = 0.75;

      const phase = i * 1.37;
      phases[b3 + 0] = phase;
      phases[b3 + 1] = phase;
      phases[b3 + 2] = phase;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aEdge", new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uStrength: this.strengthUniform,
        uTime: this.timeUniform,
      },
      vertexShader: /* glsl */ `
        attribute float aEdge;
        attribute float aPhase;
        varying float vEdge;
        varying float vPhase;
        void main() {
          vEdge = aEdge;
          vPhase = aPhase;
          gl_Position = vec4(position.xy, -0.99, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uStrength;
        uniform float uTime;
        varying float vEdge;
        varying float vPhase;
        void main() {
          if (uStrength <= 0.01) discard;
          float flicker = 0.45 + 0.55 * sin(uTime * 14.0 + vPhase);
          float alpha = vEdge * uStrength * flicker * 0.16;
          if (alpha <= 0.003) discard;
          gl_FragColor = vec4(0.11, 0.15, 0.22, alpha);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = "DriftSpeedLines";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 25;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  update(dt: number, timeSec: number, speedKmh: number, airborne: boolean): void {
    const rawTarget = airborne
      ? 0.92
      : Math.max(0, Math.min(1, (speedKmh - 74) / 68));
    this.smoothed += (rawTarget - this.smoothed) * Math.min(1, dt * 6.5);
    this.strengthUniform.value = this.smoothed;
    this.timeUniform.value = timeSec;
    this.mesh.visible = this.smoothed > 0.015;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
