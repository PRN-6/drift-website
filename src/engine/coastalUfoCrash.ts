import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ObstacleOBB } from "../types/arena.ts";
import type { PlayerDriftPhysics } from "./carPhysics.ts";
import { groundHeight, UFO_CRASH } from "./coastalLayout.ts";
import { createDetachedParts, createSaucerModel } from "./coastalSaucer.ts";
import { DriftSmokeSystem } from "./smokeSystem.ts";

type DebrisKind = "plate" | "cell" | "strut" | "vane";

interface UfoDebrisSpec {
  kind: DebrisKind;
  x: number;
  z: number;
  yaw: number;
}

interface UfoDebrisBody {
  kind: DebrisKind;
  index: number;
  homeX: number;
  homeZ: number;
  homeYaw: number;
  baseYOffset: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  yawRate: number;
  tipDirX: number;
  tipDirZ: number;
  tipAngle: number;
  tipVel: number;
  fallen: boolean;
  radius: number;
  mass: number;
  hx: number;
  hz: number;
}

export interface UfoCrashController {
  root: THREE.Group;
  step: (dt: number, car: PlayerDriftPhysics) => { impact: number; dirtyShadows: boolean };
  update: (dt: number, reducedMotion: boolean, camera: THREE.Camera) => void;
  reset: () => void;
  dispose: () => void;
}

function colorize(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  const c = new THREE.Color(hex);
  const count = g.getAttribute("position").count;
  const cols = new Float32Array(count * 3);
  for (let i = 0; i < cols.length; i += 3) c.toArray(cols, i);
  g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  g.deleteAttribute("uv");
  return g;
}

function buildPlateDebrisGeo(): THREE.BufferGeometry {
  const slab = colorize(new THREE.BoxGeometry(0.92, 0.12, 0.64), 0xbac6bb);
  const trim = colorize(new THREE.BoxGeometry(0.84, 0.14, 0.14).translate(0, 0.01, 0.16), 0x2c3342);
  const glowStrip = colorize(new THREE.BoxGeometry(0.46, 0.145, 0.07).translate(-0.14, 0.01, -0.15), 0x84d5c3);
  const scorch = colorize(new THREE.BoxGeometry(0.32, 0.135, 0.36).translate(0.28, 0.005, -0.08), 0x242126);
  const merged = mergeGeometries([slab, trim, glowStrip, scorch]);
  slab.dispose(); trim.dispose(); glowStrip.dispose(); scorch.dispose();
  return merged;
}

function buildCellDebrisGeo(): THREE.BufferGeometry {
  const core = colorize(new THREE.CylinderGeometry(0.18, 0.18, 0.62, 12).rotateZ(Math.PI / 2), 0x45f2bb);
  const capL = colorize(new THREE.CylinderGeometry(0.21, 0.21, 0.12, 12).rotateZ(Math.PI / 2).translate(-0.27, 0, 0), 0x353c4a);
  const capR = colorize(new THREE.CylinderGeometry(0.21, 0.21, 0.12, 12).rotateZ(Math.PI / 2).translate(0.27, 0, 0), 0xd89648);
  const band = colorize(new THREE.CylinderGeometry(0.20, 0.20, 0.08, 12).rotateZ(Math.PI / 2), 0x282d38);
  const merged = mergeGeometries([core, capL, capR, band]);
  core.dispose(); capL.dispose(); capR.dispose(); band.dispose();
  return merged;
}

function buildStrutDebrisGeo(): THREE.BufferGeometry {
  const pad = colorize(new THREE.CylinderGeometry(0.24, 0.32, 0.12, 10).translate(0, -0.14, 0), 0x303644);
  const leg = colorize(new THREE.CylinderGeometry(0.07, 0.09, 0.72, 8).rotateZ(0.42).translate(0.12, 0.12, 0), 0x9aa6b8);
  const joint = colorize(new THREE.BoxGeometry(0.22, 0.16, 0.22).translate(0.25, 0.38, 0), 0xd89648);
  const merged = mergeGeometries([pad, leg, joint]);
  pad.dispose(); leg.dispose(); joint.dispose();
  return merged;
}

function buildVaneDebrisGeo(): THREE.BufferGeometry {
  const fin = colorize(new THREE.BoxGeometry(0.76, 0.08, 0.38), 0x9aaeb0);
  const rib = colorize(new THREE.BoxGeometry(0.12, 0.24, 0.28).translate(-0.26, 0.08, 0), 0x272c37);
  const tip = colorize(new THREE.BoxGeometry(0.16, 0.095, 0.40).translate(0.30, 0, 0), 0xd89648);
  const merged = mergeGeometries([fin, rib, tip]);
  fin.dispose(); rib.dispose(); tip.dispose();
  return merged;
}

const DEBRIS_METRICS: Record<DebrisKind, { baseY: number; radius: number; mass: number; hx: number; hz: number }> = {
  plate: { baseY: 0.06, radius: 0.56, mass: 36, hx: 0.46, hz: 0.32 },
  cell: { baseY: 0.21, radius: 0.40, mass: 28, hx: 0.33, hz: 0.21 },
  strut: { baseY: 0.20, radius: 0.42, mass: 34, hx: 0.34, hz: 0.32 },
  vane: { baseY: 0.05, radius: 0.46, mass: 24, hx: 0.38, hz: 0.21 },
};

const DEBRIS_SPECS: UfoDebrisSpec[] = [
  // Scattered along the northwest skid trench & crater rim (clear lane to drive straight into parts!)
  { kind: "plate", x: 128.1, z: 86.7, yaw: 0.48 },
  { kind: "cell", x: 129.0, z: 88.0, yaw: -0.65 },
  { kind: "vane", x: 126.9, z: 87.9, yaw: 1.12 },
  { kind: "strut", x: 129.8, z: 85.4, yaw: 0.25 },
  { kind: "cell", x: 128.4, z: 95.3, yaw: 0.94 },
  { kind: "plate", x: 132.4, z: 96.4, yaw: -0.42 },
  { kind: "vane", x: 135.4, z: 94.1, yaw: 2.1 },
  { kind: "cell", x: 135.6, z: 91.6, yaw: 0.38 },
  { kind: "plate", x: 133.9, z: 86.0, yaw: -1.18 },
  { kind: "strut", x: 125.6, z: 88.6, yaw: 1.75 },
  { kind: "vane", x: 125.2, z: 93.4, yaw: -0.88 },
  { kind: "plate", x: 130.9, z: 97.2, yaw: 0.18 },
];

export function createUfoCrashSite(
  scene: THREE.Scene, obstacles: ObstacleOBB[], reflections: THREE.Texture, manager: THREE.LoadingManager,
): UfoCrashController {
  const root = new THREE.Group();
  root.name = "UFO Crash Site";
  scene.add(root);

  // 1. Main crash-landed saucer tilted & partially embedded in the scorched crater
  const craterY = groundHeight(UFO_CRASH.x, UFO_CRASH.z);
  const saucerGroup = new THREE.Group();
  saucerGroup.name = "Crashed UFO";
  saucerGroup.position.set(UFO_CRASH.x, craterY + 0.18, UFO_CRASH.z);
  saucerGroup.rotation.set(-0.17, -0.48, -0.24);
  root.add(saucerGroup);

  const loader = new THREE.TextureLoader(manager);
  const albedo = loader.load("/folio-env/ufo/weathered-alloy.webp");
  albedo.colorSpace = THREE.SRGBColorSpace;
  // Red stores surface relief, green roughness and blue the exposed metal fraction.
  const surface = loader.load("/folio-env/ufo/alloy-surface.webp");
  const alloy = new THREE.MeshStandardMaterial({
    vertexColors: true, map: albedo, roughnessMap: surface, metalnessMap: surface,
    bumpMap: surface, bumpScale: 0.016, metalness: 0.92, roughness: 0.93,
    envMap: reflections, envMapIntensity: 0.77, side: THREE.DoubleSide,
  });
  const posePilot = createSaucerModel(saucerGroup, alloy, reflections);
  // Register static saucer hull collision
  obstacles.push({
    x: UFO_CRASH.x,
    z: UFO_CRASH.z,
    heading: -0.58,
    hx: 2.85,
    hz: 2.85,
  });

  const debrisMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const podGroup = new THREE.Group();
  const podX = 134.6, podZ = 88.4;
  podGroup.position.set(podX, groundHeight(podX, podZ) + 0.32, podZ);
  podGroup.rotation.set(1.06, 0.28, -0.46);
  const finX = 126.3, finZ = 91.6;
  const wing = new THREE.Group();
  wing.position.set(finX, groundHeight(finX, finZ) + 0.14, finZ);
  wing.rotation.set(0.22, 1.62, -0.25);
  createDetachedParts(podGroup, wing, debrisMat, alloy);
  root.add(podGroup, wing);
  obstacles.push(
    { x: podX, z: podZ, heading: 0.28, hx: 0.74, hz: 0.96 },
    { x: finX, z: finZ, heading: 1.62, hx: 1.06, hz: 0.82 },
  );

  // Heaped soil and clinker follow both shoulders of the entry gouge.
  const clods: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 36; i++) {
    const along = (i % 18) / 17;
    const side = i < 18 ? -1 : 1;
    const offset = side * (1.32 + 0.38 * Math.sin(i * 2.94));
    const x = 123.9 + along * 5.9 - offset * 0.6;
    const z = 85.4 + along * 4.6 + offset * 0.8;
    const size = 0.14 + 0.36 * along + 0.13 * Math.sin(i * 3.5);
    const clod = new THREE.IcosahedronGeometry(1, 0)
      .scale(size * 1.4, size * 0.65, size).rotateY(i * 2.1)
      .translate(x, groundHeight(x,z) + 0.04, z);
    clods.push(colorize(clod, [0x83583f, 0xa57149, 0x694f41][i % 3]));
  }
  const berm = new THREE.Mesh(mergeGeometries(clods), debrisMat);
  clods.forEach(geometry => geometry.dispose());
  berm.castShadow = berm.receiveShadow = true;
  root.add(berm);

  const geos: Record<DebrisKind, THREE.BufferGeometry> = {
    plate: buildPlateDebrisGeo(),
    cell: buildCellDebrisGeo(),
    strut: buildStrutDebrisGeo(),
    vane: buildVaneDebrisGeo(),
  };
  const byKind: Record<DebrisKind, UfoDebrisBody[]> = { plate: [], cell: [], strut: [], vane: [] };
  const bodies: UfoDebrisBody[] = DEBRIS_SPECS.map((spec) => {
    const m = DEBRIS_METRICS[spec.kind];
    const gy = groundHeight(spec.x, spec.z);
    const body: UfoDebrisBody = {
      kind: spec.kind,
      index: byKind[spec.kind].length,
      homeX: spec.x,
      homeZ: spec.z,
      homeYaw: spec.yaw,
      baseYOffset: m.baseY,
      x: spec.x,
      y: gy + m.baseY,
      z: spec.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: spec.yaw,
      yawRate: 0,
      tipDirX: 1,
      tipDirZ: 0,
      tipAngle: 0,
      tipVel: 0,
      fallen: false,
      radius: m.radius,
      mass: m.mass,
      hx: m.hx,
      hz: m.hz,
    };
    byKind[spec.kind].push(body);
    return body;
  });

  const meshes: Record<DebrisKind, THREE.InstancedMesh> = {
    plate: new THREE.InstancedMesh(geos.plate, debrisMat, byKind.plate.length),
    cell: new THREE.InstancedMesh(geos.cell, debrisMat, byKind.cell.length),
    strut: new THREE.InstancedMesh(geos.strut, debrisMat, byKind.strut.length),
    vane: new THREE.InstancedMesh(geos.vane, debrisMat, byKind.vane.length),
  };

  const dummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 1, 0);
  const tipAxis = new THREE.Vector3();
  const tipQuat = new THREE.Quaternion();
  const spinQuat = new THREE.Quaternion();

  // Include displaced parts in the broad phase after players push them away.
  let debrisReach = 0;
  let settling = false;
  const idleStep = { impact: 0, dirtyShadows: false };
  function writeBodyTransform(b: UfoDebrisBody) {
    debrisReach = Math.max(debrisReach, Math.abs(b.x - UFO_CRASH.x) + 4, Math.abs(b.z - UFO_CRASH.z) + 4);
    dummy.position.set(b.x, b.y, b.z);
    if (b.tipAngle > 0.002) {
      tipAxis.set(-b.tipDirZ, 0, b.tipDirX).normalize();
      tipQuat.setFromAxisAngle(tipAxis, b.tipAngle);
      spinQuat.setFromAxisAngle(upVec, b.yaw);
      dummy.quaternion.copy(tipQuat).multiply(spinQuat);
    } else {
      dummy.rotation.set(0, b.yaw, 0);
    }
    dummy.updateMatrix();
    meshes[b.kind].setMatrixAt(b.index, dummy.matrix);
  }

  for (const kind of ["plate", "cell", "strut", "vane"] as const) {
    const mesh = meshes[kind];
    mesh.name = `UfoDebris_${kind}`;
    mesh.castShadow = mesh.receiveShadow = true;
    for (const b of byKind[kind]) writeBodyTransform(b);
    mesh.instanceMatrix.needsUpdate = true;
    root.add(mesh);
  }

  const smoke = new DriftSmokeSystem(scene, 36, {
    groundHeight,
    sunColor: 0xb2af9f,
    shadowColor: 0x464249,
    plume: true,
  });
  const breach = saucerGroup.localToWorld(new THREE.Vector3(-2.05, 0.58, -1.15));
  const pod = podGroup.localToWorld(new THREE.Vector3(0, 0.74, 0));
  const bounds = new THREE.Sphere(new THREE.Vector3(UFO_CRASH.x, craterY + 2.5, UFO_CRASH.z), 8);
  const frustum = new THREE.Frustum();
  const clip = new THREE.Matrix4();
  smoke.mesh.visible = false;
  let elapsed = 0, emitTimer = 0, puff = 0;
  let primed = false;
  function advanceSmoke(dt: number) {
    emitTimer += dt;
    while (emitTimer >= 0.17) {
      emitTimer -= 0.17;
      const small = ++puff % 4 === 0;
      const source = small ? pod : breach;
      smoke.emitPlume(source.x, source.y, source.z, -0.53, small ? 0.9 : 1.35, -0.16,
        small ? 2.5 : 3.9, small ? 0.40 : 0.66, small ? 1.75 : 3.3, small ? 0.42 : 0.56, 0.50);
    }
    smoke.update(dt, []);
  }

  const carHx = 0.88;
  const carHz = 2.34;
  const invCar = 1 / 1480;

  return {
    root,
    step(dt: number, car: PlayerDriftPhysics) {
      if (!settling && (Math.abs(car.pos.x - UFO_CRASH.x) > debrisReach ||
          Math.abs(car.pos.z - UFO_CRASH.z) > debrisReach)) return idleStep;
      settling = false;
      let maxImpact = 0;
      const dirty: Record<DebrisKind, boolean> = { plate: false, cell: false, strut: false, vane: false };

      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (car.pos.y > b.y + 0.8 || car.pos.y + 1.8 < b.y - 0.4) continue;
        const dx = car.pos.x - b.x;
        const dz = car.pos.z - b.z;
        const reach = carHz + b.radius + 0.5;
        if (dx * dx + dz * dz <= reach * reach) {
          const dist = Math.hypot(dx, dz) || 0.001;
          const minDist = Math.max(b.hx, b.hz) + carHx;
          if (dist < minDist) {
            const nx = dx / dist;
            const nz = dz / dist;
            const overlap = minDist - dist;
            const invProp = 1 / b.mass;
            const invSum = invCar + invProp;
            car.pos.x += nx * overlap * (invCar / invSum);
            car.pos.z += nz * overlap * (invCar / invSum);
            b.x -= nx * overlap * (invProp / invSum);
            b.z -= nz * overlap * (invProp / invSum);
            writeBodyTransform(b);
            dirty[b.kind] = true;

            const rvx = car.vel.x - b.vx;
            const rvz = car.vel.z - b.vz;
            const vn = rvx * nx + rvz * nz;
            if (vn < 0) {
              const impact = -vn;
              maxImpact = Math.max(maxImpact, impact * (b.mass / 120));
              const j = (-(1 + 0.18) * vn) / invSum;
              car.vel.x += nx * j * invCar;
              car.vel.z += nz * j * invCar;
              b.vx -= nx * j * invProp;
              b.vz -= nz * j * invProp;
              b.vy = Math.max(b.vy, Math.min(2.1, impact * 0.12));

              const cross = (b.x - car.pos.x) * nz - (b.z - car.pos.z) * nx;
              b.yawRate += THREE.MathUtils.clamp(-cross * impact * 0.55, -14, 14);
              if (!b.fallen) {
                b.tipDirX = -nx;
                b.tipDirZ = -nz;
                b.tipVel += Math.min(9.0, impact * 0.9);
              }
              dirty[b.kind] = true;
            }
          }
        }
      }

      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        const moving =
          Math.abs(b.vx) > 0.02 ||
          Math.abs(b.vz) > 0.02 ||
          Math.abs(b.vy) > 0.02 ||
          Math.abs(b.yawRate) > 0.02 ||
          Math.abs(b.tipVel) > 0.02;
        if (!moving) continue;
        settling = true;

        const damp = Math.exp(-4.4 * dt);
        b.vx *= damp;
        b.vz *= damp;
        b.yawRate *= Math.exp(-5.0 * dt);
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        b.yaw += b.yawRate * dt;

        const gy = groundHeight(b.x, b.z) + b.baseYOffset;
        b.vy -= 20 * dt;
        b.y += b.vy * dt;
        if (b.y <= gy) {
          b.y = gy;
          b.vy = b.vy < -2.2 ? -b.vy * 0.25 : 0;
        }

        if (b.tipVel !== 0 || (b.tipAngle > 0 && b.tipAngle < Math.PI * 0.5)) {
          b.tipAngle += b.tipVel * dt;
          b.tipVel -= 6.5 * dt;
          if (b.tipAngle >= Math.PI * 0.48) {
            b.tipAngle = Math.PI * 0.48;
            b.tipVel = 0;
            b.fallen = true;
          } else if (b.tipAngle <= 0) {
            b.tipAngle = 0;
            b.tipVel = 0;
          }
        }
        writeBodyTransform(b);
        dirty[b.kind] = true;
      }

      let dirtyShadows = false;
      for (const kind of ["plate", "cell", "strut", "vane"] as const) {
        if (dirty[kind]) {
          meshes[kind].instanceMatrix.needsUpdate = true;
          meshes[kind].computeBoundingSphere();
          dirtyShadows = true;
        }
      }

      return { impact: maxImpact, dirtyShadows };
    },
    update(dt, reducedMotion, camera) {
      camera.updateMatrixWorld();
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(clip);
      smoke.mesh.visible = frustum.intersectsSphere(bounds);
      if (!smoke.mesh.visible) return;
      if (!primed) {
        for (let i = 0; i < 16; i++) advanceSmoke(0.20);
        primed = true;
      }
      if (!reducedMotion) {
        elapsed += dt;
        advanceSmoke(dt);
      }
      posePilot(reducedMotion ? 2.2 : elapsed);
    },
    reset() {
      debrisReach = 0;
      settling = false;
      for (const b of bodies) {
        b.x = b.homeX;
        b.z = b.homeZ;
        b.y = groundHeight(b.homeX, b.homeZ) + b.baseYOffset;
        b.vx = b.vy = b.vz = 0;
        b.yaw = b.homeYaw;
        b.yawRate = 0;
        b.tipAngle = 0;
        b.tipVel = 0;
        b.fallen = false;
        writeBodyTransform(b);
      }
      for (const kind of ["plate", "cell", "strut", "vane"] as const) {
        meshes[kind].instanceMatrix.needsUpdate = true;
        meshes[kind].computeBoundingSphere();
      }
    },
    dispose() {
      smoke.dispose();
      albedo.dispose();
      surface.dispose();
      const materials = new Set<THREE.Material>();
      root.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        node.geometry.dispose();
        if (node instanceof THREE.InstancedMesh) node.dispose();
        materials.add(node.material);
      });
      materials.forEach(material => material.dispose());
      root.parent?.remove(root);
    },
  };
}
