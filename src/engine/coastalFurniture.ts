import { moveInstances, pushable } from "./coastalPush.ts";
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { ObstacleOBB } from "../types/arena.ts";
import type { PlayerDriftPhysics } from "./carPhysics.ts";
import { groundHeight } from "./coastalLayout.ts";
import { benches, lanterns, type CoastalProp } from "./coastalPropSites.ts";

interface BenchDynamicBody {
  homeX: number;
  homeZ: number;
  homeYaw: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  yawRate: number;
  tiltX: number;
  tiltZ: number;
  tiltVx: number;
  tiltVz: number;
  hx: number;
  hz: number;
  baseOffsetY: number;
}

export interface CoastalFurnitureController {
  stepAndCollide: (dt: number, car: PlayerDriftPhysics) => { impact: number; moved: boolean };
  reset: () => void;
}

function find2DSeparation(
  ax: number,
  az: number,
  aYaw: number,
  ahx: number,
  ahz: number,
  bx: number,
  bz: number,
  bYaw: number,
  bhx: number,
  bhz: number
): { nx: number; nz: number; overlap: number } | null {
  const aFwdX = Math.sin(aYaw);
  const aFwdZ = Math.cos(aYaw);
  const aLeftX = Math.cos(aYaw);
  const aLeftZ = -Math.sin(aYaw);

  const bFwdX = Math.sin(bYaw);
  const bFwdZ = Math.cos(bYaw);
  const bLeftX = Math.cos(bYaw);
  const bLeftZ = -Math.sin(bYaw);

  const dx = ax - bx;
  const dz = az - bz;

  const axes: Array<[number, number]> = [
    [aLeftX, aLeftZ],
    [aFwdX, aFwdZ],
    [bLeftX, bLeftZ],
    [bFwdX, bFwdZ],
  ];

  let minOverlap = Infinity;
  let bestNx = 0;
  let bestNz = 0;

  for (const [ux, uz] of axes) {
    const ra = ahx * Math.abs(aLeftX * ux + aLeftZ * uz) + ahz * Math.abs(aFwdX * ux + aFwdZ * uz);
    const rb = bhx * Math.abs(bLeftX * ux + bLeftZ * uz) + bhz * Math.abs(bFwdX * ux + bFwdZ * uz);
    const dist = Math.abs(dx * ux + dz * uz);
    const overlap = ra + rb - dist;
    if (overlap <= 0) return null;
    if (overlap < minOverlap) {
      minOverlap = overlap;
      const sign = dx * ux + dz * uz >= 0 ? 1 : -1;
      bestNx = ux * sign;
      bestNz = uz * sign;
    }
  }

  return { nx: bestNx, nz: bestNz, overlap: minOverlap };
}

// Each folio file holds many placements of one model. Take the first prototype
// in its own coordinate system and keep any transforms inside that prototype.
async function loadParts(loader: GLTFLoader, asset: string) {
  const { scene } = await loader.loadAsync("/folio-env/models/" + asset + ".glb");
  const prototype = scene.children[0];
  prototype.updateWorldMatrix(true, true);
  const inverse = prototype.matrixWorld.clone().invert();
  const parts = new Map<string, THREE.BufferGeometry>();
  prototype.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    const geometry = node.geometry.clone().applyMatrix4(inverse.clone().multiply(node.matrixWorld));
    geometry.computeBoundingBox();
    parts.set(node === prototype ? asset : node.name, geometry);
  });
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const geometries = new Set<THREE.BufferGeometry>();
  scene.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    geometries.add(node.geometry);
    for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
      materials.add(mat);
      if (mat.map) textures.add(mat.map);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const mat of materials) mat.dispose();
  for (const texture of textures) texture.dispose();
  return parts;
}

function createInstanced(
  scene: THREE.Scene,
  name: string,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  sites: CoastalProp[],
  elevation: (x: number, z: number) => number,
  scale = 1
) {
  const mesh = new THREE.InstancedMesh(geometry, material, sites.length);
  mesh.name = name;
  const transform = new THREE.Object3D();
  sites.forEach(({ x, z, yaw }, i) => {
    transform.position.set(x, elevation(x, z), z);
    transform.rotation.set(0, yaw, 0);
    transform.scale.setScalar(scale);
    transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

export async function addCoastalFurniture(
  scene: THREE.Scene,
  loader: GLTFLoader,
  palette: THREE.Material,
  obstacles: ObstacleOBB[],
  disposed: () => boolean,
  onReady?: (controller: CoastalFurnitureController) => void
) {
  const assets = await Promise.allSettled(["benches", "bricks", "lanterns"].map(name => loadParts(loader, name)));
  const unused = new Set<THREE.BufferGeometry>();
  for (const asset of assets) {
    if (asset.status === "fulfilled") {
      for (const geometry of asset.value.values()) unused.add(geometry);
    }
  }

  try {
    if (disposed()) return;
    const [seat, stone, lamp] = assets.map(asset => {
      if (asset.status === "rejected") throw asset.reason;
      return asset.value;
    });
    const bench = seat.get("benches")!, brick = stone.get("bricks")!;
    const frame = lamp.get("base")!, glass = lamp.get("light")!;
    const seatBox = bench.boundingBox!, brickBox = brick.boundingBox!;
    const brickTop = (x: number, z: number) => groundHeight(x, z) + brickBox.max.y - brickBox.min.y - 0.14;
    const lampScale = 0.91;
    const lampY = (x: number, z: number) => brickTop(x, z) - frame.boundingBox!.min.y * lampScale;

    const benchMesh = createInstanced(
      scene,
      "Coastal benches",
      bench,
      palette,
      benches,
      (x, z) => groundHeight(x, z) - seatBox.min.y - 0.07
    );
    const baseMesh = createInstanced(
      scene,
      "Lantern plinths",
      brick,
      palette,
      lanterns,
      (x, z) => brickTop(x, z) - brickBox.max.y
    );
    const frameMesh = createInstanced(scene, "Lantern frames", frame, palette, lanterns, lampY, lampScale);
    const amber = new THREE.MeshBasicMaterial({ color: 0xffb945 });
    const glassMesh = createInstanced(scene, "Lantern glass", glass, amber, lanterns, lampY, lampScale);
    for (const geo of [bench, brick, frame, glass]) unused.delete(geo);

    // Slide the base, frame and glass together as one fixture.
    const plinthHx = Math.max(-brickBox.min.x, brickBox.max.x);
    const plinthHz = Math.max(-brickBox.min.z, brickBox.max.z);
    lanterns.forEach(({ x, z, yaw }, i) => {
      const parts = [baseMesh, frameMesh, glassMesh].map(mesh => moveInstances(mesh, i));
      const height = lampY(x, z) + frame.boundingBox!.max.y * lampScale - groundHeight(x, z);
      obstacles.push(pushable({ x, z, heading: yaw, hx: plinthHx, hz: plinthHz },
        height, 160, (dx, dy, dz) => parts.forEach(move => move(dx, dy, dz))));
    });

    // Build dynamic knockable bench bodies
    const benchHx = Math.max(-seatBox.min.x, seatBox.max.x);
    const benchHz = Math.max(-seatBox.min.z, seatBox.max.z);
    const benchBaseOffset = -seatBox.min.y - 0.07;
    const benchBodies: BenchDynamicBody[] = benches.map(b => ({
      homeX: b.x,
      homeZ: b.z,
      homeYaw: b.yaw,
      x: b.x,
      z: b.z,
      vx: 0,
      vz: 0,
      yaw: b.yaw,
      yawRate: 0,
      tiltX: 0,
      tiltZ: 0,
      tiltVx: 0,
      tiltVz: 0,
      hx: benchHx,
      hz: benchHz,
      baseOffsetY: benchBaseOffset,
    }));

    const dummy = new THREE.Object3D();
    dummy.rotation.order = "YXZ";
    const carHx = 0.88;
    const carHz = 2.34;

    const controller: CoastalFurnitureController = {
      stepAndCollide(dt: number, car: PlayerDriftPhysics) {
        let maxImpact = 0;
        let anyMoved = false;

        // Dynamic collisions between car and wooden benches (knock, slide & wobble across sand)
        const invCar = 1 / 1480;
        const invBench = 1 / 95;
        const invSum = invCar + invBench;

        for (let i = 0; i < benchBodies.length; i++) {
          const b = benchBodies[i];
          const dx = car.pos.x - b.x;
          const dz = car.pos.z - b.z;
          const maxReach = carHz + carHx + b.hx + b.hz;
          if (dx * dx + dz * dz <= maxReach * maxReach && car.pos.y < groundHeight(b.x, b.z) + 1.1) {
            const sep = find2DSeparation(
              car.pos.x,
              car.pos.z,
              car.heading,
              carHx,
              carHz,
              b.x,
              b.z,
              b.yaw,
              b.hx,
              b.hz
            );
            if (sep) {
              car.pos.x += sep.nx * sep.overlap * (invCar / invSum);
              car.pos.z += sep.nz * sep.overlap * (invCar / invSum);
              b.x -= sep.nx * sep.overlap * (invBench / invSum);
              b.z -= sep.nz * sep.overlap * (invBench / invSum);

              const rvx = car.vel.x - b.vx;
              const rvz = car.vel.z - b.vz;
              const vn = rvx * sep.nx + rvz * sep.nz;
              if (vn < 0) {
                const impact = -vn;
                maxImpact = Math.max(maxImpact, impact * 0.45);
                const j = (-(1 + 0.12) * vn) / invSum;
                car.vel.x += sep.nx * j * invCar;
                car.vel.z += sep.nz * j * invCar;
                b.vx -= sep.nx * j * invBench;
                b.vz -= sep.nz * j * invBench;

                const cross = (b.x - car.pos.x) * sep.nz - (b.z - car.pos.z) * sep.nx;
                car.yawRate += Math.max(-0.5, Math.min(0.5, cross * j * invCar * 0.08));
                b.yawRate += Math.max(-10, Math.min(10, -cross * j * invBench * 0.85));

                const hitMag = Math.min(4.8, j * invBench * 0.34);
                b.tiltVx += -sep.nz * hitMag;
                b.tiltVz += sep.nx * hitMag;
              }
            }
          }

          // Integrate sliding / wobbling bench motion onto island terrain
          const moving =
            Math.abs(b.vx) > 0.015 ||
            Math.abs(b.vz) > 0.015 ||
            Math.abs(b.yawRate) > 0.01 ||
            Math.abs(b.tiltX) > 0.004 ||
            Math.abs(b.tiltZ) > 0.004 ||
            Math.abs(b.tiltVx) > 0.01 ||
            Math.abs(b.tiltVz) > 0.01;
          if (moving) {
            const linDamp = Math.exp(-4.6 * dt);
            const rotDamp = Math.exp(-4.8 * dt);
            b.x += b.vx * dt;
            b.z += b.vz * dt;
            b.vx *= linDamp;
            b.vz *= linDamp;
            b.yaw += b.yawRate * dt;
            b.yawRate *= rotDamp;

            // Spring-wobble return
            b.tiltVx += (-36 * b.tiltX - 5.2 * b.tiltVx) * dt;
            b.tiltVz += (-36 * b.tiltZ - 5.2 * b.tiltVz) * dt;
            b.tiltX = Math.max(-0.85, Math.min(0.85, b.tiltX + b.tiltVx * dt));
            b.tiltZ = Math.max(-0.85, Math.min(0.85, b.tiltZ + b.tiltVz * dt));

            dummy.position.set(b.x, groundHeight(b.x, b.z) + b.baseOffsetY, b.z);
            dummy.rotation.set(b.tiltX, b.yaw, b.tiltZ);
            dummy.scale.setScalar(1);
            dummy.updateMatrix();
            benchMesh.setMatrixAt(i, dummy.matrix);
            benchMesh.instanceMatrix.needsUpdate = true;
            benchMesh.boundingSphere = null;
            anyMoved = true;
          }
        }

        return { impact: maxImpact, moved: anyMoved };
      },
      reset() {
        benchBodies.forEach((b, i) => {
          b.x = b.homeX;
          b.z = b.homeZ;
          b.vx = b.vz = b.yawRate = b.tiltX = b.tiltZ = b.tiltVx = b.tiltVz = 0;
          b.yaw = b.homeYaw;
          dummy.position.set(b.x, groundHeight(b.x, b.z) + b.baseOffsetY, b.z);
          dummy.rotation.set(0, b.yaw, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          benchMesh.setMatrixAt(i, dummy.matrix);
        });
        benchMesh.instanceMatrix.needsUpdate = true;
      },
    };

    onReady?.(controller);
  } finally {
    for (const geometry of unused) geometry.dispose();
  }
}
