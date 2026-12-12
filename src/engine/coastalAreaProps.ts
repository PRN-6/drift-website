import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ObstacleOBB } from "../types/arena.ts";
import type { PlayerDriftPhysics } from "./carPhysics.ts";
import { groundHeight, portfolioSites, SOCIAL_PLAZA } from "./coastalLayout.ts";

type PropKind = "tyre" | "cone" | "barrel" | "crate";

interface AreaPropSpec {
  kind: PropKind;
  x: number;
  z: number;
  elevationOffset: number;
  yaw: number;
  tint?: number;
}

interface AreaPropBody {
  kind: PropKind;
  index: number;
  homeX: number;
  homeZ: number;
  homeElevationOffset: number;
  homeYaw: number;
  baseYOffset: number;
  restYOffset: number;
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
  halfHeight: number;
  mass: number;
  hx: number;
  hz: number;
  tint: number;
}

export interface CoastalAreaPropsController {
  group: THREE.Group;
  step: (dt: number, car: PlayerDriftPhysics) => { impact: number; dirtyShadows: boolean };
  reset: () => void;
  dispose: () => void;
}

const STOP_YAWS: Record<string, number> = {
  work: -0.04,
  projects: 0.12,
  contact: 0.08,
  about: 0.43,
  controls: 0.18,
};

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

function buildTyreGeometry(): THREE.BufferGeometry {
  const tread = colorize(new THREE.TorusGeometry(0.36, 0.145, 10, 22).rotateX(Math.PI / 2), 0x26212c);
  const sidewall = colorize(new THREE.CylinderGeometry(0.49, 0.49, 0.18, 22), 0x332e39);
  const rim = colorize(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 16), 0x8f97a0);
  const merged = mergeGeometries([tread, sidewall, rim]);
  tread.dispose();
  sidewall.dispose();
  rim.dispose();
  return merged;
}

function buildConeGeometry(): THREE.BufferGeometry {
  const base = colorize(new THREE.BoxGeometry(0.56, 0.10, 0.56).translate(0, -0.35, 0), 0x242232);
  const lower = colorize(new THREE.CylinderGeometry(0.16, 0.24, 0.28, 14).translate(0, -0.17, 0), 0xf64528);
  const stripe = colorize(new THREE.CylinderGeometry(0.115, 0.16, 0.17, 14).translate(0, 0.055, 0), 0xfff3dc);
  const tip = colorize(new THREE.CylinderGeometry(0.042, 0.115, 0.26, 14).translate(0, 0.27, 0), 0xf64528);
  const merged = mergeGeometries([base, lower, stripe, tip]);
  base.dispose();
  lower.dispose();
  stripe.dispose();
  tip.dispose();
  return merged;
}

function buildBarrelGeometry(): THREE.BufferGeometry {
  const body = colorize(new THREE.CylinderGeometry(0.34, 0.34, 0.94, 16), 0xffffff);
  const topRim = colorize(new THREE.CylinderGeometry(0.355, 0.355, 0.07, 16).translate(0, 0.45, 0), 0x565a66);
  const midRim = colorize(new THREE.CylinderGeometry(0.355, 0.355, 0.06, 16).translate(0, 0.0, 0), 0x626673);
  const botRim = colorize(new THREE.CylinderGeometry(0.355, 0.355, 0.07, 16).translate(0, -0.45, 0), 0x565a66);
  const merged = mergeGeometries([body, topRim, midRim, botRim]);
  body.dispose();
  topRim.dispose();
  midRim.dispose();
  botRim.dispose();
  return merged;
}

function buildCrateGeometry(): THREE.BufferGeometry {
  const core = colorize(new THREE.BoxGeometry(0.78, 0.78, 0.78), 0x9b5a2d);
  const frameX = colorize(new THREE.BoxGeometry(0.84, 0.12, 0.84).translate(0, 0.36, 0), 0xd88c49);
  const frameB = colorize(new THREE.BoxGeometry(0.84, 0.12, 0.84).translate(0, -0.36, 0), 0xd88c49);
  const struts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.36, 0.36]) {
    for (const sz of [-0.36, 0.36]) {
      struts.push(colorize(new THREE.BoxGeometry(0.12, 0.84, 0.12).translate(sx, 0, sz), 0xd88c49));
    }
  }
  const merged = mergeGeometries([core, frameX, frameB, ...struts]);
  core.dispose();
  frameX.dispose();
  frameB.dispose();
  struts.forEach((s) => s.dispose());
  return merged;
}

function findSeparation(
  ax: number,
  az: number,
  aYaw: number,
  ahx: number,
  ahz: number,
  b: Pick<ObstacleOBB, "x" | "z" | "heading" | "hx" | "hz">
): { nx: number; nz: number; overlap: number } | null {
  const aFwdX = Math.sin(aYaw), aFwdZ = Math.cos(aYaw);
  const aLeftX = Math.cos(aYaw), aLeftZ = -Math.sin(aYaw);
  const bFwdX = Math.sin(b.heading), bFwdZ = Math.cos(b.heading);
  const bLeftX = Math.cos(b.heading), bLeftZ = -Math.sin(b.heading);

  const dx = ax - b.x;
  const dz = az - b.z;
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
    const rb = b.hx * Math.abs(bLeftX * ux + bLeftZ * uz) + b.hz * Math.abs(bFwdX * ux + bFwdZ * uz);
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

function buildAreaPropSpecs(): AreaPropSpec[] {
  const specs: AreaPropSpec[] = [];
  const addLocal = (cx: number, cz: number, yaw: number, lx: number, lz: number, kind: PropKind, elevationOffset = 0, rot = 0, tint = 0xffffff) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    specs.push({
      kind,
      x: cx + lx * c + lz * s,
      z: cz - lx * s + lz * c,
      elevationOffset,
      yaw: yaw + rot,
      tint,
    });
  };

  for (const site of portfolioSites) {
    const yaw = STOP_YAWS[site.id] ?? 0;
    const x = site.x, z = site.z;

    if (site.id === "work") {
      // Service bay forecourt: stacked tyre piles, fuel drums & apron traffic cones
      addLocal(x, z, yaw, -6.5, 1.2, "tyre", 0, 0.2);
      addLocal(x, z, yaw, -6.5, 1.2, "tyre", 0.30, 0.9);
      addLocal(x, z, yaw, -5.5, 2.0, "tyre", 0, -0.4);
      addLocal(x, z, yaw, -6.8, -0.6, "barrel", 0, 0.1, 0xd93829);
      addLocal(x, z, yaw, -5.9, -1.0, "barrel", 0, 0.4, 0x168f88);

      addLocal(x, z, yaw, 6.4, 0.6, "crate", 0, 0.15);
      addLocal(x, z, yaw, 6.45, 0.65, "crate", 0.84, -0.25);
      addLocal(x, z, yaw, 6.2, 2.1, "tyre", 0, 0.5);
      addLocal(x, z, yaw, 5.2, 2.5, "barrel", 0, 0, 0xe89c24);

      addLocal(x, z, yaw, -5.6, 1.1, "cone", 0);
      addLocal(x, z, yaw, 5.6, 1.1, "cone", 0);
      addLocal(x, z, yaw, -4.1, 6.0, "cone", 0);
      addLocal(x, z, yaw, 4.1, 6.0, "cone", 0);
    } else if (site.id === "projects") {
      // Pit garage forecourt flanks: crates, stacked tyres, drums & striped cones
      addLocal(x, z, yaw, -6.7, 0.3, "crate", 0, -0.18);
      addLocal(x, z, yaw, -6.65, 0.32, "crate", 0.84, 0.22);
      addLocal(x, z, yaw, -5.8, 1.6, "tyre", 0, 0.1);
      addLocal(x, z, yaw, -5.8, 1.6, "tyre", 0.30, 0.8);
      addLocal(x, z, yaw, -6.9, 1.8, "barrel", 0, 0, 0xe89c24);

      addLocal(x, z, yaw, 6.6, 0.4, "barrel", 0, 0.2, 0xd93829);
      addLocal(x, z, yaw, 6.4, 1.5, "barrel", 0, -0.3, 0x168f88);
      addLocal(x, z, yaw, 5.5, 1.9, "tyre", 0, 0.4);
      addLocal(x, z, yaw, 7.1, 1.6, "crate", 0, 0.28);

      addLocal(x, z, yaw, -6.1, -0.2, "cone", 0);
      addLocal(x, z, yaw, 6.1, -0.2, "cone", 0);
      addLocal(x, z, yaw, -4.3, 5.8, "cone", 0);
      addLocal(x, z, yaw, 4.3, 5.8, "cone", 0);
    } else if (site.id === "contact") {
      // Radio trailer yard: comms supply crates, repeater fuel drums & cones
      addLocal(x, z, yaw, -5.8, 0.1, "crate", 0, 0.12);
      addLocal(x, z, yaw, -4.8, 0.3, "barrel", 0, 0, 0x168f88);
      addLocal(x, z, yaw, -5.3, -0.8, "barrel", 0, 0.5, 0xe89c24);
      addLocal(x, z, yaw, -4.75, -0.22, "cone", 0);

      addLocal(x, z, yaw, 5.7, -0.4, "tyre", 0, 0.3);
      addLocal(x, z, yaw, 5.7, -0.4, "tyre", 0.30, -0.5);
      addLocal(x, z, yaw, 5.04, -1.16, "cone", 0);
      addLocal(x, z, yaw, 6.2, 0.9, "crate", 0, -0.25);

      addLocal(x, z, yaw, -4.0, 5.4, "cone", 0);
      addLocal(x, z, yaw, 4.0, 5.4, "cone", 0);
    } else if (site.id === "about") {
      // Driver's podium courtyard: pit lane tyres, crates, fuel drums & cones
      addLocal(x, z, yaw, -6.9, 0.0, "tyre", 0, 0.15);
      addLocal(x, z, yaw, -6.9, 0.0, "tyre", 0.30, 0.7);
      addLocal(x, z, yaw, -6.0, 1.1, "tyre", 0, -0.35);
      addLocal(x, z, yaw, -6.5, -1.2, "barrel", 0, 0.1, 0xd93829);
      addLocal(x, z, yaw, -5.0, 4.8, "cone", 0);

      addLocal(x, z, yaw, 6.9, 0.1, "crate", 0, -0.2);
      addLocal(x, z, yaw, 6.9, 0.1, "crate", 0.84, 0.18);
      addLocal(x, z, yaw, 6.0, 1.2, "barrel", 0, 0, 0xe89c24);
      addLocal(x, z, yaw, 5.0, 4.8, "cone", 0);
    } else if (site.id === "controls") {
      // Frame the Controls garden driveway entrance on sandy apron outside the flower bed
      addLocal(x, z, yaw, -4.8, 9.2, "tyre", 0, 0.12);
      addLocal(x, z, yaw, -4.8, 9.2, "tyre", 0.30, 0.78);
      addLocal(x, z, yaw, -3.5, 9.8, "cone", 0);
      addLocal(x, z, yaw, 4.8, 9.2, "crate", 0, 0.24);
      addLocal(x, z, yaw, 4.8, 9.2, "crate", 0.84, -0.2);
      addLocal(x, z, yaw, 5.7, 8.6, "barrel", 0, 0, 0x168f88);
      addLocal(x, z, yaw, 3.5, 9.8, "cone", 0);
    }
  }

  // Socials Plaza entrance & outer clearing sand clusters (clear of pedestals & center)
  addLocal(SOCIAL_PLAZA.x - 12.8, SOCIAL_PLAZA.z + 5.2, 0, 0, 0, "tyre", 0, 0.2);
  addLocal(SOCIAL_PLAZA.x - 12.8, SOCIAL_PLAZA.z + 5.2, 0, 0, 0, "tyre", 0.30, 0.9);
  addLocal(SOCIAL_PLAZA.x - 11.7, SOCIAL_PLAZA.z + 6.0, 0, 0, 0, "crate", 0, 0.35);
  addLocal(SOCIAL_PLAZA.x - 6.8, SOCIAL_PLAZA.z + 11.4, 0, 0, 0, "cone", 0);
  addLocal(SOCIAL_PLAZA.x + 6.8, SOCIAL_PLAZA.z + 12.0, 0, 0, 0, "cone", 0);
  addLocal(SOCIAL_PLAZA.x + 12.8, SOCIAL_PLAZA.z + 3.4, 0, 0, 0, "barrel", 0, 0, 0x168f88);
  addLocal(SOCIAL_PLAZA.x + 12.2, SOCIAL_PLAZA.z + 4.4, 0, 0, 0, "tyre", 0, -0.2);

  return specs;
}

const PROP_META: Record<
  PropKind,
  { baseY: number; restY: number; radius: number; halfH: number; mass: number; hx: number; hz: number; tipThreshold: number }
> = {
  tyre: { baseY: 0.145, restY: 0.145, radius: 0.49, halfH: 0.145, mass: 26, hx: 0.48, hz: 0.48, tipThreshold: 1.5 },
  cone: { baseY: 0.40, restY: 0.18, radius: 0.28, halfH: 0.40, mass: 10, hx: 0.28, hz: 0.28, tipThreshold: 0.34 },
  barrel: { baseY: 0.47, restY: 0.34, radius: 0.35, halfH: 0.47, mass: 42, hx: 0.35, hz: 0.35, tipThreshold: 0.42 },
  crate: { baseY: 0.42, restY: 0.42, radius: 0.56, halfH: 0.42, mass: 36, hx: 0.42, hz: 0.42, tipThreshold: 0.65 },
};

/**
 * Adds knockable, physics-driven rally props (tyre stacks, traffic cones, fuel barrels & crates)
 * around all portfolio areas and Socials Plaza for satisfying collisions and scatter chains.
 */
export function createCoastalAreaProps(scene: THREE.Scene): CoastalAreaPropsController {
  const group = new THREE.Group();
  group.name = "Coastal knockable area props";
  scene.add(group);

  const specs = buildAreaPropSpecs();
  const byKind: Record<PropKind, AreaPropBody[]> = { tyre: [], cone: [], barrel: [], crate: [] };

  const bodies: AreaPropBody[] = specs.map((spec) => {
    const m = PROP_META[spec.kind];
    const gy = groundHeight(spec.x, spec.z);
    const index = byKind[spec.kind].length;
    const body: AreaPropBody = {
      kind: spec.kind,
      index,
      homeX: spec.x,
      homeZ: spec.z,
      homeElevationOffset: spec.elevationOffset,
      homeYaw: spec.yaw,
      baseYOffset: m.baseY,
      restYOffset: m.restY,
      x: spec.x,
      y: gy + m.baseY + spec.elevationOffset,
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
      halfHeight: m.halfH,
      mass: m.mass,
      hx: m.hx,
      hz: m.hz,
      tint: spec.tint ?? 0xffffff,
    };
    byKind[spec.kind].push(body);
    return body;
  });

  const geos: Record<PropKind, THREE.BufferGeometry> = {
    tyre: buildTyreGeometry(),
    cone: buildConeGeometry(),
    barrel: buildBarrelGeometry(),
    crate: buildCrateGeometry(),
  };
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });

  const meshes: Record<PropKind, THREE.InstancedMesh> = {
    tyre: new THREE.InstancedMesh(geos.tyre, material, byKind.tyre.length),
    cone: new THREE.InstancedMesh(geos.cone, material, byKind.cone.length),
    barrel: new THREE.InstancedMesh(geos.barrel, material, byKind.barrel.length),
    crate: new THREE.InstancedMesh(geos.crate, material, byKind.crate.length),
  };

  const dummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 1, 0);
  const tipAxis = new THREE.Vector3();
  const tipQuat = new THREE.Quaternion();
  const spinQuat = new THREE.Quaternion();
  const tempColor = new THREE.Color();

  function writeTransform(b: AreaPropBody) {
    dummy.position.set(b.x, b.y, b.z);
    if (b.tipAngle > 0.002) {
      // Lean cleanly away along world tipDir vector, preserving local spin around prop axis
      tipAxis.set(-b.tipDirZ, 0, b.tipDirX).normalize();
      tipQuat.setFromAxisAngle(tipAxis, b.tipAngle);
      spinQuat.setFromAxisAngle(upVec, b.yaw);
      dummy.quaternion.copy(tipQuat).multiply(spinQuat);
    } else {
      dummy.rotation.set(0, b.yaw, 0);
      dummy.updateMatrix();
      meshes[b.kind].setMatrixAt(b.index, dummy.matrix);
      return;
    }
    dummy.updateMatrix();
    meshes[b.kind].setMatrixAt(b.index, dummy.matrix);
  }

  for (const kind of ["tyre", "cone", "barrel", "crate"] as const) {
    const mesh = meshes[kind];
    mesh.name = `AreaProps_${kind}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    for (const b of byKind[kind]) {
      writeTransform(b);
      if (kind === "barrel") {
        tempColor.setHex(b.tint);
        mesh.setColorAt(b.index, tempColor);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
  }

  const carHx = 0.88;
  const carHz = 2.34;
  const invCar = 1 / 1480;

  return {
    group,
    step(dt: number, car: PlayerDriftPhysics) {
      let maxImpact = 0;
      const dirty: Record<PropKind, boolean> = { tyre: false, cone: false, barrel: false, crate: false };

      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (car.pos.y > b.y + b.halfHeight + 0.08 || car.pos.y + 1.8 < b.y - b.halfHeight) continue;
        const dx = car.pos.x - b.x;
        const dz = car.pos.z - b.z;
        const reach = carHz + b.radius + 0.6;
        if (dx * dx + dz * dz <= reach * reach) {
          const sep = findSeparation(car.pos.x, car.pos.z, car.heading, carHx, carHz, {
            x: b.x,
            z: b.z,
            heading: b.yaw,
            hx: b.hx,
            hz: b.hz,
          });
          if (sep) {
            const invProp = 1 / b.mass;
            const invSum = invCar + invProp;
            car.pos.x += sep.nx * sep.overlap * (invCar / invSum);
            car.pos.z += sep.nz * sep.overlap * (invCar / invSum);
            b.x -= sep.nx * sep.overlap * (invProp / invSum);
            b.z -= sep.nz * sep.overlap * (invProp / invSum);

            const rvx = car.vel.x - b.vx;
            const rvz = car.vel.z - b.vz;
            const vn = rvx * sep.nx + rvz * sep.nz;
            if (vn < 0) {
              const impact = -vn;
              maxImpact = Math.max(maxImpact, impact * (b.mass / 160));
              const j = (-(1 + 0.12) * vn) / invSum;
              car.vel.x += sep.nx * j * invCar;
              car.vel.z += sep.nz * j * invCar;
              b.vx -= sep.nx * j * invProp;
              b.vz -= sep.nz * j * invProp;
              b.vy = Math.max(b.vy, Math.min(1.6, impact * 0.09));

              const cross = (b.x - car.pos.x) * sep.nz - (b.z - car.pos.z) * sep.nx;
              b.yawRate += THREE.MathUtils.clamp(-cross * impact * 0.45, -12, 12);

              // Direct tip direction along horizontal push away from truck
              if (!b.fallen) {
                const px = -sep.nx;
                const pz = -sep.nz;
                const plen = Math.hypot(px, pz) || 1;
                b.tipDirX = px / plen;
                b.tipDirZ = pz / plen;
                b.tipVel += Math.min(11.5, impact * 1.15);
              }
              dirty[b.kind] = true;
            }
          }
        }
      }

      // Simple prop-to-prop scatter push for stacked or tightly clustered props
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        const aMoving = Math.abs(a.vx) > 0.08 || Math.abs(a.vz) > 0.08;
        if (!aMoving) continue;
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j];
          if (Math.abs(a.y - b.y) > a.halfHeight + b.halfHeight + 0.25) continue;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const minR = (a.radius + b.radius) * 0.85;
          const dSq = dx * dx + dz * dz;
          if (dSq > 0.0001 && dSq < minR * minR) {
            const dist = Math.sqrt(dSq);
            const nx = dx / dist;
            const nz = dz / dist;
            const push = (minR - dist) * 0.5;
            a.x -= nx * push;
            a.z -= nz * push;
            b.x += nx * push;
            b.z += nz * push;

            const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
            if (rel > 0) {
              const total = a.mass + b.mass;
              const jImp = ((1.35 * rel) * a.mass * b.mass) / total;
              a.vx -= (jImp / a.mass) * nx;
              a.vz -= (jImp / a.mass) * nz;
              b.vx += (jImp / b.mass) * nx;
              b.vz += (jImp / b.mass) * nz;
              if (!b.fallen && jImp / b.mass > 1.2) {
                b.tipDirX = nx;
                b.tipDirZ = nz;
                b.tipVel += 3.2;
              }
              dirty[a.kind] = true;
              dirty[b.kind] = true;
            }
          }
        }
      }

      // Integrate motion, gravity, falling stacks & settled resting heights
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        const resting =
          !dirty[b.kind] &&
          Math.abs(b.vx) <= 0.02 &&
          Math.abs(b.vz) <= 0.02 &&
          Math.abs(b.vy) <= 0.02 &&
          Math.abs(b.yawRate) <= 0.02 &&
          Math.abs(b.tipVel) <= 0.01 &&
          ((!b.fallen && b.tipAngle <= 0.005) || (b.fallen && b.tipAngle >= Math.PI * 0.5 - 0.01));
        if (resting && b.homeElevationOffset <= 0.05) continue;

        let supportFloor = groundHeight(b.x, b.z) + THREE.MathUtils.lerp(b.baseYOffset, b.restYOffset, Math.min(1, b.tipAngle / (Math.PI * 0.5)));

        // Stacked props keep resting atop their lower partner until the lower prop shifts away
        if (b.homeElevationOffset > 0.05 && Math.hypot(b.x - b.homeX, b.z - b.homeZ) < b.radius * 1.15) {
          for (let k = 0; k < bodies.length; k++) {
            const s = bodies[k];
            if (s !== b && s.homeElevationOffset === 0 && Math.hypot(s.x - b.x, s.z - b.z) < (s.radius + b.radius) * 0.72) {
              supportFloor = Math.max(supportFloor, s.y + s.halfHeight + b.halfHeight - 0.02);
              break;
            }
          }
        }

        const needsUpdate = !resting || b.y > supportFloor + 0.015;
        if (!needsUpdate) continue;

        const linDamp = Math.exp((b.y > supportFloor + 0.02 ? -1.6 : -4.8) * dt);
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        b.vx *= linDamp;
        b.vz *= linDamp;
        b.yaw += b.yawRate * dt;
        b.yawRate *= Math.exp(-4.4 * dt);

        if (b.y > supportFloor + 0.005 || b.vy > 0) {
          b.vy -= 19.5 * dt;
          b.y += b.vy * dt;
          if (b.y <= supportFloor) {
            b.y = supportFloor;
            b.vy = b.vy < -2.6 ? -b.vy * 0.25 : 0;
          }
        } else {
          b.y = supportFloor;
          b.vy = 0;
        }

        const threshold = PROP_META[b.kind].tipThreshold;
        if (!b.fallen) {
          if (b.tipAngle > threshold) {
            b.fallen = true;
          } else {
            b.tipVel += (-28 * b.tipAngle - 5.2 * b.tipVel) * dt;
          }
        }
        if (b.fallen) {
          const target = Math.PI * 0.5;
          b.tipVel += 18 * dt;
          b.tipAngle = Math.min(target, b.tipAngle + b.tipVel * dt);
          if (b.tipAngle >= target) b.tipVel = 0;
        } else {
          b.tipAngle = Math.max(0, b.tipAngle + b.tipVel * dt);
        }

        writeTransform(b);
        dirty[b.kind] = true;
      }

      let anyMoved = false;
      for (const kind of ["tyre", "cone", "barrel", "crate"] as const) {
        if (dirty[kind]) {
          meshes[kind].instanceMatrix.needsUpdate = true;
          anyMoved = true;
        }
      }

      return { impact: maxImpact, dirtyShadows: anyMoved };
    },
    reset() {
      for (const b of bodies) {
        const gy = groundHeight(b.homeX, b.homeZ);
        b.x = b.homeX;
        b.z = b.homeZ;
        b.y = gy + b.baseYOffset + b.homeElevationOffset;
        b.vx = 0;
        b.vy = 0;
        b.vz = 0;
        b.yaw = b.homeYaw;
        b.yawRate = 0;
        b.tipAngle = 0;
        b.tipVel = 0;
        b.fallen = false;
        writeTransform(b);
      }
      for (const kind of ["tyre", "cone", "barrel", "crate"] as const) {
        meshes[kind].instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      scene.remove(group);
      material.dispose();
      for (const kind of ["tyre", "cone", "barrel", "crate"] as const) {
        geos[kind].dispose();
        meshes[kind].dispose();
      }
    },
  };
}
