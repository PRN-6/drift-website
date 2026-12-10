import * as THREE from "three";
import type { CarRig, WheelCorner } from "../types/arena.ts";

interface SkidPrevPoint {
  pos: THREE.Vector3;
  alpha: number;
  dist: number;
}

/**
 * Ring-buffer ribbon renderer for realistic multi-ribbed rubber tire skid marks on the studio floor.
 */
export class SkidMarkSystem {
  readonly maxSegments: number;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.ShaderMaterial;
  readonly mesh: THREE.Mesh;

  private cursor = 0;
  private count = 0;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  private readonly uvAttr: THREE.BufferAttribute;
  private readonly _lastPoints = new Map<string, SkidPrevPoint>();
  private readonly _tmpWorld = new THREE.Vector3();
  private readonly _tmpDir = new THREE.Vector3();
  private readonly _tmpSide = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    maxSegments = 2800,
    private readonly groundHeight = (_x: number, _z: number) => 0,
    trackColor = 0x16181e
  ) {
    this.maxSegments = maxSegments;

    const vertCount = maxSegments * 4;
    const positions = new Float32Array(vertCount * 3);
    const alphas = new Float32Array(vertCount);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    for (let i = 0; i < maxSegments; i++) {
      const b = i * 4;
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(alphas, 1);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.uvAttr = new THREE.BufferAttribute(uvs, 2);
    this.uvAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute("position", this.posAttr);
    this.geometry.setAttribute("aAlpha", this.alphaAttr);
    this.geometry.setAttribute("uv", this.uvAttr);
    this.geometry.setIndex(indices);
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(trackColor) },
      },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        varying float vAlpha;
        varying vec2 vUv;
        void main() {
          vAlpha = aAlpha;
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        void main() {
          if (vAlpha <= 0.004) discard;

          float across = abs(vUv.x * 2.0 - 1.0);
          float edgeFeather = 1.0 - smoothstep(0.68, 1.0, across);

          float grooveWave = cos(across * 11.5);
          float treadPattern = 0.62 + 0.38 * smoothstep(-0.35, 0.45, grooveWave);

          float grain = 0.88 + 0.24 * hash(floor(vec2(vUv.x * 22.0, vUv.y * 4.5)));

          float finalAlpha = vAlpha * edgeFeather * treadPattern * grain;
          if (finalAlpha <= 0.004) discard;

          gl_FragColor = vec4(uColor, clamp(finalAlpha, 0.0, 0.78));
        }
      `,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
  }

  clear(): void {
    this.cursor = 0;
    this.count = 0;
    this.geometry.setDrawRange(0, 0);
    (this.alphaAttr.array as Float32Array).fill(0);
    this.alphaAttr.needsUpdate = true;
    this._lastPoints.clear();
  }

  private _addQuad(
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    alpha0: number,
    alpha1: number,
    distStart: number,
    distEnd: number,
    halfWidth = 0.16
  ): void {
    this._tmpDir.subVectors(p1, p0);
    const len = this._tmpDir.length();
    if (len < 0.05 || len > 4.0) return;

    this._tmpDir.divideScalar(len);
    this._tmpSide.set(-this._tmpDir.z, 0, this._tmpDir.x).multiplyScalar(halfWidth);

    const idx = this.cursor;
    const base = idx * 4;
    const arr = this.posAttr.array as Float32Array;
    const aArr = this.alphaAttr.array as Float32Array;
    const uvArr = this.uvAttr.array as Float32Array;

    arr[base * 3 + 0] = p0.x - this._tmpSide.x;
    arr[base * 3 + 2] = p0.z - this._tmpSide.z;
    arr[base * 3 + 1] = this.groundHeight(arr[base * 3], arr[base * 3 + 2]) + 0.015;
    arr[(base + 1) * 3 + 0] = p0.x + this._tmpSide.x;
    arr[(base + 1) * 3 + 2] = p0.z + this._tmpSide.z;
    arr[(base + 1) * 3 + 1] = this.groundHeight(arr[(base + 1) * 3], arr[(base + 1) * 3 + 2]) + 0.015;
    arr[(base + 2) * 3 + 0] = p1.x - this._tmpSide.x;
    arr[(base + 2) * 3 + 2] = p1.z - this._tmpSide.z;
    arr[(base + 2) * 3 + 1] = this.groundHeight(arr[(base + 2) * 3], arr[(base + 2) * 3 + 2]) + 0.015;
    arr[(base + 3) * 3 + 0] = p1.x + this._tmpSide.x;
    arr[(base + 3) * 3 + 2] = p1.z + this._tmpSide.z;
    arr[(base + 3) * 3 + 1] = this.groundHeight(arr[(base + 3) * 3], arr[(base + 3) * 3 + 2]) + 0.015;

    uvArr[base * 2 + 0] = 0;
    uvArr[base * 2 + 1] = distStart;
    uvArr[(base + 1) * 2 + 0] = 1;
    uvArr[(base + 1) * 2 + 1] = distStart;
    uvArr[(base + 2) * 2 + 0] = 0;
    uvArr[(base + 2) * 2 + 1] = distEnd;
    uvArr[(base + 3) * 2 + 0] = 1;
    uvArr[(base + 3) * 2 + 1] = distEnd;

    aArr[base + 0] = alpha0;
    aArr[base + 1] = alpha0;
    aArr[base + 2] = alpha1;
    aArr[base + 3] = alpha1;

    this.cursor = (this.cursor + 1) % this.maxSegments;
    this.count = Math.min(this.maxSegments, this.count + 1);
    this.geometry.setDrawRange(0, this.count * 6);
    this.posAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
    this.uvAttr.needsUpdate = true;
  }

  recordCar(carRig: CarRig, intensity: number, braking = false, airborne = false): void {
    const corners: WheelCorner[] = ["RL", "RR", "FL", "FR"];
    if (airborne || carRig.root.position.y > this.groundHeight(carRig.root.position.x, carRig.root.position.z) + 0.14) {
      for (const corner of corners) {
        this._lastPoints.delete(`${carRig.name}_${corner}`);
      }
      return;
    }
    for (const corner of corners) {
      const isFront = corner === "FL" || corner === "FR";
      const effIntensity = isFront
        ? braking
          ? intensity * 0.48
          : Math.max(0, intensity - 0.55) * 0.55
        : intensity;
      const w = carRig.wheels[corner];
      if (!w) continue;
      const key = `${carRig.name}_${corner}`;
      if (effIntensity <= 0.1) {
        this._lastPoints.delete(key);
        continue;
      }

      this._tmpWorld.set(0, 0, 0);
      w.steerPivot.localToWorld(this._tmpWorld);
      this._tmpWorld.y = 0;

      const alpha = Math.min(0.76, effIntensity * 0.72);
      const prev = this._lastPoints.get(key);
      if (prev) {
        const segLen = prev.pos.distanceTo(this._tmpWorld);
        if (segLen >= 0.2) {
          const nextDist = prev.dist + segLen;
          this._addQuad(
            prev.pos,
            this._tmpWorld,
            prev.alpha,
            alpha,
            prev.dist,
            nextDist,
            isFront ? 0.135 : 0.165
          );
          prev.pos.copy(this._tmpWorld);
          prev.alpha = alpha;
          prev.dist = nextDist;
        }
      } else {
        this._lastPoints.set(key, {
          pos: this._tmpWorld.clone(),
          alpha,
          dist: 0,
        });
      }
    }
  }
}
