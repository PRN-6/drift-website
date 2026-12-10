import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { CarRig, CarTelemetry, InputState, ObstacleOBB } from "../types/arena.ts";
import { PlayerDriftPhysics, resolveCarObstacleCollision } from "./carPhysics.ts";
import { createStudioEnvironment } from "./createStudioEnvironment.ts";
import { setupCarRig } from "./carRig.ts";
import { bankDistance, coast, groundHeight, meadow, trailDistance } from "./coastalLayout.ts";
import { SkidMarkSystem } from "./skidMarks.ts";
import { DriftSmokeSystem } from "./smokeSystem.ts";

const spawn = { x: 0.2, z: -3.7, heading: 1.43 };

function releaseCarModel(root: THREE.Object3D) {
  const textures = new Set<THREE.Texture>();
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();
  root.traverse(mesh => {
    if (!(mesh instanceof THREE.Mesh)) return;
    geometries.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  for (const texture of textures) texture.dispose();
  for (const material of materials) material.dispose();
  for (const geometry of geometries) geometry.dispose();
}

export function createCoastalDriver(scene: THREE.Scene, obstacles: ObstacleOBB[], renderer: THREE.WebGLRenderer) {
  const car = new PlayerDriftPhysics();
  const skids = new SkidMarkSystem(scene, 1800, groundHeight, 0x8d5730);
  const smoke = new DriftSmokeSystem(scene, 720, {
    groundHeight,
    sunColor: 0xf0bc79,
    shadowColor: 0x985e34,
  });
  const cars: [CarRig, CarTelemetry][] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const tilt = new THREE.Quaternion();
  const pose = new THREE.Quaternion();
  let disposed = false;
  let rig: CarRig | undefined;
  let tireDirt = 0;
  let bodyDirt = 0;

  function reset() {
    car.reset(spawn.x, spawn.z, spawn.heading);
    car.pos.y = groundHeight(spawn.x, spawn.z);
    tireDirt = 0;
    bodyDirt = 0;
    rig?.setDirt?.(0, 0);
    skids.clear();
    smoke.clear();
  }
  reset();

  const ready = new GLTFLoader().loadAsync("/models/toyota_t100_28_race.glb").then(({ scene: model }) => {
    if (disposed) { releaseCarModel(model); return; }
    rig = setupCarRig(
      model,
      "Toyota_T100_Rally",
      { unitScale: 0.90, materialMode: "showroom", rigMode: "t100", yPad: 0.0 },
      renderer.capabilities.getMaxAnisotropy()
    );
    const reflections = createStudioEnvironment(renderer);
    rig.root.traverse(mesh => {
      if (!(mesh instanceof THREE.Mesh)) return;
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (material instanceof THREE.MeshStandardMaterial) material.envMap = reflections;
      }
    });
    // The rig carries a moving contact shadow. Keep the grove's directional shadows cached.
    rig.setCastShadow(false);
    rig.setLightsEnabled(true);
    const initial = car.toTelemetry();
    rig.applyTelemetry(initial);
    cars.push([rig, initial]);
    scene.add(rig.root);
  });

  function update(dt: number, input: InputState) {
    if (!rig) return false;
    let respawned = false;
    const steps = Math.ceil(dt * 90);
    for (let i = 0; i < steps; i++) {
      car.update(dt / steps, input);
      for (const obstacle of obstacles) {
        const reach = 2.7 + Math.hypot(obstacle.hx, obstacle.hz);
        if (Math.abs(car.pos.x - obstacle.x) < reach && Math.abs(car.pos.z - obstacle.z) < reach) {
          resolveCarObstacleCollision(car, obstacle);
        }
      }
      if (bankDistance(car.pos.x, car.pos.z) < -1 || Math.abs(car.pos.x) > coast.halfWidth || Math.abs(car.pos.z) > coast.halfDepth) {
        reset();
        respawned = true;
        break;
      }
    }

    // Sample across the wheelbase and track so a single tuft or bump cannot tip the whole car.
    const { x, z } = car.pos;
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    const wheelbase = 2.86, track = 1.6;
    const height = (along: number, across: number) =>
      groundHeight(x + fx * along + fz * across, z + fz * along - fx * across);
    const fl = height(wheelbase / 2, track / 2), fr = height(wheelbase / 2, -track / 2);
    const rl = height(-wheelbase / 2, track / 2), rr = height(-wheelbase / 2, -track / 2);
    const forwardSlope = (fl + fr - rl - rr) / (2 * wheelbase);
    const sideSlope = (fl + rl - fr - rr) / (2 * track);
    normal.set(-fx * forwardSlope - fz * sideSlope, 1, -fz * forwardSlope + fx * sideSlope).normalize();
    car.pos.y = (fl + fr + rl + rr) / 4;
    const telemetry = car.toTelemetry();
    const bank = bankDistance(x, z);
    const trail = trailDistance(x, z);
    const roadOrSand = Math.max(
      THREE.MathUtils.clamp(1 - meadow(x, z, bank, trail) * 0.85, 0, 1),
      THREE.MathUtils.clamp((1.4 - trail) * 0.7, 0, 1)
    );
    const moveSpeed = car.vel.length();
    const distMoved = moveSpeed * dt;
    // Stay completely clean while parked or moving slowly (< ~34 km/h); kick up brown rally sand only at speed
    const moveRoost = roadOrSand * THREE.MathUtils.smoothstep(moveSpeed, 9.5, 20.0) * 0.98;
    const driftDust = (moveSpeed >= 7.5 || input.handbrake) ? telemetry.smoke : 0;
    telemetry.smoke = Math.min(1, Math.max(driftDust, moveRoost));
    if (distMoved > 0.002) {
      // Tire treads pick up sand/dirt immediately as the wheels roll across the sand trail & meadow
      tireDirt = Math.min(1, tireDirt + distMoved * (0.006 + 0.019 * roadOrSand));
      // Chassis & wheel arches accumulate mud splatters & sand dust over distance, speed, and drifting
      const speedKick = THREE.MathUtils.smoothstep(moveSpeed, 2.5, 18.0);
      const driftKick = telemetry.smoke * 0.85;
      bodyDirt = Math.min(1, bodyDirt + distMoved * (0.0028 + 0.0052 * speedKick + 0.0075 * driftKick) * (0.45 + 0.55 * roadOrSand));
      rig.setDirt?.(tireDirt, bodyDirt);
    }
    const rutIntensity = Math.max(driftDust * 0.85, moveRoost * 0.65);
    tilt.setFromUnitVectors(up, normal);
    pose.setFromAxisAngle(up, car.heading).premultiply(tilt).toArray(telemetry.quat);
    rig.applyTelemetry(telemetry, dt);
    skids.recordCar(rig, rutIntensity, telemetry.braking);
    smoke.update(dt, cars);
    return respawned;
  }
  return {
    position: car.pos, ready, update, reset,
    dispose() {
      disposed = true;
      if (rig) { scene.remove(rig.root); releaseCarModel(rig.root); }
      smoke.atlas.dispose();
    }
  };
}
