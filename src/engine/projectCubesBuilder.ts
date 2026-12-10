import * as THREE from "three";
import type { ObstacleOBB, ProjectCubeId } from "../types/arena.ts";

export const CUBES_POS = { x: -84, z: 10 };
export const CUBES_HEADING = (-3 * Math.PI) / 4;

interface CubeProjectSpec {
  id: ProjectCubeId;
  num: string;
  title: string;
  category: string;
  summary: string;
  stack: string[];
  metricA: [string, string];
  metricB: [string, string];
  features: string[];
  accentHex: number;
  accentCss: string;
  lx: number;
  lz: number;
}

const CUBE_SPECS: CubeProjectSpec[] = [
  {
    id: "web66",
    num: "01",
    title: "WEB66",
    category: "AST VISUALIZER & RADAR",
    summary: "Turns raw codebases into living 3D celestial orbit dependency graphs.",
    stack: ["TypeScript", "Three.js", "AST"],
    metricA: ["MODULES", "48 FILES"],
    metricB: ["CYCLES", "0 FOUND"],
    features: ["3D orbit dependency graph", "Real-time symbol call edges", "Interactive complexity audit"],
    accentHex: 0x38bdf8,
    accentCss: "#38bdf8",
    lx: -6.8,
    lz: -5.4,
  },
  {
    id: "privacy68",
    num: "02",
    title: "PRIVACY68",
    category: "EDGE AI VOICE ASSISTANT",
    summary: "100% local, zero-telemetry desktop voice automation on device silicon.",
    stack: ["Rust", "Whisper", "Local LLM"],
    metricA: ["LATENCY", "42ms LOCAL"],
    metricB: ["CLOUD I/O", "0 BYTES"],
    features: ["On-device Whisper NPU", "Private local intent router", "Offline OS command tools"],
    accentHex: 0x10b981,
    accentCss: "#10b981",
    lx: 6.8,
    lz: -5.4,
  },
  {
    id: "code68",
    num: "03",
    title: "CODE68",
    category: "AUTONOMOUS CODING AGENT",
    summary: "Cloud reasoning meets sandboxed local AST execution and terminal tooling.",
    stack: ["Python", "FastAPI", "Sandbox"],
    metricA: ["ENGINE", "MULTI-AST"],
    metricB: ["CHECKS", "TYPE + E2E"],
    features: ["Deterministic AST diffs", "Sandboxed shell runner", "Automated build checks"],
    accentHex: 0xf59e0b,
    accentCss: "#f59e0b",
    lx: -6.8,
    lz: 5.4,
  },
  {
    id: "driftfolio",
    num: "04",
    title: "DRIFT 3D",
    category: "INTERACTIVE GT-R ARENA",
    summary: "Custom WebGL showcase with 60Hz Pacejka drift physics and 6 vehicles.",
    stack: ["React 19", "Three.js", "Tailwind"],
    metricA: ["PHYSICS", "60Hz SAT"],
    metricB: ["VEHICLES", "6 DRIVABLE"],
    features: ["Parabolic 3D stunt ramp", "Smashable 3D typography", "Live AI tandem chaser"],
    accentHex: 0xef4444,
    accentCss: "#ef4444",
    lx: 6.8,
    lz: 5.4,
  },
];

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  lineH: number
): void {
  const words = text.split(" ");
  let line = "";
  let cy = y;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, cy);
      line = w;
      cy += lineH;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, cy);
}

function createOverviewFaceTexture(spec: CubeProjectSpec): THREE.CanvasTexture {
  const s = 512;
  const canvas = document.createElement("canvas");
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#0f1522";
  ctx.fillRect(0, 0, s, s);

  // Subtle architectural grid lines
  ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
  ctx.lineWidth = 2;
  for (let i = 64; i < s; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0); ctx.lineTo(i, s);
    ctx.moveTo(0, i); ctx.lineTo(s, i);
    ctx.stroke();
  }

  // Accent header strip
  ctx.fillStyle = spec.accentCss;
  ctx.fillRect(0, 0, s, 14);
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 28, s - 36, s - 46);

  ctx.textAlign = "left";
  ctx.fillStyle = spec.accentCss;
  ctx.font = "800 22px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(`PROJECT // ${spec.num}`, 40, 74);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "700 18px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(spec.category, 40, 108);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "900 56px Inter, system-ui, sans-serif";
  ctx.fillText(spec.title, 40, 178);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = "500 24px Inter, system-ui, sans-serif";
  wrapCanvasText(ctx, spec.summary, 40, 232, s - 80, 32);

  // Stack pills
  let sx = 40;
  for (const tag of spec.stack) {
    ctx.font = "700 19px ui-monospace, SFMono-Regular, Menlo, monospace";
    const tw = ctx.measureText(tag).width + 26;
    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    ctx.fillRect(sx, 344, tw, 40);
    ctx.strokeStyle = spec.accentCss;
    ctx.lineWidth = 2;
    ctx.strokeRect(sx, 344, tw, 40);
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(tag, sx + 13, 371);
    sx += tw + 12;
  }

  // Metric pair row
  [spec.metricA, spec.metricB].forEach(([k, v], i) => {
    const mx = 40 + i * 222;
    ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
    ctx.fillRect(mx, 406, 204, 68);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 15px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(k, mx + 14, 430);
    ctx.fillStyle = spec.accentCss;
    ctx.font = "900 22px Inter, system-ui, sans-serif";
    ctx.fillText(v, mx + 14, 460);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createSpecsFaceTexture(spec: CubeProjectSpec): THREE.CanvasTexture {
  const s = 512;
  const canvas = document.createElement("canvas");
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#141c2c";
  ctx.fillRect(0, 0, s, s);

  ctx.fillStyle = spec.accentCss;
  ctx.fillRect(0, 0, s, 14);
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 28, s - 36, s - 46);

  ctx.textAlign = "left";
  ctx.fillStyle = spec.accentCss;
  ctx.font = "800 20px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(`${spec.title} // KEY CAPABILITIES`, 40, 74);

  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(40, 96, s - 80, 2);

  spec.features.forEach((feat, idx) => {
    const fy = 148 + idx * 92;
    ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
    ctx.fillRect(40, fy - 34, s - 80, 68);
    ctx.fillStyle = spec.accentCss;
    ctx.fillRect(40, fy - 34, 8, 68);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 22px Inter, system-ui, sans-serif";
    ctx.fillText(feat, 66, fy + 8);
  });

  ctx.fillStyle = spec.accentCss;
  ctx.font = "800 18px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("STATUS: SHIPPED · CLICK TO INSPECT ↗", 40, 460);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createCubeTopTexture(spec: CubeProjectSpec): THREE.CanvasTexture {
  const s = 512;
  const canvas = document.createElement("canvas");
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#0c111c";
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = spec.accentCss;
  ctx.lineWidth = 10;
  ctx.strokeRect(20, 20, s - 40, s - 40);

  ctx.textAlign = "center";
  ctx.fillStyle = spec.accentCss;
  ctx.font = "800 32px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(`PROJECT ${spec.num}`, s / 2, 130);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "900 72px Inter, system-ui, sans-serif";
  ctx.fillText(spec.title, s / 2, 265);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "700 24px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(spec.stack.join(" · "), s / 2, 350);

  ctx.fillStyle = spec.accentCss;
  ctx.fillRect(156, 404, 200, 12);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createCubesCourtyardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 768;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, 1024, 768);
  ctx.fillStyle = "rgba(236, 239, 243, 0.90)";
  ctx.fillRect(14, 14, 996, 740);

  ctx.strokeStyle = "rgba(15, 23, 42, 0.16)";
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, 996, 740);

  // Inner courtyard cross-aisle markings
  ctx.strokeStyle = "rgba(15, 23, 42, 0.10)";
  ctx.setLineDash([12, 12]);
  ctx.beginPath();
  ctx.moveTo(512, 48); ctx.lineTo(512, 680);
  ctx.moveTo(48, 384); ctx.lineTo(976, 384);
  ctx.stroke();
  ctx.setLineDash([]);

  // Corner L brackets
  ctx.strokeStyle = "rgba(15, 23, 42, 0.42)";
  ctx.lineWidth = 6;
  const b = 36;
  ctx.beginPath();
  ctx.moveTo(14, 14 + b); ctx.lineTo(14, 14); ctx.lineTo(14 + b, 14);
  ctx.moveTo(1010 - b, 14); ctx.lineTo(1010, 14); ctx.lineTo(1010, 14 + b);
  ctx.moveTo(14, 754 - b); ctx.lineTo(14, 754); ctx.lineTo(14 + b, 754);
  ctx.moveTo(1010 - b, 754); ctx.lineTo(1010, 754); ctx.lineTo(1010, 754 - b);
  ctx.stroke();

  // Entrance sign strip at front edge
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(292, 696, 440, 46);
  ctx.fillStyle = "#ef4444";
  ctx.fillRect(292, 696, 10, 46);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "800 20px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("08 // PROJECTS · 3D PROJECT CUBES", 516, 720);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export interface ProjectCubesHandle {
  cubeMeshes: THREE.Object3D[];
  highlightCube: (activeId: ProjectCubeId | null) => void;
}

export function buildProjectCubesArea(obstacles: ObstacleOBB[], parent: THREE.Group): ProjectCubesHandle {
  const courtyardGeo = new THREE.PlaneGeometry(31.0, 24.0);
  courtyardGeo.rotateX(-Math.PI / 2);
  const courtyardMat = new THREE.MeshBasicMaterial({
    map: createCubesCourtyardTexture(),
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const courtyard = new THREE.Mesh(courtyardGeo, courtyardMat);
  courtyard.position.set(CUBES_POS.x, 0.008, CUBES_POS.z);
  courtyard.rotation.y = CUBES_HEADING;
  courtyard.renderOrder = 1;
  parent.add(courtyard);

  const cubeMeshes: THREE.Object3D[] = [];
  const collarsById: Partial<Record<ProjectCubeId, THREE.MeshBasicMaterial>> = {};
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.4,
    metalness: 0.5,
  });
  const darkBaseCapMat = new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.7 });

  const cubeSize = 3.55;
  const cosH = Math.cos(CUBES_HEADING);
  const sinH = Math.sin(CUBES_HEADING);

  for (const spec of CUBE_SPECS) {
    const wx = CUBES_POS.x + spec.lx * cosH + spec.lz * sinH;
    const wz = CUBES_POS.z - spec.lx * sinH + spec.lz * cosH;

    // Oriented with world axes (rotation.y = 0) so -X and -Z project at symmetrical 45° angles to camera
    const unit = new THREE.Group();
    unit.position.set(wx, 0, wz);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(cubeSize + 0.34, 0.34, cubeSize + 0.34), plinthMat);
    plinth.position.y = 0.17;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    unit.add(plinth);

    const collarMat = new THREE.MeshBasicMaterial({
      color: spec.accentHex,
      transparent: true,
      opacity: spec.id === "web66" ? 0.95 : 0.42,
    });
    collarsById[spec.id] = collarMat;
    const collar = new THREE.Mesh(new THREE.BoxGeometry(cubeSize + 0.38, 0.09, cubeSize + 0.38), collarMat);
    collar.position.y = 0.36;
    unit.add(collar);

    const overviewTex = createOverviewFaceTexture(spec);
    const specsTex = createSpecsFaceTexture(spec);
    const overviewMat = new THREE.MeshStandardMaterial({
      map: overviewTex,
      emissiveMap: overviewTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.36,
      roughness: 0.32,
      metalness: 0.1,
    });
    const specsMat = new THREE.MeshStandardMaterial({
      map: specsTex,
      emissiveMap: specsTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.36,
      roughness: 0.32,
      metalness: 0.1,
    });

    // [+X, -X, +Y, -Y, +Z, -Z]
    const cubeMatArray: THREE.Material[] = [
      specsMat,
      specsMat,
      darkBaseCapMat,
      darkBaseCapMat,
      overviewMat,
      overviewMat,
    ];
    const cubeMesh = new THREE.Mesh(new THREE.BoxGeometry(cubeSize, cubeSize, cubeSize), cubeMatArray);
    cubeMesh.position.y = 0.34 + cubeSize * 0.5;
    cubeMesh.castShadow = true;
    cubeMesh.receiveShadow = true;
    cubeMesh.userData.projectCubeId = spec.id;
    unit.add(cubeMesh);
    cubeMeshes.push(cubeMesh);

    // Upright top face diamond plaque sized cleanly inside cube bounds (2.42 * sqrt(2) < 3.55)
    const topGeo = new THREE.PlaneGeometry(2.42, 2.42);
    topGeo.rotateX(-Math.PI / 2);
    const topTex = createCubeTopTexture(spec);
    const topMat = new THREE.MeshBasicMaterial({
      map: topTex,
    });
    const topPlate = new THREE.Mesh(topGeo, topMat);
    topPlate.position.y = 0.34 + cubeSize + 0.015;
    topPlate.rotation.y = CUBES_HEADING;
    topPlate.userData.projectCubeId = spec.id;
    unit.add(topPlate);
    cubeMeshes.push(topPlate);

    parent.add(unit);

    // Solid OBB collider so cars bounce realistically off each giant project cube
    obstacles.push({
      x: wx,
      z: wz,
      heading: 0,
      hx: (cubeSize + 0.34) * 0.5,
      hz: (cubeSize + 0.34) * 0.5,
      active: true,
    });
  }

  return {
    cubeMeshes,
    highlightCube(activeId) {
      for (const spec of CUBE_SPECS) {
        const m = collarsById[spec.id];
        if (!m) continue;
        m.opacity = spec.id === activeId ? 1.0 : 0.35;
      }
    },
  };
}
