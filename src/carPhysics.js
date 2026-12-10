import * as THREE from "three";

const UP = new THREE.Vector3(0, 1, 0);

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function createTelemetryState() {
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
  };
}

function writeTelemetryState(state) {
  state._quat.setFromAxisAngle(UP, state.heading);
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
  return t;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Shared 2D dynamic bicycle + Pacejka-style tire saturation step.
 * Car axes: +Z forward, +Y up, +X left. Positive heading/steer turns LEFT.
 */
function stepVehicleDynamics(state, dt, throttle, targetWheelAngle, handbrake, opts) {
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

  const fwdX = Math.sin(state.heading);
  const fwdZ = Math.cos(state.heading);
  const leftX = Math.cos(state.heading);
  const leftZ = -Math.sin(state.heading);

  let vFwd = state.vel.x * fwdX + state.vel.z * fwdZ;
  let vLat = state.vel.x * leftX + state.vel.z * leftZ;
  const speed = Math.hypot(vFwd, vLat);

  // Longitudinal engine / brake forces + quadratic aero drag & rolling resistance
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

  // Rolling drag + aerodynamic drag
  fLong -= 120 * vFwd + 0.45 * vFwd * Math.abs(vFwd);
  if (handbrake) {
    // Handbrake locks rear tires laterally without killing all forward drift momentum
    fLong -= Math.sign(vFwd) * Math.min(Math.abs(vFwd) * 900, 1800);
  }

  const ax = fLong / mass;
  // Weight transfer shifts vertical load between front and rear axles
  const gForce = 9.81;
  const staticFront = mass * gForce * (lr / (lf + lr));
  const staticRear = mass * gForce * (lf / (lf + lr));
  const transfer = clamp(ax * mass * (0.48 / (lf + lr)), -staticRear * 0.45, staticFront * 0.45);
  const fzFront = Math.max(1500, staticFront - transfer);
  const fzRear = Math.max(1500, staticRear + transfer);

  // Rear grip drops under handbrake OR aggressive power-on oversteer
  let rearMu = muRear;
  if (handbrake) {
    rearMu *= 0.18;
  } else if (
    throttle > 0.3 &&
    (Math.abs(state.frontWheelAngle) > 0.14 || Math.abs(vLat) > 1.8) &&
    vFwd > powerOversteerSpeed
  ) {
    // Power-on rear breakaway sustains wide smooth drifts under throttle
    rearMu *= 0.62;
  }

  // Dynamic tire slip model blended cleanly into kinematic bicycle below 3.2 m/s
  const dynBlend = smoothstep(1.2, 3.8, speed);
  const vRef = Math.max(2.2, Math.abs(vFwd));
  const dirSign = vFwd >= -0.25 ? 1.0 : -1.0;

  // Kinematic turning rate from actual front wheel angle & wheelbase
  const wheelbase = lf + lr;
  const kinYawRate = (vFwd / wheelbase) * Math.tan(state.frontWheelAngle);

  // Axle lateral velocities & slip angles
  const vyf = vLat + state.yawRate * lf;
  const vyr = vLat - state.yawRate * lr;
  const slipF = Math.atan2(vyf, vRef) - state.frontWheelAngle * dirSign;
  const slipR = Math.atan2(vyr, vRef);

  // Saturating Pacejka-like lateral tire forces
  const maxFyf = muFront * fzFront;
  const maxFyr = rearMu * fzRear;
  const fyf = -maxFyf * Math.tanh((cf * slipF) / maxFyf);
  const fyr = -maxFyr * Math.tanh((cr * slipR) / maxFyr);

  // Exact energy-conserving rotating-frame dynamics (vLat * yawRate <-> -vFwd * yawRate)
  const axDyn = (fLong - fyf * Math.sin(state.frontWheelAngle)) / mass + vLat * state.yawRate;
  const aLatDyn = (fyf * Math.cos(state.frontWheelAngle) + fyr) / mass - vFwd * state.yawRate;
  const yawAccDyn = (fyf * lf * Math.cos(state.frontWheelAngle) - fyr * lr) / iz;

  // Integrate velocities
  const vFwdKin = clamp(vFwd + ax * dt, -maxReverseSpeed, maxSpeed);
  const vFwdDyn = clamp(vFwd + axDyn * dt, -maxReverseSpeed, maxSpeed);
  vFwd = vFwdKin * (1 - dynBlend) + vFwdDyn * dynBlend;

  const vLatNextDyn = vLat + aLatDyn * dt;
  const yawRateNextDyn = state.yawRate + yawAccDyn * dt;

  // Below ~3.8 m/s blend smoothly toward pure kinematic Ackermann steering so low-speed turns are crisp & jitter-free
  const vLatKin = vLat * Math.exp(-16.0 * dt);
  vLat = vLatKin * (1 - dynBlend) + vLatNextDyn * dynBlend;
  state.yawRate = kinYawRate * (1 - dynBlend) + yawRateNextDyn * dynBlend;

  // Gentle speed-proportional yaw damping during neutral coasting
  if (Math.abs(targetWheelAngle) < 0.03 && !handbrake) {
    state.yawRate *= Math.exp(-1.2 * dt);
  }
  state.yawRate = clamp(state.yawRate, -4.2, 4.2);

  // Integrate heading & world velocity
  state.heading = wrapAngle(state.heading + state.yawRate * dt);
  const nFwdX = Math.sin(state.heading);
  const nFwdZ = Math.cos(state.heading);
  const nLeftX = Math.cos(state.heading);
  const nLeftZ = -Math.sin(state.heading);

  state.vel.set(
    nFwdX * vFwd + nLeftX * vLat,
    0,
    nFwdZ * vFwd + nLeftZ * vLat
  );
  state.pos.addScaledVector(state.vel, dt);

  // Slip angle & visual metrics
  const nextSpeed = state.vel.length();
  state.slipAngle = nextSpeed > 1.8 && vFwd > 0.5 ? Math.atan2(vLat, Math.max(1.8, vFwd)) : 0;
  const absSlip = Math.abs(state.slipAngle);
  state.isDrifting = absSlip > 0.14 && nextSpeed > 5.0;

  // Wheel rotation (rear wheels spin faster when drifting under throttle)
  const wheelspin = state.isDrifting && throttle > 0.1 ? 1.55 : 1.0;
  state.spinDist += vFwd * wheelspin * dt;

  // Body suspension roll (from lateral G-force) & pitch (from longitudinal accel/brake)
  const lateralG = clamp((fyf + fyr) / (mass * 9.81), -1.4, 1.4);
  const targetRoll = clamp(-lateralG * 0.06, -0.08, 0.08);
  const targetPitch = clamp((ax / 9.81) * 0.025, -0.038, 0.038);
  state.rollRad += (targetRoll - state.rollRad) * clamp(9.0 * dt, 0, 1);
  state.pitchRad += (targetPitch - state.pitchRad) * clamp(9.0 * dt, 0, 1);

  const driftSmoke = clamp((absSlip - 0.085) * 2.55, 0, 1);
  const handbrakeSmoke = handbrake && nextSpeed > 3.8 ? clamp(nextSpeed * 0.055, 0.25, 0.75) : 0;
  const powerSlideSmoke = state.isDrifting && throttle > 0.25 && nextSpeed > 5.0 ? 0.28 : 0;
  state.smokeIntensity = clamp(Math.max(driftSmoke, handbrakeSmoke) + powerSlideSmoke, 0, 1);
  state.speedKmh = Math.round(nextSpeed * 3.6);
}

/**
 * Player-controlled 2017 LB-Works Nissan GT-R R35 with real steering rack,
 * caster self-alignment during drifts, and dynamic tire saturation.
 */
export class PlayerDriftPhysics {
  constructor() {
    this.pos = new THREE.Vector3(0, 0, 0);
    this.heading = 0;
    this.vel = new THREE.Vector3(0, 0, 0);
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

    this._quat = new THREE.Quaternion();
    this._telemetry = createTelemetryState();
  }

  reset(x = 0, z = 0, heading = 0) {
    this.pos.set(x, 0, z);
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
  }

  update(dt, input) {
    if (dt <= 0) return;

    const throttle = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const handbrake = Boolean(input.handbrake);

    const speed = this.vel.length();
    // Speed-sensitive steering angle limit (35 deg low speed -> 21 deg top speed unless drifting)
    const maxSteer = this.isDrifting
      ? 0.62
      : 0.60 - 0.24 * smoothstep(10.0, 40.0, speed);

    // Real caster self-aligning torque: when no steer key is pressed during a drift,
    // front wheels naturally seek the car's velocity direction (opposite-lock counter-steer)!
    let targetWheelAngle;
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

    stepVehicleDynamics(this, dt, throttle, targetWheelAngle, handbrake, {
      muFront: 1.42,
      muRear: 1.15,
      engineForce: 16500,
    });

    // Keep within 440m white arena boundary cleanly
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

  get showLabel() {
    if (!this._isDonuting) return null;
    const labels = ["DONUT DRIFT", "FIGURE-8 DRIFT", "MANJI SWEEP", "DONUT DRIFT"];
    return labels[this._showIdx] || "DRIFT SHOW";
  }

  toTelemetry() {
    return writeTelemetryState(this);
  }
}

/**
 * Autonomous Tandem Chase AI (2011 GT-R GT1 #22) using the same physical bicycle + tire model.
 * Follows the player's driven breadcrumb path ~7.2m behind and kicks into tandem drifts.
 */
export class ChaseDriftAI {
  constructor() {
    this.pos = new THREE.Vector3(0, 0, -8.2);
    this.heading = 0;
    this.vel = new THREE.Vector3(0, 0, 0);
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

    this.trail = [];
    this._lastTrailPos = new THREE.Vector3(0, 0, 0);
    this._idleTime = 1.0;
    this._isDonuting = false;
    this._backingOut = false;
    this._donutDir = 1;
    this._showTimer = 0;
    this._showIdx = 0; // 0: donut_left, 1: figure8_front, 2: manji_arc, 3: donut_right
    this._curveU = 0;
    this._quat = new THREE.Quaternion();
    this._telemetry = createTelemetryState();
    this._tmpTarget = new THREE.Vector3();
    this._tmpDelta = new THREE.Vector3();
  }

  reset(playerPos, playerHeading) {
    const bx = playerPos.x - Math.sin(playerHeading) * 8.2;
    const bz = playerPos.z - Math.cos(playerHeading) * 8.2;
    this.pos.set(bx, 0, bz);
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

  _computePlayerSafetyAvoidance(player, allowCloseFollow = false) {
    // Predict player position slightly ahead when player is actively driving/turning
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

    // Trigger avoidance smoothly well before reaching 4.81m bumper-to-bumper contact range
    const minClear = allowCloseFollow ? 7.2 : 7.6;
    const hardFloor = allowCloseFollow ? 5.5 : 5.8;
    const effDist = Math.min(dist, distToPredPlayer);
    const proxDanger = smoothstep(minClear, hardFloor, effDist);
    const predDanger =
      smoothstep(minClear + 0.8, hardFloor, predDist) * smoothstep(1.0, 3.8, closingSpeed);
    const danger = Math.max(proxDanger, predDanger);

    // Choose tangential escape direction matching current angular momentum around main car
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

  _evalFrontCurve(u, curveType, player, obstacles = []) {
    const orbitOrigin = getSafeOrbitCenter(player.pos, obstacles);
    const pFwdX = Math.sin(player.heading);
    const pFwdZ = Math.cos(player.heading);
    const pLeftX = Math.cos(player.heading);
    const pLeftZ = -Math.sin(player.heading);

    let lat = 0;
    let fwd = 12.0;
    if (curveType === "figure8_front") {
      // Sweeping Figure-8 crossing cleanly 9.2..16.0m in front of main car's windshield
      lat = 8.6 * Math.sin(u);
      fwd = 12.6 + 3.4 * Math.sin(2 * u);
    } else {
      // Symmetric kidney-shaped Manji sweep across front horizon (x: +-9.2m, z: 10.3..16.9m)
      lat = 9.2 * Math.cos(u);
      fwd = 13.6 + 2.4 * Math.sin(u) + 0.9 * Math.cos(2 * u);
    }

    return {
      x: orbitOrigin.x + pLeftX * lat + pFwdX * fwd,
      z: orbitOrigin.z + pLeftZ * lat + pFwdZ * fwd,
    };
  }

  _initCurvePhase(curveType, player) {
    let bestScore = -Infinity;
    let bestU = 0;
    const aiSpeed = this.vel.length();
    const vx = aiSpeed > 1 ? this.vel.x / aiSpeed : Math.sin(this.heading);
    const vz = aiSpeed > 1 ? this.vel.z / aiSpeed : Math.cos(this.heading);

    for (let i = 0; i < 32; i++) {
      const u = (i / 32) * Math.PI * 2;
      const p0 = this._evalFrontCurve(u, curveType, player);
      const p1 = this._evalFrontCurve(u + 0.12, curveType, player);
      const tx = p1.x - p0.x;
      const tz = p1.z - p0.z;
      const tLen = Math.hypot(tx, tz) || 1;
      const align = (tx / tLen) * vx + (tz / tLen) * vz;
      const d = Math.hypot(p0.x - this.pos.x, p0.z - this.pos.z);
      // Prefer points ahead along the car's current momentum vector and clear of the center car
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

  _updateFreestyleCurve(dt, player, curveType, obstacles = []) {
    // Advance phase monotonically within local window [u - 0.15, u + 0.90] so Figure-8 crossing never flips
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

    // Proactive predictive collision avoidance keeps freestyle drifts safely clear of main car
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

    // Opposite-lock drift steering along sweeping Figure-8 / Manji front arcs; restores full evade authority on danger
    const absAiSlip = Math.abs(this.slipAngle);
    const turnAuthority = 1.0 - smoothstep(0.28, 0.56, absAiSlip) * (1.0 - safety.danger * 0.85);
    const steerGain = 1.55 + safety.danger * 0.65;
    const turnCmd = clamp(velErr * steerGain + headingErr * (0.25 + safety.danger * 0.35), -0.62, 0.62) * turnAuthority;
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

    const aiFwdSpeed =
      this.vel.x * Math.sin(this.heading) + this.vel.z * Math.cos(this.heading);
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

  _updateDonutDrift(dt, player, obstacles = []) {
    const orbitOrigin = getSafeOrbitCenter(player.pos, obstacles);
    const relX = this.pos.x - orbitOrigin.x;
    const relZ = this.pos.z - orbitOrigin.z;
    const dist = Math.hypot(relX, relZ);

    const urX = dist > 0.2 ? relX / dist : 0;
    const urZ = dist > 0.2 ? relZ / dist : -1;
    // Unit tangent for orbital direction (+1 keeps main car on left, -1 keeps main car on right)
    const utX = this._donutDir * urZ;
    const utZ = -this._donutDir * urX;

    // Target orbital drift circle (~9.0m) with predictive avoidance around main car
    const targetRadius = 9.0;
    const radErr = dist - targetRadius;
    const vRadial = this.vel.x * urX + this.vel.z * urZ;

    const safety = this._computePlayerSafetyAvoidance(player, false);
    const closeEscape = smoothstep(7.6, 5.4, dist);
    const radialPull = clamp(radErr * 0.12 + vRadial * 0.14, -0.58, 0.36) - closeEscape * 1.95;
    let desDirX = utX - urX * radialPull;
    let desDirZ = utZ - urZ * radialPull;
    if (safety.danger > 0.02) {
      desDirX += safety.evadeX * safety.danger * 2.4;
      desDirZ += safety.evadeZ * safety.danger * 2.4;
    }

    const avoid = computeObstacleRepulsion(this.pos, obstacles);
    desDirX += avoid.x * 2.2;
    desDirZ += avoid.z * 2.2;

    const desLen = Math.hypot(desDirX, desDirZ) || 1;
    const dirX = desDirX / desLen;
    const dirZ = desDirZ / desLen;
    const targetBearing = Math.atan2(dirX, dirZ);

    const aiSpeed = this.vel.length();
    const velAngle = aiSpeed > 1.6 ? Math.atan2(this.vel.x, this.vel.z) : this.heading;
    const velErr = wrapAngle(targetBearing - velAngle);

    // Pro donut drift: sustain ~43-deg sideways pitch, smoothly yielding to collision avoidance when close
    const targetSlip = -this._donutDir * 0.75;
    const absAiSlip = Math.abs(this.slipAngle);
    const driftEngaged =
      smoothstep(3.5, 6.0, aiSpeed) * (1.0 - smoothstep(0.55, 1.05, Math.abs(velErr)));

    const slipHoldStrength = 1.0 - smoothstep(0.18, 0.52, safety.danger);
    const targetYawRate = this._donutDir * (aiSpeed / Math.max(4.8, dist));
    const orbitSteer = velErr * (1.35 + safety.danger * 0.85);
    const slipHold = (this.slipAngle - targetSlip) * 1.05 * driftEngaged * slipHoldStrength;
    const yawHold = -(this.yawRate - targetYawRate) * 0.25 * driftEngaged * slipHoldStrength;
    const rawSteer = orbitSteer + slipHold + yawHold;

    const excessSlip = Math.max(0, -this.slipAngle * this._donutDir - 0.70);
    const maxOpp = -(0.22 + Math.min(0.40, excessSlip * 1.8));
    const targetWheelAngle =
      aiSpeed > 5.0 && driftEngaged > 0.4 && safety.danger < 0.25
        ? clamp(rawSteer * this._donutDir, maxOpp, 0.58) * this._donutDir
        : clamp(rawSteer, -0.62, 0.62);

    const diff = targetWheelAngle - this.frontWheelAngle;
    const maxStep = 11.5 * dt;
    this.frontWheelAngle += clamp(diff, -maxStep, maxStep);
    this.steerAngle = this.frontWheelAngle;

    const toCenterDot = -(Math.sin(this.heading) * urX + Math.cos(this.heading) * urZ);
    const aiFwdSpeed =
      this.vel.x * Math.sin(this.heading) + this.vel.z * Math.cos(this.heading);

    if (dist < 6.0 && toCenterDot > 0.15 && aiSpeed < 4.5) {
      this._backingOut = true;
    } else if (dist >= 7.6 || toCenterDot <= -0.1) {
      this._backingOut = false;
    }

    let throttle;
    let kickHandbrake = false;
    if (this._backingOut) {
      const targetRev = -4.8;
      throttle = clamp((targetRev - aiFwdSpeed) * 0.95, -1.0, 0.5);
    } else {
      let desiredTotalSpeed =
        dist < 6.8 ? 6.6 : clamp(11.4 - radErr * 0.95 - vRadial * 0.35, 8.0, 13.8);
      desiredTotalSpeed = Math.min(desiredTotalSpeed, safety.speedCap);
      const speedErr = desiredTotalSpeed - aiSpeed;
      throttle = clamp(speedErr * 0.90, -1.0, 1.0);
      kickHandbrake =
        safety.danger < 0.14 &&
        absAiSlip < 0.38 &&
        aiSpeed > 6.5 &&
        dist > 7.4 &&
        Math.abs(velErr) < 0.5;
    }

    const donutEvadeGrip = smoothstep(0.18, 0.55, safety.danger);
    stepVehicleDynamics(this, dt, throttle, targetWheelAngle, kickHandbrake, {
      muFront: 2.02 + donutEvadeGrip * 0.14,
      muRear: 0.84 + donutEvadeGrip * 1.05,
      engineForce: 28500,
      maxSpeed: 22.0,
      powerOversteerSpeed: 999,
    });
  }

  update(dt, player, obstacles = []) {
    if (dt <= 0) return;

    const pFwdX = Math.sin(player.heading);
    const pFwdZ = Math.cos(player.heading);
    const playerSpeed = player.vel.length();
    const playerSpinning = Math.abs(player.yawRate) > 0.35;

    // Engage multi-move freestyle drift show (donuts + front Figure-8 & Manji sweeps) whenever main car is idle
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
      const moveNames = ["donut_left", "figure8_front", "manji_arc", "donut_right"];
      this._showTimer += dt;
      const curMove = moveNames[this._showIdx];
      const fwdFromPlayer = (this.pos.x - player.pos.x) * pFwdX + (this.pos.z - player.pos.z) * pFwdZ;
      const velAlongPlayerFwd = this.vel.x * pFwdX + this.vel.z * pFwdZ;
      // Exit donut cleanly while rushing forward alongside main car (+Z) so car sweeps straight onto front Figure-8!
      const readyToSwitch =
        this._showTimer >= moveDurations[this._showIdx] &&
        (curMove !== "donut_left" ||
          (fwdFromPlayer > -1.0 && velAlongPlayerFwd > 4.0) ||
          this._showTimer > 12.5);

      if (readyToSwitch) {
        this._showTimer = 0;
        this._showIdx = (this._showIdx + 1) % moveNames.length;
        const nextMove = moveNames[this._showIdx];
        if (nextMove === "figure8_front" || nextMove === "manji_arc") {
          this._initCurvePhase(nextMove, player);
        } else {
          // Match car's incoming orbital tangent cleanly instead of cutting sharply across player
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

    // Record player breadcrumbs every 0.5m along their actual driven path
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

    // Pick a steering target ~2.2m behind player along their driven path
    let steerTarget = null;
    let arcLen = 0;
    for (let i = this.trail.length - 1; i > 0; i--) {
      arcLen += this.trail[i].pos.distanceTo(this.trail[i - 1].pos);
      if (arcLen >= 2.2) {
        steerTarget = this.trail[i - 1].pos;
        break;
      }
    }
    if (!steerTarget) {
      // Initial fallback: aim near player's rear bumper (short 2.4m offset never swings sideways)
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

    const targetBearing =
      distToTarget > 0.6 ? Math.atan2(this._tmpDelta.x, this._tmpDelta.z) : player.heading;

    const aiSpeed = this.vel.length();
    const velAngle = aiSpeed > 2.5 ? Math.atan2(this.vel.x, this.vel.z) : this.heading;
    const headingErr = wrapAngle(targetBearing - this.heading);
    const velErr = wrapAngle(targetBearing - velAngle);

    // Steering stays locked on player's path, restoring full grip authority whenever safety danger spikes
    const absAiSlip = Math.abs(this.slipAngle);
    const turnAuthority = 1.0 - smoothstep(0.28, 0.56, absAiSlip) * (1.0 - chaseSafety.danger * 0.85);
    const steerGain = 1.45 + chaseSafety.danger * 0.75;
    const turnCmd = clamp(velErr * steerGain + headingErr * (0.45 + chaseSafety.danger * 0.35), -0.62, 0.62) * turnAuthority;
    const counterCmd = clamp(this.slipAngle * (1.15 - chaseSafety.danger * 0.45), -0.62, 0.62);
    const targetWheelAngle = clamp(turnCmd + counterCmd, -0.62, 0.62);

    const diff = targetWheelAngle - this.frontWheelAngle;
    const maxStep = 9.5 * dt;
    this.frontWheelAngle += clamp(diff, -maxStep, maxStep);
    this.steerAngle = this.frontWheelAngle;

    // Speed control maintains ~7.6m tandem spacing and peels/brakes cleanly if main car slows or crosses
    const aiFwdSpeed =
      this.vel.x * Math.sin(this.heading) + this.vel.z * Math.cos(this.heading);
    const alignCos = Math.cos(headingErr);

    const aiBehindPlayer =
      (player.pos.x - this.pos.x) * pFwdX + (player.pos.z - this.pos.z) * pFwdZ > 0.0;
    const toPlayerX = (player.pos.x - this.pos.x) / Math.max(0.5, distToPlayer);
    const toPlayerZ = (player.pos.z - this.pos.z) / Math.max(0.5, distToPlayer);
    const noseFacingPlayer =
      Math.sin(this.heading) * toPlayerX + Math.cos(this.heading) * toPlayerZ;

    let desiredSpeed = 0;
    if (distToPlayer < 5.8 && noseFacingPlayer > 0.25 && chaseSafety.closingSpeed > -0.5) {
      // Back out cleanly whenever close and pointing at main car from ANY angle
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

    stepVehicleDynamics(this, dt, throttle, targetWheelAngle, aiHandbrake, {
      muFront: chaseSafety.danger > 0.15 ? 2.10 : 1.85,
      muRear:
        chaseSafety.danger > 0.15
          ? 1.92
          : player.isDrifting && alignCos > 0.72 && distToPlayer > 7.5 && distToPlayer < 13.0
          ? 1.38
          : 1.78,
      engineForce: 28000,
      maxSpeed: 54.0,
    });
  }

  get showLabel() {
    if (!this._isDonuting) return null;
    const labels = ["DONUT DRIFT", "FIGURE-8 DRIFT", "MANJI SWEEP", "DONUT DRIFT"];
    return labels[this._showIdx] || "DRIFT SHOW";
  }

  toTelemetry() {
    return writeTelemetryState(this);
  }
}

const _orbitCenter = new THREE.Vector3();

function computeObstacleRepulsion(pos, obstacles) {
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
      let wx;
      let wz;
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

function getSafeOrbitCenter(playerPos, obstacles) {
  _orbitCenter.copy(playerPos);
  for (const obs of obstacles) {
    if (obs.active === false || !obs.aiKeepOut) continue;
    const fwdX = Math.sin(obs.heading);
    const fwdZ = Math.cos(obs.heading);
    const leftX = Math.cos(obs.heading);
    const leftZ = -Math.sin(obs.heading);
    const dx = playerPos.x - obs.x;
    const dz = playerPos.z - obs.z;
    const lx = dx * leftX + dz * leftZ;
    const lz = dx * fwdX + dz * fwdZ;
    if (Math.abs(lx) < obs.hx + 10.5 && lz > -(obs.hz + 9.0) && lz < obs.hz + 14.5) {
      const targetLz = obs.hz + 15.2;
      const shiftFwd = targetLz - lz;
      _orbitCenter.x += fwdX * shiftFwd;
      _orbitCenter.z += fwdZ * shiftFwd;
    }
  }
  return _orbitCenter;
}

function findSatSeparation(ax, az, aHeading, aHx, aHz, bx, bz, bHeading, bHx, bHz) {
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

  const axes = [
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
 * 2D Oriented Bounding Box (SAT) rigid-body collision between two GT-Rs on XZ plane.
 */
export function resolveCarCollision(carA, carB) {
  const sep = findSatSeparation(
    carA.pos.x,
    carA.pos.z,
    carA.heading,
    1.06,
    2.45,
    carB.pos.x,
    carB.pos.z,
    carB.heading,
    1.02,
    2.36
  );
  if (!sep) return 0;

  const push = sep.overlap * 0.52;
  carA.pos.x += sep.nx * push;
  carA.pos.z += sep.nz * push;
  carB.pos.x -= sep.nx * push;
  carB.pos.z -= sep.nz * push;

  const rvx = carA.vel.x - carB.vel.x;
  const rvz = carA.vel.z - carB.vel.z;
  const velAlongNormal = rvx * sep.nx + rvz * sep.nz;

  let impactSpeed = 0;
  if (velAlongNormal < 0) {
    impactSpeed = -velAlongNormal;
    const restitution = 0.42;
    const j = -(1 + restitution) * velAlongNormal * 0.5;

    carA.vel.x += sep.nx * j;
    carA.vel.z += sep.nz * j;
    carB.vel.x -= sep.nx * j;
    carB.vel.z -= sep.nz * j;

    const crossA = (carB.pos.x - carA.pos.x) * sep.nz - (carB.pos.z - carA.pos.z) * sep.nx;
    const yawKick = clamp(crossA * j * 0.045, -1.8, 1.8);
    carA.yawRate += yawKick;
    carB.yawRate -= yawKick;

    const jolt = clamp(impactSpeed * 0.008, 0, 0.075);
    carA.rollRad += (sep.nx * sep.aLeftX + sep.nz * sep.aLeftZ) * jolt;
    carB.rollRad -= (sep.nx * sep.bLeftX + sep.nz * sep.bLeftZ) * jolt;
  }

  return impactSpeed;
}

/**
 * 2D SAT rigid-body collision between a car and a static infinite-mass 3D monument OBB.
 */
export function resolveCarObstacleCollision(car, obs) {
  if (obs.active === false || obs.aiKeepOut) return 0;
  const sep = findSatSeparation(
    car.pos.x,
    car.pos.z,
    car.heading,
    1.04,
    2.42,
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
    // Slight wall-scrape friction
    car.vel.x *= 0.94;
    car.vel.z *= 0.94;

    const jolt = clamp(impactSpeed * 0.008, 0, 0.07);
    car.rollRad += (sep.nx * sep.aLeftX + sep.nz * sep.aLeftZ) * jolt;
  }

  return impactSpeed;
}

function resolveCarLetterCollision(car, letter) {
  const carHx = car instanceof ChaseDriftAI ? 1.02 : 1.06;
  const carHz = car instanceof ChaseDriftAI ? 2.36 : 2.45;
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

    // Physical rock/tip kick on the struck 3D block along impact vector
    const hitMag = clamp(j * invLetter * 0.22, 0, 3.6);
    letter.tiltVelX += -sep.nz * hitMag;
    letter.tiltVelZ += sep.nx * hitMag;
  }

  return impactSpeed;
}

function resolveLetterPairCollision(a, b) {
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

const _activeLetters = [];

/**
 * Integrates dynamic 3D portfolio letter physics (sliding friction, car-to-letter impacts, domino collisions).
 */
export function stepDynamicLetters(dt, letters, cars) {
  if (!letters || letters.length === 0) return { playerImpact: 0 };

  let playerImpact = 0;

  for (const car of cars) {
    const isPlayer = !(car instanceof ChaseDriftAI);
    for (const letter of letters) {
      const imp = resolveCarLetterCollision(car, letter);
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

  if (_activeLetters.length === 0) return { playerImpact };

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

    // Damped rock/tilt spring so heavy thick blocks tilt briefly on smash then rest flat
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

    const liftY = Math.min(0.22, (Math.abs(b.tiltX) + Math.abs(b.tiltZ)) * 0.25);
    if (b.mesh) {
      b.mesh.position.set(b.pos.x, liftY, b.pos.z);
      b.mesh.rotation.set(b.tiltX, b.heading, b.tiltZ);
    }
  }

  return { playerImpact };
}
