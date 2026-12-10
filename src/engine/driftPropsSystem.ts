import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { SimCar } from "./carPhysics.ts";

export interface PropPlacement {
  x: number;
  z: number;
  kind: "cone" | "tire";
  yaw?: number;
}

interface DynamicPropBody {
  kind: "cone" | "tire";
  instanceIdx: number;
  homeX: number;
  homeY: number;
  homeZ: number;
  homeYaw: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  radius: number;
  mass: number;
  sleeping: boolean;
}

function buildApexConeGeometry(): THREE.BufferGeometry {
  // Base square plate + tapered cone merged into a single draw geometry with vertex colors
  const baseGeo = new THREE.BoxGeometry(0.46, 0.055, 0.46).toNonIndexed();
  baseGeo.translate(0, 0.0275, 0);
  const bodyGeo = new THREE.ConeGeometry(0.17, 0.56, 10).toNonIndexed();
  bodyGeo.translate(0, 0.055 + 0.28, 0);
  const stripeGeo = new THREE.CylinderGeometry(0.088, 0.125, 0.15, 10).toNonIndexed();
  stripeGeo.translate(0, 0.29, 0);

  const colorize = (geo: THREE.BufferGeometry, r: number, g: number, b: number) => {
    const count = geo.attributes.position.count;
    const cols = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      cols[i * 3] = r;
      cols[i * 3 + 1] = g;
      cols[i * 3 + 2] = b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  };

  colorize(baseGeo, 0.11, 0.14, 0.18); // Dark weighted rubber base
  colorize(bodyGeo, 0.94, 0.34, 0.11); // High-vis motorsport orange
  colorize(stripeGeo, 0.96, 0.97, 0.99); // Clean reflective white band

  const merged = mergeGeometries([baseGeo, bodyGeo, stripeGeo], false);
  baseGeo.dispose();
  bodyGeo.dispose();
  stripeGeo.dispose();
  return merged!;
}

function buildTireStackGeometry(): THREE.BufferGeometry {
  const t1 = new THREE.TorusGeometry(0.32, 0.13, 8, 16);
  t1.rotateX(Math.PI / 2);
  t1.translate(0, 0.13, 0);

  const t2 = new THREE.TorusGeometry(0.31, 0.13, 8, 16);
  t2.rotateX(Math.PI / 2);
  t2.translate(0.02, 0.37, -0.01);

  const nonIdx1 = t1.toNonIndexed();
  const nonIdx2 = t2.toNonIndexed();
  t1.dispose();
  t2.dispose();

  const merged = mergeGeometries([nonIdx1, nonIdx2], false)!;
  nonIdx1.dispose();
  nonIdx2.dispose();
  return merged;
}

/**
 * Hardware-instanced smashable trackside props (cones & rubber tire stacks) with sleep optimization.
 * Inspired by Bruno Simon's InstancedGroup/Objects pattern while tailored for our white-studio drift arena.
 */
export class DriftPropsSystem {
  readonly group = new THREE.Group();
  readonly coneMesh: THREE.InstancedMesh;
  readonly tireMesh: THREE.InstancedMesh;
  readonly props: DynamicPropBody[] = [];

  private readonly _dummyMat = new THREE.Matrix4();
  private readonly _dummyQuat = new THREE.Quaternion();
  private readonly _dummyScale = new THREE.Vector3(1, 1, 1);

  constructor(scene: THREE.Scene, placements: PropPlacement[]) {
    this.group.name = "DriftTrackProps";
    const cones = placements.filter((p) => p.kind === "cone");
    const tires = placements.filter((p) => p.kind === "tire");

    const coneGeo = buildApexConeGeometry();
    const coneMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.coneMesh = new THREE.InstancedMesh(coneGeo, coneMat, Math.max(1, cones.length));
    this.coneMesh.count = cones.length;
    this.coneMesh.castShadow = false;
    this.coneMesh.receiveShadow = false;
    this.coneMesh.frustumCulled = false;

    const tireGeo = buildTireStackGeometry();
    const tireMat = new THREE.MeshLambertMaterial({ color: 0x1b2029 });
    this.tireMesh = new THREE.InstancedMesh(tireGeo, tireMat, Math.max(1, tires.length));
    this.tireMesh.count = tires.length;
    this.tireMesh.castShadow = false;
    this.tireMesh.receiveShadow = false;
    this.tireMesh.frustumCulled = false;

    cones.forEach((p, idx) => {
      const yaw = p.yaw ?? 0;
      const body: DynamicPropBody = {
        kind: "cone",
        instanceIdx: idx,
        homeX: p.x,
        homeY: 0,
        homeZ: p.z,
        homeYaw: yaw,
        pos: new THREE.Vector3(p.x, 0, p.z),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(0, yaw, 0),
        angVel: new THREE.Vector3(),
        radius: 0.34,
        mass: 6,
        sleeping: true,
      };
      this.props.push(body);
      this.writeInstanceMatrix(body);
    });

    tires.forEach((p, idx) => {
      const yaw = p.yaw ?? 0;
      const body: DynamicPropBody = {
        kind: "tire",
        instanceIdx: idx,
        homeX: p.x,
        homeY: 0,
        homeZ: p.z,
        homeYaw: yaw,
        pos: new THREE.Vector3(p.x, 0, p.z),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(0, yaw, 0),
        angVel: new THREE.Vector3(),
        radius: 0.50,
        mass: 24,
        sleeping: true,
      };
      this.props.push(body);
      this.writeInstanceMatrix(body);
    });

    this.coneMesh.instanceMatrix.needsUpdate = true;
    this.tireMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.coneMesh, this.tireMesh);
    scene.add(this.group);
  }

  private writeInstanceMatrix(body: DynamicPropBody): void {
    this._dummyQuat.setFromEuler(body.rot);
    this._dummyMat.compose(body.pos, this._dummyQuat, this._dummyScale);
    if (body.kind === "cone") {
      this.coneMesh.setMatrixAt(body.instanceIdx, this._dummyMat);
    } else {
      this.tireMesh.setMatrixAt(body.instanceIdx, this._dummyMat);
    }
  }

  reset(): void {
    for (const p of this.props) {
      p.pos.set(p.homeX, p.homeY, p.homeZ);
      p.vel.set(0, 0, 0);
      p.rot.set(0, p.homeYaw, 0);
      p.angVel.set(0, 0, 0);
      p.sleeping = true;
      this.writeInstanceMatrix(p);
    }
    this.coneMesh.instanceMatrix.needsUpdate = true;
    this.tireMesh.instanceMatrix.needsUpdate = true;
  }

  step(
    dt: number,
    cars: SimCar[],
    onPlayerSmash?: (kind: "cone" | "tire", impactSpeed: number) => void
  ): number {
    let playerImpactMax = 0;
    let dirtyCones = false;
    let dirtyTires = false;

    for (let cIdx = 0; cIdx < cars.length; cIdx++) {
      const car = cars[cIdx];
      const isPlayer = cIdx === 0;
      const cx = car.pos.x;
      const cz = car.pos.z;
      const cy = car.pos.y;
      if (cy > 1.4) continue;

      const carRadius = 1.65;
      for (const p of this.props) {
        const dx = p.pos.x - cx;
        const dz = p.pos.z - cz;
        const reach = carRadius + p.radius;
        if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
        const distSq = dx * dx + dz * dz;
        if (distSq >= reach * reach) continue;

        const dist = Math.max(0.05, Math.sqrt(distSq));
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = reach - dist;

        p.pos.x += nx * (overlap + 0.08);
        p.pos.z += nz * (overlap + 0.08);

        const carSpeed = Math.hypot(car.vel.x, car.vel.z);
        const pushSpeed = Math.max(2.6, carSpeed * (p.kind === "cone" ? 1.15 : 0.72));
        p.vel.x = car.vel.x * 0.75 + nx * pushSpeed;
        p.vel.z = car.vel.z * 0.75 + nz * pushSpeed;
        p.vel.y = Math.max(p.vel.y, (p.kind === "cone" ? 2.4 : 1.15) + Math.min(3.5, carSpeed * 0.16));

        const spinFactor = p.kind === "cone" ? 0.65 : 0.25;
        p.angVel.set(
          -nz * pushSpeed * spinFactor + (Math.random() - 0.5) * 3.0,
          (Math.random() - 0.5) * 6.0,
          nx * pushSpeed * spinFactor + (Math.random() - 0.5) * 3.0
        );
        p.sleeping = false;

        // Subtle tactile impulse back onto car
        const carDamp = p.kind === "cone" ? 0.996 : 0.945;
        car.vel.x *= carDamp;
        car.vel.z *= carDamp;

        if (isPlayer) {
          playerImpactMax = Math.max(playerImpactMax, carSpeed);
          onPlayerSmash?.(p.kind, carSpeed);
        }
      }
    }

    const linFriction = Math.exp(-3.4 * dt);
    const angDamp = Math.exp(-3.8 * dt);

    for (const p of this.props) {
      if (p.sleeping) continue;

      p.vel.y -= 18.0 * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.rot.x += p.angVel.x * dt;
      p.rot.y += p.angVel.y * dt;
      p.rot.z += p.angVel.z * dt;

      if (p.pos.y <= 0) {
        p.pos.y = 0;
        if (p.vel.y < -1.1) {
          p.vel.y = -p.vel.y * 0.34;
        } else {
          p.vel.y = 0;
        }
        p.vel.x *= linFriction;
        p.vel.z *= linFriction;
        p.angVel.multiplyScalar(angDamp);
      }

      this.writeInstanceMatrix(p);
      if (p.kind === "cone") dirtyCones = true;
      else dirtyTires = true;

      if (p.pos.y <= 0.005 && p.vel.lengthSq() < 0.006 && p.angVel.lengthSq() < 0.015) {
        p.vel.set(0, 0, 0);
        p.angVel.set(0, 0, 0);
        p.sleeping = true;
      }
    }

    if (dirtyCones) this.coneMesh.instanceMatrix.needsUpdate = true;
    if (dirtyTires) this.tireMesh.instanceMatrix.needsUpdate = true;
    return playerImpactMax;
  }

  dispose(): void {
    this.coneMesh.geometry.dispose();
    (this.coneMesh.material as THREE.Material).dispose();
    this.tireMesh.geometry.dispose();
    (this.tireMesh.material as THREE.Material).dispose();
  }
}
