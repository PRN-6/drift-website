import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { CarRig, CarTelemetry, InputState, ObstacleOBB } from "../types/arena.ts";
import { PlayerDriftPhysics, resolveCarObstacleCollision } from "./carPhysics.ts";
import { createStudioEnvironment } from "./createStudioEnvironment.ts";
import { setupCarRig } from "./carRig.ts";
import { bankDistance, coast, groundHeight, meadow, mudBogAt, trailDistance } from "./coastalLayout.ts";
import { SkidMarkSystem } from "./skidMarks.ts";
import { DriftSmokeSystem } from "./smokeSystem.ts";
import { rallyAt } from "./coastalRally.ts";

export const spawn = { x: 0.2, z: -4.6, heading: Math.PI / 2 };

/** Keep deep lagoon & ocean beds wadeable so the rally cab remains visible above the water surface. */
function surfaceElevation(x: number, z: number): number {
  const h = groundHeight(x, z);
  if (h >= -0.78) return h;
  return Math.max(-0.92, -0.78 - (-0.78 - h) * 0.14);
}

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

export interface CoastalDynamicProps {
  stepDynamic: (dt: number, car: PlayerDriftPhysics) => number;
  resetDynamic: () => void;
}

export function createCoastalDriver(
  scene: THREE.Scene,
  obstacles: ObstacleOBB[],
  renderer: THREE.WebGLRenderer,
  dynamicProps?: CoastalDynamicProps
) {
  const car = new PlayerDriftPhysics();
  const skids = new SkidMarkSystem(scene, 1800, groundHeight, 0x8d5730);
  const smoke = new DriftSmokeSystem(scene, 720, {
    groundHeight,
    sunColor: 0xf0bc79,
    shadowColor: 0x985e34,
  });
  const waterSplash = new DriftSmokeSystem(scene, 260, {
    groundHeight: () => 0.04,
    sunColor: 0xf4fcff,
    shadowColor: 0x76b8c4,
  });
  const mudSplash = new DriftSmokeSystem(scene, 200, {
    groundHeight,
    sunColor: 0x7c5634,
    shadowColor: 0x382312,
  });
  const cars: [CarRig, CarTelemetry][] = [];
  const splashCars: [CarRig, CarTelemetry][] = [];
  const mudCars: [CarRig, CarTelemetry][] = [];
  const splashTel: CarTelemetry = { ...car.toTelemetry(), smoke: 0 };
  const mudTel: CarTelemetry = { ...car.toTelemetry(), smoke: 0 };
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const tilt = new THREE.Quaternion();
  const pose = new THREE.Quaternion();
  let disposed = false;
  let rig: CarRig | undefined;
  let tireDirt = 0;
  let bodyDirt = 0;
  let elapsed = 0;

  function travel(x: number, z: number, heading: number) {
    car.reset(x, z, heading);
    car.pos.y = surfaceElevation(x, z);
    rig?.applyTelemetry(car.toTelemetry());
    smoke.clear();
    waterSplash.clear();
    mudSplash.clear();
  }

  function reset(resetProps = true) {
    travel(spawn.x, spawn.z, spawn.heading);
    tireDirt = 0;
    bodyDirt = 0;
    rig?.setDirt?.(0, 0);
    if (resetProps) dynamicProps?.resetDynamic();
    skids.clear();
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
    splashCars.push([rig, splashTel]);
    mudCars.push([rig, mudTel]);
    scene.add(rig.root);
  });

  function update(dt: number, input: InputState): { respawned: boolean; impact: number } {
    if (!rig) return { respawned: false, impact: 0 };
    elapsed += dt;
    let maxImpact = 0;
    const steps = Math.ceil(dt * 90);
    const stepDt = dt / steps;
    const maxX = coast.halfWidth - 8;
    const maxZ = coast.halfDepth - 8;
    for (let i = 0; i < steps; i++) {
      const bankStep = bankDistance(car.pos.x, car.pos.z);
      const stage = rallyAt(car.pos.x, car.pos.z);
      const mudStep = mudBogAt(car.pos.x, car.pos.z);
      const mud = Math.max(mudStep.mudMask, stage.mud);
      car.update(stepDt, input, undefined, 1 - mud * 0.22);
      if (bankStep < 0) {
        const submerge = THREE.MathUtils.clamp(-bankStep / 1.4, 0, 1);
        const resistance = THREE.MathUtils.lerp(0.26, 1, THREE.MathUtils.smoothstep(stage.edge, 0, 3));
        const waterDrag = Math.exp(-submerge * resistance * (0.95 + 0.08 * car.vel.length()) * stepDt);
        car.vel.multiplyScalar(waterDrag);
      } else if (mud > 0) {
        const dragCoeff = mud * (0.14 + 0.009 * car.vel.length()) + mudStep.wetZone * 0.56;
        car.vel.multiplyScalar(Math.exp(-dragCoeff * stepDt));
      }
      if (dynamicProps) {
        maxImpact = Math.max(maxImpact, dynamicProps.stepDynamic(stepDt, car));
      }
      for (const obstacle of obstacles) {
        const reach = 2.7 + Math.hypot(obstacle.hx, obstacle.hz);
        if (Math.abs(car.pos.x - obstacle.x) < reach && Math.abs(car.pos.z - obstacle.z) < reach) {
          maxImpact = Math.max(maxImpact, resolveCarObstacleCollision(car, obstacle, 0.88, 2.34));
        }
      }
      // Keep the truck inside the rendered ocean border without ever restarting/respawning.
      if (Math.abs(car.pos.x) > maxX) {
        car.pos.x = Math.sign(car.pos.x) * maxX;
        if (car.pos.x * car.vel.x > 0) car.vel.x *= -0.25;
      }
      if (Math.abs(car.pos.z) > maxZ) {
        car.pos.z = Math.sign(car.pos.z) * maxZ;
        if (car.pos.z * car.vel.z > 0) car.vel.z *= -0.25;
      }
    }

    // Sample across the wheelbase and track so a single tuft or bump cannot tip the whole car.
    const { x, z } = car.pos;
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    const wheelbase = 2.86, track = 1.6;
    const height = (along: number, across: number) =>
      surfaceElevation(x + fx * along + fz * across, z + fz * along - fx * across);
    const fl = height(wheelbase / 2, track / 2), fr = height(wheelbase / 2, -track / 2);
    const rl = height(-wheelbase / 2, track / 2), rr = height(-wheelbase / 2, -track / 2);
    const baseY = (fl + fr + rl + rr) / 4;
    const wetDepth = Math.max(0, -baseY);
    const wetFactor = THREE.MathUtils.clamp((wetDepth - 0.02) / 0.32, 0, 1);
    const waveBob = wetFactor > 0 ? Math.sin(elapsed * 2.6 + x * 0.25) * 0.032 * wetFactor : 0;
    const forwardSlope = (fl + fr - rl - rr) / (2 * wheelbase);
    const sideSlope = (fl + rl - fr - rr) / (2 * track);
    normal.set(-fx * forwardSlope - fz * sideSlope, 1, -fz * forwardSlope + fx * sideSlope).normalize();
    car.pos.y = baseY + waveBob;
    const telemetry = car.toTelemetry();
    const bank = bankDistance(x, z);
    const stage = rallyAt(x, z);
    const trail = trailDistance(x, z, stage);
    const bog = mudBogAt(x, z);
    const mud = Math.max(bog.mudMask, stage.mud * THREE.MathUtils.smoothstep(bank, 0, 1.75));
    const dryBlend = (1 - THREE.MathUtils.clamp(wetFactor * 1.45, 0, 1)) * (1 - mud * 0.9);
    const roadOrSand = Math.max(
      THREE.MathUtils.clamp(1 - meadow(x, z, bank, trail) * 0.85, 0, 1),
      THREE.MathUtils.clamp((1.4 - trail) * 0.7, 0, 1)
    ) * dryBlend;
    const moveSpeed = car.vel.length();
    const distMoved = moveSpeed * dt;
    // Stay completely clean while parked or moving slowly (< ~34 km/h); kick up brown rally sand only at speed
    const moveRoost = roadOrSand * THREE.MathUtils.smoothstep(moveSpeed, 9.5, 20.0) * 0.98;
    const driftDust = (moveSpeed >= 7.5 || input.handbrake) ? telemetry.smoke * dryBlend : 0;
    const crashDust = maxImpact > 2.2 ? Math.min(0.85, maxImpact * 0.08) * dryBlend : 0;
    telemetry.smoke = Math.min(1, Math.max(driftDust, moveRoost, crashDust));
    const splashIntensity = wetFactor * THREE.MathUtils.smoothstep(moveSpeed, 2.2, 13.5) * 0.52;
    Object.assign(splashTel, telemetry);
    splashTel.smoke = splashIntensity;
    const mudRoostIntensity = Math.max(bog.wetZone, mud * 0.65) * THREE.MathUtils.smoothstep(moveSpeed, 1.8, 12.5) * 0.78;
    Object.assign(mudTel, telemetry);
    mudTel.smoke = mudRoostIntensity;

    if (wetFactor > 0.1) {
      // Splashing through clean lagoon water washes accumulated sand & mud off tires and bodywork
      tireDirt = Math.max(0, tireDirt - distMoved * (0.045 + 0.06 * wetFactor) - wetFactor * 0.14 * dt);
      bodyDirt = Math.max(0, bodyDirt - distMoved * (0.016 + 0.03 * wetFactor) - wetFactor * 0.05 * dt);
      rig.setDirt?.(tireDirt, bodyDirt);
    } else if (distMoved > 0.002) {
      const mudBoost = 1 + mud * 4.5 + bog.wetZone * 3.0;
      // Tire treads pick up sand/dirt (and coat heavily inside watery mud bogs)
      tireDirt = Math.min(1, tireDirt + distMoved * (0.006 + 0.019 * roadOrSand + 0.095 * mud));
      // Chassis & wheel arches accumulate mud splatters & sand dust over distance, speed, and drifting
      const speedKick = THREE.MathUtils.smoothstep(moveSpeed, 2.5, 18.0);
      const driftKick = Math.max(telemetry.smoke, mud * 0.9) * 0.85;
      bodyDirt = Math.min(1, bodyDirt + distMoved * (0.0028 + 0.0052 * speedKick + 0.0075 * driftKick) * (0.45 + 0.55 * roadOrSand + mud * 0.6) * mudBoost);
      rig.setDirt?.(tireDirt, bodyDirt);
    }
    const mudRut = mud > 0.2 && bog.wetZone < 0.72 ? mud * 0.92 : 0;
    const rutIntensity = wetFactor > 0.25 ? 0 : Math.max(driftDust * 0.85, moveRoost * 0.65, mudRut);
    tilt.setFromUnitVectors(up, normal);
    pose.setFromAxisAngle(up, car.heading).premultiply(tilt).toArray(telemetry.quat);
    rig.applyTelemetry(telemetry, dt);
    skids.recordCar(rig, rutIntensity, telemetry.braking);
    smoke.update(dt, cars);
    waterSplash.update(dt, splashCars);
    mudSplash.update(dt, mudCars);
    return { respawned: false, impact: maxImpact };
  }
  return {
    position: car.pos, get heading() { return car.heading; }, ready, update, reset, travel,
    setVisible(visible: boolean) { if (rig) rig.root.visible = visible; },
    dispose() {
      disposed = true;
      if (rig) { scene.remove(rig.root); releaseCarModel(rig.root); }
      smoke.atlas.dispose();
      waterSplash.atlas.dispose();
      mudSplash.atlas.dispose();
    }
  };
}
