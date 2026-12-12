import type * as THREE from "three";
import type { ObstacleOBB } from "../types/arena.ts";
import { findSatSeparation, resolveCarObstacleCollision, type PlayerDriftPhysics } from "./carPhysics.ts";
import { groundHeight } from "./coastalLayout.ts";

export type Translate = (dx: number, dy: number, dz: number) => void;

export function moveObject(object: THREE.Object3D): Translate {
  const home = object.position.clone();
  return (dx, dy, dz) => object.position.set(home.x + dx, home.y + dy, home.z + dz);
}

// Translate the whole assembly from its original transforms, including paint and trim.
export function moveInstances(mesh: THREE.InstancedMesh, start: number, count = 1): Translate {
  const data = mesh.instanceMatrix.array;
  const home = data.slice(start * 16, (start + count) * 16);
  return (dx, dy, dz) => {
    for (let i = 0; i < count; i++) {
      const index = (start + i) * 16;
      data[index + 12] = home[i * 16 + 12] + dx;
      data[index + 13] = home[i * 16 + 13] + dy;
      data[index + 14] = home[i * 16 + 14] + dz;
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.boundingSphere = null;
  };
}

export interface PushFixture extends ObstacleOBB {
  body?: {
    homeX: number; homeY: number; homeZ: number;
    height: number; mass: number; vx: number; vz: number;
    move: Translate;
  };
}

export function pushable(box: ObstacleOBB, height: number, mass: number, move: Translate): PushFixture {
  return {
    ...box,
    body: { homeX: box.x, homeY: groundHeight(box.x, box.z), homeZ: box.z, height, mass, vx: 0, vz: 0, move },
  };
}

export function createCoastalCollisions(obstacles: PushFixture[]) {
  // Only resting fixtures are indexed. Moving ones stay in the simulation until they stop.
  const cells = new Map<number, Set<PushFixture>>();
  const moving = new Set<PushFixture>();
  const displaced = new Set<PushFixture>();
  const cell = (v: number) => Math.floor(v / 8);
  let indexed = 0;
  function index(box: PushFixture, add: boolean) {
    const reach = Math.hypot(box.hx, box.hz) + 2.7;
    for (let x = cell(box.x - reach); x <= cell(box.x + reach); x++) {
      for (let z = cell(box.z - reach); z <= cell(box.z + reach); z++) {
        const key = x * 1024 + z;
        const list = cells.get(key);
        if (!add) list?.delete(box);
        else if (list) list.add(box);
        else cells.set(key, new Set([box]));
      }
    }
  }

  function contact(car: PlayerDriftPhysics, box: PushFixture) {
    const reach = 2.7 + box.hx + box.hz;
    if (Math.abs(car.pos.x - box.x) > reach || Math.abs(car.pos.z - box.z) > reach) return 0;
    const body = box.body;
    if (!body) return resolveCarObstacleCollision(car, box, 0.88, 2.34);
    const hit = findSatSeparation(car.pos.x, car.pos.z, car.heading, 0.88, 2.34,
      box.x, box.z, box.heading, box.hx, box.hz);
    if (!hit || car.pos.y > groundHeight(box.x, box.z) + body.height + 0.08) return 0;

    if (!moving.has(box)) {
      index(box, false);
      moving.add(box);
      displaced.add(box);
    }
    const { nx, nz, overlap } = hit;
    const share = body.mass / (1480 + body.mass);
    car.pos.x += nx * overlap * share;
    car.pos.z += nz * overlap * share;
    box.x -= nx * overlap * (1 - share);
    box.z -= nz * overlap * (1 - share);
    const closing = Math.max(0, (body.vx - car.vel.x) * nx + (body.vz - car.vel.z) * nz);
    car.vel.x += nx * closing * share;
    car.vel.z += nz * closing * share;
    body.vx -= nx * closing * (1 - share);
    body.vz -= nz * closing * (1 - share);
    return closing * Math.min(0.5, body.mass / 350);
  }

  function step(dt: number, car: PlayerDriftPhysics) {
    while (indexed < obstacles.length) index(obstacles[indexed++], true);
    let propImpact = 0;
    let heavyImpact = 0;
    const record = (box: PushFixture) => {
      const hit = contact(car, box);
      if (hit <= 0) return;
      if (box.body) propImpact = Math.max(propImpact, hit);
      else heavyImpact = Math.max(heavyImpact, hit);
    };
    for (const box of moving) record(box);
    const nearby = cells.get(cell(car.pos.x) * 1024 + cell(car.pos.z));
    if (nearby) for (const box of nearby) record(box);

    const moved = moving.size > 0;
    const drag = Math.exp(-5.2 * dt);
    for (const box of moving) {
      const body = box.body!;
      body.vx *= drag;
      body.vz *= drag;
      box.x += body.vx * dt;
      box.z += body.vz * dt;
      body.move(box.x - body.homeX, groundHeight(box.x, box.z) - body.homeY, box.z - body.homeZ);
      if (body.vx ** 2 + body.vz ** 2 < 0.0004) {
        body.vx = body.vz = 0;
        moving.delete(box);
        index(box, true);
      }
    }
    return { impact: Math.max(propImpact, heavyImpact), propImpact, heavyImpact, moved };
  }

  function resetOne(box: PushFixture) {
    if (!box.body) return;
    const wasMoving = moving.has(box);
    if (!wasMoving) index(box, false);
    const body = box.body;
    box.x = body.homeX;
    box.z = body.homeZ;
    body.vx = body.vz = 0;
    body.move(0, 0, 0);
    moving.delete(box);
    displaced.delete(box);
    index(box, true);
  }

  function reset() {
    for (const box of displaced) {
      if (!moving.has(box)) index(box, false);
      const body = box.body!;
      box.x = body.homeX;
      box.z = body.homeZ;
      body.vx = body.vz = 0;
      body.move(0, 0, 0);
      index(box, true);
    }
    moving.clear();
    displaced.clear();
  }

  return { step, reset, resetOne };
}
