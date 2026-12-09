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

/**
 * Arcade-sim 2D drift physics for the player-controlled 2017 LB-Works GT-R R35.
 * Car coordinate convention: +Z = forward, +Y = up, +X = left.
 */
export class PlayerDriftPhysics {
  constructor() {
    this.pos = new THREE.Vector3(0, 0, 0);
    this.heading = 0; // radians around +Y; 0 means nose faces +Z
    this.vel = new THREE.Vector3(0, 0, 0);
    this.yawRate = 0;
    this.steerAngle = 0; // visual front wheel angle (+left, -right)
    this.spinDist = 0;
    this.rollRad = 0;
    this.pitchRad = 0;
    this.slipAngle = 0;
    this.smokeIntensity = 0;
    this.speedKmh = 0;
    this.isDrifting = false;
    this.isBraking = false;

    this._fwd = new THREE.Vector3();
    this._left = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
  }

  reset(x = 0, z = 0, heading = 0) {
    this.pos.set(x, 0, z);
    this.heading = heading;
    this.vel.set(0, 0, 0);
    this.yawRate = 0;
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

    this._fwd.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    this._left.set(Math.cos(this.heading), 0, -Math.sin(this.heading));

    // Decompose world velocity into car forward & lateral components
    let vFwd = this.vel.dot(this._fwd);
    let vLat = this.vel.dot(this._left);
    const speed = Math.hypot(vFwd, vLat);

    // Acceleration & braking
    const accelRate = 24.0;
    const reverseAccel = 14.0;
    const brakeRate = 32.0;
    const maxSpeed = 42.0; // ~151 km/h

    this.isBraking = (vFwd > 1.0 && throttle < 0) || handbrake;

    if (throttle > 0) {
      if (vFwd < -0.5) {
        vFwd += brakeRate * dt;
      } else {
        const powerFalloff = 1.0 - 0.45 * clamp(vFwd / maxSpeed, 0, 1);
        vFwd += accelRate * powerFalloff * dt;
      }
    } else if (throttle < 0) {
      if (vFwd > 0.8) {
        vFwd -= brakeRate * dt;
      } else {
        vFwd -= reverseAccel * dt;
      }
    } else {
      // Rolling drag
      vFwd *= Math.exp(-0.9 * dt);
    }

    if (handbrake) {
      vFwd *= Math.exp(-1.15 * dt);
    }
    vFwd = clamp(vFwd, -14.0, maxSpeed);

    // Steering & drift yaw dynamics
    const speedFactor = clamp(speed / 5.5, 0, 1);
    const dirSign = vFwd >= -0.4 ? 1.0 : -1.0;

    // Drifting engages smoothly on handbrake OR aggressive high-speed steering
    const highSpeedSteer = Math.abs(steerInput) > 0.1 && speed > 13.0;
    const gripFactor = handbrake ? 1.55 : highSpeedSteer ? 4.2 : 8.2;

    // Target yaw rate scales cleanly with steering & speed
    const baseTurnRate = handbrake ? 2.55 : 2.05;
    const targetYawRate = steerInput * baseTurnRate * speedFactor * dirSign;
    this.yawRate += (targetYawRate - this.yawRate) * clamp(10.5 * dt, 0, 1);
    this.heading = wrapAngle(this.heading + this.yawRate * dt);

    // Recompute basis after heading step -> natural drift slip when heading rotates faster than velocity!
    const prevVelWorld = this._fwd
      .clone()
      .multiplyScalar(vFwd)
      .addScaledVector(this._left, vLat);

    this._fwd.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    this._left.set(Math.cos(this.heading), 0, -Math.sin(this.heading));

    vFwd = prevVelWorld.dot(this._fwd);
    vLat = prevVelWorld.dot(this._left);

    // Lateral tire grip (lower while drifting -> smooth tail-out slide!)
    vLat *= Math.exp(-gripFactor * dt);
    // Subtle extra kick when initiating handbrake turn
    if (handbrake && Math.abs(steerInput) > 0.1 && speed > 5.0) {
      vLat -= steerInput * 6.5 * dt;
    }

    this.vel
      .copy(this._fwd)
      .multiplyScalar(vFwd)
      .addScaledVector(this._left, vLat);
    this.pos.addScaledVector(this.vel, dt);

    // Keep within expansive white arena bounds (soft wrap / bounce back cleanly at 440m)
    const limit = 440;
    if (Math.abs(this.pos.x) > limit || Math.abs(this.pos.z) > limit) {
      this.pos.x = clamp(this.pos.x, -limit, limit);
      this.pos.z = clamp(this.pos.z, -limit, limit);
    }

    // Slip angle & visual counter-steer blend
    this.slipAngle = speed > 1.5 ? Math.atan2(vLat, Math.max(1.5, Math.abs(vFwd))) : 0;
    const absSlip = Math.abs(this.slipAngle);
    this.isDrifting = absSlip > 0.14 && speed > 5.0;

    // Counter-steer naturally blends player steering + opposite-lock into slide
    const counterSteer = clamp(this.slipAngle * 0.72, -0.58, 0.58);
    const targetSteer = clamp(steerInput * 0.44 + counterSteer, -0.62, 0.62);
    this.steerAngle += (targetSteer - this.steerAngle) * clamp(14.0 * dt, 0, 1);

    // Wheel rotation (rear wheels spin faster during drift/throttle!)
    const wheelspin = this.isDrifting && throttle > 0 ? 1.55 : 1.0;
    this.spinDist += vFwd * wheelspin * dt;

    // Body suspension roll & pitch (-rollRad rotates around +Z so negative rollRad leans right side down)
    const targetRoll = clamp(vLat * 0.012 - this.yawRate * 0.032, -0.09, 0.09);
    const targetPitch = clamp(
      (throttle > 0 ? 0.018 : throttle < 0 ? -0.025 : 0) - (handbrake ? 0.015 : 0),
      -0.04,
      0.04
    );
    this.rollRad += (targetRoll - this.rollRad) * clamp(8.0 * dt, 0, 1);
    this.pitchRad += (targetPitch - this.pitchRad) * clamp(8.0 * dt, 0, 1);

    this.smokeIntensity = clamp((absSlip - 0.11) * 2.4 + (handbrake && speed > 6 ? 0.45 : 0), 0, 1);
    this.speedKmh = Math.round(speed * 3.6);
  }

  toTelemetry() {
    this._quat.setFromAxisAngle(UP, this.heading);
    return {
      pos: [this.pos.x, this.pos.y, this.pos.z],
      quat: [this._quat.x, this._quat.y, this._quat.z, this._quat.w],
      yawDeg: (this.slipAngle * 180) / Math.PI,
      steerRad: this.steerAngle,
      spinDist: this.spinDist,
      rollRad: this.rollRad,
      pitchRad: this.pitchRad,
      smoke: this.smokeIntensity,
      braking: this.isBraking,
    };
  }
}

/**
 * Autonomous Tandem Chase AI for the 2011 Nissan GT-R GT1 #22.
 * Follows the player's driven path ~7.2m behind, offsets slightly door-to-quarter
 * during drifts, mirrors slip angles, and steers/counter-steers cleanly.
 */
export class ChaseDriftAI {
  constructor() {
    this.pos = new THREE.Vector3(0, 0, -8.5);
    this.heading = 0;
    this.vel = new THREE.Vector3(0, 0, 0);
    this.steerAngle = 0;
    this.spinDist = 0;
    this.rollRad = 0;
    this.pitchRad = 0;
    this.slipAngle = 0;
    this.smokeIntensity = 0;

    this.trail = [];
    this._lastTrailPos = new THREE.Vector3(0, 0, 0);
    this._quat = new THREE.Quaternion();
    this._tmpTarget = new THREE.Vector3();
    this._tmpDelta = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._left = new THREE.Vector3();
  }

  reset(playerPos, playerHeading) {
    const bx = playerPos.x - Math.sin(playerHeading) * 8.2;
    const bz = playerPos.z - Math.cos(playerHeading) * 8.2;
    this.pos.set(bx, 0, bz);
    this.heading = playerHeading;
    this.vel.set(0, 0, 0);
    this.steerAngle = 0;
    this.spinDist = 0;
    this.rollRad = 0;
    this.pitchRad = 0;
    this.slipAngle = 0;
    this.smokeIntensity = 0;
    this.trail = [{ pos: playerPos.clone(), heading: playerHeading, slip: 0 }];
    this._lastTrailPos.copy(playerPos);
  }

  update(dt, player) {
    if (dt <= 0) return;

    // Record player breadcrumbs every 0.45m
    if (this._lastTrailPos.distanceTo(player.pos) > 0.45) {
      this.trail.push({
        pos: player.pos.clone(),
        heading: player.heading,
        slip: player.slipAngle,
      });
      this._lastTrailPos.copy(player.pos);
      if (this.trail.length > 260) {
        this.trail.shift();
      }
    }

    // Pick a chase target along the player's driven trail ~7.2m behind the player
    let targetNode = { pos: player.pos, heading: player.heading, slip: player.slipAngle };
    let distFromEnd = 0;
    for (let i = this.trail.length - 1; i > 0; i--) {
      distFromEnd += this.trail[i].pos.distanceTo(this.trail[i - 1].pos);
      if (distFromEnd >= 7.0) {
        targetNode = this.trail[i - 1];
        break;
      }
    }

    // Offset slightly toward outside of drift for authentic door-to-quarter tandem spacing
    const sideOffset = clamp(targetNode.slip * 2.8, -1.8, 1.8);
    const tLeftX = Math.cos(targetNode.heading);
    const tLeftZ = -Math.sin(targetNode.heading);
    this._tmpTarget.set(
      targetNode.pos.x + tLeftX * sideOffset,
      0,
      targetNode.pos.z + tLeftZ * sideOffset
    );

    // Fallback if player hasn't moved 7m yet: stay 7.5m behind player's rear bumper
    if (distFromEnd < 5.0) {
      this._tmpTarget.set(
        player.pos.x - Math.sin(player.heading) * 7.6,
        0,
        player.pos.z - Math.cos(player.heading) * 7.6
      );
    }

    this._tmpDelta.copy(this._tmpTarget).sub(this.pos);
    const distToTarget = this._tmpDelta.length();
    const distToPlayer = this.pos.distanceTo(player.pos);

    const desiredMoveAngle =
      distToTarget > 0.25 ? Math.atan2(this._tmpDelta.x, this._tmpDelta.z) : player.heading;

    // Drift yaw mirroring: kick the tail out in sync with cornering + player's drift
    const angleDiff = wrapAngle(desiredMoveAngle - this.heading);
    const cornerKick = clamp(angleDiff * 0.55 + player.slipAngle * 0.72, -0.60, 0.60);
    const desiredHeading = wrapAngle(desiredMoveAngle - cornerKick);

    const hErr = wrapAngle(desiredHeading - this.heading);
    const maxTurn = 4.6;
    this.heading = wrapAngle(this.heading + clamp(hErr * 6.5, -maxTurn, maxTurn) * dt);

    // Speed control with smooth rubber-banding & minimum safe separation (5.2m)
    const playerSpeed = player.vel.length();
    let targetSpeed = 0;
    if (distToPlayer < 5.1) {
      targetSpeed = Math.max(0, playerSpeed * 0.45);
    } else if (distToTarget > 0.7) {
      const catchup = clamp((distToTarget - 1.2) * 3.2, -4.0, 14.0);
      targetSpeed = clamp(playerSpeed + catchup, 0, 44.0);
    }

    const desiredVel = this._tmpDelta.set(
      Math.sin(desiredMoveAngle) * targetSpeed,
      0,
      Math.cos(desiredMoveAngle) * targetSpeed
    );
    const accelLerp = targetSpeed > this.vel.length() ? 4.8 : 6.8;
    this.vel.lerp(desiredVel, clamp(accelLerp * dt, 0, 1));
    this.pos.addScaledVector(this.vel, dt);

    this._fwd.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    this._left.set(Math.cos(this.heading), 0, -Math.sin(this.heading));
    const vFwd = this.vel.dot(this._fwd);
    const vLat = this.vel.dot(this._left);
    const speed = this.vel.length();

    this.slipAngle = speed > 1.8 ? Math.atan2(vLat, Math.max(1.5, Math.abs(vFwd))) : 0;
    const absSlip = Math.abs(this.slipAngle);

    // Opposite-lock counter-steering on front wheels
    const targetSteer = clamp(this.slipAngle * 0.78 + hErr * 0.35, -0.58, 0.58);
    this.steerAngle += (targetSteer - this.steerAngle) * clamp(12.0 * dt, 0, 1);

    const wheelspin = absSlip > 0.14 ? 1.5 : 1.0;
    this.spinDist += vFwd * wheelspin * dt;

    const targetRoll = clamp(vLat * 0.012, -0.085, 0.085);
    this.rollRad += (targetRoll - this.rollRad) * clamp(8.0 * dt, 0, 1);
    this.pitchRad += ((targetSpeed > speed ? 0.014 : -0.018) - this.pitchRad) * clamp(7.0 * dt, 0, 1);
    this.smokeIntensity = clamp((absSlip - 0.10) * 2.5, 0, 1);
  }

  toTelemetry() {
    this._quat.setFromAxisAngle(UP, this.heading);
    return {
      pos: [this.pos.x, this.pos.y, this.pos.z],
      quat: [this._quat.x, this._quat.y, this._quat.z, this._quat.w],
      yawDeg: (this.slipAngle * 180) / Math.PI,
      steerRad: this.steerAngle,
      spinDist: this.spinDist,
      rollRad: this.rollRad,
      pitchRad: this.pitchRad,
      smoke: this.smokeIntensity,
    };
  }
}
