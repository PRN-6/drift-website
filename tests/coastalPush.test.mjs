import assert from "node:assert/strict";
import test from "node:test";
import { Matrix4, Scene } from "three";
import { PlayerDriftPhysics } from "../src/engine/carPhysics.ts";
import { createCoastalCollisions } from "../src/engine/coastalPush.ts";
import { addRallyMarkers } from "../src/engine/coastalRallyMarkers.ts";
import { createCoastalAreaProps } from "../src/engine/coastalAreaProps.ts";
import { addCoastalDetails } from "../src/engine/coastalGroves.ts";
import { createCoastalHeroGarden } from "../src/engine/coastalHeroGarden.ts";
import { groundHeight } from "../src/engine/coastalLayout.ts";

function approach(box, speed) {
  const car = new PlayerDriftPhysics();
  const dx = Math.sin(box.heading), dz = Math.cos(box.heading);
  car.heading = box.heading;
  car.pos.set(box.x - dx * (box.hz + 2.3), groundHeight(box.x, box.z), box.z - dz * (box.hz + 2.3));
  car.vel.set(dx * speed, 0, dz * speed);
  return car;
}

test("all rally fixtures slide intact, clear jumps and reset to their original transforms", () => {
  const scene = new Scene(), fixtures = [];
  addRallyMarkers(scene, fixtures);
  const markers = scene.getObjectByName("Rally flags, chevrons and ford markers");
  const original = markers.instanceMatrix.array.slice();
  assert.ok(fixtures.length > 100);
  for (const box of fixtures) {
    const collisions = createCoastalCollisions([box]);
    const { x, z } = box;
    const car = approach(box, 30);
    car.pos.y += box.body.height + 1;
    assert.equal(collisions.step(1 / 90, car).moved, false);
    car.pos.y = groundHeight(x, z);
    assert.ok(collisions.step(1 / 90, car).impact > 0);
    assert.ok(Math.hypot(box.x - x, box.z - z) > 0.1);
    assert.ok(car.vel.length() > 0 && car.vel.length() < 30);
    assert.notDeepEqual(markers.instanceMatrix.array, original);
    for (let i = 0; i < original.length; i += 16) {
      for (let k = 0; k < 12; k++) assert.equal(markers.instanceMatrix.array[i + k], original[i + k]);
    }
    collisions.reset();
    assert.deepEqual(markers.instanceMatrix.array, original);
    assert.equal(box.x, x);
    assert.equal(box.z, z);
  }
});

test("a pushed sign settles and remains collidable in its new grid cell", () => {
  const fixtures = [];
  addRallyMarkers(new Scene(), fixtures);
  const box = fixtures[0];
  const collisions = createCoastalCollisions([box]);
  const startZ = box.z;
  const car = approach(box, 50);
  collisions.step(1 / 90, car);
  car.pos.x += 100;
  for (let i = 0; i < 200; i++) collisions.step(1 / 90, car);
  assert.ok(box.z > startZ + 8);
  assert.equal(collisions.step(1 / 90, car).moved, false);
  assert.equal(collisions.step(1 / 90, approach({ ...box, z: startZ }, 2)).impact, 0);
  assert.ok(collisions.step(1 / 90, approach(box, 2)).impact > 0);
  collisions.reset();
  assert.equal(box.z, startZ);
  assert.ok(collisions.step(1 / 90, approach(box, 1)).impact > 0);
});

test("hard hits move loose props without destroying them and reset restores their positions", () => {
  const scene = new Scene();
  const props = createCoastalAreaProps(scene);
  const matrix = new Matrix4();
  for (const kind of ["crate", "barrel", "cone", "tyre"]) {
    const mesh = scene.getObjectByName("AreaProps_" + kind);
    const original = mesh.instanceMatrix.array.slice();
    mesh.getMatrixAt(0, matrix);
    const [x, , z] = matrix.elements.slice(12);
    const car = approach({ x, z, heading: 0, hz: 0.12 }, 22);
    props.step(1 / 90, car);
    mesh.getMatrixAt(0, matrix);
    assert.ok(matrix.determinant() > 0.99, kind);
    assert.ok(matrix.elements[14] > z, kind);
    car.pos.x += 100;
    for (let i = 0; i < 180; i++) props.step(1 / 90, car);
    mesh.getMatrixAt(0, matrix);
    assert.ok(matrix.determinant() > 0.99, kind);
    props.reset();
    assert.deepEqual(mesh.instanceMatrix.array, original);
  }
  props.dispose();
});

test("rocks and statue stay fixed while tires flatten flowers in place", () => {
  const scene = new Scene(), obstacles = [];
  const hero = createCoastalHeroGarden(scene, obstacles, { value: 0 });
  const statue = obstacles.find((o) => !o.body);
  assert.ok(statue);
  assert.equal(obstacles.length, 1);
  const statueStart = { x: statue.x, z: statue.z };
  const collisions = createCoastalCollisions(obstacles);

  const statueHitCar = approach(statue, 24);
  const statueRes = collisions.step(1 / 60, statueHitCar);
  assert.ok(statueRes.impact > 0);
  assert.equal(statue.x, statueStart.x);
  assert.equal(statue.z, statueStart.z);
  const statueObj = scene.getObjectByName("FantasyHeroStatue");
  assert.equal(statueObj.position.z, statueStart.z);

  const petals = scene.getObjectByName("Controls garden blue blossoms");
  const before = petals.instanceMatrix.array.slice();
  const car = new PlayerDriftPhysics();
  car.heading = 0;
  car.pos.set(before[12] - 0.85, groundHeight(before[12], before[14]), before[14]);
  car.isAirborne = true;
  assert.equal(hero.crush(car), false);
  car.isAirborne = false;
  assert.equal(hero.crush(car), true);
  assert.ok(petals.instanceMatrix.array[13] < before[13]);
  for (let k = 0; k < before.length; k += 16) {
    assert.equal(petals.instanceMatrix.array[k + 12], before[k + 12]);
    assert.equal(petals.instanceMatrix.array[k + 14], before[k + 14]);
  }
  assert.equal(hero.crush(car), false);
  hero.reset();
  assert.deepEqual(petals.instanceMatrix.array, before);

  // Verify rocks from coastal details remain fixed static obstacles (zero push displacement)
  const detailObstacles = [];
  addCoastalDetails(scene, detailObstacles);
  const stones = scene.getObjectByName("Coastal stones");
  const initialStones = stones.instanceMatrix.array.slice();
  assert.ok(detailObstacles.length > 30);
  assert.ok(detailObstacles.every((o) => !o.body));
  const detailCol = createCoastalCollisions(detailObstacles);
  const rock = detailObstacles[0];
  const rockStart = { x: rock.x, z: rock.z };
  const rockCar = approach(rock, 24);
  const rockHit = detailCol.step(1 / 60, rockCar);
  assert.ok(rockHit.impact > 0);
  assert.equal(rock.x, rockStart.x);
  assert.equal(rock.z, rockStart.z);
  assert.deepEqual(stones.instanceMatrix.array, initialStones);

  hero.dispose();
});
