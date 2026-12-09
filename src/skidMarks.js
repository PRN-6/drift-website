import * as THREE from "three";

/**
 * Ring-buffer ribbon renderer for persistent black tire skid marks on the white drift plane.
 */
export class SkidMarkSystem {
  constructor(scene, maxSegments = 1600) {
    this.maxSegments = maxSegments;
    this.cursor = 0;
    this.count = 0;

    const vertCount = maxSegments * 4;
    const positions = new Float32Array(vertCount * 3);
    const alphas = new Float32Array(vertCount);
    const indices = [];

    for (let i = 0; i < maxSegments; i++) {
      const b = i * 4;
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(alphas, 1);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute("position", this.posAttr);
    this.geometry.setAttribute("aAlpha", this.alphaAttr);
    this.geometry.setIndex(indices);

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(0x16181d) },
      },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.004) discard;
          gl_FragColor = vec4(uColor, vAlpha);
        }
      `,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);

    this._lastPoints = new Map();
    this._tmpWorld = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    this._tmpSide = new THREE.Vector3();
  }

  clear() {
    this.cursor = 0;
    this.count = 0;
    this.alphaAttr.array.fill(0);
    this.alphaAttr.needsUpdate = true;
    this._lastPoints.clear();
  }

  _addQuad(p0, p1, alpha, halfWidth = 0.145) {
    this._tmpDir.subVectors(p1, p0);
    const len = this._tmpDir.length();
    if (len < 0.06 || len > 4.0) return;

    this._tmpDir.divideScalar(len);
    this._tmpSide.set(-this._tmpDir.z, 0, this._tmpDir.x).multiplyScalar(halfWidth);

    const idx = this.cursor;
    const base = idx * 4;
    const arr = this.posAttr.array;
    const aArr = this.alphaAttr.array;

    const y = 0.015;
    // v0: p0 - side
    arr[base * 3 + 0] = p0.x - this._tmpSide.x;
    arr[base * 3 + 1] = y;
    arr[base * 3 + 2] = p0.z - this._tmpSide.z;
    // v1: p0 + side
    arr[(base + 1) * 3 + 0] = p0.x + this._tmpSide.x;
    arr[(base + 1) * 3 + 1] = y;
    arr[(base + 1) * 3 + 2] = p0.z + this._tmpSide.z;
    // v2: p1 - side
    arr[(base + 2) * 3 + 0] = p1.x - this._tmpSide.x;
    arr[(base + 2) * 3 + 1] = y;
    arr[(base + 2) * 3 + 2] = p1.z - this._tmpSide.z;
    // v3: p1 + side
    arr[(base + 3) * 3 + 0] = p1.x + this._tmpSide.x;
    arr[(base + 3) * 3 + 1] = y;
    arr[(base + 3) * 3 + 2] = p1.z + this._tmpSide.z;

    aArr[base + 0] = alpha;
    aArr[base + 1] = alpha;
    aArr[base + 2] = alpha;
    aArr[base + 3] = alpha;

    this.cursor = (this.cursor + 1) % this.maxSegments;
    this.count = Math.min(this.maxSegments, this.count + 1);
    this.posAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
  }

  recordCar(carRig, intensity) {
    for (const corner of ["RL", "RR"]) {
      const w = carRig.wheels[corner];
      if (!w) continue;
      const key = `${carRig.name}_${corner}`;
      if (intensity <= 0.12) {
        this._lastPoints.delete(key);
        continue;
      }

      this._tmpWorld.set(0, 0, 0);
      w.steerPivot.localToWorld(this._tmpWorld);
      this._tmpWorld.y = 0;

      const prev = this._lastPoints.get(key);
      if (prev) {
        if (prev.distanceTo(this._tmpWorld) >= 0.22) {
          this._addQuad(prev, this._tmpWorld, Math.min(0.62, intensity * 0.58));
          prev.copy(this._tmpWorld);
        }
      } else {
        this._lastPoints.set(key, this._tmpWorld.clone());
      }
    }
  }
}
