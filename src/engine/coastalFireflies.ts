import * as THREE from "three";
import { FIREFLY_LANTERN as site, groundHeight } from "./coastalLayout.ts";
import type { ObstacleOBB } from "../types/arena.ts";

function fireflyTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ink = canvas.getContext("2d")!;
  const halo = ink.createRadialGradient(64, 73, 3, 64, 73, 53);
  halo.addColorStop(0, "#fff599");
  halo.addColorStop(0.28, "#fbd845a8");
  halo.addColorStop(1, "#fbe65a00");
  ink.fillStyle = halo;
  ink.fillRect(0, 0, 128, 128);
  function oval(x: number, y: number, rx: number, ry: number, angle: number, tint: string) {
    ink.fillStyle = tint;
    ink.beginPath();
    ink.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
    ink.fill();
  }
  for (const side of [-1, 1]) {
    oval(64 + side * 16, 48, 9, 20, side * 0.72, "#445e55");
    oval(64 + side * 17, 47, 7, 17, side * 0.72, "#e6fff2");
  }
  oval(64, 59, 7, 14, 0, "#38332b");
  oval(64, 72, 8, 10, 0, "#fff875");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createFireflyLantern(scene: THREE.Scene, obstacles: ObstacleOBB[]) {
  const root = new THREE.Group();
  root.name = "Firefly Lantern";
  root.position.set(site.x, groundHeight(site.x, site.z), site.z);
  scene.add(root);
  const model = new THREE.Group();
  model.rotation.y = 0.27;
  root.add(model);
  obstacles.push({ x: site.x, z: site.z, hx: 1.25, hz: 1.25, heading: model.rotation.y });

  const enamel = new THREE.MeshStandardMaterial({ color: "#27665e", roughness: 0.61 });
  const brass = new THREE.MeshStandardMaterial({ color: "#e1ac57", metalness: 0.32, roughness: 0.48 });
  const trim = new THREE.MeshLambertMaterial({ color: "#38322d" });
  const glow = new THREE.MeshBasicMaterial({ color: "#fff692" });
  function part(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    model.add(mesh);
    return mesh;
  }
  function drum(top: number, bottom: number, height: number, y: number, mat: THREE.Material) {
    return part(new THREE.CylinderGeometry(top, bottom, height, 12), mat, 0, y, 0);
  }
  drum(2.2, 2.35, 0.34, 0.03, trim);
  drum(2.15, 2.2, 0.12, 0.23, brass);
  drum(1.38, 1.62, 1.15, 0.82, enamel);
  drum(1.52, 1.36, 0.19, 1.46, brass);
  drum(1.06, 1.45, 0.27, 1.68, enamel);
  // Curved ribs enclose a suspended amber lens, leaving a clear exit at the crown.
  const chamber = part(new THREE.SphereGeometry(0.87, 20, 14),
    new THREE.MeshStandardMaterial({ color: "#efb13e", emissive: "#d68118", emissiveIntensity: 0.55 }), 0, 2.65, 0);
  chamber.scale.y = 1.17;
  const ribs = 6;
  for (let i = 0; i < ribs; i++) {
    const a = i * Math.PI * 2 / ribs;
    const curve = new THREE.CatmullRomCurve3([[1.05,1.75], [1.28,2.35], [1.23,2.99], [0.75,3.61]].map(([r,y]) =>
      new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r)));
    part(new THREE.TubeGeometry(curve, 12, 0.075, 6, false), brass, 0, 0, 0);
  }
  drum(0.76, 0.96, 0.2, 3.62, enamel);
  drum(0.76, 0.76, 0.08, 3.76, brass);
  drum(0.62, 0.62, 0.05, 3.8, glow);
  const petals: THREE.Group[] = [];
  const leaf = new THREE.SphereGeometry(1, 8, 6);
  for (let i = 0; i < ribs; i++) {
    const socket = new THREE.Group();
    socket.rotation.y = i * Math.PI * 2 / ribs;
    socket.position.y = 3.76;
    model.add(socket);
    const hinge = new THREE.Group();
    hinge.position.z = 0.7;
    socket.add(hinge);
    const petal = new THREE.Mesh(leaf, enamel);
    petal.scale.set(0.36, 0.1, 0.47);
    petal.position.z = -0.36;
    hinge.add(petal);
    hinge.rotation.x = 0.2;
    petals.push(hinge);
  }
  const dial = document.createElement("canvas");
  dial.width = 512;
  dial.height = 180;
  const dialTexture = new THREE.CanvasTexture(dial);
  dialTexture.colorSpace = THREE.SRGBColorSpace;
  const ink = dial.getContext("2d")!;
  function paintDial(count: number) {
    ink.fillStyle = "#173b38";
    ink.fillRect(0, 0, dial.width, dial.height);
    ink.strokeStyle = "#dab475";
    ink.lineWidth = 5;
    ink.strokeRect(6, 6, 500, 168);
    ink.textAlign = "center";
    ink.fillStyle = "#f7d79a";
    ink.font = "bold 34px sans-serif";
    ink.fillText("FIREFLIES RELEASED", 256, 54);
    ink.fillStyle = "#fff8d5";
    ink.font = "bold 94px monospace";
    ink.fillText(String(count).padStart(4, "0"), 256, 149, 456);
    dialTexture.needsUpdate = true;
  }
  const dialBacking = part(new THREE.BoxGeometry(2.58, 0.96, 0.08), trim, 0, 0.87, 1.63);
  dialBacking.rotation.x = -0.34;
  const dialFace = part(new THREE.PlaneGeometry(2.46, 0.86),
    new THREE.MeshBasicMaterial({ map: dialTexture }), 0, 0.885, 1.675);
  dialFace.rotation.x = -0.34;
  paintDial(0);

  // Reuse the oldest flight on rapid clicks. The dial counts every release.
  const capacity = 32, duration = 4.8;
  const wings = fireflyTexture();
  const swarm = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.9, 1.9),
    new THREE.MeshBasicMaterial({ map: wings, transparent: true, depthWrite: false }), capacity);
  swarm.name = "Released fireflies";
  swarm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  swarm.frustumCulled = false;
  swarm.count = 0;
  root.add(swarm);
  const flights: { age: number; angle: number }[] = [];
  const pose = new THREE.Object3D();
  let count = 0, lidTime = 1;
  return {
    anchor: new THREE.Vector3(site.x, root.position.y, site.z + 4.2),
    inRange(x: number, z: number) { return Math.hypot(x - site.x, z - site.z) <= site.reach; },
    hit(ray: THREE.Raycaster) { return ray.intersectObject(model, true).length > 0; },
    release() {
      count++;
      paintDial(count);
      lidTime = 0;
      if (flights.length === capacity) flights.shift();
      flights.push({ age: 0, angle: count * 2.39996 });
      return count;
    },
    update(dt: number, camera: THREE.Camera, reducedMotion: boolean) {
      if (lidTime < 1) {
        lidTime = Math.min(1, lidTime + dt * 1.6);
        const lift = reducedMotion ? 0 : Math.sin(Math.PI * Math.sqrt(lidTime));
        for (const hinge of petals) hinge.rotation.x = 0.2 + lift * 1.88;
      }
      if (!flights.length) return;
      for (const flight of flights) flight.age += dt;
      while (flights.length && flights[0].age >= duration) flights.shift();
      swarm.count = flights.length;
      flights.forEach(({ age, angle }, i) => {
        const radius = reducedMotion ? 1.6 : age * 0.9;
        const theta = angle + (reducedMotion ? 0 : age * 0.7);
        pose.position.set(radius * Math.cos(theta),
          reducedMotion ? 4.65 : 4.2 + age * 0.72 + 0.25 * Math.sin(age * 4), radius * Math.sin(theta));
        pose.quaternion.copy(camera.quaternion);
        if (!reducedMotion) pose.rotateZ(0.24 * Math.sin(theta + age * 5));
        pose.scale.setScalar(Math.min(1, (duration - age) * 2));
        pose.updateMatrix();
        swarm.setMatrixAt(i, pose.matrix);
      });
      swarm.instanceMatrix.needsUpdate = true;
    },
    dispose() { dialTexture.dispose(); wings.dispose(); },
  };
}
