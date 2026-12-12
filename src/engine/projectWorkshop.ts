import * as THREE from "three";
import { PRODUCTS, WORKSHOP_EXHIBITS, type WorkshopExhibit } from "../portfolioData.ts";
import type { ObstacleOBB } from "../types/arena.ts";
import { gold, ink, ivory, red, silver, createStop, type RallyStop } from "./rallyScenery.ts";

const wrap = THREE.MathUtils.euclideanModulo;

export interface ShowcaseController {
  root: THREE.Group;
  eye: THREE.Vector3;
  target: THREE.Vector3;
  getCurrent: () => { item: WorkshopExhibit; index: number; total: number };
  subscribe: (listener: (item: WorkshopExhibit, index: number, total: number) => void) => () => void;
  navigate: (direction: number) => void;
  pick: (ray: THREE.Raycaster) => (() => void) | undefined;
  setCloseUp?: (close: boolean) => void;
  dispose: () => void;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
) {
  const words = text.split(" ");
  let line = "";
  let lineIdx = 0;
  for (let n = 0; n < words.length; n++) {
    const test = line ? `${line} ${words[n]}` : words[n];
    if (ctx.measureText(test).width > maxWidth && line) {
      if (lineIdx >= maxLines - 1) {
        ctx.fillText(line + "...", x, y + lineIdx * lineHeight, maxWidth);
        return;
      }
      ctx.fillText(line, x, y + lineIdx * lineHeight, maxWidth);
      line = words[n];
      lineIdx++;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, y + lineIdx * lineHeight, maxWidth);
}

function createExhibitPosterTexture(item: WorkshopExhibit): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 576;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, 1024, 576);
  grad.addColorStop(0, "#10121c");
  grad.addColorStop(0.55, "#161a29");
  grad.addColorStop(1, "#0d0f17");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 576);

  ctx.strokeStyle = "rgba(255,255,255,0.05)";
  ctx.lineWidth = 1;
  for (let gx = 48; gx < 1024; gx += 48) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, 576);
    ctx.stroke();
  }
  for (let gy = 48; gy < 576; gy += 48) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(1024, gy);
    ctx.stroke();
  }

  ctx.fillStyle = item.accent;
  ctx.fillRect(68, 72, 10, 432);

  ctx.fillStyle = item.accent;
  ctx.font = "bold 24px monospace";
  ctx.textAlign = "left";
  ctx.fillText(item.category.toUpperCase() + " // PRN ARCHIVE", 104, 114);

  ctx.fillStyle = "#ffffff";
  ctx.font = "900 78px Arial";
  ctx.fillText(item.title, 104, 212, 840);

  ctx.fillStyle = "#dad9ea";
  ctx.font = "500 32px Arial";
  wrapText(ctx, item.tagline, 104, 282, 820, 44, 3);

  let chipX = 104;
  ctx.font = "bold 22px monospace";
  for (const tag of item.tags.slice(0, 4)) {
    const text = tag.toUpperCase();
    const w = Math.max(96, ctx.measureText(text).width + 34);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(chipX, 424, w, 44);
    ctx.strokeStyle = item.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(chipX, 424, w, 44);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(text, chipX + 17, 453);
    chipX += w + 14;
  }

  ctx.fillStyle = item.accent;
  ctx.font = "bold 22px monospace";
  ctx.fillText(item.domain, 104, 514, 840);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

interface InteractiveBayConfig {
  exhibits: WorkshopExhibit[];
  leftHeading: (item: WorkshopExhibit) => string;
  leftLines: (item: WorkshopExhibit) => string[];
  rightHeading: (item: WorkshopExhibit) => string;
  rightLines: (item: WorkshopExhibit) => string[];
  wingTopBg: string;
  wingBottomBg: string;
  footerBg: string;
  arrowBg: string;
  arrowFg: string;
}

function attachInteractiveWall(
  stop: RallyStop,
  config: InteractiveBayConfig,
  manager?: THREE.LoadingManager,
  setCloseUp?: (close: boolean) => void
): ShowcaseController {
  const { root, label, panel } = stop;
  const eye = root.localToWorld(new THREE.Vector3(0, 3.89, 10.3));
  const target = root.localToWorld(new THREE.Vector3(0, 2.86, -2.44));
  const controls = new Map<THREE.Object3D, () => void>();
  const loader = new THREE.TextureLoader(manager);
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
  let exhibit = 0;
  const listeners = new Set<(item: WorkshopExhibit, index: number, total: number) => void>();

  function select(index: number) {
    exhibit = wrap(index, config.exhibits.length);
    const current = config.exhibits[exhibit];

    const key = current.image ?? `card:${current.id}`;
    let texture = slides.get(key);
    if (!texture) {
      if (current.image) {
        texture = loader.load(current.image);
        texture.colorSpace = THREE.SRGBColorSpace;
      } else {
        texture = createExhibitPosterTexture(current);
      }
      slides.set(key, texture);
    }
    screen.material.map = texture;

    wings.forEach(({ ctx, texture: wingTex }, i) => {
      const { width, height } = ctx.canvas;
      const next = config.exhibits[wrap(exhibit + (i ? 1 : -1), config.exhibits.length)];
      ctx.fillStyle = config.wingTopBg;
      ctx.fillRect(0, 0, width, height);
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffc045";
      ctx.font = "bold 20px monospace";
      ctx.fillText(i ? config.rightHeading(current) : config.leftHeading(current), width / 2, 29);
      ctx.fillStyle = "#fff4dc";
      ctx.font = "bold 21px Arial";
      const lines = i ? config.rightLines(current) : config.leftLines(current);
      lines.slice(0, 2).forEach((line, j) => ctx.fillText(line, width / 2, 65 + j * 30, width - 18));
      ctx.fillStyle = config.wingBottomBg;
      ctx.fillRect(0, 123, width, height - 123);
      ctx.fillStyle = "#fff4dc";
      ctx.font = "bold 25px Arial";
      next.sign.split("\n").slice(0, 2).forEach((line, j) => ctx.fillText(line, width / 2, 160 + j * 30, width - 14));
      ctx.fillStyle = "#ffc045";
      ctx.font = "bold 70px Arial";
      ctx.fillText(i ? "→" : "←", width / 2, 265);
      wingTex.needsUpdate = true;
    });

    const { ctx, texture: footerTexture } = footer;
    const { width, height } = ctx.canvas;
    ctx.fillStyle = config.footerBg;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#fff4dc";
    ctx.textAlign = "center";
    ctx.font = "bold 32px Arial";
    ctx.fillText(current.title, width / 2, 34, width - 180);
    ctx.fillStyle = "#ffc045";
    ctx.font = "21px Arial";
    ctx.fillText(current.domain, width / 2, 69, width - 185);
    footerTexture.needsUpdate = true;

    dots.forEach((dot, i) => {
      dot.position.x = (i - (config.exhibits.length - 1) / 2) * 0.24;
      dot.material.color.setHex(i === exhibit ? gold : 0x797988);
    });
    for (const listener of listeners) listener(current, exhibit, config.exhibits.length);
  }

  const dots = Array.from({ length: config.exhibits.length }, (_, i) => {
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.075, 16), new THREE.MeshBasicMaterial());
    dot.position.set(0, 4.38, -2.31);
    root.add(dot);
    controls.set(dot, () => select(i));
    return dot;
  });
  for (const dir of [-1, 1]) {
    const arrow = label(dir < 0 ? "‹" : "›", dir * 2.57, 0.58, -2.28, 0.65, 0.64, config.arrowBg, config.arrowFg);
    controls.set(arrow, () => select(exhibit + dir));
  }
  controls.set(screen, () => select(exhibit + 1));
  select(0);
  stop.finish();

  return {
    root,
    eye,
    target,
    getCurrent() { return { item: config.exhibits[exhibit], index: exhibit, total: config.exhibits.length }; },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    navigate(direction) { select(exhibit + direction); },
    pick(ray) {
      for (const hit of ray.intersectObjects([...controls.keys()], false)) {
        if (hit.object.visible) return controls.get(hit.object);
      }
    },
    setCloseUp,
    dispose() {
      listeners.clear();
      slides.forEach(texture => texture.dispose());
      stop.dispose();
    },
  };
}

export function createProjectWorkshop(scene: THREE.Scene, obstacles: ObstacleOBB[], manager?: THREE.LoadingManager): ShowcaseController {
  const stop = createStop(scene, obstacles, "projects", 0.12);
  const { box, label, checks, tyres, collider } = stop;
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
  }
  box(0, 2.53, -2.51, 5.97, 3.7, 0.34, 0x171825, 0.08);
  collider(0, -4.35, 11.94, 4.26);

  return attachInteractiveWall(stop, {
    exhibits: WORKSHOP_EXHIBITS,
    leftHeading: () => "STACK",
    leftLines: item => item.tags.slice(0, 2),
    rightHeading: () => "TYPE",
    rightLines: item => [item.category.toUpperCase(), item.demo ? "LIVE + REPO" : "OPEN SOURCE"],
    wingTopBg: "#202536",
    wingBottomBg: "#344865",
    footerBg: "#191a28",
    arrowBg: "#ffbc34",
    arrowFg: "#282434",
  }, manager);
}

const WORK_EXHIBITS: WorkshopExhibit[] = PRODUCTS.map((p, i) => ({
  id: p.id,
  title: p.name,
  sign: p.name,
  domain: (p.demo || p.github).replace(/^https?:\/\//, "").replace(/\/$/, ""),
  category: p.category,
  tagline: p.summary,
  tags: [p.number, "Flagship", p.accentBadge],
  image: p.image,
  command: p.command,
  github: p.github,
  demo: p.demo,
  accent: ["#4ade80", "#f43f5e", "#a78bfa"][i % 3],
}));

export function createWorkShowcase(scene: THREE.Scene, obstacles: ObstacleOBB[], manager?: THREE.LoadingManager): ShowcaseController {
  const stop = createStop(scene, obstacles, "work", -0.04);
  const { box, part, label, checks, tyres, rod, collider } = stop;
  const serviceTint = 0x762e3b;

  // Crimson & gold rally service park canopy, tiled forecourt, drawered tool chests & flagship telemetry bay.
  box(0, 0.02, -3.55, 12.6, 0.2, 7.6, 0x454556, 0.07);
  for (const s of [-1, 1]) {
    box(3.17 * s, 0.13, -3.55, 0.085, 0.014, 7.45, ivory);
    box(5.85 * s, 0.13, -3.55, 0.21, 0.018, 7.45, red);
    checks(s * 4.47, 4.98, -2.23, 0.24, 10, 3);
    box(s * 5.81, 2.39, -2.53, 0.34, 4.52, 0.51, gold, 0.065);
    box(s * 3.07, 2.39, -2.52, 0.15, 4.52, 0.31, silver);
    box(s * 4.41, 2.57, -2.53, 2.44, 3.85, 0.31, serviceTint, 0.06);
    for (let i = 0; i < 4; i++) {
      box(s * 4.4, 0.38 + i * 0.28, -2.22, 2.29, 0.25, 0.46, red);
      box(s * 4.4, 0.46 + i * 0.28, -1.976, 1.74, 0.045, 0.04, silver);
    }
    box(s * 4.4, 1.46, -2.21, 2.4, 0.11, 0.56, gold);
    box(s * 4.41, 4.36, -2.31, 2.1, 0.09, 0.11, 0xffecb6);
    tyres(5.45 * s, -1.1, s > 0 ? 3 : 4, 0.12);
    const roof = new THREE.CylinderGeometry(0.23, 3.95, 1.42, 4, 1, false, Math.PI / 4);
    part(roof.scale(1.02, 1, 0.84), red, s * 2.85, 6.22, -4.49);
    box(s * 2.85, 6.96, -4.49, 0.46, 0.14, 0.4, ivory, 0.05);
    rod([s * 5.65, 4.45, -2.35], [s * 5.65, 5.4, -2.35], 0.08, ivory);
  }
  box(0, 2.5, -4.51, 11.69, 4.86, 3.84, ink, 0.09);
  box(0, 4.98, -4.49, 12.18, 0.84, 4.47, red, 0.13);
  box(0, 5.44, -4.49, 12.36, 0.17, 4.58, gold, 0.07);
  label("WORK", 0, 4.99, -2.23, 6.1, 0.84, "#b82722");
  box(0, 2.53, -2.51, 5.97, 3.7, 0.34, 0x171825, 0.08);
  tyres(-4.4, -0.36, 2, 0.1);
  collider(0, -4.35, 11.94, 4.4);

  return attachInteractiveWall(stop, {
    exhibits: WORK_EXHIBITS,
    leftHeading: () => "INSTALL",
    leftLines: item => [item.tags[2] ?? "FLAGSHIP", item.command ?? "OPEN SOURCE"],
    rightHeading: () => "FLAGSHIP",
    rightLines: item => [item.category, item.demo ? "LIVE DEMO" : "GITHUB REPO"],
    wingTopBg: "#2a1622",
    wingBottomBg: "#572635",
    footerBg: "#1e121a",
    arrowBg: "#ffbc34",
    arrowFg: "#281820",
  }, manager);
}
