import assert from "node:assert/strict";
import test from "node:test";
import { PlayerDriftPhysics } from "../src/engine/carPhysics.ts";
import { Scene } from "three";
import { addFootballPitch } from "../src/engine/coastalFootball.ts";
import { FOOTBALL_PITCH } from "../src/engine/coastalLayout.ts";
import { createCoastalCollisions } from "../src/engine/coastalPush.ts";

test("whole-ball crossings score once and missed shots and ball resets preserve the score", t => {
  const ctx = new Proxy({}, { get: () => () => {} });
  const original = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  });
  const obstacles = [], scores = [], scene = new Scene();
  const pitch = addFootballPitch(scene, obstacles, score => scores.push(score));
  const ball = obstacles.find(box => box.body);
  const collisions = createCoastalCollisions(obstacles);
  const line = FOOTBALL_PITCH.length / 2;
  function move(x, dz, lift = 0) {
    ball.x = ball.body.homeX + x;
    ball.z = ball.body.homeZ + dz;
    ball.body.move(x, lift, dz);
    pitch.checkGoal(collisions.resetOne);
  }

  move(0, -line - 0.2);
  assert.equal(scores.length, 0);
  move(0, -line - 0.7);
  assert.deepEqual(scores, [{ blue: 1, red: 0 }]);
  assert.equal(ball.z, ball.body.homeZ);
  pitch.checkGoal(collisions.resetOne);
  move(0, line + 3);
  assert.deepEqual(scores[1], { blue: 1, red: 1 });
  move(6, line - 1);
  move(6, line + 1);
  move(0, line + 1);
  pitch.resetBall(collisions.resetOne);
  move(0, line - 1, 3);
  move(0, line + 1, 3);
  pitch.resetBall(collisions.resetOne);
  assert.equal(scores.length, 2);
  // Keep the truck against the rolling ball from midfield to the line.
  const car = new PlayerDriftPhysics();
  car.heading = 0;
  for (let i = 0; i < 250 && scores.length < 3; i++) {
    car.pos.set(ball.x, FOOTBALL_PITCH.elevation, ball.z - 2.7);
    car.vel.set(0, 0, 15);
    collisions.step(1 / 90, car);
    pitch.checkGoal(collisions.resetOne);
  }
  assert.deepEqual(scores[2], { blue: 1, red: 2 });
  assert.equal(ball.z, ball.body.homeZ);
  pitch.dispose();
});
