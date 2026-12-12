import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { PAPER_AIRFIELD, REEF_KEYS, groundHeight } from "./coastalLayout.ts";
import type { ObstacleOBB } from "../types/arena.ts";

function place(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function sign(parent: THREE.Object3D, title: string, instruction: string, width: number, x: number, y: number, z: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#203d43";
  ctx.fillRect(0, 0, 768, 192);
  ctx.strokeStyle = "#d8b975";
  ctx.lineWidth = 7;
  ctx.strokeRect(6, 6, 756, 180);
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff2cf";
  ctx.font = "bold 69px sans-serif";
  ctx.fillText(title, 384, 89, 720);
  ctx.fillStyle = "#b9e2da";
  ctx.font = "bold 43px sans-serif";
  ctx.fillText(instruction, 384, 152, 720);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const board = place(parent, new THREE.BoxGeometry(width, width / 4, 0.15),
    new THREE.MeshLambertMaterial({ color: 0x285455 }), x, y, z);
  board.rotation.x = -0.27;
  place(board, new THREE.PlaneGeometry(width, width / 4), new THREE.MeshBasicMaterial({ map: texture }), 0, 0, 0.08);
  return texture;
}

const frequencies = [261.63, 293.66, 329.63, 349.23, 392, 440, 493.88, 523.25];
const keyColors = [0xe25541, 0xf28b42, 0xefc44b, 0x84bc72, 0x48b7a5, 0x349bc5, 0x5876be, 0x9875bb];
const spacing = 1.85;

export function createReefKeys(scene: THREE.Scene, obstacles: ObstacleOBB[], ring: (hz: number) => void) {
  const root = new THREE.Group();
  root.name = "Reef Xylophone";
  root.position.set(REEF_KEYS.x, groundHeight(REEF_KEYS.x, REEF_KEYS.z), REEF_KEYS.z);
  scene.add(root);
  const wood = new THREE.MeshLambertMaterial({ color: 0x805136 });
  const brass = new THREE.MeshLambertMaterial({ color: 0xf2d99b });
  const post = new THREE.CylinderGeometry(0.12, 0.15, 1.5, 8);
  for (const x of [-1.95, 1.95]) {
    place(root, post, wood, x, 0.72, -4.25);
  }
  const texture = sign(root, "REEF XYLOPHONE", "DRIVE ACROSS THE BARS", 6.4, 0, 1.65, -4.25);
  obstacles.push({ x: root.position.x, z: root.position.z - 4.25, heading: 0, hx: 3.2, hz: 0.12 });
  const peg = new THREE.CylinderGeometry(0.095, 0.095, 0.035, 10);
  const bars = keyColors.map((color, i) => {
    const x = (i - 3.5) * spacing, length = 6.4 - i * 0.42;
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.54, emissive: color, emissiveIntensity: 0 });
    const bar = place(root, new RoundedBoxGeometry(1.71, 0.14, length, 2, 0.065), mat, x, 0.076, 0);
    bar.name = "Reef key " + (i + 1);
    for (const side of [-1, 1]) place(bar, peg, brass, 0, 0.075, side * (length / 2 - 0.28));
    return { bar, mat, halfLength: length / 2, pulse: 0 };
  });
  let last = -1, prevX = Infinity, prevZ = Infinity;
  let sweepStep = -1, sweepTimer = 0;
  function contact(x: number, z: number) {
    const index = Math.floor(x / spacing + 4);
    const key = bars[index];
    const current = key && Math.abs(z) <= key.halfLength && Math.abs(x - key.bar.position.x) <= 0.855 ? index : -1;
    if (current !== -1 && current !== last) {
      bars[current].pulse = 1;
      ring(frequencies[current]);
    }
    last = current;
  }
  return {
    anchor: new THREE.Vector3(root.position.x, root.position.y + 2.95, root.position.z - 4.25),
    inRange(x: number, z: number) {
      return Math.hypot(x - root.position.x, z - root.position.z) <= 14.5;
    },
    hit(ray: THREE.Raycaster) {
      return ray.intersectObject(root, true).length > 0;
    },
    playSweep() {
      sweepStep = 0;
      sweepTimer = 0;
      bars[0].pulse = 1;
      ring(frequencies[0]);
    },
    update(dt: number, wx: number, wz: number, airborne: boolean) {
      if (sweepStep >= 0) {
        sweepTimer += dt;
        const stepDur = 0.085;
        while (sweepTimer >= stepDur && sweepStep < bars.length - 1) {
          sweepTimer -= stepDur;
          sweepStep++;
          bars[sweepStep].pulse = 1;
          ring(frequencies[sweepStep]);
        }
        if (sweepStep >= bars.length - 1 && sweepTimer >= stepDur) {
          sweepStep = -1;
        }
      }
      const x = wx - root.position.x, z = wz - root.position.z;
      if (!airborne && Math.abs(x) < 12 && Math.abs(z) < 7) {
        // Sample short sweeps so a fast truck plays the intermediate keys in order.
        const d = Math.hypot(x - prevX, z - prevZ);
        if (d < 8) {
          const steps = Math.ceil(d / 0.65);
          for (let i = 1; i < steps; i++) contact(prevX + (x - prevX) * i / steps, prevZ + (z - prevZ) * i / steps);
        }
        contact(x, z);
      } else last = -1;
      prevX = airborne ? Infinity : x;
      prevZ = z;
      for (const key of bars) {
        if (key.pulse <= 0) continue;
        key.pulse = Math.max(0, key.pulse - dt * 2.1);
        key.mat.emissiveIntensity = 0.95 * key.pulse;
        key.bar.position.y = 0.076 - 0.055 * key.pulse;
      }
    },
    dispose() { texture.dispose(); },
  };
}

function foldedPlane() {
  const tip = [1.85, 0.2, 0], keel = [-1.28, -0.36, 0];
  const vertices: number[] = [], colors: number[] = [];
  function triangle(a: number[], b: number[], c: number[], tint: number) {
    vertices.push(...a, ...b, ...c);
    const color = new THREE.Color(tint);
    for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
  }
  for (const side of [-1, 1]) {
    const fold = [-1.38, 0.13, side * 0.21], wing = [-1.65, 0.4, side * 1.43];
    const stripe = [-0.82, 0.35, side * 1.09];
    triangle(tip, fold, keel, side < 0 ? 0x869fa5 : 0xb3c6c3);
    triangle(fold, tip, stripe, side < 0 ? 0xffebc9 : 0xfff9e7);
    triangle(fold, stripe, wing, 0xef6646);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function createPaperAirfield(scene: THREE.Scene, obstacles: ObstacleOBB[]) {
  const root = new THREE.Group();
  root.name = "Paper Airfield";
  root.position.set(PAPER_AIRFIELD.x, groundHeight(PAPER_AIRFIELD.x, PAPER_AIRFIELD.z), PAPER_AIRFIELD.z);
  scene.add(root);
  const launcher = new THREE.Group();
  root.add(launcher);
  const enamel = new THREE.MeshLambertMaterial({ color: 0x2f7b7c });
  const copper = new THREE.MeshStandardMaterial({ color: 0xe3a456, metalness: 0.25, roughness: 0.53 });
  const graphite = new THREE.MeshLambertMaterial({ color: 0x384151 });
  place(launcher, new RoundedBoxGeometry(4.8, 0.38, 2.85, 2, 0.15), graphite, 0, 0.22, 0);
  place(launcher, new RoundedBoxGeometry(4.35, 1.05, 2.5, 2, 0.18), enamel, 0, 0.86, 0);
  const rail = new THREE.BoxGeometry(4.9, 0.13, 0.13);
  for (const z of [-0.52, 0.52]) place(launcher, rail, copper, 0.05, 1.67, z).rotation.z = 0.15;
  const wheel = new THREE.Group();
  wheel.position.set(-1.38, 1.13, 1.42);
  launcher.add(wheel);
  place(wheel, new THREE.TorusGeometry(0.57, 0.085, 8, 24), copper, 0, 0, 0);
  const spoke = new THREE.BoxGeometry(1.1, 0.08, 0.1);
  for (let i = 0; i < 3; i++) place(wheel, spoke, copper, 0, 0, 0).rotation.z = i * Math.PI / 3;
  place(wheel, new THREE.SphereGeometry(0.15, 10, 8), graphite, 0.57, 0, 0.15);
  const texture = sign(launcher, "PAPER AIRFIELD", "CLICK TO LAUNCH", 2.85, 0.53, 0.91, 1.29);
  obstacles.push({ x: root.position.x, z: root.position.z, heading: 0, hx: 2.4, hz: 1.55 });
  const geo = foldedPlane();
  const paper = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true });
  const ready = place(launcher, geo, paper, 0.07, 1.94, 0);
  ready.rotation.z = 0.15;
  const flights = Array.from({ length: 4 }, () => {
    const plane = place(root, geo, paper, 0, 0, 0);
    plane.name = "Flying paper plane";
    plane.castShadow = plane.visible = false;
    return { plane, age: 0, side: 1 };
  });
  let releases = 0, rewind = 0;
  return {
    anchor: new THREE.Vector3(root.position.x, root.position.y + 0.3, root.position.z + 3.9),
    inRange(x: number, z: number) { return Math.hypot(x - root.position.x, z - root.position.z) <= 8; },
    hit(ray: THREE.Raycaster) { return ray.intersectObject(launcher, true).length > 0; },
    launch() {
      const flight = flights[releases++ % flights.length];
      flight.age = 0;
      flight.side = releases % 2 ? -1 : 1;
      flight.plane.position.copy(ready.position);
      flight.plane.rotation.copy(ready.rotation);
      flight.plane.scale.setScalar(1);
      flight.plane.visible = true;
      rewind = 0.66;
      ready.visible = false;
    },
    update(dt: number, reducedMotion: boolean) {
      if (rewind > 0) {
        rewind = Math.max(0, rewind - dt);
        if (!reducedMotion) wheel.rotation.z -= dt * 9;
        ready.visible = rewind === 0;
      }
      for (const flight of flights) {
        if (!flight.plane.visible) continue;
        flight.age += dt;
        const t = Math.min(1, flight.age / 3.8), arc = Math.sin(Math.PI * t);
        const plane = flight.plane;
        plane.position.set(0.07 + 13 * t, 1.94 + arc * 3.3 - 0.5 * t, flight.side * 3 * t * t);
        plane.rotation.set(reducedMotion ? 0 : flight.side * 0.42 * arc, -flight.side * 0.42 * t, 0.36 * Math.cos(Math.PI * t));
        plane.scale.setScalar(Math.min(1, (1 - t) * 6));
        plane.visible = t < 1;
      }
    },
    dispose() { texture.dispose(); },
  };
}
