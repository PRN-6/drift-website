import * as THREE from "three";
import type { CarTelemetry, DynamicLetterBody, InputState, ObstacleOBB, RampDef } from "../types/arena.ts";

const UP = new THREE.Vector3(0, 1, 0);
const JUMP_GRAVITY = 15.5;

export function evalRampProfile(u: number, height: number, length: number): { y: number; slope: number } {
  const uc = clamp(u, 0, 1);
  return {
    y: height * (0.35 * uc + 0.65 * uc * uc),
    slope: (height / Math.max(0.5, length)) * (0.35 + 1.3 * uc),
  };
}

interface RampSample {
  ramp: RampDef;
  surfaceY: number;
  slopeX: number;
  slopeZ: number;
  normal: THREE.Vector3;
  lx: number;
  lz: number;
}

const _rampNormalTmp = new THREE.Vector3();

function evaluateRampSurface(x: number, z: number, ramps: RampDef[]): RampSample | null {
  for (const ramp of ramps) {
    const fwdX = Math.sin(ramp.heading);
    const fwdZ = Math.cos(ramp.heading);
    const leftX = Math.cos(ramp.heading);
    const leftZ = -Math.sin(ramp.heading);

    const dx = x - ramp.x;
    const dz = z - ramp.z;
    const lx = dx * leftX + dz * leftZ;
    const lz = dx * fwdX + dz * fwdZ;

    if (Math.abs(lx) <= ramp.halfWidth && lz >= -ramp.halfLength - 0.15 && lz <= ramp.halfLength) {
      const length = ramp.halfLength * 2;
      const u = clamp((lz + ramp.halfLength) / length, 0, 1);
      const { y, slope } = evalRampProfile(u, ramp.height, length);
      const slopeX = fwdX * slope;
      const slopeZ = fwdZ * slope;
      _rampNormalTmp.set(-slopeX, 1, -slopeZ).normalize();
      return { ramp, surfaceY: y, slopeX, slopeZ, normal: _rampNormalTmp, lx, lz };
    }
  }
  return null;
}

export function resolveCarRampWallCollision(car: SimCar, ramps: RampDef[], prevY: number, wasOnRamp: boolean): number {
  if (wasOnRamp) return 0;
  let maxImpact = 0;
  for (const ramp of ramps) {
    const fwdX = Math.sin(ramp.heading);
    const fwdZ = Math.cos(ramp.heading);
    const leftX = Math.cos(ramp.heading);
    const leftZ = -Math.sin(ramp.heading);

    const dx = car.pos.x - ramp.x;
    const dz = car.pos.z - ramp.z;
    const lx = dx * leftX + dz * leftZ;
    const lz = dx * fwdX + dz * fwdZ;

    if (Math.abs(lx) > ramp.halfWidth + 3.2 || lz < -ramp.halfLength - 3.2 || lz > ramp.halfLength + 3.2) {
      continue;
    }

    // Allow clean entry straight through the open front mouth
    const inEntryMouth = lz < -ramp.halfLength + 0.25 && Math.abs(lx) <= ramp.halfWidth - 0.48;
    if (inEntryMouth) continue;

    // Allow cars flying/landing clearly above the deck surface to pass onto the slope
    const cz = clamp(lz, -ramp.halfLength, ramp.halfLength);
    const u = (cz + ramp.halfLength) / (ramp.halfLength * 2);
    const deckY = evalRampProfile(u, ramp.height, ramp.halfLength * 2).y;
    if (prevY >= Math.max(0.25, deckY - 0.32) && prevY > 0.25) continue;

    const hitWall = resolveCarObstacleCollision(car, {
      x: ramp.x,
      z: ramp.z,
      heading: ramp.heading,
      hx: ramp.halfWidth + 0.06,
      hz: ramp.halfLength,
      active: true,
    });
    if (hitWall > maxImpact) maxImpact = hitWall;
  }
  return maxImpact;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function createTelemetryState(): CarTelemetry {
  return {
    pos: [0, 0, 0],
    vel: [0, 0, 0],
    heading: 0,
    speedKmh: 0,
    quat: [0, 0, 0, 1],
    yawDeg: 0,
    steerRad: 0,
    spinDist: 0,
    rollRad: 0,
    pitchRad: 0,
    smoke: 0,
    braking: false,
    airborne: false,
  };
}

interface VehicleStepState {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  vy: number;
  heading: number;
  yawRate: number;
  frontWheelAngle: number;
  steerAngle: number;
  spinDist: number;
  rollRad: number;
  pitchRad: number;
  slipAngle: number;
  smokeIntensity: number;
  speedKmh: number;
  isDrifting: boolean;
  isBraking: boolean;
  isAirborne: boolean;
  onRamp: boolean;
  airTime: number;
  lastJumpDistance: number;
  landingFlashTimer: number;
  landingImpact: number;
  launchOriginX: number;
  launchOriginZ: number;
  _surfaceNormal: THREE.Vector3;
  _tiltQuat: THREE.Quaternion;
  _quat: THREE.Quaternion;
  _telemetry: CarTelemetry;
}

export type SimCar = PlayerDriftPhysics | ChaseDriftAI;

function writeTelemetryState(state: VehicleStepState): CarTelemetry {
  state._quat.setFromAxisAngle(UP, state.heading);
  state._tiltQuat.setFromUnitVectors(UP, state._surfaceNormal);
  state._quat.premultiply(state._tiltQuat);
  const t = state._telemetry;
  t.pos[0] = state.pos.x;
  t.pos[1] = state.pos.y;
  t.pos[2] = state.pos.z;
  t.vel[0] = state.vel.x;
  t.vel[2] = state.vel.z;
  t.heading = state.heading;
  t.speedKmh = state.speedKmh;
  t.quat[0] = state._quat.x;
  t.quat[1] = state._quat.y;
  t.quat[2] = state._quat.z;
  t.quat[3] = state._quat.w;
  t.yawDeg = (state.slipAngle * 180) / Math.PI;
  t.steerRad = state.steerAngle;
  t.spinDist = state.spinDist;
  t.rollRad = state.rollRad;
  t.pitchRad = state.pitchRad;
  t.smoke = state.smokeIntensity;
  t.braking = state.isBraking;
  t.airborne = state.isAirborne;
  return t;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

interface VehicleStepOptions {
  mass?: number;
  iz?: number;
  lf?: number;
  lr?: number;
  cf?: number;
  cr?: number;
  muFront?: number;
  muRear?: number;
  engineForce?: number;
  brakeForce?: number;
  reverseForce?: number;
  maxSpeed?: number;
  maxReverseSpeed?: number;
  powerOversteerSpeed?: number;
}

/**
 * Shared 2D dynamic bicycle + Pacejka-style tire saturation step.
 * Car axes: +Z forward, +Y up, +X left. Positive heading/steer turns LEFT.
 */
function stepVehicleDynamics(
  state: VehicleStepState,
  dt: number,
  throttle: number,
  targetWheelAngle: number,
  handbrake: boolean,
  opts: VehicleStepOptions,
  ramps: RampDef[] = [],
  externalVertical = false
): void {
  const {
    mass = 1480,
    iz = 2450,
    lf = 1.32,
    lr = 1.43,
    cf = 68000,
    cr = 64000,
    muFront = 1.18,
    muRear = 1.12,
    engineForce = 10800,
    brakeForce = 15500,
    reverseForce = 6800,
    maxSpeed = 44.0,
    maxReverseSpeed = 14.0,
    powerOversteerSpeed = 8.5,
  } = opts;

  state.landingImpact = 0;
  if (state.landingFlashTimer > 0) {
    state.landingFlashTimer = Math.max(0, state.landingFlashTimer - dt);
  }

  const fwdX = Math.sin(state.heading);
  const fwdZ = Math.cos(state.heading);
  const leftX = Math.cos(state.heading);
  const leftZ = -Math.sin(state.heading);

  let vFwd = state.vel.x * fwdX + state.vel.z * fwdZ;
  let vLat = state.vel.x * leftX + state.vel.z * leftZ;
  const speed = Math.hypot(vFwd, vLat);
  const wasAirborne = state.isAirborne;
  const wasOnRamp = state.onRamp;
  const prevY = state.pos.y;

  let ax = 0;
  let lateralG = 0;

  if (wasAirborne) {
    // True ballistic coasting while flying mid-air: zero tire traction, subtle aero drag
    const airDrag = Math.exp(-0.08 * dt);
    state.vel.multiplyScalar(airDrag);
    state.yawRate *= Math.exp(-2.8 * dt);
    state.heading = wrapAngle(state.heading + state.yawRate * dt);
    state.pos.addScaledVector(state.vel, dt);
    state.isBraking = handbrake;
    state.isDrifting = false;
    state.smokeIntensity = 0;
    const airWheelSpin = throttle > 0.1 ? 1.25 : 0.7;
    state.spinDist += vFwd * airWheelSpin * dt;
    state.speedKmh = Math.round(state.vel.length() * 3.6);
  } else {
    let fLong = 0;
    state.isBraking = (vFwd > 1.2 && throttle < -0.05) || handbrake;

    if (throttle > 0.05) {
      if (vFwd < -0.6) {
        fLong += brakeForce * throttle;
      } else {
        const topEndFade = 1.0 - 0.55 * clamp(vFwd / maxSpeed, 0, 1);
        fLong += engineForce * throttle * topEndFade;
      }
    } else if (throttle < -0.05) {
      if (vFwd > 0.6) {
        fLong += brakeForce * throttle;
      } else {
        const revFade = 1.0 - 0.65 * clamp(-vFwd / maxReverseSpeed, 0, 1);
        fLong += reverseForce * throttle * revFade;
      }
    }

    fLong -= 120 * vFwd + 0.45 * vFwd * Math.abs(vFwd);
    if (handbrake) {
      fLong -= Math.sign(vFwd) * Math.min(Math.abs(vFwd) * 900, 1800);
    }

    ax = fLong / mass;
    const gForce = 9.81;
    const staticFront = mass * gForce * (lr / (lf + lr));
    const staticRear = mass * gForce * (lf / (lf + lr));
    const transfer = clamp(ax * mass * (0.48 / (lf + lr)), -staticRear * 0.45, staticFront * 0.45);
    const fzFront = Math.max(1500, staticFront - transfer);
    const fzRear = Math.max(1500, staticRear + transfer);

    let rearMu = muRear;
    if (handbrake) {
      rearMu *= 0.18;
    } else if (
      throttle > 0.3 &&
      (Math.abs(state.frontWheelAngle) > 0.14 || Math.abs(vLat) > 1.8) &&
      vFwd > powerOversteerSpeed
    ) {
      rearMu *= 0.62;
    }

    const dynBlend = smoothstep(1.2, 3.8, speed);
    const vRef = Math.max(2.2, Math.abs(vFwd));
    const dirSign = vFwd >= -0.25 ? 1.0 : -1.0;

    const wheelbase = lf + lr;
    const kinYawRate = (vFwd / wheelbase) * Math.tan(state.frontWheelAngle);

    const vyf = vLat + state.yawRate * lf;
    const vyr = vLat - state.yawRate * lr;
    const slipF = Math.atan2(vyf, vRef) - state.frontWheelAngle * dirSign;
    const slipR = Math.atan2(vyr, vRef);

    const maxFyf = muFront * fzFront;
    const maxFyr = rearMu * fzRear;
    const fyf = -maxFyf * Math.tanh((cf * slipF) / maxFyf);
    const fyr = -maxFyr * Math.tanh((cr * slipR) / maxFyr);

    const axDyn = (fLong - fyf * Math.sin(state.frontWheelAngle)) / mass + vLat * state.yawRate;
    const aLatDyn = (fyf * Math.cos(state.frontWheelAngle) + fyr) / mass - vFwd * state.yawRate;
    const yawAccDyn = (fyf * lf * Math.cos(state.frontWheelAngle) - fyr * lr) / iz;

    const vFwdKin = clamp(vFwd + ax * dt, -maxReverseSpeed, maxSpeed);
    const vFwdDyn = clamp(vFwd + axDyn * dt, -maxReverseSpeed, maxSpeed);
    vFwd = vFwdKin * (1 - dynBlend) + vFwdDyn * dynBlend;

    const vLatNextDyn = vLat + aLatDyn * dt;
    const yawRateNextDyn = state.yawRate + yawAccDyn * dt;

    const vLatKin = vLat * Math.exp(-16.0 * dt);
    vLat = vLatKin * (1 - dynBlend) + vLatNextDyn * dynBlend;
    state.yawRate = kinYawRate * (1 - dynBlend) + yawRateNextDyn * dynBlend;

    if (Math.abs(targetWheelAngle) < 0.03 && !handbrake) {
      state.yawRate *= Math.exp(-1.2 * dt);
    }
    state.yawRate = clamp(state.yawRate, -4.2, 4.2);

    state.heading = wrapAngle(state.heading + state.yawRate * dt);
    const nFwdX = Math.sin(state.heading);
    const nFwdZ = Math.cos(state.heading);
    const nLeftX = Math.cos(state.heading);
    const nLeftZ = -Math.sin(state.heading);

    state.vel.set(nFwdX * vFwd + nLeftX * vLat, 0, nFwdZ * vFwd + nLeftZ * vLat);
    state.pos.addScaledVector(state.vel, dt);

    const nextSpeed = state.vel.length();
    state.slipAngle = nextSpeed > 1.8 && vFwd > 0.5 ? Math.atan2(vLat, Math.max(1.8, vFwd)) : 0;
    const absSlip = Math.abs(state.slipAngle);
    state.isDrifting = absSlip > 0.14 && nextSpeed > 5.0;

    const wheelspin = state.isDrifting && throttle > 0.1 ? 1.55 : 1.0;
    state.spinDist += vFwd * wheelspin * dt;

    lateralG = clamp((fyf + fyr) / (mass * 9.81), -1.4, 1.4);
    const driftSmoke = clamp((absSlip - 0.085) * 2.55, 0, 1);
    const handbrakeSmoke = handbrake && nextSpeed > 3.8 ? clamp(nextSpeed * 0.055, 0.25, 0.75) : 0;
    const powerSlideSmoke = state.isDrifting && throttle > 0.25 && nextSpeed > 5.0 ? 0.28 : 0;
    state.smokeIntensity = clamp(Math.max(driftSmoke, handbrakeSmoke) + powerSlideSmoke, 0, 1);
    state.speedKmh = Math.round(nextSpeed * 3.6);
  }

  if (!externalVertical) {
    // Resolve 3D ramp surface deck vs solid rear/side hull & parabolic jump flight
    let hit = ramps.length > 0 ? evaluateRampSurface(state.pos.x, state.pos.z, ramps) : null;
    let canRideHit = Boolean(
      hit &&
        (wasOnRamp ||
          (prevY >= hit.surfaceY - 0.35 &&
            (prevY > 0.22 ||
              (hit.lz < -hit.ramp.halfLength + 2.2 && Math.abs(hit.lx) <= hit.ramp.halfWidth - 0.42))))
    );

    if (ramps.length > 0 && !canRideHit) {
      const wallHit = resolveCarRampWallCollision(state as unknown as SimCar, ramps, prevY, wasOnRamp);
      if (wallHit > state.landingImpact) state.landingImpact = wallHit;
      if (wallHit > 0) {
        hit = evaluateRampSurface(state.pos.x, state.pos.z, ramps);
        canRideHit = Boolean(
          hit &&
            prevY >= hit.surfaceY - 0.35 &&
            (prevY > 0.22 ||
              (hit.lz < -hit.ramp.halfLength + 2.2 && Math.abs(hit.lx) <= hit.ramp.halfWidth - 0.42))
        );
      }
    }

    const floorY = canRideHit && hit ? hit.surfaceY : 0;

    if (!wasAirborne) {
      if (canRideHit && hit) {
        state.onRamp = true;
        state.isAirborne = false;
        state.pos.y = hit.surfaceY;
        state.vy = state.vel.x * hit.slopeX + state.vel.z * hit.slopeZ;
        state._surfaceNormal.lerp(hit.normal, clamp(16 * dt, 0, 1)).normalize();
      } else if (wasOnRamp && prevY > 0.26) {
        // Launched cleanly off the ramp lip or side edge!
        state.isAirborne = true;
        state.onRamp = false;
        state.airTime = 0;
        state.launchOriginX = state.pos.x;
        state.launchOriginZ = state.pos.z;
        state.vy -= JUMP_GRAVITY * dt;
        state.pos.y = Math.max(0, prevY + state.vy * dt);
      } else {
        state.onRamp = false;
        state.isAirborne = false;
        state.pos.y = 0;
        state.vy = 0;
        state._surfaceNormal.lerp(UP, clamp(18 * dt, 0, 1)).normalize();
      }
    } else {
      state.vy -= JUMP_GRAVITY * dt;
      state.pos.y += state.vy * dt;
      state.airTime += dt;

      if (state.pos.y <= floorY) {
        // Touchdown!
        state.landingImpact = Math.max(state.landingImpact, Math.max(0, -state.vy));
        const jumpDist = Math.hypot(state.pos.x - state.launchOriginX, state.pos.z - state.launchOriginZ);
        if (state.airTime > 0.24 && jumpDist > 3.0) {
          state.lastJumpDistance = Math.round(jumpDist);
          state.landingFlashTimer = 2.2;
        }
        state.pos.y = floorY;
        state.isAirborne = false;
        state.onRamp = Boolean(canRideHit && hit);
        state.vy = state.onRamp && hit ? state.vel.x * hit.slopeX + state.vel.z * hit.slopeZ : 0;
        state.pitchRad = clamp(-state.landingImpact * 0.012, -0.095, 0);
      } else {
        // Smooth aerodynamic pitch alignment along flight velocity arc
        const hSpeed = Math.max(6.0, state.vel.length());
        const flightPitch = clamp(state.vy / hSpeed, -0.34, 0.36);
        const cFwdX = Math.sin(state.heading);
        const cFwdZ = Math.cos(state.heading);
        _rampNormalTmp.set(-cFwdX * Math.sin(flightPitch), Math.cos(flightPitch), -cFwdZ * Math.sin(flightPitch)).normalize();
        state._surfaceNormal.lerp(_rampNormalTmp, clamp(7.5 * dt, 0, 1)).normalize();
      }
    }
  }

  const targetRoll = state.isAirborne ? 0 : clamp(-lateralG * 0.06, -0.08, 0.08);
  const targetPitch = state.isAirborne ? 0 : clamp((ax / 9.81) * 0.025, -0.038, 0.038);
  state.rollRad += (targetRoll - state.rollRad) * clamp(9.0 * dt, 0, 1);
  state.pitchRad += (targetPitch - state.pitchRad) * clamp(9.0 * dt, 0, 1);
}

/**
 * Player-controlled showcase vehicle with real steering rack,
 * caster self-alignment during drifts, and dynamic tire saturation.
 */
export class PlayerDriftPhysics implements VehicleStepState {
  pos = new THREE.Vector3(0, 0, 0);
  vy = 0;
  heading = 0;
  vel = new THREE.Vector3(0, 0, 0);
  yawRate = 0;
  frontWheelAngle = 0;
  steerAngle = 0;
  spinDist = 0;
  rollRad = 0;
  pitchRad = 0;
  slipAngle = 0;
  smokeIntensity = 0;
  speedKmh = 0;
  isDrifting = false;
  isBraking = false;
  isAirborne = false;
  onRamp = false;
  airTime = 0;
  lastJumpDistance = 0;
  landingFlashTimer = 0;
  landingImpact = 0;
  launchOriginX = 0;
  launchOriginZ = 0;
  _surfaceNormal = new THREE.Vector3(0, 1, 0);
  _tiltQuat = new THREE.Quaternion();
  _quat = new THREE.Quaternion();
  _telemetry = createTelemetryState();

  reset(x = 0, z = 0, heading = 0): void {
    this.pos.set(x, 0, z);
    this.vy = 0;
    this.heading = heading;
    this.vel.set(0, 0, 0);
    this.yawRate = 0;
    this.frontWheelAngle = 0;
    this.steerAngle = 0;
    this.spinDist = 0;
    this.rollRad = 0;
    this.pitchRad = 0;
    this.slipAngle = 0;
    this.smokeIntensity = 0;
    this.speedKmh = 0;
    this.isDrifting = false;
    this.isBraking = false;
    this.isAirborne = false;
    this.onRamp = false;
    this.airTime = 0;
    this.lastJumpDistance = 0;
    this.landingFlashTimer = 0;
    this.landingImpact = 0;
    this._surfaceNormal.set(0, 1, 0);
  }

  update(dt: number, input: InputState, ramps: RampDef[] = [], grip = 1, externalVertical = false): void {
    if (dt <= 0) return;

    const throttle = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const handbrake = Boolean(input.handbrake);

    const speed = this.vel.length();
    const maxSteer = this.isDrifting ? 0.62 : 0.60 - 0.24 * smoothstep(10.0, 40.0, speed);

    let targetWheelAngle: number;
    if (Math.abs(steerInput) > 0.05) {
      targetWheelAngle = steerInput * maxSteer;
    } else {
      targetWheelAngle = clamp(this.slipAngle * 1.05, -0.62, 0.62);
    }

    const steerRate = Math.abs(steerInput) > 0.05 ? 5.2 : 6.4;
    const diff = targetWheelAngle - this.frontWheelAngle;
    const maxStep = steerRate * dt;
    this.frontWheelAngle += clamp(diff, -maxStep, maxStep);
    this.steerAngle = this.frontWheelAngle;

    stepVehicleDynamics(
      this,
      dt,
      throttle,
      targetWheelAngle,
      handbrake,
      {
        muFront: 1.42 * grip,
        muRear: 1.15 * grip,
        engineForce: 16500,
      },
      ramps,
      externalVertical
    );

    const limit = 440;
    if (Math.abs(this.pos.x) > limit) {
      this.pos.x = clamp(this.pos.x, -limit, limit);
      this.vel.x *= -0.3;
    }
    if (Math.abs(this.pos.z) > limit) {
      this.pos.z = clamp(this.pos.z, -limit, limit);
      this.vel.z *= -0.3;
    }
  }

  toTelemetry(): CarTelemetry {
    return writeTelemetryState(this);
  }
}

interface Breadcrumb {
  pos: THREE.Vector3;
  heading: number;
  slip: number;
}

interface SafetyAvoidance {
  danger: number;
  evadeX: number;
  evadeZ: number;
  closingSpeed: number;
  dist: number;
  predDist: number;
  speedCap: number;
}

/**
 * Autonomous Tandem Chase AI (2011 GT-R GT1 #22) using the same physical bicycle + tire model.
 */
export class ChaseDriftAI implements VehicleStepState {
  pos = new THREE.Vector3(0, 0, -8.2);
  vy = 0;
  heading = 0;
  vel = new THREE.Vector3(0, 0, 0);
  yawRate = 0;
  frontWheelAngle = 0;
  steerAngle = 0;
  spinDist = 0;
  rollRad = 0;
  pitchRad = 0;
  slipAngle = 0;
  smokeIntensity = 0;
  speedKmh = 0;
  isDrifting = false;
  isBraking = false;
  isAirborne = false;
  onRamp = false;
  airTime = 0;
  lastJumpDistance = 0;
  landingFlashTimer = 0;
  landingImpact = 0;
  launchOriginX = 0;
  launchOriginZ = 0;
  _surfaceNormal = new THREE.Vector3(0, 1, 0);
  _tiltQuat = new THREE.Quaternion();
  _quat = new THREE.Quaternion();
  _telemetry = createTelemetryState();

  trail: Breadcrumb[] = [];
  private _lastTrailPos = new THREE.Vector3(0, 0, 0);
  private _idleTime = 1.0;
  private _isDonuting = false;
  private _backingOut = false;
  private _donutDir: 1 | -1 = 1;
  private _showTimer = 0;
  private _showIdx = 0;
  private _curveU = 0;
  private _tmpTarget = new THREE.Vector3();
  private _tmpDelta = new THREE.Vector3();

  reset(playerPos: THREE.Vector3, playerHeading: number, obstacles: ObstacleOBB[] = []): void {
    let bx = playerPos.x - Math.sin(playerHeading) * 8.2;
    let bz = playerPos.z - Math.cos(playerHeading) * 8.2;
    for (const obs of obstacles) {
      if (obs.active === false || !obs.aiKeepOut) continue;
      const fwdX = Math.sin(obs.heading);
      const fwdZ = Math.cos(obs.heading);
      const leftX = Math.cos(obs.heading);
      const leftZ = -Math.sin(obs.heading);
      const lx = (bx - obs.x) * leftX + (bz - obs.z) * leftZ;
      const lz = (bx - obs.x) * fwdX + (bz - obs.z) * fwdZ;
      if (Math.abs(lx) < obs.hx + 4.5 && lz > -(obs.hz + 4.5) && lz < obs.hz + 5.5) {
        const shift = obs.hz + 14.0 - lz;
        bx += fwdX * shift;
        bz += fwdZ * shift;
      }
    }
    this.pos.set(bx, 0, bz);
    this.vy = 0;
    this.heading = playerHeading;
    this.vel.set(0, 0, 0);
    this.yawRate = 0;
    this.frontWheelAngle = 0;
    this.steerAngle = 0;
    this.spinDist = 0;
    this.rollRad = 0;
    this.pitchRad = 0;
    this.slipAngle = 0;
    this.smokeIntensity = 0;
    this.speedKmh = 0;
    this.isDrifting = false;
    this.isBraking = false;
    this.isAirborne = false;
    this.onRamp = false;
    this.airTime = 0;
    this.lastJumpDistance = 0;
    this.landingFlashTimer = 0;
    this.landingImpact = 0;
    this._surfaceNormal.set(0, 1, 0);
    this.trail = [{ pos: playerPos.clone(), heading: playerHeading, slip: 0 }];
    this._lastTrailPos.copy(playerPos);
    this._idleTime = 1.0;
    this._isDonuting = false;
    this._backingOut = false;
    this._donutDir = 1;
    this._showTimer = 0;
    this._showIdx = 0;
    this._curveU = 0;
  }

  private _computePlayerSafetyAvoidance(player: PlayerDriftPhysics, allowCloseFollow = false): SafetyAvoidance {
    const leadT = Math.min(0.38, player.vel.length() * 0.025);
    const pPredX = player.pos.x + player.vel.x * leadT;
    const pPredZ = player.pos.z + player.vel.z * leadT;

    const relX = this.pos.x - player.pos.x;
    const relZ = this.pos.z - player.pos.z;
    const dist = Math.hypot(relX, relZ);
    const urX = dist > 0.15 ? relX / dist : 0;
    const urZ = dist > 0.15 ? relZ / dist : -1;

    const relPredX = this.pos.x - pPredX;
    const relPredZ = this.pos.z - pPredZ;
    const distToPredPlayer = Math.hypot(relPredX, relPredZ);

    const rvx = this.vel.x - player.vel.x;
    const rvz = this.vel.z - player.vel.z;
    const closingSpeed = -(rvx * urX + rvz * urZ);
    const rvSq = rvx * rvx + rvz * rvz;

    const tca = clamp((closingSpeed * dist) / Math.max(0.25, rvSq), 0, 1.25);
    const predX = relX + rvx * tca;
    const predZ = relZ + rvz * tca;
    const predDist = Math.hypot(predX, predZ);

    const minClear = allowCloseFollow ? 7.2 : 7.6;
    const hardFloor = allowCloseFollow ? 5.5 : 5.8;
    const effDist = Math.min(dist, distToPredPlayer);
    const proxDanger = smoothstep(minClear, hardFloor, effDist);
    const predDanger =
      smoothstep(minClear + 0.8, hardFloor, predDist) * smoothstep(1.0, 3.8, closingSpeed);
    const danger = Math.max(proxDanger, predDanger);

    const angMom = relZ * rvx - relX * rvz;
    const sideSign = Math.abs(angMom) > 0.4 ? (angMom >= 0 ? 1 : -1) : this._donutDir;
    const utX = sideSign * urZ;
    const utZ = -sideSign * urX;

    const evadeX = urX * 1.75 + utX * 1.30;
    const evadeZ = urZ * 1.75 + utZ * 1.30;

    let speedCap = 999;
    if (dist < 6.0 && closingSpeed > 0.6) {
      speedCap = 1.8;
    } else if (danger > 0.25 && closingSpeed > 1.4) {
      speedCap = Math.max(3.5, 9.2 - danger * 6.2);
    }

    return { danger, evadeX, evadeZ, closingSpeed, dist, predDist, speedCap };
  }

  private _evalFrontCurve(
    u: number,
    curveType: string,
    player: PlayerDriftPhysics,
    obstacles: ObstacleOBB[] = []
  ): { x: number; z: number } {
    const orbitOrigin = getSafeOrbitCenter(player.pos, obstacles);
    const pFwdX = Math.sin(player.heading);
    const pFwdZ = Math.cos(player.heading);
    const pLeftX = Math.cos(player.heading);
    const pLeftZ = -Math.sin(player.heading);

    let lat = 0;
    let fwd = 12.0;
    if (curveType === "figure8_front") {
      lat = 8.6 * Math.sin(u);
      fwd = 12.6 + 3.4 * Math.sin(2 * u);
    } else {
      lat = 9.2 * Math.cos(u);
      fwd = 13.6 + 2.4 * Math.sin(u) + 0.9 * Math.cos(2 * u);
    }

    return {
      x: orbitOrigin.x + pLeftX * lat + pFwdX * fwd,
      z: orbitOrigin.z + pLeftZ * lat + pFwdZ * fwd,
    };
  }

  private _initCurvePhase(curveType: string, player: PlayerDriftPhysics, obstacles: ObstacleOBB[] = []): void {
    let bestScore = -Infinity;
    let bestU = 0;
    const aiSpeed = this.vel.length();
    const vx = aiSpeed > 1 ? this.vel.x / aiSpeed : Math.sin(this.heading);
    const vz = aiSpeed > 1 ? this.vel.z / aiSpeed : Math.cos(this.heading);

    for (let i = 0; i < 32; i++) {
      const u = (i / 32) * Math.PI * 2;
      const p0 = this._evalFrontCurve(u, curveType, player, obstacles);
      const p1 = this._evalFrontCurve(u + 0.12, curveType, player, obstacles);
      const tx = p1.x - p0.x;
      const tz = p1.z - p0.z;
      const tLen = Math.hypot(tx, tz) || 1;
      const align = (tx / tLen) * vx + (tz / tLen) * vz;
      const d = Math.hypot(p0.x - this.pos.x, p0.z - this.pos.z);
      const toPtX = p0.x - this.pos.x;
      const toPtZ = p0.z - this.pos.z;
      const fwdDot = (toPtX * vx + toPtZ * vz) / Math.max(1.0, d);
      const score = align * 8.0 + fwdDot * 5.0 - d * 0.35;
      if (score > bestScore) {
        bestScore = score;
        bestU = u;
      }
    }
    this._curveU = bestU;
  }

  private _updateFreestyleCurve(
    dt: number,
    player: PlayerDriftPhysics,
    curveType: string,
    obstacles: ObstacleOBB[] = []
  ): void {
    let bestDist = Infinity;
    let bestU = this._curveU;
    for (let i = 0; i <= 14; i++) {
      const u = this._curveU - 0.15 + (i / 14) * 1.05;
      const pt = this._evalFrontCurve(u, curveType, player, obstacles);
      const d = Math.hypot(pt.x - this.pos.x, pt.z - this.pos.z);
      if (d < bestDist) {
        bestDist = d;
        bestU = u;
      }
    }
    this._curveU = bestU % (Math.PI * 2);
    if (this._curveU < 0) this._curveU += Math.PI * 2;

    const lookPt = this._evalFrontCurve(this._curveU + 0.48, curveType, player, obstacles);
    let dx = lookPt.x - this.pos.x;
    let dz = lookPt.z - this.pos.z;

    const safety = this._computePlayerSafetyAvoidance(player, false);
    if (safety.danger > 0.02) {
      const targetLen = Math.hypot(dx, dz) || 1;
      dx += safety.evadeX * safety.danger * Math.max(8.5, targetLen * 1.85);
      dz += safety.evadeZ * safety.danger * Math.max(8.5, targetLen * 1.85);
    }
    if (obstacles.length > 0) {
      const avoid = computeObstacleRepulsion(this.pos, obstacles);
      dx += avoid.x * 6.0;
      dz += avoid.z * 6.0;
    }

    const targetBearing = Math.atan2(dx, dz);
    const aiSpeed = this.vel.length();
    const velAngle = aiSpeed > 1.8 ? Math.atan2(this.vel.x, this.vel.z) : this.heading;
    const headingErr = wrapAngle(targetBearing - this.heading);
    const velErr = wrapAngle(targetBearing - velAngle);

    const absAiSlip = Math.abs(this.slipAngle);
    const turnAuthority = 1.0 - smoothstep(0.28, 0.56, absAiSlip) * (1.0 - safety.danger * 0.85);
    const steerGain = 1.55 + safety.danger * 0.65;
    const turnCmd =
      clamp(velErr * steerGain + headingErr * (0.25 + safety.danger * 0.35), -0.62, 0.62) * turnAuthority;
    const counterCmd = clamp(this.slipAngle * (1.15 - safety.danger * 0.45), -0.62, 0.62);
    const targetWheelAngle = clamp(turnCmd + counterCmd, -0.62, 0.62);

    const diff = targetWheelAngle - this.frontWheelAngle;
    const maxStep = 11.5 * dt;
    this.frontWheelAngle += clamp(diff, -maxStep, maxStep);
    this.steerAngle = this.frontWheelAngle;

    const turnPenalty = smoothstep(0.32, 1.05, Math.abs(velErr));
    let desiredTotalSpeed = safety.dist < 6.8 ? 6.4 : 10.2 - 2.2 * turnPenalty;
    desiredTotalSpeed = Math.min(desiredTotalSpeed, safety.speedCap);
    const throttle = clamp((desiredTotalSpeed - aiSpeed) * 0.90, -1.0, 1.0);

    const aiFwdSpeed = this.vel.x * Math.sin(this.heading) + this.vel.z * Math.cos(this.heading);
    const kickHandbrake =
      safety.danger < 0.14 &&
      absAiSlip < 0.30 &&
      aiFwdSpeed > 6.8 &&
      Math.abs(velErr) > 0.20 &&
      Math.abs(velErr) < 0.78 &&
      safety.dist > 7.4;

    const curveEvadeGrip = smoothstep(0.18, 0.55, safety.danger);
    stepVehicleDynamics(this, dt, throttle, targetWheelAngle, kickHandbrake, {
      muFront: 2.02 + curveEvadeGrip * 0.14,
      muRear: 0.84 + curveEvadeGrip * 1.05,
      engineForce: 28500,
      maxSpeed: 22.0,
      powerOversteerSpeed: 999,
    });
  }

  private _updateDonutDrift(dt: number, player: PlayerDriftPhysics, obstacles: ObstacleOBB[] = []): void {
    const orbitOrigin = getSafeOrbitCenter(player.pos, obstacles);
    const relX = this.pos.x - orbitOrigin.x;
    const relZ = this.pos.z - orbitOrigin.z;
    const dist = Math.hypot(relX, relZ);

    const urX = dist > 0.2 ? relX / dist : 0;
    const urZ = dist > 0.2 ? relZ / dist : -1;
    const utX = this._donutDir * urZ;
    const utZ = -this._donutDir * urX;

    const targetRadius = 9.0;
    const radErr = dist - targetRadius;
    const vRadial = this.vel.x * urX + this.vel.z * urZ;

    const safety = this._computePlayerSafetyAvoidance(player, false);
    const closeEscape = smoothstep(7.6, 5.4, Math.min(dist, safety.dist));
    const radialPull = clamp(radErr * 0.12 + vRadial * 0.14, -0.58, 0.36) - closeEscape * 1.95;
    let desDirX = utX - urX * radialPull;
    let desDirZ = utZ - urZ * radialPull;
    if (safety.danger > 0.02) {
      desDirX += safety.evadeX * safety.danger * 2.4;
      desDirZ += safety.evadeZ * safety.danger * 2.4;
    }

    const avoid = computeObstacleRepulsion(this.pos, obstacles);
    const avoidMag = Math.hypot(avoid.x, avoid.z);
    desDirX += avoid.x * 4.5;
    desDirZ += avoid.z * 4.5;

    const desLen = Math.hypot(desDirX, desDirZ) || 1;
    const dirX = desDirX / desLen;
    const dirZ = desDirZ / desLen;
    const targetBearing = Math.atan2(dirX, dirZ);

    const aiSpeed = this.vel.length();
    const velAngle = aiSpeed > 1.6 ? Math.atan2(this.vel.x, this.vel.z) : this.heading;
    const velErr = wrapAngle(targetBearing - velAngle);

    const avoidDanger = smoothstep(0.25, 1.4, avoidMag);
    const anyDanger = Math.max(safety.danger, avoidDanger);
    const targetSlip = -this._donutDir * 0.75;
    const absAiSlip = Math.abs(this.slipAngle);
    const driftEngaged = smoothstep(3.5, 6.0, aiSpeed) * (1.0 - smoothstep(0.55, 1.05, Math.abs(velErr)));

    const slipHoldStrength = 1.0 - smoothstep(0.18, 0.52, anyDanger);
    const targetYawRate = this._donutDir * (aiSpeed / Math.max(4.8, dist));
    const orbitSteer = velErr * (1.35 + anyDanger * 0.95);
    const slipHold = (this.slipAngle - targetSlip) * 1.05 * driftEngaged * slipHoldStrength;
    const yawHold = -(this.yawRate - targetYawRate) * 0.25 * driftEngaged * slipHoldStrength;
    const rawSteer = orbitSteer + slipHold + yawHold;

    const excessSlip = Math.max(0, -this.slipAngle * this._donutDir - 0.70);
    const maxOpp = -(0.22 + Math.min(0.40, excessSlip * 1.8));
    const targetWheelAngle =
      aiSpeed > 5.0 && driftEngaged > 0.4 && anyDanger < 0.25
        ? clamp(rawSteer * this._donutDir, maxOpp, 0.58) * this._donutDir
        : clamp(rawSteer, -0.62, 0.62);

    const diff = targetWheelAngle - this.frontWheelAngle;
    const maxStep = 11.5 * dt;
    this.frontWheelAngle += clamp(diff, -maxStep, maxStep);
    this.steerAngle = this.frontWheelAngle;

    const toCenterDot = -(Math.sin(this.heading) * urX + Math.cos(this.heading) * urZ);
    const aiFwdSpeed = this.vel.x * Math.sin(this.heading) + this.vel.z * Math.cos(this.heading);

    if (Math.min(dist, safety.dist) < 6.0 && (toCenterDot > 0.15 || safety.closingSpeed > 0.3) && aiSpeed < 4.5) {
      this._backingOut = true;
    } else if (Math.min(dist, safety.dist) >= 7.6 || toCenterDot <= -0.1) {
      this._backingOut = false;
    }

    let throttle: number;
    let kickHandbrake = false;
    if (this._backingOut) {
      const targetRev = -4.8;
      throttle = clamp((targetRev - aiFwdSpeed) * 0.95, -1.0, 0.5);
    } else {
      let desiredTotalSpeed =
        Math.min(dist, safety.dist) < 6.8 ? 6.6 : clamp(11.4 - radErr * 0.95 - vRadial * 0.35, 8.0, 13.8);
      desiredTotalSpeed = Math.min(desiredTotalSpeed, safety.speedCap);
      const speedErr = desiredTotalSpeed - aiSpeed;
      throttle = clamp(speedErr * 0.90, -1.0, 1.0);
      kickHandbrake =
        anyDanger < 0.14 &&
        absAiSlip < 0.38 &&
        aiSpeed > 6.5 &&
        Math.min(dist, safety.dist) > 7.4 &&
        Math.abs(velErr) < 0.5;
    }

    const donutEvadeGrip = smoothstep(0.18, 0.55, anyDanger);
    stepVehicleDynamics(this, dt, throttle, targetWheelAngle, kickHandbrake, {
      muFront: 2.02 + donutEvadeGrip * 0.14,
      muRear: 0.84 + donutEvadeGrip * 1.05,
      engineForce: 28500,
      maxSpeed: 22.0,
      powerOversteerSpeed: 999,
    });
  }

    update(dt: number, player: PlayerDriftPhysics, obstacles: ObstacleOBB[] = [], ramps: RampDef[] = []): void {
    if (dt <= 0) return;

    const pFwdX = Math.sin(player.heading);
    const pFwdZ = Math.cos(player.heading);
    const playerSpeed = player.vel.length();
    const playerSpinning = Math.abs(player.yawRate) > 0.35;

    if (playerSpeed > 1.35 || playerSpinning) {
      if (this._isDonuting) {
        this._isDonuting = false;
        this._backingOut = false;
        this._showTimer = 0;
        this._showIdx = 0;
        this.trail = [{ pos: player.pos.clone(), heading: player.heading, slip: 0 }];
        this._lastTrailPos.copy(player.pos);
      }
      this._idleTime = 0;
    } else {
      this._idleTime += dt;
      if (!this._isDonuting && this._idleTime >= 0.45) {
        this._isDonuting = true;
        this._showTimer = 0;
        this._showIdx = 0;
        const relX = this.pos.x - player.pos.x;
        const relZ = this.pos.z - player.pos.z;
        const dist = Math.hypot(relX, relZ);
        if (dist > 0.5 && this.vel.length() > 2.0) {
          const dotT = this.vel.x * (relZ / dist) + this.vel.z * (-relX / dist);
          this._donutDir = dotT >= 0 ? 1 : -1;
        } else {
          this._donutDir = 1;
        }
      }
    }

    if (this._isDonuting) {
      const moveDurations = [7.5, 10.5, 9.0, 7.5];
      const moveNames = ["donut_left", "figure8_front", "manji_arc", "donut_right"] as const;
      this._showTimer += dt;
      const curMove = moveNames[this._showIdx];
      const fwdFromPlayer = (this.pos.x - player.pos.x) * pFwdX + (this.pos.z - player.pos.z) * pFwdZ;
      const velAlongPlayerFwd = this.vel.x * pFwdX + this.vel.z * pFwdZ;
      const readyToSwitch =
        this._showTimer >= moveDurations[this._showIdx] &&
        (curMove !== "donut_left" || (fwdFromPlayer > -1.0 && velAlongPlayerFwd > 4.0) || this._showTimer > 12.5);

      if (readyToSwitch) {
        this._showTimer = 0;
        this._showIdx = (this._showIdx + 1) % moveNames.length;
        const nextMove = moveNames[this._showIdx];
        if (nextMove === "figure8_front" || nextMove === "manji_arc") {
          this._initCurvePhase(nextMove, player, obstacles);
        } else {
          const relX = this.pos.x - player.pos.x;
          const relZ = this.pos.z - player.pos.z;
          const dist = Math.hypot(relX, relZ);
          const dotT = dist > 0.5 ? this.vel.x * (relZ / dist) + this.vel.z * (-relX / dist) : 1;
          this._donutDir = dotT >= 0 ? 1 : -1;
        }
      }
      const activeMove = moveNames[this._showIdx];
      if (activeMove === "figure8_front" || activeMove === "manji_arc") {
        this._updateFreestyleCurve(dt, player, activeMove, obstacles);
      } else {
        this._updateDonutDrift(dt, player, obstacles);
      }
      return;
    }

    if (this._lastTrailPos.distanceTo(player.pos) > 0.5) {
      this.trail.push({
        pos: player.pos.clone(),
        heading: player.heading,
        slip: player.slipAngle,
      });
      this._lastTrailPos.copy(player.pos);
      if (this.trail.length > 240) {
        this.trail.shift();
      }
    }

    const distToPlayer = this.pos.distanceTo(player.pos);
    const playerFwdVel = player.vel.x * pFwdX + player.vel.z * pFwdZ;

    let steerTarget: THREE.Vector3 | null = null;
    let arcLen = 0;
    for (let i = this.trail.length - 1; i > 0; i--) {
      arcLen += this.trail[i].pos.distanceTo(this.trail[i - 1].pos);
      if (arcLen >= 2.2) {
        steerTarget = this.trail[i - 1].pos;
        break;
      }
    }
    if (!steerTarget) {
      this._tmpTarget.set(player.pos.x - pFwdX * 2.4, 0, player.pos.z - pFwdZ * 2.4);
    } else {
      this._tmpTarget.copy(steerTarget);
    }

    this._tmpDelta.copy(this._tmpTarget).sub(this.pos);
    const distToTarget = this._tmpDelta.length();
    const chaseSafety = this._computePlayerSafetyAvoidance(player, true);
    if (chaseSafety.danger > 0.02) {
      this._tmpDelta.x += chaseSafety.evadeX * chaseSafety.danger * Math.max(7.5, distToTarget * 1.75);
      this._tmpDelta.z += chaseSafety.evadeZ * chaseSafety.danger * Math.max(7.5, distToTarget * 1.75);
    }
    if (obstacles.length > 0 && distToTarget > 0.4) {
      const avoid = computeObstacleRepulsion(this.pos, obstacles);
      this._tmpDelta.x += avoid.x * Math.min(distToTarget, 6.0);
      this._tmpDelta.z += avoid.z * Math.min(distToTarget, 6.0);
    }

    const targetBearing = distToTarget > 0.6 ? Math.atan2(this._tmpDelta.x, this._tmpDelta.z) : player.heading;

    const aiSpeed = this.vel.length();
    const velAngle = aiSpeed > 2.5 ? Math.atan2(this.vel.x, this.vel.z) : this.heading;
    const headingErr = wrapAngle(targetBearing - this.heading);
    const velErr = wrapAngle(targetBearing - velAngle);

    const absAiSlip = Math.abs(this.slipAngle);
    const turnAuthority = 1.0 - smoothstep(0.28, 0.56, absAiSlip) * (1.0 - chaseSafety.danger * 0.85);
    const steerGain = 1.45 + chaseSafety.danger * 0.75;
    const turnCmd =
      clamp(velErr * steerGain + headingErr * (0.45 + chaseSafety.danger * 0.35), -0.62, 0.62) * turnAuthority;
    const counterCmd = clamp(this.slipAngle * (1.15 - chaseSafety.danger * 0.45), -0.62, 0.62);
    const targetWheelAngle = clamp(turnCmd + counterCmd, -0.62, 0.62);

    const diff = targetWheelAngle - this.frontWheelAngle;
    const maxStep = 9.5 * dt;
    this.frontWheelAngle += clamp(diff, -maxStep, maxStep);
    this.steerAngle = this.frontWheelAngle;

    const aiFwdSpeed = this.vel.x * Math.sin(this.heading) + this.vel.z * Math.cos(this.heading);
    const alignCos = Math.cos(headingErr);

    const aiBehindPlayer = (player.pos.x - this.pos.x) * pFwdX + (player.pos.z - this.pos.z) * pFwdZ > 0.0;
    const toPlayerX = (player.pos.x - this.pos.x) / Math.max(0.5, distToPlayer);
    const toPlayerZ = (player.pos.z - this.pos.z) / Math.max(0.5, distToPlayer);
    const noseFacingPlayer = Math.sin(this.heading) * toPlayerX + Math.cos(this.heading) * toPlayerZ;

    let desiredSpeed = 0;
    if (distToPlayer < 5.8 && noseFacingPlayer > 0.25 && chaseSafety.closingSpeed > -0.5) {
      desiredSpeed = -5.0;
    } else if (aiBehindPlayer && distToPlayer < 6.8) {
      desiredSpeed = Math.max(0, playerFwdVel * 0.38);
    } else if (!aiBehindPlayer || distToPlayer > 6.5 || playerSpeed > 1.2) {
      const gapErr = distToPlayer - 7.6;
      const turnPenalty = smoothstep(0.45, 1.25, Math.abs(velErr));
      const maxCornerSpeed = 54.0 - 30.0 * turnPenalty;
      const catchup = clamp(gapErr * 3.5, -5.0, 22.0);
      desiredSpeed = clamp((playerSpeed + catchup) * (0.45 + 0.55 * Math.max(0, alignCos)), 0, maxCornerSpeed);
    }
    if (chaseSafety.danger > 0.15 && chaseSafety.closingSpeed > 1.2) {
      desiredSpeed = Math.min(desiredSpeed, Math.max(-2.0, playerFwdVel + 1.8 - chaseSafety.danger * 8.5));
    }

    const speedErr = desiredSpeed - aiFwdSpeed;
    const throttle = clamp(speedErr * 0.72, -1.0, 1.0);

    const aiHandbrake =
      chaseSafety.danger < 0.08 &&
      absAiSlip < 0.14 &&
      aiFwdSpeed > 12.0 &&
      alignCos > 0.82 &&
      distToPlayer > 8.4 &&
      player.isDrifting &&
      Math.abs(velErr) > 0.20;

    stepVehicleDynamics(
      this,
      dt,
      throttle,
      targetWheelAngle,
      aiHandbrake,
      {
        muFront: chaseSafety.danger > 0.15 ? 2.10 : 1.85,
        muRear:
          chaseSafety.danger > 0.15
            ? 1.92
            : player.isDrifting && alignCos > 0.72 && distToPlayer > 7.5 && distToPlayer < 13.0
            ? 1.38
            : 1.78,
        engineForce: 28000,
        maxSpeed: 54.0,
      },
      ramps
    );
  }

  get showLabel(): string | null {
    if (!this._isDonuting) return null;
    const labels = ["DONUT DRIFT", "FIGURE-8 DRIFT", "MANJI SWEEP", "DONUT DRIFT"];
    return labels[this._showIdx] || "DRIFT SHOW";
  }

  toTelemetry(): CarTelemetry {
    return writeTelemetryState(this);
  }
}

const _orbitCenter = new THREE.Vector3();

function computeObstacleRepulsion(pos: THREE.Vector3, obstacles: ObstacleOBB[]): { x: number; z: number } {
  let rx = 0;
  let rz = 0;
  for (const obs of obstacles) {
    if (obs.active === false) continue;
    const fwdX = Math.sin(obs.heading);
    const fwdZ = Math.cos(obs.heading);
    const leftX = Math.cos(obs.heading);
    const leftZ = -Math.sin(obs.heading);
    const dx = pos.x - obs.x;
    const dz = pos.z - obs.z;

    const lx = dx * leftX + dz * leftZ;
    const lz = dx * fwdX + dz * fwdZ;
    const cx = clamp(lx, -obs.hx, obs.hx);
    const cz = clamp(lz, -obs.hz, obs.hz);

    const offL = lx - cx;
    const offF = lz - cz;
    const d = Math.hypot(offL, offF);
    const reach = obs.aiKeepOut ? 6.8 : 4.2;
    if (d < reach) {
      let wx: number;
      let wz: number;
      if (d > 0.001) {
        wx = (offL / d) * leftX + (offF / d) * fwdX;
        wz = (offL / d) * leftZ + (offF / d) * fwdZ;
      } else {
        wx = fwdX;
        wz = fwdZ;
      }
      const w = smoothstep(reach, 0.8, d) * (obs.aiKeepOut ? 2.4 : 1.0);
      rx += wx * w;
      rz += wz * w;
    }
  }
  return { x: rx, z: rz };
}

function getSafeOrbitCenter(playerPos: THREE.Vector3, obstacles: ObstacleOBB[]): THREE.Vector3 {
  _orbitCenter.copy(playerPos);
  for (const obs of obstacles) {
    if (obs.active === false || (!obs.aiKeepOut && !obs.isRampAvoid)) continue;
    const fwdX = Math.sin(obs.heading);
    const fwdZ = Math.cos(obs.heading);
    const leftX = Math.cos(obs.heading);
    const leftZ = -Math.sin(obs.heading);
    const dx = playerPos.x - obs.x;
    const dz = playerPos.z - obs.z;
    const lx = dx * leftX + dz * leftZ;
    const lz = dx * fwdX + dz * fwdZ;
    if (Math.abs(lx) < obs.hx + 10.5 && lz > -(obs.hz + 9.0) && lz < obs.hz + 17.5) {
      const targetLz = obs.hz + 21.0;
      const shiftFwd = targetLz - lz;
      _orbitCenter.x += fwdX * shiftFwd;
      _orbitCenter.z += fwdZ * shiftFwd;
    }
  }
  return _orbitCenter;
}

interface SatSeparation {
  overlap: number;
  nx: number;
  nz: number;
  aLeftX: number;
  aLeftZ: number;
  bLeftX: number;
  bLeftZ: number;
}

export function findSatSeparation(
  ax: number,
  az: number,
  aHeading: number,
  aHx: number,
  aHz: number,
  bx: number,
  bz: number,
  bHeading: number,
  bHx: number,
  bHz: number
): SatSeparation | null {
  const aFwdX = Math.sin(aHeading);
  const aFwdZ = Math.cos(aHeading);
  const aLeftX = Math.cos(aHeading);
  const aLeftZ = -Math.sin(aHeading);

  const bFwdX = Math.sin(bHeading);
  const bFwdZ = Math.cos(bHeading);
  const bLeftX = Math.cos(bHeading);
  const bLeftZ = -Math.sin(bHeading);

  const dx = ax - bx;
  const dz = az - bz;

  const axes: Array<[number, number]> = [
    [aLeftX, aLeftZ],
    [aFwdX, aFwdZ],
    [bLeftX, bLeftZ],
    [bFwdX, bFwdZ],
  ];

  let minOverlap = Infinity;
  let bestAxisX = 0;
  let bestAxisZ = 1;

  for (const [ux, uz] of axes) {
    const distProj = Math.abs(dx * ux + dz * uz);
    const rA = aHx * Math.abs(aLeftX * ux + aLeftZ * uz) + aHz * Math.abs(aFwdX * ux + aFwdZ * uz);
    const rB = bHx * Math.abs(bLeftX * ux + bLeftZ * uz) + bHz * Math.abs(bFwdX * ux + bFwdZ * uz);
    const overlap = rA + rB - distProj;
    if (overlap <= 0) return null;
    if (overlap < minOverlap) {
      minOverlap = overlap;
      const sign = dx * ux + dz * uz >= 0 ? 1 : -1;
      bestAxisX = ux * sign;
      bestAxisZ = uz * sign;
    }
  }

  return { overlap: minOverlap, nx: bestAxisX, nz: bestAxisZ, aLeftX, aLeftZ, bLeftX, bLeftZ };
}

/**
 * 2D Oriented Bounding Box (SAT) rigid-body car-to-car collision response.
 */
export function resolveCarCollision(carA: SimCar, carB: SimCar): number {
  if (Math.abs(carA.pos.y - carB.pos.y) > 1.35) return 0;
  const sep = findSatSeparation(
    carA.pos.x,
    carA.pos.z,
    carA.heading,
    1.04,
    2.40,
    carB.pos.x,
    carB.pos.z,
    carB.heading,
    1.01,
    2.32
  );
  if (!sep) return 0;

  const push = sep.overlap * 0.5 + 0.01;
  carA.pos.x += sep.nx * push;
  carA.pos.z += sep.nz * push;
  carB.pos.x -= sep.nx * push;
  carB.pos.z -= sep.nz * push;

  const rvx = carA.vel.x - carB.vel.x;
  const rvz = carA.vel.z - carB.vel.z;
  const vn = rvx * sep.nx + rvz * sep.nz;

  let impactSpeed = 0;
  if (vn < 0) {
    impactSpeed = -vn;
    const restitution = 0.48;
    const impulse = -(1 + restitution) * vn * 0.5;

    carA.vel.x += sep.nx * impulse;
    carA.vel.z += sep.nz * impulse;
    carB.vel.x -= sep.nx * impulse;
    carB.vel.z -= sep.nz * impulse;

    carA.vel.x *= 0.92;
    carA.vel.z *= 0.92;
    carB.vel.x *= 0.92;
    carB.vel.z *= 0.92;

    const torqueArm = (carB.pos.x - carA.pos.x) * sep.nz - (carB.pos.z - carA.pos.z) * sep.nx;
    carA.yawRate += clamp(torqueArm * impulse * 0.08, -1.6, 1.6);
    carB.yawRate -= clamp(torqueArm * impulse * 0.08, -1.6, 1.6);

    const jolt = clamp(impactSpeed * 0.008, 0, 0.07);
    carA.rollRad += (sep.nx * sep.aLeftX + sep.nz * sep.aLeftZ) * jolt;
    carB.rollRad -= (sep.nx * sep.bLeftX + sep.nz * sep.bLeftZ) * jolt;
  }

  return impactSpeed;
}

/**
 * 2D SAT rigid-body collision between a car and a static infinite-mass 3D monument OBB.
 */
export function resolveCarObstacleCollision(
  car: SimCar,
  obs: ObstacleOBB,
  carHx = 1.04,
  carHz = 2.42
): number {
  if (obs.active === false || obs.aiKeepOut || obs.isRampAvoid) return 0;
  const sep = findSatSeparation(
    car.pos.x,
    car.pos.z,
    car.heading,
    carHx,
    carHz,
    obs.x,
    obs.z,
    obs.heading,
    obs.hx,
    obs.hz
  );
  if (!sep) return 0;

  car.pos.x += sep.nx * (sep.overlap + 0.01);
  car.pos.z += sep.nz * (sep.overlap + 0.01);

  const vn = car.vel.x * sep.nx + car.vel.z * sep.nz;
  let impactSpeed = 0;
  if (vn < 0) {
    impactSpeed = -vn;
    const restitution = 0.34;
    const j = -(1 + restitution) * vn;
    car.vel.x += sep.nx * j;
    car.vel.z += sep.nz * j;
    car.vel.x *= 0.94;
    car.vel.z *= 0.94;

    const jolt = clamp(impactSpeed * 0.008, 0, 0.07);
    car.rollRad += (sep.nx * sep.aLeftX + sep.nz * sep.aLeftZ) * jolt;
  }

  return impactSpeed;
}

function resolveCarLetterCollision(
  car: SimCar,
  letter: DynamicLetterBody,
  playerHx = 1.06,
  playerHz = 2.45
): number {
  if (car.pos.y - letter.pos.y > 0.95) return 0;
  const carHx = car instanceof ChaseDriftAI ? 1.02 : playerHx;
  const carHz = car instanceof ChaseDriftAI ? 2.36 : playerHz;
  const dx = car.pos.x - letter.pos.x;
  const dz = car.pos.z - letter.pos.z;
  const maxReach = carHz + carHx + letter.hx + letter.hz;
  if (dx * dx + dz * dz > maxReach * maxReach) return 0;

  const sep = findSatSeparation(
    car.pos.x,
    car.pos.z,
    car.heading,
    carHx,
    carHz,
    letter.pos.x,
    letter.pos.z,
    letter.heading,
    letter.hx,
    letter.hz
  );
  if (!sep) return 0;

  const invCar = 1 / 1480;
  const invLetter = 1 / letter.mass;
  const invSum = invCar + invLetter;

  car.pos.x += sep.nx * sep.overlap * (invCar / invSum);
  car.pos.z += sep.nz * sep.overlap * (invCar / invSum);
  letter.pos.x -= sep.nx * sep.overlap * (invLetter / invSum);
  letter.pos.z -= sep.nz * sep.overlap * (invLetter / invSum);

  const rvx = car.vel.x - letter.vel.x;
  const rvz = car.vel.z - letter.vel.z;
  const vn = rvx * sep.nx + rvz * sep.nz;

  let impactSpeed = 0;
  if (vn < 0) {
    impactSpeed = -vn;
    const restitution = 0.44;
    const j = (-(1 + restitution) * vn) / invSum;

    car.vel.x += sep.nx * j * invCar;
    car.vel.z += sep.nz * j * invCar;
    letter.vel.x -= sep.nx * j * invLetter;
    letter.vel.z -= sep.nz * j * invLetter;

    const cross = (letter.pos.x - car.pos.x) * sep.nz - (letter.pos.z - car.pos.z) * sep.nx;
    car.yawRate += clamp(cross * j * invCar * 0.16, -1.2, 1.2);
    letter.yawRate += clamp(-cross * j * invLetter * 0.95, -7.5, 7.5);

    const joltCar = clamp(impactSpeed * 0.006, 0, 0.055);
    car.rollRad += (sep.nx * sep.aLeftX + sep.nz * sep.aLeftZ) * joltCar;

    const hitMag = clamp(j * invLetter * 0.22, 0, 3.6);
    letter.tiltVelX += -sep.nz * hitMag;
    letter.tiltVelZ += sep.nx * hitMag;
  }

  return impactSpeed;
}

function resolveLetterPairCollision(a: DynamicLetterBody, b: DynamicLetterBody): void {
  const dx = a.pos.x - b.pos.x;
  const dz = a.pos.z - b.pos.z;
  const maxReach = a.hx + a.hz + b.hx + b.hz;
  if (dx * dx + dz * dz > maxReach * maxReach) return;

  const sep = findSatSeparation(
    a.pos.x,
    a.pos.z,
    a.heading,
    a.hx,
    a.hz,
    b.pos.x,
    b.pos.z,
    b.heading,
    b.hx,
    b.hz
  );
  if (!sep) return;

  const invA = 1 / a.mass;
  const invB = 1 / b.mass;
  const invSum = invA + invB;

  a.pos.x += sep.nx * sep.overlap * (invA / invSum);
  a.pos.z += sep.nz * sep.overlap * (invA / invSum);
  b.pos.x -= sep.nx * sep.overlap * (invB / invSum);
  b.pos.z -= sep.nz * sep.overlap * (invB / invSum);

  const rvx = a.vel.x - b.vel.x;
  const rvz = a.vel.z - b.vel.z;
  const vn = rvx * sep.nx + rvz * sep.nz;
  if (vn < 0) {
    const restitution = 0.42;
    const j = (-(1 + restitution) * vn) / invSum;
    a.vel.x += sep.nx * j * invA;
    a.vel.z += sep.nz * j * invA;
    b.vel.x -= sep.nx * j * invB;
    b.vel.z -= sep.nz * j * invB;

    const cross = (b.pos.x - a.pos.x) * sep.nz - (b.pos.z - a.pos.z) * sep.nx;
    a.yawRate += clamp(cross * j * invA * 0.65, -5.0, 5.0);
    b.yawRate -= clamp(cross * j * invB * 0.65, -5.0, 5.0);
  }
}

const _activeLetters: DynamicLetterBody[] = [];

/**
 * Integrates dynamic 3D portfolio letter physics (sliding friction, car-to-letter impacts, domino collisions).
 */
export function stepDynamicLetters(
  dt: number,
  letters: DynamicLetterBody[],
  cars: SimCar[],
  groundY?: (x: number, z: number) => number,
  playerHx?: number,
  playerHz?: number
): { playerImpact: number; moved: boolean } {
  if (!letters || letters.length === 0) return { playerImpact: 0, moved: false };

  let playerImpact = 0;

  for (const car of cars) {
    const isPlayer = !(car instanceof ChaseDriftAI);
    const cx = car.pos.x;
    const cz = car.pos.z;
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i];
      const dx = cx - letter.pos.x;
      const dz = cz - letter.pos.z;
      if (dx * dx + dz * dz > 22.0) continue;
      const imp = resolveCarLetterCollision(car, letter, playerHx, playerHz);
      if (isPlayer && imp > playerImpact) {
        playerImpact = imp;
      }
    }
  }

  _activeLetters.length = 0;
  for (let i = 0; i < letters.length; i++) {
    const b = letters[i];
    if (
      b.vel.lengthSq() >= 0.0002 ||
      Math.abs(b.yawRate) >= 0.001 ||
      Math.abs(b.tiltX) >= 0.001 ||
      Math.abs(b.tiltZ) >= 0.001 ||
      Math.abs(b.tiltVelX) >= 0.002 ||
      Math.abs(b.tiltVelZ) >= 0.002
    ) {
      _activeLetters.push(b);
    }
  }

  if (_activeLetters.length === 0) return { playerImpact, moved: false };

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < _activeLetters.length; i++) {
      const a = _activeLetters[i];
      for (let j = 0; j < letters.length; j++) {
        const b = letters[j];
        if (a === b) continue;
        resolveLetterPairCollision(a, b);
      }
    }
  }

  const linDecay = Math.exp(-4.2 * dt);
  const angDecay = Math.exp(-4.8 * dt);
  const tiltDecay = Math.exp(-8.5 * dt);

  for (let i = 0; i < _activeLetters.length; i++) {
    const b = _activeLetters[i];
    b.pos.addScaledVector(b.vel, dt);
    b.heading = wrapAngle(b.heading + b.yawRate * dt);
    b.vel.multiplyScalar(linDecay);
    b.yawRate *= angDecay;

    if (b.vel.lengthSq() < 0.0002) b.vel.set(0, 0, 0);
    if (Math.abs(b.yawRate) < 0.001) b.yawRate = 0;

    b.tiltVelX += -b.tiltX * 95.0 * dt;
    b.tiltVelZ += -b.tiltZ * 95.0 * dt;
    b.tiltVelX *= tiltDecay;
    b.tiltVelZ *= tiltDecay;
    b.tiltX = clamp(b.tiltX + b.tiltVelX * dt, -0.32, 0.32);
    b.tiltZ = clamp(b.tiltZ + b.tiltVelZ * dt, -0.32, 0.32);
    if (Math.abs(b.tiltX) < 0.001 && Math.abs(b.tiltVelX) < 0.002) {
      b.tiltX = 0;
      b.tiltVelX = 0;
    }
    if (Math.abs(b.tiltZ) < 0.001 && Math.abs(b.tiltVelZ) < 0.002) {
      b.tiltZ = 0;
      b.tiltVelZ = 0;
    }

    const baseY = groundY ? groundY(b.pos.x, b.pos.z) - 0.015 : 0;
    const liftY = Math.min(0.22, (Math.abs(b.tiltX) + Math.abs(b.tiltZ)) * 0.25);
    b.pos.y = baseY + liftY;
    if (b.mesh) {
      b.mesh.position.set(b.pos.x, b.pos.y, b.pos.z);
      b.mesh.rotation.set(b.tiltX, b.heading, b.tiltZ);
      b.mesh.updateMatrix();
    }
  }

  return { playerImpact, moved: true };
}
