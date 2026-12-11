import * as THREE from "three";
import { bankDistance, groundHeight, trailDistance } from "./coastalLayout.ts";
import { nearCoastalProp } from "./coastalPropSites.ts";
import { rallyBumps, rallyHalfWidth, rallyLine, rallyPits, rallyRamps } from "./coastalRally.ts";

const red = 0xf44224, white = 0xfff5d9, black = 0x252335, yellow = 0xffb619;
const up = new THREE.Vector3(0, 1, 0);

function verge(i: number, side: number) {
  const tangent = rallyLine[i + 1].clone().sub(rallyLine[i - 1]).normalize();
  const point = rallyLine[i].clone().addScaledVector(tangent.cross(up), side * (rallyHalfWidth + 0.7));
  point.y = groundHeight(point.x, point.z);
  return point;
}

export function addRallyMarkers(scene: THREE.Scene) {
  const parts: { matrix: THREE.Matrix4; color: number }[] = [];
  const piece = new THREE.Object3D();
  function box(p: THREE.Vector3, w: number, h: number, d: number, color: number, yaw = 0, tilt = 0) {
    piece.position.copy(p);
    piece.rotation.set(0, yaw, tilt, "YXZ");
    piece.scale.set(w, h, d);
    piece.updateMatrix();
    parts.push({ matrix: piece.matrix.clone(), color });
  }
  function post(p: THREE.Vector3, h: number, color: number) {
    const at = (y: number) => p.clone().addScaledVector(up, y);
    box(at(h / 2 - 0.09), 0.115, h + 0.18, 0.115, white);
    for (const y of [h - 0.11, h - 0.46]) box(at(y), 0.128, 0.21, 0.128, color);
  }

  // A pair of checked pennants frames the start without hiding the truck.
  for (const side of [-1, 1]) {
    const p = verge(5, side);
    post(p, 3.25, red);
    box(p.clone().addScaledVector(up, 0.17), 0.47, 0.44, 0.47, black);
    for (let col = 0; col < 6; col++) for (let row = 0; row < 4; row++) {
      const center = p.clone().add(new THREE.Vector3(0.14 + col * 0.27, 3.05 - row * 0.27, 0.08 * Math.sin(col)));
      box(center, 0.283, 0.276, 0.045, (row + col) % 2 ? white : black, -0.28 * Math.cos(col));
    }
  }

  // Taller blue depth poles follow both sides of each ford.
  const corners = [95, 121, 137, 163, 198, 418, 450, 475];
  for (let i = 10; i < rallyLine.length - 10; i++) {
    const p = rallyLine[i];
    const bank = bankDistance(p.x, p.z);
    const crossing = bank < 1.6;
    if (i % (crossing ? 4 : 14) || corners.some(corner => Math.abs(i - corner) <= 6)) continue;
    for (const side of [-1, 1]) {
      const v = verge(i, side);
      if (nearCoastalProp(v.x, v.z, 0.35) || trailDistance(v.x, v.z) < 0) continue;
      post(v, crossing ? 1.95 : 0.96, crossing ? 0x0870ae : red);
    }
  }

  // Alternating tape and double chevrons mark the outside of tight corners.
  for (const i of corners) {
    const incoming = rallyLine[i].clone().sub(rallyLine[i - 8]).normalize();
    const outgoing = rallyLine[i + 8].clone().sub(rallyLine[i]).normalize();
    const side = Math.sign(incoming.clone().cross(outgoing).y);
    const p = verge(i, side);
    // Keep boards legible from the fixed camera even on north-south turns.
    const viewYaw = Math.atan2(8.5, 30);
    const angle = -Math.atan2(outgoing.z, outgoing.x) - viewYaw;
    const facing = Math.cos(angle) < 0 ? Math.PI : 0;
    const yaw = viewYaw + facing + THREE.MathUtils.clamp(Math.atan(Math.tan(angle)), -0.72, 0.72);
    const sign = (x: number, y: number, z = 0) =>
      new THREE.Vector3(x, y, z).applyAxisAngle(up, yaw).add(p);
    for (const x of [-0.8, 0.8]) box(sign(x, 0.77), 0.11, 1.85, 0.11, black, yaw);
    box(sign(0, 1.5), 2.5, 1.08, 0.12, black, yaw);
    for (const x of [-0.65, 0.3]) for (const row of [-1, 1]) {
      box(sign(x, 1.5 + row * 0.21), 0.66, 0.22, 0.15, yellow, yaw, -row * 0.78);
    }
    let prev: THREE.Vector3 | undefined;
    for (let j = i - 6; j <= i + 6; j += 3) {
      const v = verge(j, side);
      if (trailDistance(v.x, v.z) < 0) { prev = undefined; continue; }
      post(v, 0.94, red);
      v.y += 0.69;
      if (prev) {
        const delta = v.clone().sub(prev);
        const angle = -Math.atan2(delta.z, delta.x);
        const tilt = Math.asin(delta.y / delta.length());
        for (let k = 0; k < 8; k++) {
          box(prev.clone().lerp(v, (k + 0.5) / 8), delta.length() / 8 + 0.005, 0.14, 0.034, k % 2 ? white : red, angle, tilt);
        }
      }
      prev = v;
    }
  }
  // Add striped kerb guides & yellow jump chevrons along each muddy ramp + whoop bump entry stakes.
  for (const r of rallyRamps) {
    const yaw = Math.atan2(-r.tz, r.tx);
    const rx = -r.tz, rz = r.tx;
    for (const side of [-1, 1]) {
      // Segmented red/white kerb edge planks following the ramp incline up to the crest
      const segs = 6;
      for (let k = 0; k < segs; k++) {
        const a0 = THREE.MathUtils.lerp(-r.entryLen, r.crestLen, k / segs);
        const a1 = THREE.MathUtils.lerp(-r.entryLen, r.crestLen, (k + 1) / segs);
        const px0 = r.x + r.tx * a0 + rx * side * (r.halfWidth - 0.12);
        const pz0 = r.z + r.tz * a0 + rz * side * (r.halfWidth - 0.12);
        const px1 = r.x + r.tx * a1 + rx * side * (r.halfWidth - 0.12);
        const pz1 = r.z + r.tz * a1 + rz * side * (r.halfWidth - 0.12);
        const y0 = groundHeight(px0, pz0);
        const y1 = groundHeight(px1, pz1);
        const len = Math.hypot(a1 - a0, y1 - y0);
        const tilt = Math.atan2(y1 - y0, a1 - a0);
        box(
          new THREE.Vector3((px0 + px1) * 0.5, (y0 + y1) * 0.5 + 0.04, (pz0 + pz1) * 0.5),
          len + 0.04,
          0.14,
          0.26,
          k % 2 ? white : red,
          yaw,
          tilt
        );
      }
      // Small shoulder jump stake just ahead of the ramp lip
      const sx = r.x + r.tx * (-r.entryLen * 0.55) + rx * side * (r.halfWidth + 0.85);
      const sz = r.z + r.tz * (-r.entryLen * 0.55) + rz * side * (r.halfWidth + 0.85);
      const sp = new THREE.Vector3(sx, groundHeight(sx, sz), sz);
      post(sp, 1.38, yellow);
      box(sp.clone().add(new THREE.Vector3(0, 1.15, 0)), 0.15, 0.38, 0.52, black, yaw);
      box(sp.clone().add(new THREE.Vector3(0, 1.18, 0)), 0.17, 0.22, 0.22, yellow, yaw, Math.PI / 4);
    }
    // Checkered takeoff lip threshold plank embedded across the muddy crest
    const plankCount = 8;
    const spanW = (r.halfWidth - 0.18) * 2;
    for (let k = 0; k < plankCount; k++) {
      const lat = ((k + 0.5) / plankCount - 0.5) * spanW;
      const lx = r.x + r.tx * (r.crestLen * 0.45) + rx * lat;
      const lz = r.z + r.tz * (r.crestLen * 0.45) + rz * lat;
      box(
        new THREE.Vector3(lx, groundHeight(lx, lz) + 0.015, lz),
        0.24,
        0.07,
        spanW / plankCount + 0.02,
        k % 2 ? white : red,
        yaw
      );
    }
  }
  for (let i = 0; i < rallyPits.length; i += 2) {
    const pit = rallyPits[i];
    const px = pit.x + (pit.radius + 1.05);
    const pz = pit.z;
    if (!nearCoastalProp(px, pz, 0.35) && trailDistance(px, pz) < 2.2) {
      post(new THREE.Vector3(px, groundHeight(px, pz), pz), 0.92, yellow);
    }
  }
  for (const b of rallyBumps) {
    const rx = -b.tz, rz = b.tx;
    const entryAlong = -b.count * b.wavelength * 0.5;
    for (const side of [-1, 1]) {
      const sx = b.x + b.tx * entryAlong + rx * side * (b.halfWidth + 0.72);
      const sz = b.z + b.tz * entryAlong + rz * side * (b.halfWidth + 0.72);
      post(new THREE.Vector3(sx, groundHeight(sx, sz), sz), 1.08, yellow);
    }
  }

  const markers = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), parts.length);
  markers.name = "Rally flags, chevrons and ford markers";
  parts.forEach(({ matrix, color }, i) => {
    markers.setMatrixAt(i, matrix);
    markers.setColorAt(i, new THREE.Color(color));
  });
  markers.castShadow = markers.receiveShadow = true;
  scene.add(markers);
}
