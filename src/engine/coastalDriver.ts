import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FLEET_META, type CarRig, type CarTelemetry, type InputState, type ObstacleOBB } from "../types/arena.ts";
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
    sunColor: 0xfff6e2,
    shadowColor: 0xb98556,
  });
  const cars: [CarRig, CarTelemetry][] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const tilt = new THREE.Quaternion();
  const pose = new THREE.Quaternion();
  let disposed = false;
  let rig: CarRig | undefined;

  function reset() {
    car.reset(spawn.x, spawn.z, spawn.heading);
    car.pos.y = groundHeight(spawn.x, spawn.z);
    skids.clear();
    smoke.clear();
  }
  reset();

  const ready = new GLTFLoader().loadAsync("/models/lbworks_gtr.glb").then(({ scene: model }) => {
    if (disposed) { releaseCarModel(model); return; }
    rig = setupCarRig(model, "LBWorks_GTR", FLEET_META.lbworks_gtr.rigOpts, renderer.capabilities.getMaxAnisotropy());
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
    const wheelbase = 2.78, track = 1.6;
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
    const moveRoost = moveSpeed > 0.9
      ? roadOrSand * THREE.MathUtils.clamp(0.42 + (moveSpeed - 0.9) / 14.0, 0.42, 0.94)
      : 0;
    const launchBoost = (input.forward || input.backward) && moveSpeed > 0.7 && moveSpeed < 14
      ? roadOrSand * 0.34
      : 0;
    telemetry.smoke = Math.min(1, Math.max(telemetry.smoke, moveRoost + launchBoost));
    const rutIntensity = Math.max(telemetry.smoke * 0.85, moveRoost * 0.55);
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
