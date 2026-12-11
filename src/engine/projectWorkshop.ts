import * as THREE from "three";
import type { ObstacleOBB } from "../types/arena.ts";
import { createStop, gold, ink, silver } from "./rallyScenery.ts";

// Existing sample gallery from folio-2025, independent of the portfolio data.
const exhibits = [
  { title: "Three.js Journey", sign: "Three.js\nJourney", domain: "threejs-journey.com",
    gallery: "threejs-journey", count: 5, role: "Developer\nInstructor", with: "Hervé Studio\nBonhomme Paris" },
  { title: "Bonhomme | 10 ans", sign: "Bonhomme\n10 ans", domain: "anniversary.bonhommeparis.com",
    gallery: "bonhomme-10-ans", count: 4, role: "WebGL developer", with: "Bonhomme Paris" },
  { title: "Citrix / Redbull", sign: "Citrix\nRedbull", domain: "thenewmobileworkforce.imm-g-prod.com",
    gallery: "citrix-redbull", count: 3, role: "WebGL developer", with: "Damien Doussaud\nQuentin Leclercq" },
];

const wrap = THREE.MathUtils.euclideanModulo;

export function createProjectWorkshop(scene: THREE.Scene, obstacles: ObstacleOBB[]) {
  const stop = createStop(scene, obstacles, "projects", 0.12);
  const { root, box, label, checks, tyres, cone, collider, panel } = stop;
  const eye = root.localToWorld(new THREE.Vector3(0, 3.89, 10.3));
  const target = root.localToWorld(new THREE.Vector3(0, 2.86, -2.44));
  const controls = new Map<THREE.Object3D, () => void>();
  const paint = 0x375273;
  // Ribbed pit garage with a timing screen between two equipment lockers.
  box(0, 0.02, -3.59, 12.72, 0.2, 6.06, 0x514f5c, 0.08);
  box(0, 2.5, -4.51, 11.69, 4.86, 3.84, ink, 0.09);
  box(0, 4.98, -4.49, 12.18, 0.84, 4.47, paint, 0.13);
  box(0, 5.44, -4.49, 12.36, 0.17, 4.58, gold, 0.07);
  for (let i = -13; i <= 13; i++) box(i * 0.44, 5.55, -4.49, 0.062, 0.075, 4.24, 0xe58c26);
  label("PROJECTS", 0, 4.99, -2.23, 6.1, 0.84, "#27394d");
  for (const s of [-1, 1]) {
    checks(s * 4.47, 4.98, -2.23, 0.24, 10, 3);
    box(s * 5.81, 2.39, -2.53, 0.34, 4.52, 0.51, gold, 0.065);
    box(s * 3.07, 2.39, -2.52, 0.15, 4.52, 0.31, silver);
    box(s * 4.41, 2.57, -2.53, 2.44, 3.85, 0.31, paint, 0.06);
    for (let i = 0; i < 4; i++) {
      box(s * 4.4, 0.38 + i * 0.28, -2.22, 2.29, 0.25, 0.46, ink);
      box(s * 4.4, 0.46 + i * 0.28, -1.976, 1.74, 0.045, 0.04, silver);
    }
    box(s * 4.4, 1.46, -2.21, 2.4, 0.11, 0.56, gold);
    box(s * 4.41, 4.36, -2.31, 2.1, 0.09, 0.11, 0xffecb6);
    tyres(5.4 * s, -1.29, s > 0 ? 3 : 4, 0.13);
    cone(6.18 * s, -0.23);
  }
  box(0, 2.53, -2.51, 5.97, 3.7, 0.34, 0x171825, 0.08);
  collider(0, -4.35, 11.94, 4.26);
  for (const s of [-1, 1]) collider(s * 5.42, -1.47, 1.28, 1.53);

  const loader = new THREE.TextureLoader();
  const slides = new Map<string, THREE.Texture>();
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(5.68, 3.19), new THREE.MeshBasicMaterial());
  screen.position.set(0, 2.62, -2.323);
  root.add(screen);
  const wings = [-1, 1].map(s => {
    const face = panel(s * 4.42, 2.97, -2.35, 2.32, 2.48);
    controls.set(face.mesh, () => select(exhibit + s));
    return face;
  });
  const footer = panel(0, 0.58, -2.297, 5.86, 0.7);
  let exhibit = 0, slide = 0;
  function showImage(index: number) {
    const item = exhibits[exhibit];
    slide = wrap(index, item.count);
    const url = "/folio-env/projects/" + item.gallery + "-" + (slide + 1) + ".png";
    let texture = slides.get(url);
    if (!texture) {
      texture = loader.load(url);
      texture.colorSpace = THREE.SRGBColorSpace;
      slides.set(url, texture);
    }
    screen.material.map = texture;
    const { ctx, texture: footerTexture } = footer;
    const { width, height } = ctx.canvas;
    ctx.fillStyle = "#191a28";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#fff4dc";
    ctx.textAlign = "center";
    ctx.font = "bold 33px Arial";
    ctx.fillText(item.title, width / 2, 34, width - 180);
    ctx.fillStyle = "#ffc045";
    ctx.font = "22px Arial";
    ctx.fillText(item.domain, width / 2, 69, width - 185);
    footerTexture.needsUpdate = true;
    dots.forEach((dot, i) => {
      dot.visible = i < item.count;
      dot.position.x = (i - (item.count - 1) / 2) * 0.28;
      dot.material.color.setHex(i === slide ? gold : 0x797988);
    });
  }
  function select(index: number) {
    exhibit = wrap(index, exhibits.length);
    const current = exhibits[exhibit];
    wings.forEach(({ ctx, texture }, i) => {
      const { width, height } = ctx.canvas;
      const next = exhibits[wrap(exhibit + (i ? 1 : -1), exhibits.length)];
      ctx.fillStyle = "#202536";
      ctx.fillRect(0, 0, width, height);
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffc045";
      ctx.font = "bold 20px monospace";
      ctx.fillText(i ? "TEAM" : "ROLE", width / 2, 29);
      ctx.fillStyle = "#fff4dc";
      ctx.font = "bold 25px Arial";
      (i ? current.with : current.role).split("\n").forEach((line, j) => ctx.fillText(line, width / 2, 65 + j * 30, width - 18));
      ctx.fillStyle = "#344865";
      ctx.fillRect(0, 123, width, height - 123);
      ctx.fillStyle = "#fff4dc";
      ctx.font = "bold 28px Arial";
      next.sign.split("\n").forEach((line, j) => ctx.fillText(line, width / 2, 160 + j * 30, width - 14));
      ctx.fillStyle = "#ffc045";
      ctx.font = "bold 72px Arial";
      ctx.fillText(i ? "→" : "←", width / 2, 265);
      texture.needsUpdate = true;
    });
    showImage(0);
  }
  const dots = Array.from({ length: Math.max(...exhibits.map(item => item.count)) }, (_, i) => {
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.089, 16), new THREE.MeshBasicMaterial());
    dot.position.set(0, 4.38, -2.31);
    root.add(dot);
    controls.set(dot, () => showImage(i));
    return dot;
  });
  for (const dir of [-1, 1]) {
    const arrow = label(dir < 0 ? "‹" : "›", dir * 2.57, 0.58, -2.28, 0.65, 0.64, "#ffbc34", "#282434");
    controls.set(arrow, () => showImage(slide + dir));
  }
  controls.set(screen, () => showImage(slide + 1));
  select(0);
  stop.finish();
  return {
    root, eye, target,
    navigate(direction: number) { select(exhibit + direction); },
    pick(ray: THREE.Raycaster) {
      for (const hit of ray.intersectObjects([...controls.keys()], false)) {
        if (hit.object.visible) return controls.get(hit.object);
      }
    },
    dispose() {
      slides.forEach(texture => texture.dispose());
      stop.dispose();
    },
  };
}
