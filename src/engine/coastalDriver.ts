import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { CarRig, CarTelemetry, InputState } from "../types/arena.ts";
import { PlayerDriftPhysics } from "./carPhysics.ts";
import { createStudioEnvironment } from "./createStudioEnvironment.ts";
import { setupCarRig } from "./carRig.ts";
import { bankDistance, coast, groundHeight, meadow, mudBogAt, pitchMud, trailDistance } from "./coastalLayout.ts";
import { SkidMarkSystem } from "./skidMarks.ts";
import { DriftSmokeSystem } from "./smokeSystem.ts";
import { MudSplashSystem } from "./mudSplashSystem.ts";
import { rallyAt, rallyFeatureAt, rallyRampAt } from "./coastalRally.ts";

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
  onCollision?: (strength: number, heavy: boolean) => void;
  onSplashBurst?: (strength: number, watery: number) => void;
}

export interface CoastalDriverAudioFrame {
  speedMs: number;
  throttle: boolean;
  airborne: boolean;
  gravelIntensity: number;
  waterIntensity: number;
  mudIntensity: number;
  coastProximity: number;
  meadowAmount: number;
}

export function createCoastalDriver(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  dynamicProps: CoastalDynamicProps,
  manager?: THREE.LoadingManager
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
    groundHeight: surfaceElevation,
    sunColor: 0x76502d,
    shadowColor: 0x331e0e,
  });
  const mudChunks = new MudSplashSystem(scene, surfaceElevation, 420);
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
  let airY = groundHeight(spawn.x, spawn.z);
  let airVy = 0;
  let airGravity = 19.5;
  let prevGroundY = airY;
  let prevCenterY = airY;
  let prevRampHeight = 0;
  let rampChargeVy = 0;
  let rampLaunchCooldown = 0;
  let suspY = 0;
  let suspVy = 0;
  let pitchShock = 0;
  let pitchShockVel = 0;
  let rollShock = 0;
  let rollShockVel = 0;
  let prevPitPuddle = 0;
  let wasInSplashZone = false;
  let wasInWater = false;
  let airborne = false;
  let dropBounce = false;
  let skyDropping = false;
  let visible = true;

  function travel(x: number, z: number, heading: number) {
    car.reset(x, z, heading);
    const groundY = surfaceElevation(x, z);
    car.pos.y = groundY;
    airY = groundY;
    airVy = 0;
    airGravity = 19.5;
    prevGroundY = groundY;
    prevCenterY = groundY;
    prevRampHeight = 0;
    rampChargeVy = 0;
    rampLaunchCooldown = 0;
    suspY = 0;
    suspVy = 0;
    pitchShock = 0;
    pitchShockVel = 0;
    rollShock = 0;
    rollShockVel = 0;
    prevPitPuddle = 0;
    wasInSplashZone = false;
    wasInWater = false;
    airborne = false;
    dropBounce = false;
    skyDropping = false;
    rig?.applyTelemetry(car.toTelemetry());
    smoke.clear();
    waterSplash.clear();
    mudSplash.clear();
    mudChunks.clear();
  }

  function triggerSkyDrop(dropHeight = 17.5) {
    reset(false);
    visible = true;
    const groundY = surfaceElevation(spawn.x, spawn.z);
    airY = groundY + dropHeight;
    airVy = -6.5;
    airGravity = 19.5;
    prevGroundY = groundY;
    prevCenterY = groundY;
    prevRampHeight = 0;
    rampChargeVy = 0;
    rampLaunchCooldown = 0;
    suspY = 0;
    suspVy = 0;
    pitchShock = 0;
    pitchShockVel = 0;
    rollShock = 0;
    rollShockVel = 0;
    airborne = true;
    dropBounce = true;
    skyDropping = true;
    car.isAirborne = true;
    car.pos.y = airY;
    if (rig) {
      rig.root.visible = true;
      rig.applyTelemetry(car.toTelemetry());
    }
  }

  function reset(resetProps = true) {
    travel(spawn.x, spawn.z, spawn.heading);
    tireDirt = 0;
    bodyDirt = 0;
    rig?.setDirt?.(0, 0);
    if (resetProps) dynamicProps.resetDynamic();
    skids.clear();
  }
  reset();

  const ready = new GLTFLoader(manager).loadAsync("/models/toyota_t100_28_race.glb").then(({ scene: model }) => {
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
    rig.root.visible = visible;
    rig.applyTelemetry(initial);
    cars.push([rig, initial]);
    splashCars.push([rig, splashTel]);
    mudCars.push([rig, mudTel]);
    scene.add(rig.root);
  });

  const idleAudio: CoastalDriverAudioFrame = {
    speedMs: 0,
    throttle: false,
    airborne: false,
    gravelIntensity: 0,
    waterIntensity: 0,
    mudIntensity: 0,
    coastProximity: 1,
    meadowAmount: 0.4,
  };

  function update(dt: number, input: InputState): { respawned: boolean; impact: number; audio: CoastalDriverAudioFrame } {
    if (!rig || dt <= 0) return { respawned: false, impact: 0, audio: idleAudio };
    elapsed += dt;
    let maxImpact = 0;
    let heavyWallImpact = 0;
    const steps = Math.ceil(dt * 90);
    const stepDt = dt / steps;
    const maxX = coast.halfWidth - 8;
    const maxZ = coast.halfDepth - 8;
    const fwdX = Math.sin(car.heading), fwdZ = Math.cos(car.heading);
    const curRamp = rallyRampAt(car.pos.x, car.pos.z);
    const curFeat = rallyFeatureAt(car.pos.x, car.pos.z);
    for (let i = 0; i < steps; i++) {
      const bankStep = bankDistance(car.pos.x, car.pos.z);
      const stage = rallyAt(car.pos.x, car.pos.z);
      const featStep = rallyFeatureAt(car.pos.x, car.pos.z);
      const mudStep = mudBogAt(car.pos.x, car.pos.z);
      const mud = Math.max(mudStep.mudMask, stage.mud, featStep.mud, pitchMud(car.pos.x, car.pos.z));
      const grip = airborne ? 0.08 : 1 - mud * 0.24 - featStep.puddle * 0.16;
      car.isAirborne = airborne;
      car.update(stepDt, input, undefined, grip, true);
      car.pos.y = airborne ? airY : surfaceElevation(car.pos.x, car.pos.z);
      if (!airborne && bankStep < 0) {
        const submerge = THREE.MathUtils.clamp(-bankStep / 1.4, 0, 1);
        const resistance = THREE.MathUtils.lerp(0.26, 1, THREE.MathUtils.smoothstep(stage.edge, 0, 3));
        const waterDrag = Math.exp(-submerge * resistance * (0.95 + 0.08 * car.vel.length()) * stepDt);
        car.vel.multiplyScalar(waterDrag);
      } else if (!airborne && (mud > 0 || featStep.puddle > 0 || featStep.height < -0.14)) {
        const pitSink = Math.max(0, -featStep.height);
        const pitDrag = featStep.puddle * 1.65 + pitSink * (3.2 + 0.12 * car.vel.length());
        const dragCoeff = mud * (0.14 + 0.009 * car.vel.length()) + Math.max(mudStep.wetZone, featStep.puddle * 0.72) * 0.62 + pitDrag;
        car.vel.multiplyScalar(Math.exp(-dragCoeff * stepDt));
      }
      if (!airborne && (featStep.puddle > 0.08 || Math.abs(featStep.height) > 0.06)) {
        const sfx = Math.sin(car.heading), sfz = Math.cos(car.heading);
        const leftH = rallyFeatureAt(car.pos.x + sfz * 0.82, car.pos.z - sfx * 0.82).height;
        const rightH = rallyFeatureAt(car.pos.x - sfz * 0.82, car.pos.z + sfx * 0.82).height;
        const sideDiff = leftH - rightH;
        const spd = car.vel.length();
        if (Math.abs(sideDiff) > 0.04 && spd > 2.2) {
          // Asymmetric pothole or bump gives a realistic wheel tug without yanking the truck off the track
          car.yawRate += THREE.MathUtils.clamp(sideDiff, -0.45, 0.45) * Math.min(16, spd) * 0.14 * stepDt;
        }
      }
      // Solid backside cliff & steep side-berm collision so you cannot ghost sideways or backward up vertical ramp walls
      if (!airborne && curRamp) {
        const r = curRamp.ramp;
        const dx = car.pos.x - r.x, dz = car.pos.z - r.z;
        const along = dx * r.tx + dz * r.tz;
        const across = -dx * r.tz + dz * r.tx;
        const endX = r.crestLen + r.dropLen;
        const rx = -r.tz, rz = r.tx;
        const onGroundApproach = prevRampHeight < r.height * 0.52;
        if (onGroundApproach && along > r.crestLen + r.dropLen * 0.12 && along < endX + 1.0 && Math.abs(across) <= r.halfWidth + 0.3) {
          const vn = car.vel.x * r.tx + car.vel.z * r.tz;
          if (vn < 0) {
            car.pos.x += r.tx * (endX + 1.0 - along) * 0.65;
            car.pos.z += r.tz * (endX + 1.0 - along) * 0.65;
            car.vel.x -= vn * 1.25 * r.tx;
            car.vel.z -= vn * 1.25 * r.tz;
            maxImpact = Math.max(maxImpact, -vn * 0.8);
            heavyWallImpact = Math.max(heavyWallImpact, -vn * 0.14);
          }
        } else if (onGroundApproach && along > -r.entryLen * 0.55 && Math.abs(across) > r.halfWidth - 0.12 && Math.abs(across) < r.halfWidth + 0.65) {
          const side = Math.sign(across) || 1;
          const vSide = (car.vel.x * rx + car.vel.z * rz) * side;
          if (vSide < 0) {
            car.vel.x -= vSide * 1.15 * side * rx;
            car.vel.z -= vSide * 1.15 * side * rz;
            maxImpact = Math.max(maxImpact, -vSide * 0.5);
            heavyWallImpact = Math.max(heavyWallImpact, -vSide * 0.12);
          }
        }
      }
      // Subtle gravitational slope pull on steep inclines
      if (!airborne && curFeat.height > 0.25) {
        const hF = rallyFeatureAt(car.pos.x + fwdX * 1.1, car.pos.z + fwdZ * 1.1).height;
        const hR = rallyFeatureAt(car.pos.x - fwdX * 1.1, car.pos.z - fwdZ * 1.1).height;
        const s = THREE.MathUtils.clamp((hF - hR) / 2.2, -0.5, 0.5);
        car.vel.x -= fwdX * s * 4.2 * stepDt;
        car.vel.z -= fwdZ * s * 4.2 * stepDt;
      }
      maxImpact = Math.max(maxImpact, dynamicProps.stepDynamic(stepDt, car));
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

    // Sample across the wheelbase and track plus axle centers for crisp ramp launch, bumps & pothole feel
    const { x, z } = car.pos;
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    const wheelbase = 2.86, track = 1.6;
    const height = (along: number, across: number) =>
      surfaceElevation(x + fx * along + fz * across, z + fz * along - fx * across);
    const fl = height(wheelbase / 2, track / 2), fr = height(wheelbase / 2, -track / 2);
    const rl = height(-wheelbase / 2, track / 2), rr = height(-wheelbase / 2, -track / 2);
    const fc = height(wheelbase / 2, 0);
    const cc = surfaceElevation(x, z);
    const minCornerY = Math.min(fl, fr, rl, rr);
    const avgY = (fl + fr + rl + rr) * 0.25;
    const pitDropWeight = THREE.MathUtils.clamp((avgY - minCornerY - 0.12) * 0.65, 0, 0.35);
    const baseY = avgY - (avgY - minCornerY) * pitDropWeight;
    const wetDepth = Math.max(0, -baseY);
    const wetFactor = THREE.MathUtils.clamp((wetDepth - 0.02) / 0.32, 0, 1);
    const waveBob = wetFactor > 0 ? Math.sin(elapsed * 2.6 + x * 0.25) * 0.032 * wetFactor : 0;
    const groundY = baseY + waveBob;
    const moveSpeed = car.vel.length();
    const bank = bankDistance(x, z);
    const stage = rallyAt(x, z);
    const feat = rallyFeatureAt(x, z);
    const rampNow = rallyRampAt(x, z);
    const rampFront = rallyRampAt(x + fx * (wheelbase * 0.5), z + fz * (wheelbase * 0.5));
    const bog = mudBogAt(x, z);
    const mud = Math.max(bog.mudMask, feat.mud, pitchMud(x, z), stage.mud * THREE.MathUtils.smoothstep(bank, 0, 1.75));
    const puddleMix = Math.max(bog.wetZone, feat.puddle);
    let landingBurst = 0;

    if (dt > 0) {
      rampLaunchCooldown = Math.max(0, rampLaunchCooldown - dt);
      const groundDelta = groundY - prevGroundY;
      const ccVy = (cc - prevCenterY) / dt;
      prevGroundY = groundY;
      prevCenterY = cc;

      const rampClimbNow = rampNow
        ? Math.max(0, (car.vel.x * rampNow.ramp.tx + car.vel.z * rampNow.ramp.tz) * rampNow.slopeAlong)
        : 0;
      const rampClimbFront = rampFront
        ? Math.max(0, (car.vel.x * rampFront.ramp.tx + car.vel.z * rampFront.ramp.tz) * rampFront.slopeAlong)
        : 0;
      const activeRampClimb = Math.max(rampClimbNow, rampClimbFront * 0.9);
      const isClimbingRamp = Boolean((rampNow && rampNow.slopeAlong > 0.04) || (rampFront && rampFront.slopeAlong > 0.04));

      if (!airborne) {
        rampChargeVy = Math.max(
          rampChargeVy * Math.exp((isClimbingRamp ? -0.6 : -2.6) * dt),
          activeRampClimb,
          rampNow ? Math.max(0, ccVy) : 0
        );

        const atRampLip = Boolean(rampNow?.atLaunchLip && rampChargeVy > 0.85 && moveSpeed > 3.0);
        const passedRampCrest = Boolean(prevRampHeight > 0.42 && (!rampNow || rampNow.height < prevRampHeight - 0.04) && rampChargeVy > 0.8 && moveSpeed > 3.0);

        if (rampLaunchCooldown <= 0 && (atRampLip || passedRampCrest)) {
          airborne = true;
          car.isAirborne = true;
          airGravity = 16.2;
          airY = Math.max(airY, groundY, cc, fc) + 0.08;
          airVy = THREE.MathUtils.clamp(rampChargeVy * 1.44, 4.4, 11.4);
          // Positive pitchRad tilts the nose UP on kicker takeoff
          pitchShockVel += 2.2;
          rampChargeVy = 0;
          rampLaunchCooldown = 0.45;
        } else {
          if (groundDelta > 0.008) {
            suspY -= groundDelta * 0.42;
            suspVy -= groundDelta * 4.5;
            pitchShockVel -= groundDelta * 9.5;
          }
          suspVy += (-76 * suspY - 11.5 * suspVy) * dt;
          suspY = THREE.MathUtils.clamp(suspY + suspVy * dt, -0.22, 0.16);
          airY = groundY + suspY;
          airVy = 0;
        }
      }

      if (airborne) {
        airVy -= airGravity * dt;
        airY += airVy * dt;
        if (airY <= groundY) {
          if (dropBounce) {
            dropBounce = false;
            airY = groundY;
            airVy = 4.2;
            airGravity = 19.5;
            maxImpact = Math.max(maxImpact, 9.5);
            heavyWallImpact = Math.max(heavyWallImpact, 0.95);
            landingBurst = 1.0;
          } else {
            const thud = Math.max(0, -airVy - 1.2);
            airY = groundY;
            airVy = 0;
            airGravity = 19.5;
            airborne = false;
            skyDropping = false;
            car.isAirborne = false;
            suspY = -Math.min(0.22, thud * 0.024);
            suspVy = -Math.min(4.8, thud * 0.56);
            // Negative pitchRad dips front nose DOWN into suspension springs on landing
            pitchShockVel -= Math.min(4.2, thud * 0.52);
            if (thud > 0.3) {
              car.vel.multiplyScalar(1 - Math.min(0.16, thud * 0.016));
              maxImpact = Math.max(maxImpact, thud * 1.2);
              heavyWallImpact = Math.max(heavyWallImpact, Math.min(1.2, thud * 0.14));
              landingBurst = Math.min(1, thud * 0.16);
              if (mud > 0.16 || puddleMix > 0.1 || wetFactor > 0.12) {
                const splashStrength = Math.max(0.55, landingBurst);
                const splashWatery = Math.max(0.5, puddleMix, wetFactor);
                mudChunks.emitSplashBurst(x, groundY, z, car.vel.x, car.vel.z, splashStrength, splashWatery);
                dynamicProps.onSplashBurst?.(splashStrength, splashWatery);
              }
            }
          }
        }
      }

      // Secondary chassis suspension pitch/roll spring solver
      pitchShockVel += (-74 * pitchShock - 10.5 * pitchShockVel) * dt;
      pitchShock = THREE.MathUtils.clamp(pitchShock + pitchShockVel * dt, -0.16, 0.16);
      rollShockVel += (-84 * rollShock - 11.8 * rollShockVel) * dt;
      rollShock = THREE.MathUtils.clamp(rollShock + rollShockVel * dt, -0.14, 0.14);

      // Instant radial crater splash fountain when slamming into a water-filled pit or bog
      const inSplashZone = puddleMix > 0.12;
      if (!airborne && (!wasInSplashZone && inSplashZone && moveSpeed > 2.8 || (feat.puddle - prevPitPuddle > 0.22 && moveSpeed > 3.2))) {
        const splashStrength = Math.min(1, 0.45 + moveSpeed * 0.045);
        mudChunks.emitSplashBurst(x, groundY, z, car.vel.x, car.vel.z, splashStrength, 0.92);
        dynamicProps.onSplashBurst?.(splashStrength, Math.max(0.42, wetFactor));
        suspVy -= 1.4;
        pitchShockVel -= 0.9;
      }
      const inWaterZone = wetFactor > 0.14;
      if (!airborne && !wasInWater && inWaterZone && moveSpeed > 2.5) {
        dynamicProps.onSplashBurst?.(Math.min(1, 0.35 + moveSpeed * 0.05), 0.96);
      }
      wasInSplashZone = inSplashZone;
      wasInWater = inWaterZone;
      prevPitPuddle = feat.puddle;
      if (heavyWallImpact > 0.16) {
        dynamicProps.onCollision?.(heavyWallImpact, true);
      }
      prevRampHeight = rampNow?.height ?? 0;
    } else if (!airborne) {
      airY = groundY;
      prevGroundY = groundY;
      prevCenterY = cc;
      prevRampHeight = rampNow?.height ?? 0;
    }

    const forwardSlope = (fl + fr - rl - rr) / (2 * wheelbase);
    const sideSlope = (fl + rl - fr - rr) / (2 * track);
    if (airborne) {
      const airSlope = THREE.MathUtils.clamp(airVy / Math.max(moveSpeed, 8), -0.44, 0.46);
      normal.set(-fx * airSlope, 1, -fz * airSlope).normalize();
    } else {
      normal.set(-fx * forwardSlope - fz * sideSlope, 1, -fz * forwardSlope + fx * sideSlope).normalize();
    }
    car.pos.y = airY;
    const telemetry = car.toTelemetry();
    telemetry.airborne = airborne;
    telemetry.groundClearance = Math.max(0, airY - groundY);
    if (airborne) {
      // Unload suspension wheels visibly into full droop while airborne
      const droop = -Math.min(0.20, 0.08 + telemetry.groundClearance * 0.18);
      telemetry.wheelOffsets = { FL: droop, FR: droop, RL: droop, RR: droop };
    } else {
      // Independent 4-wheel terrain articulation in craters and uneven bumps
      const rigidOffset = (wy: number, along: number, across: number) =>
        THREE.MathUtils.clamp(wy - (airY + along * forwardSlope + across * sideSlope), -0.32, 0.22);
      telemetry.wheelOffsets = {
        FL: rigidOffset(fl, wheelbase / 2, track / 2),
        FR: rigidOffset(fr, wheelbase / 2, -track / 2),
        RL: rigidOffset(rl, -wheelbase / 2, track / 2),
        RR: rigidOffset(rr, -wheelbase / 2, -track / 2),
      };
    }
    telemetry.pitchRad = THREE.MathUtils.clamp(telemetry.pitchRad + pitchShock, -0.18, 0.18);
    telemetry.rollRad = THREE.MathUtils.clamp(telemetry.rollRad + rollShock, -0.16, 0.16);
    const trail = trailDistance(x, z, stage);
    const dryBlend = (1 - THREE.MathUtils.clamp(wetFactor * 1.45, 0, 1)) * (1 - mud * 0.9);
    const roadOrSand = Math.max(
      THREE.MathUtils.clamp(1 - meadow(x, z, bank, trail) * 0.85, 0, 1),
      THREE.MathUtils.clamp((1.4 - trail) * 0.7, 0, 1)
    ) * dryBlend;
    const distMoved = moveSpeed * dt;
    // Stay completely clean while parked or moving slowly (< ~34 km/h); kick up brown rally sand only at speed
    const moveRoost = airborne ? 0 : roadOrSand * THREE.MathUtils.smoothstep(moveSpeed, 9.5, 20.0) * 0.98;
    const driftDust = airborne ? 0 : ((moveSpeed >= 7.5 || input.handbrake) ? telemetry.smoke * dryBlend : 0);
    const crashDust = maxImpact > 2.2 ? Math.min(0.85, maxImpact * 0.08) * dryBlend : 0;
    const landingDust = landingBurst > 0.1 ? landingBurst * 0.95 : 0;
    telemetry.smoke = Math.min(1, Math.max(driftDust, moveRoost, crashDust, landingDust));
    const splashIntensity = airborne ? 0 : wetFactor * THREE.MathUtils.smoothstep(moveSpeed, 1.8, 13.5) * 0.65;
    Object.assign(splashTel, telemetry);
    splashTel.smoke = splashIntensity;
    const mudSplashSource = Math.max(bog.wetZone, feat.puddle * 0.95, mud * 0.72);
    const mudRoostIntensity = airborne ? 0 : Math.min(1, Math.max(
      mudSplashSource * THREE.MathUtils.smoothstep(moveSpeed, 1.2, 12.5) * 0.56,
      landingBurst * mud * 0.92
    ));
    Object.assign(mudTel, telemetry);
    mudTel.smoke = mudRoostIntensity;

    if (!airborne && mudSplashSource > 0.22 && moveSpeed >= 1.5) {
      mudChunks.emitWheelSplash(
        rig,
        moveSpeed,
        car.heading,
        car.vel.x,
        car.vel.z,
        mudSplashSource * THREE.MathUtils.smoothstep(moveSpeed, 1.2, 12.5),
        puddleMix,
        dt
      );
    }

    if (wetFactor > 0.1 && !airborne) {
      // Splashing through clean lagoon water washes accumulated sand & mud off tires and bodywork
      tireDirt = Math.max(0, tireDirt - distMoved * (0.045 + 0.06 * wetFactor) - wetFactor * 0.14 * dt);
      bodyDirt = Math.max(0, bodyDirt - distMoved * (0.016 + 0.03 * wetFactor) - wetFactor * 0.05 * dt);
      rig.setDirt?.(tireDirt, bodyDirt);
    } else if (distMoved > 0.002 && !airborne) {
      const mudBoost = 1 + mud * 4.5 + Math.max(bog.wetZone, feat.puddle) * 3.0;
      // Tire treads pick up sand/dirt (and coat heavily inside watery mud bogs & pit holes)
      tireDirt = Math.min(1, tireDirt + distMoved * (0.006 + 0.019 * roadOrSand + 0.095 * mud));
      // Chassis & wheel arches accumulate mud splatters & sand dust over distance, speed, and drifting
      const speedKick = THREE.MathUtils.smoothstep(moveSpeed, 2.5, 18.0);
      const driftKick = Math.max(telemetry.smoke, mud * 0.9) * 0.85;
      bodyDirt = Math.min(1, bodyDirt + distMoved * (0.0028 + 0.0052 * speedKick + 0.0075 * driftKick) * (0.45 + 0.55 * roadOrSand + mud * 0.6) * mudBoost);
      rig.setDirt?.(tireDirt, bodyDirt);
    }
    const mudRut = !airborne && mud > 0.2 && Math.max(bog.wetZone, feat.puddle) < 0.72 ? mud * 0.92 : 0;
    const rutIntensity = (wetFactor > 0.25 || airborne) ? 0 : Math.max(driftDust * 0.85, moveRoost * 0.65, mudRut);
    tilt.setFromUnitVectors(up, normal);
    pose.setFromAxisAngle(up, car.heading).premultiply(tilt).toArray(telemetry.quat);
    rig.applyTelemetry(telemetry, dt);
    skids.recordCar(rig, rutIntensity, telemetry.braking);
    smoke.update(dt, cars);
    waterSplash.update(dt, splashCars);
    mudSplash.update(dt, mudCars);
    mudChunks.update(dt);
    return {
      respawned: false,
      impact: maxImpact,
      audio: {
        speedMs: moveSpeed,
        throttle: Boolean(input.forward || input.backward),
        airborne,
        gravelIntensity: telemetry.smoke,
        waterIntensity: airborne ? 0 : wetFactor * THREE.MathUtils.smoothstep(moveSpeed, 0.8, 11.5),
        mudIntensity: airborne ? 0 : Math.min(1, mudSplashSource * THREE.MathUtils.smoothstep(moveSpeed, 0.8, 11.5)),
        coastProximity: 1 - THREE.MathUtils.smoothstep(bank, 0, 22),
        meadowAmount: meadow(x, z, bank, trail),
      },
    };
  }
  return {
    position: car.pos, get heading() { return car.heading; }, ready, update, reset, travel, triggerSkyDrop,
    isSkyDropping: () => skyDropping,
    setVisible(next: boolean) { visible = next; if (rig) rig.root.visible = next; },
    dispose() {
      disposed = true;
      if (rig) { scene.remove(rig.root); releaseCarModel(rig.root); }
      smoke.atlas.dispose();
      waterSplash.atlas.dispose();
      mudSplash.atlas.dispose();
      mudChunks.dispose();
    }
  };
}
