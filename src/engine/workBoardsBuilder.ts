import * as THREE from "three";
import type { ObstacleOBB, WorkProductId } from "../types/arena.ts";

export const WORK_POS = { x: 64, z: 38 };
export const WORK_HEADING = (-3 * Math.PI) / 4;

interface BoardSpec {
  id: WorkProductId;
  title: string;
  subtitle: string;
  accentHex: number;
  accentCss: string;
  lx: number;
  lz: number;
  yawOffset: number;
  width: number;
  height: number;
}

const BOARD_SPECS: BoardSpec[] = [
  {
    id: "privacy68",
    title: "PRIVACY68",
    subtitle: "EDGE-NATIVE AI VOICE ASSISTANT",
    accentHex: 0x10b981,
    accentCss: "#10b981",
    lx: -9.6,
    lz: -0.2,
    yawOffset: 0.20,
    width: 8.2,
    height: 4.9,
  },
  {
    id: "web66",
    title: "WEB66",
    subtitle: "AST VISUALIZER & ARCHITECTURE RADAR",
    accentHex: 0x38bdf8,
    accentCss: "#38bdf8",
    lx: 0,
    lz: -2.0,
    yawOffset: 0,
    width: 8.8,
    height: 5.2,
  },
  {
    id: "code68",
    title: "CODE68",
    subtitle: "AUTONOMOUS AI CODING AGENT",
    accentHex: 0xf59e0b,
    accentCss: "#f59e0b",
    lx: 9.6,
    lz: -0.2,
    yawOffset: -0.20,
    width: 8.2,
    height: 4.9,
  },
];

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function createWorkScreenTexture(spec: BoardSpec): THREE.CanvasTexture {
  const w = 1024;
  const h = 640;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  // Dark showroom glass backdrop
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#0b101b");
  bg.addColorStop(1, "#121a2b");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle architectural dot grid
  ctx.fillStyle = "rgba(148, 163, 184, 0.12)";
  for (let gx = 32; gx < w; gx += 32) {
    for (let gy = 96; gy < h - 32; gy += 32) {
      ctx.fillRect(gx, gy, 2, 2);
    }
  }

  // Top chrome header bar
  ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
  ctx.fillRect(0, 0, w, 78);
  ctx.fillStyle = spec.accentCss;
  ctx.fillRect(0, 75, w, 3);

  // Window control dots
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(36 + i * 22, 39, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = i === 0 ? "#ef4444" : i === 1 ? "#f59e0b" : "#10b981";
    ctx.fill();
  }

  ctx.fillStyle = "#f8fafc";
  ctx.font = "900 30px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(spec.title, 122, 39);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "600 18px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(`// ${spec.subtitle}`, 296, 40);

  // Status pill on top-right
  const statusText =
    spec.id === "privacy68"
      ? "● 100% LOCAL SILICON"
      : spec.id === "web66"
      ? "● LIVE AST RADAR"
      : "● SANDBOX AGENT READY";
  drawRoundedRect(ctx, w - 278, 20, 250, 38, 10);
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.fill();
  ctx.strokeStyle = spec.accentCss;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = spec.accentCss;
  ctx.font = "700 16px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.fillText(statusText, w - 153, 40);

  if (spec.id === "web66") {
    // Left canvas: 3D celestial orbit architecture graph
    drawRoundedRect(ctx, 34, 106, 616, 424, 16);
    ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
    ctx.lineWidth = 2;
    ctx.stroke();

    const cx = 342;
    const cy = 318;
    const radii = [74, 134, 194];
    ctx.save();
    for (const r of radii) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.setLineDash([6, 8]);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.28)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();

    const nodes = [
      { label: "physics.ts", angle: -0.55, r: 134, col: "#38bdf8" },
      { label: "world.ts", angle: 0.72, r: 194, col: "#818cf8" },
      { label: "store.ts", angle: 2.1, r: 134, col: "#34d399" },
      { label: "carRig.ts", angle: 3.1, r: 194, col: "#38bdf8" },
      { label: "HUD.tsx", angle: -2.05, r: 134, col: "#f472b6" },
    ];
    for (const n of nodes) {
      const nx = cx + Math.cos(n.angle) * n.r;
      const ny = cy + Math.sin(n.angle) * n.r;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(nx, ny);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.38)";
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(nx, ny, 16, 0, Math.PI * 2);
      ctx.fillStyle = n.col;
      ctx.fill();
      ctx.strokeStyle = "#0b101b";
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = "#e2e8f0";
      ctx.font = "700 16px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillText(n.label, nx, ny + 31);
    }

    // Center core node
    ctx.beginPath();
    ctx.arc(cx, cy, 32, 0, Math.PI * 2);
    ctx.fillStyle = "#38bdf8";
    ctx.fill();
    ctx.fillStyle = "#0b101b";
    ctx.font = "900 16px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("App.tsx", cx, cy + 1);

    // Right inspector cards
    drawRoundedRect(ctx, 672, 106, 318, 424, 16);
    ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
    ctx.fill();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#38bdf8";
    ctx.font = "700 18px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("ARCHITECTURE RADAR", 698, 146);

    const stats = [
      ["AST MODULES", "48 FILES"],
      ["CALL EDGES", "112 LINKS"],
      ["CIRCULAR DEPS", "0 FOUND"],
      ["RENDER MODE", "WEBGL 3D"],
    ];
    stats.forEach(([k, v], i) => {
      const sy = 192 + i * 74;
      drawRoundedRect(ctx, 696, sy, 270, 56, 10);
      ctx.fillStyle = "rgba(30, 41, 59, 0.75)";
      ctx.fill();
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 14px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(k, 712, sy + 20);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "800 19px Inter, system-ui, sans-serif";
      ctx.fillText(v, 712, sy + 42);
    });
  } else if (spec.id === "privacy68") {
    // Live audio waveform panel
    drawRoundedRect(ctx, 36, 106, w - 72, 212, 16);
    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.fill();
    ctx.strokeStyle = "rgba(16, 185, 129, 0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#10b981";
    ctx.font = "700 18px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("LIVE ON-DEVICE VOICE SPECTRUM · ZERO CLOUD TELEMETRY", 64, 142);

    const bars = 38;
    const startX = 64;
    const barW = 14;
    const gap = 9;
    const midY = 236;
    for (let i = 0; i < bars; i++) {
      const amp = 18 + Math.abs(Math.sin(i * 0.48) * Math.cos(i * 0.21)) * 78;
      ctx.fillStyle = i % 3 === 0 ? "#34d399" : "#10b981";
      drawRoundedRect(ctx, startX + i * (barW + gap), midY - amp * 0.5, barW, amp, 5);
      ctx.fill();
    }

    // Pipeline diagram row
    const steps = ["01 MIC INPUT", "02 WHISPER NPU", "03 LOCAL LLM", "04 DESKTOP CMD"];
    steps.forEach((label, idx) => {
      const bx = 36 + idx * 246;
      drawRoundedRect(ctx, bx, 344, 214, 72, 12);
      ctx.fillStyle = "rgba(16, 185, 129, 0.14)";
      ctx.fill();
      ctx.strokeStyle = "#10b981";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#ecfdf5";
      ctx.font = "800 18px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillText(label, bx + 107, 381);

      if (idx < steps.length - 1) {
        ctx.fillStyle = "#34d399";
        ctx.font = "900 22px monospace";
        ctx.fillText("→", bx + 230, 381);
      }
    });

    // Transcript execution card
    drawRoundedRect(ctx, 36, 438, w - 72, 92, 14);
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fill();
    ctx.textAlign = "left";
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 22px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText('> "Compile project and verify ramp physics"', 64, 472);
    ctx.fillStyle = "#34d399";
    ctx.font = "600 18px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("✓ Executed locally in 42ms · Device Neural Engine · Offline Safe", 64, 506);
  } else {
    // CODE68: Split AST Diff + Autonomous Verification Runner
    drawRoundedRect(ctx, 36, 106, 476, 424, 16);
    ctx.fillStyle = "rgba(15, 23, 42, 0.84)";
    ctx.fill();
    ctx.strokeStyle = "rgba(245, 158, 11, 0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#fbbf24";
    ctx.font = "700 18px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("AST DIFF · engine/carPhysics.ts", 60, 144);

    const diffLines = [
      { c: "#94a3b8", t: "  export function resolveHull(car) {" },
      { c: "#f87171", t: "-   if (hit && prevY < hit.y - 0.52)" },
      { c: "#34d399", t: "+   if (!wasOnRamp) resolveSatOBB(car);" },
      { c: "#34d399", t: "+   else state.vy = vel.dot(slope);" },
      { c: "#94a3b8", t: "    stepGravityArc(car, dt);" },
      { c: "#94a3b8", t: "  }" },
    ];
    diffLines.forEach((line, i) => {
      const ly = 200 + i * 50;
      if (line.t.startsWith("+")) {
        ctx.fillStyle = "rgba(16, 185, 129, 0.14)";
        ctx.fillRect(52, ly - 18, 444, 36);
      } else if (line.t.startsWith("-")) {
        ctx.fillStyle = "rgba(239, 68, 68, 0.14)";
        ctx.fillRect(52, ly - 18, 444, 36);
      }
      ctx.fillStyle = line.c;
      ctx.font = "600 17px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(line.t, 60, ly);
    });

    // Right terminal execution pane
    drawRoundedRect(ctx, 532, 106, 456, 424, 16);
    ctx.fillStyle = "#080c14";
    ctx.fill();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 18px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("SANDBOX RUNNER · LOG", 558, 144);

    const logs = [
      { tag: "AST", msg: "Indexed 49 modules & call graph", ok: true },
      { tag: "EDIT", msg: "Patched SAT ramp wall solver", ok: true },
      { tag: "TYPE", msg: "tsc --noEmit · 0 errors", ok: true },
      { tag: "SIM", msg: "6/6 physics invariants PASS", ok: true },
      { tag: "LIVE", msg: "Headless WebGL check · PASS", ok: true },
    ];
    logs.forEach((item, i) => {
      const ly = 200 + i * 60;
      drawRoundedRect(ctx, 558, ly - 20, 64, 30, 6);
      ctx.fillStyle = "rgba(245, 158, 11, 0.2)";
      ctx.fill();
      ctx.fillStyle = "#fbbf24";
      ctx.font = "800 14px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillText(item.tag, 590, ly - 4);

      ctx.textAlign = "left";
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "600 17px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(item.msg, 636, ly - 4);
    });
  }

  // Bottom action & metric strip on every board
  ctx.fillStyle = "rgba(15, 23, 42, 0.94)";
  ctx.fillRect(0, h - 84, w, 84);
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.fillRect(0, h - 84, w, 2);

  ctx.textAlign = "left";
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "600 16px Inter, system-ui, sans-serif";
  const bottomDesc =
    spec.id === "web66"
      ? "Turns raw codebases into living, explorable 3D celestial orbit graphs."
      : spec.id === "privacy68"
      ? "100% local, zero-telemetry desktop speech automation on device silicon."
      : "Cloud reasoning meets sandboxed local AST execution and terminal tooling.";
  ctx.fillText(bottomDesc, 36, h - 42);

  ctx.textAlign = "right";
  ctx.fillStyle = spec.accentCss;
  ctx.font = "800 17px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("CLICK BOARD TO INSPECT ↗", w - 36, h - 42);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createWorkPlazaTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, 1024, 512);
  ctx.fillStyle = "rgba(236, 239, 243, 0.90)";
  ctx.fillRect(14, 14, 996, 484);

  ctx.strokeStyle = "rgba(15, 23, 42, 0.16)";
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, 996, 484);

  // Corner L brackets
  ctx.strokeStyle = "rgba(15, 23, 42, 0.42)";
  ctx.lineWidth = 6;
  const b = 34;
  ctx.beginPath();
  ctx.moveTo(14, 14 + b); ctx.lineTo(14, 14); ctx.lineTo(14 + b, 14);
  ctx.moveTo(1010 - b, 14); ctx.lineTo(1010, 14); ctx.lineTo(1010, 14 + b);
  ctx.moveTo(14, 498 - b); ctx.lineTo(14, 498); ctx.lineTo(14 + b, 498);
  ctx.moveTo(1010 - b, 498); ctx.lineTo(1010, 498); ctx.lineTo(1010, 498 - b);
  ctx.stroke();

  // Front gallery entry label
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(312, 434, 400, 46);
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(312, 434, 10, 46);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "800 20px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("07 // WORK AREA · PRODUCT BOARDS", 516, 458);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export interface WorkBoardsHandle {
  boardScreens: THREE.Object3D[];
  highlightBoard: (activeId: WorkProductId | null) => void;
}

export function buildWorkBoardsShowcase(obstacles: ObstacleOBB[], parent: THREE.Group): WorkBoardsHandle {
  const workGroup = new THREE.Group();
  workGroup.position.set(WORK_POS.x, 0, WORK_POS.z);
  workGroup.rotation.y = WORK_HEADING;

  // 1. Drivable Work Gallery Plaza Pad extending forward (+Z) in front of the boards
  const plazaW = 31.5;
  const plazaD = 16.5;
  const plazaGeo = new THREE.PlaneGeometry(plazaW, plazaD);
  plazaGeo.rotateX(-Math.PI / 2);
  const plazaMat = new THREE.MeshBasicMaterial({
    map: createWorkPlazaTexture(),
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const plazaMesh = new THREE.Mesh(plazaGeo, plazaMat);
  plazaMesh.position.set(0, 0.008, 3.8);
  plazaMesh.renderOrder = 1;
  workGroup.add(plazaMesh);

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.36,
    metalness: 0.55,
  });
  const bezelMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.42,
    metalness: 0.48,
  });

  const boardScreens: THREE.Object3D[] = [];
  const trimById: Partial<Record<WorkProductId, THREE.MeshBasicMaterial>> = {};

  const cosH = Math.cos(WORK_HEADING);
  const sinH = Math.sin(WORK_HEADING);

  for (const spec of BOARD_SPECS) {
    const unit = new THREE.Group();
    unit.position.set(spec.lx, 0, spec.lz);
    unit.rotation.y = spec.yawOffset;

    // Solid steel plinth base
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(spec.width + 0.5, 0.44, 1.32), frameMat);
    plinth.position.set(0, 0.22, 0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    unit.add(plinth);

    // Twin structural H-pillars
    const legGeo = new THREE.BoxGeometry(0.36, 2.2, 0.46);
    for (const sx of [-spec.width * 0.34, spec.width * 0.34]) {
      const leg = new THREE.Mesh(legGeo, frameMat);
      leg.position.set(sx, 1.15, -0.18);
      leg.castShadow = true;
      unit.add(leg);
    }

    // Tilted backlit display housing
    const screenPivot = new THREE.Group();
    screenPivot.position.set(0, 0.8 + spec.height * 0.5, 0.05);
    screenPivot.rotation.x = -0.24;

    const housing = new THREE.Mesh(new THREE.BoxGeometry(spec.width + 0.34, spec.height + 0.34, 0.26), bezelMat);
    housing.castShadow = true;
    screenPivot.add(housing);

    const trimMat = new THREE.MeshBasicMaterial({
      color: spec.accentHex,
      transparent: true,
      opacity: spec.id === "web66" ? 0.95 : 0.45,
    });
    trimById[spec.id] = trimMat;
    const topStrip = new THREE.Mesh(new THREE.BoxGeometry(spec.width + 0.38, 0.11, 0.29), trimMat);
    topStrip.position.set(0, spec.height * 0.5 + 0.14, 0);
    screenPivot.add(topStrip);

    const tex = createWorkScreenTexture(spec);
    const screenMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: 0xffffff,
      emissiveIntensity: 0.44,
      roughness: 0.28,
      metalness: 0.08,
    });
    const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(spec.width, spec.height), screenMat);
    screenMesh.position.set(0, 0, 0.14);
    screenMesh.userData.workProductId = spec.id;
    screenPivot.add(screenMesh);
    boardScreens.push(screenMesh);

    unit.add(screenPivot);
    workGroup.add(unit);

    // Solid plinth obstacle in world coordinates so cars bounce cleanly off every board structure
    obstacles.push({
      x: WORK_POS.x + spec.lx * cosH + spec.lz * sinH,
      z: WORK_POS.z - spec.lx * sinH + spec.lz * cosH,
      heading: WORK_HEADING + spec.yawOffset,
      hx: (spec.width + 0.5) * 0.5,
      hz: 0.72,
      active: true,
    });
  }

  // Soft AI keep-out envelope along the curved boards wall so Chase AI stays clear of pillars
  const aiBackLz = -1.1;
  obstacles.push({
    x: WORK_POS.x + aiBackLz * sinH,
    z: WORK_POS.z + aiBackLz * cosH,
    heading: WORK_HEADING,
    hx: 14.5,
    hz: 2.3,
    active: true,
    aiKeepOut: true,
  });

  parent.add(workGroup);

  return {
    boardScreens,
    highlightBoard(activeId) {
      for (const spec of BOARD_SPECS) {
        const m = trimById[spec.id];
        if (!m) continue;
        m.opacity = spec.id === activeId ? 1.0 : 0.32;
      }
    },
  };
}
