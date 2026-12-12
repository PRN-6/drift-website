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

export function resolveCarRampWallCollision(car: PlayerDriftPhysics, ramps: RampDef[], prevY: number, wasOnRamp: boolean): number {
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
      const wallHit = resolveCarRampWallCollision(state as PlayerDriftPhysics, ramps, prevY, wasOnRamp);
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
 * 2D SAT rigid-body collision between a car and a static infinite-mass 3D monument OBB.
 */
export function resolveCarObstacleCollision(
  car: PlayerDriftPhysics,
  obs: ObstacleOBB,
  carHx = 1.04,
  carHz = 2.42
): number {
  if (obs.active === false) return 0;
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
  car: PlayerDriftPhysics,
  letter: DynamicLetterBody,
  playerHx = 1.06,
  playerHz = 2.45
): number {
  if (car.pos.y - letter.pos.y > 0.95) return 0;
  const carHx = playerHx;
  const carHz = playerHz;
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
  cars: PlayerDriftPhysics[],
  groundY?: (x: number, z: number) => number,
  playerHx?: number,
  playerHz?: number
): { playerImpact: number; moved: boolean } {
  if (!letters || letters.length === 0) return { playerImpact: 0, moved: false };

  let playerImpact = 0;

  for (const car of cars) {
    const cx = car.pos.x;
    const cz = car.pos.z;
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i];
      const dx = cx - letter.pos.x;
      const dz = cz - letter.pos.z;
      if (dx * dx + dz * dz > 22.0) continue;
      const imp = resolveCarLetterCollision(car, letter, playerHx, playerHz);
      if (imp > playerImpact) {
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
