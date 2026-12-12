import { moveObject, pushable } from "./coastalPush.ts";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ObstacleOBB } from "../types/arena.ts";
import { groundHeight, portfolioSites, type PortfolioId } from "./coastalLayout.ts";

export const ink = 0x232438, tyre = 0x26212c, ivory = 0xffefd2, silver = 0xbcc5cb;
export const red = 0xfa412b, gold = 0xffb624, glass = 0x20435b, teal = 0x0ea7a0;
type XYZ = [number, number, number];

// Model in metres, facing local +Z. Merge painted parts by movable assembly.
export function createStop(scene: THREE.Scene, obstacles: ObstacleOBB[], id: PortfolioId, yaw: number) {
  const site = portfolioSites.find(s => s.id === id)!;
  const root = new THREE.Group();
  root.name = site.label + " rally stop";
  root.position.set(site.x, groundHeight(site.x, site.z), site.z);
  root.rotation.y = yaw;
  scene.add(root);
  const solids: THREE.BufferGeometry[] = [];
  const textures = new Set<THREE.Texture>();

  function part(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    const rgb = new THREE.Color(color);
    const colors = new Float32Array(g.getAttribute("position").count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.deleteAttribute("uv");
    g.translate(x, y, z);
    solids.push(g);
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, radius = 0, tilt = 0) {
    const geo = radius ? new RoundedBoxGeometry(w, h, d, 1, radius) : new THREE.BoxGeometry(w, h, d);
    part(geo.rotateX(tilt), color, x, y, z);
  }
  function cylinder(x: number, y: number, z: number, r: number, h: number, color: number, bottom = r, tilt = 0) {
    part(new THREE.CylinderGeometry(r, bottom, h, 24).rotateX(tilt), color, x, y, z);
  }
  function rod(a: XYZ, b: XYZ, r: number, color: number) {
    const v = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const geo = new THREE.CylinderGeometry(r, r, v.length(), 8);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()));
    part(geo, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  }
  function bounds(x: number, z: number, width: number, depth: number) {
    const p = root.localToWorld(new THREE.Vector3(x, 0, z));
    return { x: p.x, z: p.z, heading: yaw, hx: width / 2, hz: depth / 2 };
  }
  function collider(x: number, z: number, width: number, depth: number) {
    obstacles.push(bounds(x, z, width, depth));
  }
  function panel(x: number, y: number, z: number, w: number, h: number, tilt = 0) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(w * 120);
    canvas.height = Math.ceil(h * 120);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    textures.add(texture);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture }));
    mesh.position.set(x, y, z);
    mesh.rotation.x = tilt;
    root.add(mesh);
    return { mesh, ctx: canvas.getContext("2d")!, texture };
  }
  function label(text: string, x: number, y: number, z: number, w: number, h: number, bg: string, fg = "#fff2d6", tilt = 0) {
    const { mesh, ctx } = panel(x, y, z, w, h, tilt);
    const { width, height } = ctx.canvas;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = fg;
    ctx.font = "italic 1000 " + height * 0.83 + "px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, width / 2, height * 0.55, width * 0.92);
    return mesh;
  }
  function checks(x: number, y: number, z: number, size: number, count: number, rows = 2) {
    for (let i = 0; i < count; i++) for (let j = 0; j < rows; j++) {
      box(x + (i - (count - 1) / 2) * size, y + (j - (rows - 1) / 2) * size, z,
        size, size, 0.045, (i + j) % 2 ? ink : ivory);
    }
  }
  function tyres(x: number, z: number, count: number, base = 0.05) {
    const start = solids.length;
    for (let i = 0; i < count; i++) {
      const y = base + i * 0.36 + 0.18;
      const t = new THREE.TorusGeometry(0.425, 0.155, 8, 24).rotateX(Math.PI / 2);
      part(t, tyre, x, y, z);
      cylinder(x, y, z, 0.58, 0.17, 0x332e39);
      cylinder(x, y + 0.035, z, 0.584, 0.025, 0x191a24);
      cylinder(x, y + 0.1, z, 0.3, 0.04, 0x171624);
    }
    const stack = assemble(start);
    obstacles.push(pushable(bounds(x, z, 1.16, 1.16), base + count * 0.36, 55, moveObject(stack)));
  }
  function cone(x: number, z: number) {
    const start = solids.length;
    box(x, 0.065, z, 0.52, 0.13, 0.52, ink, 0.04);
    cylinder(x, 0.43, z, 0.05, 0.64, red, 0.22);
    cylinder(x, 0.49, z, 0.105, 0.12, ivory, 0.14);
    const marker = assemble(start);
    obstacles.push(pushable(bounds(x, z, 0.52, 0.52), 0.75, 8, moveObject(marker)));
  }
  // Signposts sit just off the racing line at the four access roads.
  function wayfinder() {
    const turns = {
      projects: [-58, -11, "↗"], work: [-77, 41, "↗"],
      contact: [98, -67, "←"], about: [5, -60, "→"],
      controls: [88.6, 40.2, "↖"],
    } as const;
    const [wx, wz, arrow] = turns[id];
    const { x, y, z } = root.worldToLocal(new THREE.Vector3(wx, groundHeight(wx, wz), wz));
    for (const side of [-1, 1]) {
      box(x + side * 1.25, y + 0.54, z, 0.12, 3.02, 0.13, ink);
      box(x + side * 1.25, y + 1.02, z, 0.14, 0.28, 0.15, gold);
    }
    box(x, y + 1.95, z, 3.79, 1.04, 0.17, gold, 0.065);
    const face = label(site.label.toUpperCase() + " " + arrow, x, y + 1.95, z + 0.093, 3.63, 0.87, "#252438");
    const sign = assemble(0);
    sign.add(face);
    obstacles.push(pushable(bounds(x, z, 3.79, 0.2), 2.5, 65, moveObject(sign)));
  }
  function assemble(start: number) {
    const parts = solids.splice(start);
    const geometry = mergeGeometries(parts);
    parts.forEach(g => g.dispose());
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.copy(root.position);
    mesh.rotation.copy(root.rotation);
    scene.add(mesh);
    return mesh;
  }
  function finish() {
    const building = assemble(0);
    building.position.set(0, 0, 0);
    building.rotation.set(0, 0, 0);
    root.add(building);
    wayfinder();
    root.updateMatrixWorld(true);
  }
  return { root, box, part, cylinder, rod, collider, panel, label, checks, tyres, cone, finish,
    dispose() { textures.forEach(texture => texture.dispose()); } };
}

export type RallyStop = ReturnType<typeof createStop>;
