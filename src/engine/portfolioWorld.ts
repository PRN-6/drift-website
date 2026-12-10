import * as THREE from "three";
import { Font, FontLoader, type FontData } from "three/examples/jsm/loaders/FontLoader.js";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import boldFontData from "../assets/architecturalBoldFont.js";
import type { ArchitecturalFontData } from "../assets/architecturalBoldFont.d.ts";
import type { DynamicLetterBody, FleetCarId, ObstacleOBB, PaddockSlot, RampDef, ZoneDef } from "../types/arena.ts";
import { evalRampProfile } from "./carPhysics.ts";

const LANDMARK_POS = { x: 10, z: 24 };
const LANDMARK_HEADING = (-3 * Math.PI) / 4;

const PADDOCK_POS = { x: -24, z: 15 };
const PADDOCK_HEADING = (-3 * Math.PI) / 4;
const BAY_SPACING = 3.45;

const ABOUT_POS = { x: 31, z: -3 };
const ABOUT_HEADING = (-3 * Math.PI) / 4;
const RAMP_POS = { x: -10, z: 44 };
const RAMP_HEADING = Math.atan2(RAMP_POS.x, RAMP_POS.z);
const RAMP_DEF: RampDef = {
  id: "main-stunt-ramp",
  x: RAMP_POS.x,
  z: RAMP_POS.z,
  heading: RAMP_HEADING,
  halfWidth: 2.9,
  halfLength: 6.5,
  height: 2.45,
};

function createRampDeckTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#141b29";
  ctx.fillRect(0, 0, 512, 1024);

  // Subtle grip crosshatch lines
  ctx.strokeStyle = "rgba(255, 255, 255, 0.045)";
  ctx.lineWidth = 2;
  for (let y = 0; y < 1024; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Outer safety rails & crimson inner trim
  ctx.fillStyle = "#dc2626";
  ctx.fillRect(14, 0, 12, 1024);
  ctx.fillRect(486, 0, 12, 1024);
  ctx.fillStyle = "rgba(248, 250, 252, 0.72)";
  ctx.fillRect(36, 0, 6, 1024);
  ctx.fillRect(470, 0, 6, 1024);

  // Dashed center guide
  ctx.fillStyle = "rgba(248, 250, 252, 0.32)";
  for (let y = 96; y < 860; y += 92) {
    ctx.fillRect(252, y, 8, 48);
  }

  // Sequential launch boost chevrons pointing toward top (v=1 -> canvas y=0)
  for (let i = 0; i < 6; i++) {
    const cy = 890 - i * 138;
    const alpha = 0.28 + i * 0.12;
    ctx.strokeStyle = i >= 4 ? `rgba(220, 38, 38, ${alpha})` : `rgba(248, 250, 252, ${alpha})`;
    ctx.lineWidth = 16;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(132, cy + 44);
    ctx.lineTo(256, cy - 22);
    ctx.lineTo(380, cy + 44);
    ctx.stroke();
  }

  // Hazard launch threshold bar at lip (canvas top = v near 1)
  ctx.save();
  ctx.fillStyle = "#dc2626";
  ctx.fillRect(0, 0, 512, 74);
  ctx.fillStyle = "#f8fafc";
  for (let x = -40; x < 560; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 24, 0);
    ctx.lineTo(x + 4, 74);
    ctx.lineTo(x - 20, 74);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(96, 86, 320, 44);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "900 24px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("LAUNCH // STUNT RAMP", 256, 108);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createLandingPadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, 512, 1024);

  // Subtle landing corridor rails
  ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
  ctx.fillRect(32, 0, 4, 1024);
  ctx.fillRect(476, 0, 4, 1024);

  // Center dotted trajectory line
  ctx.fillStyle = "rgba(220, 38, 38, 0.25)";
  for (let y = 24; y < 980; y += 48) {
    ctx.fillRect(253, y, 6, 22);
  }

  // Distance bars across the 42m pad (+10m, +20m, +30m, +40m from lip)
  const markers = [
    { dist: "+10m", frac: 10 / 44 },
    { dist: "+20m", frac: 20 / 44 },
    { dist: "+30m", frac: 30 / 44 },
    { dist: "+40m", frac: 40 / 44 },
  ];
  for (const m of markers) {
    // Canvas y=1024 is near lip (u=0 -> v=0), canvas y=0 is far +44m
    const py = 1024 - m.frac * 1024;
    ctx.fillStyle = m.dist === "+30m" || m.dist === "+40m" ? "rgba(220, 38, 38, 0.45)" : "rgba(15, 23, 42, 0.32)";
    ctx.fillRect(32, py - 2, 448, 4);

    ctx.fillStyle = "rgba(241, 244, 248, 0.92)";
    ctx.fillRect(190, py - 18, 132, 36);
    ctx.strokeStyle = "rgba(15, 23, 42, 0.28)";
    ctx.lineWidth = 2;
    ctx.strokeRect(190, py - 18, 132, 36);

    ctx.fillStyle = m.dist === "+40m" ? "#dc2626" : "#0f172a";
    ctx.font = "800 22px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(m.dist, 256, py);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createRampTitlePlateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 160;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, 768, 160);
  ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
  ctx.fillRect(16, 20, 736, 120);
  ctx.fillStyle = "#dc2626";
  ctx.fillRect(16, 20, 14, 120);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "700 22px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "left";
  ctx.fillText("04 // FULL THROTTLE LAUNCH", 54, 62);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "900 42px Inter, system-ui, sans-serif";
  ctx.fillText("STUNT RAMP · AIR ZONE", 54, 114);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function buildStuntRampStructure(ramp: RampDef, obstacles: ObstacleOBB[], parent: THREE.Group): void {
  const rampGroup = new THREE.Group();
  rampGroup.position.set(ramp.x, 0, ramp.z);
  rampGroup.rotation.y = ramp.heading;

  const segs = 28;
  const length = ramp.halfLength * 2;
  const width = ramp.halfWidth * 2;

  // 1. Extruded structural wedge along local Z (-halfLength -> +halfLength)
  const wedgeShape = new THREE.Shape();
  wedgeShape.moveTo(-ramp.halfLength, 0);
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const zPos = -ramp.halfLength + u * length;
    const { y } = evalRampProfile(u, ramp.height, length);
    wedgeShape.lineTo(zPos, y);
  }
  wedgeShape.lineTo(ramp.halfLength, 0);
  wedgeShape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(wedgeShape, {
    depth: width,
    bevelEnabled: false,
    curveSegments: segs,
  });
  bodyGeo.translate(0, 0, -ramp.halfWidth);
  bodyGeo.rotateY(-Math.PI / 2);
  bodyGeo.computeVertexNormals();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.42,
    metalness: 0.35,
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  rampGroup.add(bodyMesh);

  // 2. Curved textured drive surface quad strip slightly above wedge top
  const deckVerts: number[] = [];
  const deckUVs: number[] = [];
  const deckIdx: number[] = [];
  const deckHalfW = ramp.halfWidth - 0.14;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const zPos = -ramp.halfLength + u * length;
    const { y } = evalRampProfile(u, ramp.height, length);
    const yLift = y + 0.014;
    deckVerts.push(-deckHalfW, yLift, zPos, deckHalfW, yLift, zPos);
    deckUVs.push(1, u, 0, u);
    if (i < segs) {
      const b = i * 2;
      deckIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute("position", new THREE.Float32BufferAttribute(deckVerts, 3));
  deckGeo.setAttribute("uv", new THREE.Float32BufferAttribute(deckUVs, 2));
  deckGeo.setIndex(deckIdx);
  deckGeo.computeVertexNormals();

  const deckMat = new THREE.MeshStandardMaterial({
    map: createRampDeckTexture(),
    roughness: 0.56,
    metalness: 0.14,
  });
  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  deckMesh.receiveShadow = true;
  rampGroup.add(deckMesh);

  // 3. Left/right steel guide kerbs + crimson launch ribs under lip
  const kerbMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.32,
    metalness: 0.52,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.28,
    metalness: 0.65,
  });

  const strutGeo = new THREE.BoxGeometry(0.18, ramp.height - 0.16, 0.28);
  const strutXPositions = [-ramp.halfWidth + 0.25, 0, ramp.halfWidth - 0.25];
  for (const sx of strutXPositions) {
    const strut = new THREE.Mesh(strutGeo, kerbMat);
    strut.position.set(sx, (ramp.height - 0.16) * 0.5, ramp.halfLength - 0.16);
    strut.castShadow = true;
    rampGroup.add(strut);
  }

  // Stepped side safety rails following ramp curve
  const railSegs = 12;
  for (let i = 0; i < railSegs; i++) {
    const u0 = i / railSegs;
    const u1 = (i + 1) / railSegs;
    const z0 = -ramp.halfLength + u0 * length;
    const z1 = -ramp.halfLength + u1 * length;
    const y0 = evalRampProfile(u0, ramp.height, length).y;
    const y1 = evalRampProfile(u1, ramp.height, length).y;
    const segLen = Math.hypot(z1 - z0, y1 - y0);
    const pitch = Math.atan2(y1 - y0, z1 - z0);
    const segGeo = new THREE.BoxGeometry(0.12, 0.14, segLen + 0.02);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(segGeo, side === -1 ? railMat : kerbMat);
      rail.position.set(side * (ramp.halfWidth - 0.07), (y0 + y1) * 0.5 + 0.08, (z0 + z1) * 0.5);
      rail.rotation.x = -pitch;
      rail.castShadow = true;
      rampGroup.add(rail);
    }
  }

  // 4. Launch lip steel cross-bar & twin corner beacon pylons
  const lipBar = new THREE.Mesh(new THREE.BoxGeometry(width + 0.12, 0.14, 0.22), kerbMat);
  lipBar.position.set(0, ramp.height - 0.04, ramp.halfLength - 0.08);
  rampGroup.add(lipBar);

  const pylonGeo = new THREE.BoxGeometry(0.22, 0.52, 0.22);
  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(pylonGeo, railMat);
    pylon.position.set(side * (ramp.halfWidth + 0.05), ramp.height + 0.18, ramp.halfLength - 0.12);
    pylon.castShadow = true;
    rampGroup.add(pylon);
  }

  // 5. Approach zone placard & far landing distance calibration strip
  const titleGeo = new THREE.PlaneGeometry(5.8, 1.2);
  titleGeo.rotateX(-Math.PI / 2);
  titleGeo.rotateY(Math.PI);
  const titleMat = new THREE.MeshBasicMaterial({
    map: createRampTitlePlateTexture(),
    transparent: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const titlePlate = new THREE.Mesh(titleGeo, titleMat);
  titlePlate.position.set(0, 0.018, -ramp.halfLength - 2.3);
  rampGroup.add(titlePlate);

  const landingLen = 44;
  const landingGeo = new THREE.PlaneGeometry(width + 2.2, landingLen);
  landingGeo.rotateX(-Math.PI / 2);
  landingGeo.rotateY(Math.PI);
  const landingMat = new THREE.MeshBasicMaterial({
    map: createLandingPadTexture(),
    transparent: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const landingPad = new THREE.Mesh(landingGeo, landingMat);
  landingPad.position.set(0, 0.014, ramp.halfLength + landingLen * 0.5);
  rampGroup.add(landingPad);

  parent.add(rampGroup);

  // Soft AI keep-around box covering the tall side/rear half so chase AI routes cleanly around it
  const shiftFwd = 1.3;
  obstacles.push({
    x: ramp.x + Math.sin(ramp.heading) * shiftFwd,
    z: ramp.z + Math.cos(ramp.heading) * shiftFwd,
    heading: ramp.heading,
    hx: 3.3,
    hz: 5.2,
    active: true,
    isRampAvoid: true,
  });
}

interface ExtraCarDef {
  id: Exclude<FleetCarId, "lbworks_gtr">;
  url: string;
  tag: string;
  hx: number;
  hz: number;
}

const EXTRA_CAR_DEFS: ExtraCarDef[] = [
  { id: "audi_r8c", url: "/models/parked_audi_r8c.glb", tag: "AUDI R8C", hx: 0.99, hz: 2.38 },
  { id: "mclaren_650s", url: "/models/parked_mclaren_650s.glb", tag: "650S GT3", hx: 1.04, hz: 2.32 },
  { id: "porsche_992", url: "/models/parked_porsche_992.glb", tag: "992 GT3 R", hx: 1.02, hz: 2.38 },
  { id: "bmw_m4", url: "/models/parked_bmw_m4.glb", tag: "M4 GT3 EVO", hx: 1.02, hz: 2.50 },
  { id: "redbull_rb22", url: "/models/parked_rb22.glb", tag: "REDBULL RB22", hx: 0.96, hz: 2.70 },
];

function localToWorld(origin: { x: number; z: number }, heading: number, lx: number, lz: number): { x: number; z: number } {
  const cosH = Math.cos(heading);
  const sinH = Math.sin(heading);
  return {
    x: origin.x + lx * cosH + lz * sinH,
    z: origin.z - lx * sinH + lz * cosH,
  };
}

function drawPaddockFloorCanvas(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  slots: PaddockSlot[],
  padW: number,
  padD: number,
  carLabelLookup?: Partial<Record<FleetCarId, string>>
): void {
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const pxPerM_X = w / padW;
  const pxPerM_Z = h / padD;
  const cx = w * 0.5;
  const cz = h * 0.5;

  const pad = 14;
  ctx.fillStyle = "rgba(218, 224, 234, 0.90)";
  ctx.fillRect(pad, pad, w - pad * 2, h - pad * 2);

  const innerPadX = pad + 18;
  const innerTop = cz - 3.45 * pxPerM_Z;
  const innerBot = cz + 3.10 * pxPerM_Z;
  ctx.fillStyle = "rgba(32, 38, 48, 0.92)";
  ctx.fillRect(innerPadX, innerTop, w - innerPadX * 2, innerBot - innerTop);

  const halfSpan = slots.length * BAY_SPACING * 0.5;
  for (const s of slots) {
    if (!s.carId) {
      const bayLeft = cx + (s.lx - BAY_SPACING * 0.5) * pxPerM_X + 4;
      const bayW = BAY_SPACING * pxPerM_X - 8;
      ctx.fillStyle = "rgba(16, 185, 129, 0.14)";
      ctx.fillRect(bayLeft, innerTop + 6, bayW, innerBot - innerTop - 12);
      ctx.strokeStyle = "rgba(52, 211, 153, 0.72)";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([10, 7]);
      ctx.strokeRect(bayLeft + 3, innerTop + 10, bayW - 6, innerBot - innerTop - 20);
      ctx.setLineDash([]);

      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(167, 243, 208, 0.90)";
      ctx.font = "700 13px 'JetBrains Mono', monospace";
      ctx.fillText("PARK HERE", cx + s.lx * pxPerM_X, cz - 8);
      ctx.font = "600 11px 'JetBrains Mono', monospace";
      ctx.fillStyle = "rgba(167, 243, 208, 0.68)";
      ctx.fillText("SWAP CAR", cx + s.lx * pxPerM_X, cz + 12);
    }
  }

  ctx.strokeStyle = "rgba(241, 245, 249, 0.78)";
  ctx.lineWidth = 3;
  for (let i = 0; i <= slots.length; i++) {
    const lx = -halfSpan + i * BAY_SPACING;
    const px = cx + lx * pxPerM_X;
    ctx.beginPath();
    ctx.moveTo(px, innerTop + 8);
    ctx.lineTo(px, innerBot - 6);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(225, 42, 32, 0.88)";
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.moveTo(innerPadX, innerBot + 2);
  ctx.lineTo(w - innerPadX, innerBot + 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = "center";
  ctx.font = "700 13px 'JetBrains Mono', monospace";
  for (const s of slots) {
    const px = cx + s.lx * pxPerM_X;
    const label = s.carId
      ? `${s.bayNum} · ${carLabelLookup?.[s.carId] || s.tag}`
      : `${s.bayNum} · OPEN BAY`;
    ctx.fillStyle = s.carId ? "rgba(15, 23, 42, 0.86)" : "rgba(5, 150, 105, 0.95)";
    ctx.fillText(label, px, innerBot + 24);
  }

  ctx.strokeStyle = "rgba(15, 20, 28, 0.36)";
  ctx.lineWidth = 4;
  const bLen = 40;
  ctx.beginPath();
  ctx.moveTo(pad, pad + bLen); ctx.lineTo(pad, pad); ctx.lineTo(pad + bLen, pad);
  ctx.moveTo(w - pad - bLen, pad); ctx.lineTo(w - pad, pad); ctx.lineTo(w - pad, pad + bLen);
  ctx.moveTo(pad, h - pad - bLen); ctx.lineTo(pad, h - pad); ctx.lineTo(pad + bLen, h - pad);
  ctx.moveTo(w - pad - bLen, h - pad); ctx.lineTo(w - pad, h - pad); ctx.lineTo(w - pad, h - pad - bLen);
  ctx.stroke();

  ctx.fillStyle = "rgba(15, 19, 28, 0.72)";
  ctx.font = "700 16px 'JetBrains Mono', monospace";
  ctx.textAlign = "left";
  ctx.fillText("02 // RACE PADDOCK · CAR SWAP BAY", pad + 18, h - 22);

  ctx.fillStyle = "rgba(214, 52, 24, 0.88)";
  ctx.textAlign = "right";
  ctx.fillText("PARK IN OPEN BAY TO SWAP", w - pad - 18, h - 22);
}

function createPaddockFloorTexture(
  slots: PaddockSlot[],
  padW: number,
  padD: number,
  carLabelLookup?: Partial<Record<FleetCarId, string>>
) {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  drawPaddockFloorCanvas(canvas, ctx, slots, padW, padD, carLabelLookup);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return {
    tex,
    redraw(nextLookup?: Partial<Record<FleetCarId, string>>) {
      drawPaddockFloorCanvas(canvas, ctx, slots, padW, padD, nextLookup || carLabelLookup);
      tex.needsUpdate = true;
    },
  };
}

function addGuideChevrons(
  targetPos: { x: number; z: number },
  chevGeo: THREE.BufferGeometry,
  chevMat: THREE.Material,
  distances: number[],
  group: THREE.Group
): void {
  const dirToZone = new THREE.Vector2(targetPos.x, targetPos.z);
  const totalLen = dirToZone.length();
  const guideYaw = Math.atan2(dirToZone.x, dirToZone.y);
  for (const dist of distances) {
    if (dist >= totalLen - 5.0) continue;
    const t = dist / totalLen;
    const chev = new THREE.Mesh(chevGeo, chevMat);
    chev.position.set(dirToZone.x * t, 0.006, dirToZone.y * t);
    chev.rotation.y = guideYaw;
    chev.renderOrder = 1;
    group.add(chev);
  }
}

const EXTRA_FONT_GLYPHS: ArchitecturalFontData["glyphs"] = {
  "\u00b7": { ha: 380, o: "m 140 240 l 240 240 l 240 340 l 140 340" },
  "'": { ha: 260, o: "m 95 490 l 165 490 l 190 710 l 80 710" },
  '"': { ha: 440, o: "m 75 490 l 145 490 l 170 710 l 60 710 m 255 490 l 325 490 l 350 710 l 240 710" },
  "\u2014": { ha: 720, o: "m 40 250 l 680 250 l 680 330 l 40 330" },
  "[": { ha: 360, o: "m 80 -100 l 300 -100 l 300 -15 l 175 -15 l 175 635 l 300 635 l 300 720 l 80 720" },
  "]": { ha: 360, o: "m 60 -100 l 280 -100 l 280 720 l 60 720 l 60 635 l 185 635 l 185 -15 l 60 -15" },
  "\u2193": { ha: 560, o: "m 245 190 l 245 700 l 315 700 l 315 190 l 435 190 l 280 -20 l 125 190" },
  "\u2197": { ha: 620, o: "m 110 75 l 415 380 l 285 380 l 285 450 l 540 450 l 540 195 l 470 195 l 470 325 l 165 20" },
  "\u2726": { ha: 640, o: "m 320 690 l 395 405 l 680 330 l 395 255 l 320 -30 l 245 255 l -40 330 l 245 405" },
};

const AUGMENTED_FONT_DATA: ArchitecturalFontData = {
  ...boldFontData,
  glyphs: { ...boldFontData.glyphs, ...EXTRA_FONT_GLYPHS },
};

interface GlyphOpts {
  size: number;
  depth: number;
  curveSegments?: number;
  bevelEnabled?: boolean;
  bevelThickness?: number;
  bevelSize?: number;
  bevelSegments?: number;
  scaleX?: number;
  italicShear?: number;
  trackingFactor?: number;
  align?: "left" | "center" | "right";
  alignX?: number;
  origin?: { x: number; z: number };
  heading?: number;
  receiveShadow?: boolean;
}

interface GlyphCacheEntry {
  geo: THREE.BufferGeometry;
  width: number;
  depth: number;
  centerX: number;
  centerZ: number;
}

function createGlyphCache(font: Font) {
  const cache = new Map<string, GlyphCacheEntry>();
  return (ch: string, opts: GlyphOpts): GlyphCacheEntry => {
    const {
      size,
      depth,
      curveSegments = 3,
      bevelEnabled = false,
      bevelThickness = 0.03,
      bevelSize = 0.025,
      bevelSegments = 1,
      scaleX = 1.0,
      italicShear = 0.0,
    } = opts;
    const key = `${ch}|${size}|${depth}|${curveSegments}|${bevelEnabled ? bevelThickness : 0}|${scaleX}|${italicShear}`;
    const existing = cache.get(key);
    if (existing) return existing;

    const geo = new TextGeometry(ch, {
      font,
      size,
      depth,
      curveSegments,
      bevelEnabled,
      bevelThickness,
      bevelSize,
      bevelSegments,
    });
    if (scaleX !== 1.0) {
      geo.scale(scaleX, 1.0, 1.0);
    }
    if (italicShear !== 0.0) {
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        pos.setX(i, pos.getX(i) + pos.getY(i) * italicShear);
      }
      pos.needsUpdate = true;
    }
    geo.rotateX(-Math.PI / 2);
    geo.computeBoundingBox();
    const box = geo.boundingBox!;
    const width = box.max.x - box.min.x;
    const depthZ = box.max.z - box.min.z;
    const centerX = (box.min.x + box.max.x) * 0.5;
    const centerZ = (box.min.z + box.max.z) * 0.5;
    geo.translate(-centerX, -box.min.y, -centerZ);
    geo.computeBoundingBox();

    const entry: GlyphCacheEntry = { geo, width, depth: depthZ, centerX, centerZ };
    cache.set(key, entry);
    return entry;
  };
}

function layoutRowGlyphs(
  getGlyph: (ch: string, opts: GlyphOpts) => GlyphCacheEntry,
  text: string,
  opts: GlyphOpts
) {
  const { size, scaleX = 1.0, trackingFactor = 0.075 } = opts;
  const scale = (size / AUGMENTED_FONT_DATA.resolution) * scaleX;
  const tracking = size * trackingFactor;

  const items: Array<{
    ch: string;
    entry: GlyphCacheEntry;
    localX: number;
    localZ: number;
    width: number;
    depth: number;
  }> = [];
  let cursorX = 0;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const ch of text) {
    const glyph = AUGMENTED_FONT_DATA.glyphs[ch] || AUGMENTED_FONT_DATA.glyphs[" "];
    const adv = (glyph?.ha || 400) * scale;
    if (ch === " ") {
      cursorX += adv + tracking;
      continue;
    }
    const entry = getGlyph(ch, opts);
    items.push({
      ch,
      entry,
      localX: cursorX + entry.centerX,
      localZ: entry.centerZ,
      width: entry.width,
      depth: entry.depth,
    });
    minZ = Math.min(minZ, entry.centerZ - entry.depth * 0.5);
    maxZ = Math.max(maxZ, entry.centerZ + entry.depth * 0.5);
    cursorX += adv + tracking;
  }

  const totalWidth = Math.max(0, cursorX - tracking);
  const centerX =
    items.length > 0
      ? (items[0].localX - items[0].width * 0.5 + items[items.length - 1].localX + items[items.length - 1].width * 0.5) * 0.5
      : totalWidth * 0.5;
  const leftEdge = items.length > 0 ? items[0].localX - items[0].width * 0.5 : 0;
  const centerZ = items.length > 0 ? (minZ + maxZ) * 0.5 : 0;
  return {
    items,
    totalWidth,
    centerX,
    leftEdge,
    centerZ,
    rowDepth: Math.max(0.25, maxZ - minZ),
  };
}

function createAboutBorderTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 360;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, w, h);

  const pad = 12;
  ctx.fillStyle = "rgba(232, 236, 241, 0.58)";
  ctx.fillRect(pad, pad, w - pad * 2, h - pad * 2);

  ctx.strokeStyle = "rgba(31, 36, 44, 0.14)";
  ctx.lineWidth = 2;
  ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);

  ctx.strokeStyle = "rgba(31, 36, 44, 0.34)";
  ctx.lineWidth = 4;
  const bLen = 28;
  ctx.beginPath();
  ctx.moveTo(pad, pad + bLen); ctx.lineTo(pad, pad); ctx.lineTo(pad + bLen, pad);
  ctx.moveTo(w - pad - bLen, pad); ctx.lineTo(w - pad, pad); ctx.lineTo(w - pad, pad + bLen);
  ctx.moveTo(pad, h - pad - bLen); ctx.lineTo(pad, h - pad); ctx.lineTo(pad + bLen, h - pad);
  ctx.moveTo(w - pad - bLen, h - pad); ctx.lineTo(w - pad, h - pad); ctx.lineTo(w - pad, h - pad - bLen);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createZonePadTexture(label: string, accentSub: string): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(15, 20, 28, 0.22)";
  ctx.lineWidth = 3;
  const pad = 14;
  const bLen = 34;
  ctx.beginPath();
  ctx.moveTo(pad, pad + bLen); ctx.lineTo(pad, pad); ctx.lineTo(pad + bLen, pad);
  ctx.moveTo(w - pad - bLen, pad); ctx.lineTo(w - pad, pad); ctx.lineTo(w - pad, pad + bLen);
  ctx.moveTo(pad, h - pad - bLen); ctx.lineTo(pad, h - pad); ctx.lineTo(pad + bLen, h - pad);
  ctx.moveTo(w - pad - bLen, h - pad); ctx.lineTo(w - pad, h - pad); ctx.lineTo(w - pad, h - pad - bLen);
  ctx.stroke();

  ctx.fillStyle = "rgba(15, 19, 28, 0.48)";
  ctx.font = "600 13px 'JetBrains Mono', monospace";
  ctx.textAlign = "left";
  ctx.fillText(label, pad + 14, h - 22);

  ctx.fillStyle = "rgba(214, 52, 24, 0.74)";
  ctx.font = "600 13px 'JetBrains Mono', monospace";
  ctx.textAlign = "right";
  ctx.fillText(accentSub, w - pad - 14, h - 22);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function buildDynamicTextRow(
  getGlyph: (ch: string, opts: GlyphOpts) => GlyphCacheEntry,
  text: string,
  rowOffsetZ: number,
  mat: THREE.Material,
  parentGroup: THREE.Group,
  opts: GlyphOpts
) {
  const {
    origin = LANDMARK_POS,
    heading = LANDMARK_HEADING,
    align = "center",
    alignX = 0,
    receiveShadow = true,
  } = opts;
  const row = layoutRowGlyphs(getGlyph, text, opts);
  const anchorShift = align === "left" ? row.leftEdge - alignX : row.centerX - alignX;

  const bodies: DynamicLetterBody[] = row.items.map((item) => {
    const lx = item.localX - anchorShift;
    const lz = item.localZ - row.centerZ + rowOffsetZ;
    const { x: wx, z: wz } = localToWorld(origin, heading, lx, lz);

    const mesh = new THREE.Mesh(item.entry.geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = receiveShadow;
    mesh.rotation.order = "YXZ";
    mesh.position.set(wx, 0, wz);
    mesh.rotation.set(0, heading, 0);
    parentGroup.add(mesh);

    const area = item.width * item.depth;
    return {
      char: item.ch,
      mesh,
      homePos: { x: wx, z: wz },
      homeHeading: heading,
      pos: new THREE.Vector3(wx, 0, wz),
      vel: new THREE.Vector3(0, 0, 0),
      heading,
      yawRate: 0,
      hx: Math.max(0.14, item.width * 0.45),
      hz: Math.max(0.18, item.depth * 0.45),
      mass: Math.max(75, Math.min(340, area * 125)),
      tiltX: 0,
      tiltZ: 0,
      tiltVelX: 0,
      tiltVelZ: 0,
    };
  });

  return { bodies, totalWidth: row.totalWidth, rowDepth: row.rowDepth };
}

function appendStaticTextGeometries(
  getGlyph: (ch: string, opts: GlyphOpts) => GlyphCacheEntry,
  text: string,
  rowOffsetZ: number,
  opts: GlyphOpts,
  bucket: THREE.BufferGeometry[]
): number {
  const { origin = ABOUT_POS, heading = ABOUT_HEADING, align = "left", alignX = 0 } = opts;
  const row = layoutRowGlyphs(getGlyph, text, opts);
  let anchorShift = row.centerX - alignX;
  if (align === "left") anchorShift = row.leftEdge - alignX;
  else if (align === "right") anchorShift = row.leftEdge + row.totalWidth - alignX;

  for (const item of row.items) {
    const lx = item.localX - anchorShift;
    const lz = item.localZ - row.centerZ + rowOffsetZ;
    const { x: wx, z: wz } = localToWorld(origin, heading, lx, lz);
    const g = item.entry.geo.clone();
    g.rotateY(heading);
    g.translate(wx, 0, wz);
    bucket.push(g);
  }
  return row.totalWidth;
}

function finalizeStaticBatch(
  geoms: THREE.BufferGeometry[],
  mat: THREE.Material,
  parentGroup: THREE.Group,
  castShadow = true
): THREE.Mesh | null {
  if (geoms.length === 0) return null;
  const merged = geoms.length === 1 ? geoms[0] : mergeGeometries(geoms, false);
  for (const g of geoms) {
    if (g !== merged) g.dispose();
  }
  if (!merged) return null;
  const mesh = new THREE.Mesh(merged, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = false;
  parentGroup.add(mesh);
  return mesh;
}

export interface PortfolioWorld {
  group: THREE.Group;
  letters: DynamicLetterBody[];
  obstacles: ObstacleOBB[];
  ramps: RampDef[];
  parkedSlots: PaddockSlot[];
  zones: ZoneDef[];
  getEmptySlot: () => PaddockSlot;
  updatePaddockFloor: (carLabelLookup?: Partial<Record<FleetCarId, string>>) => void;
  pulsePaddockHighlight: (timeSec: number, isParkedInOpenBay: boolean) => void;
  resetLetters: () => void;
  setAboutSaidHi: (said: boolean) => void;
  evaluateProximity: (carPos: THREE.Vector3) => {
    nearest: ZoneDef;
    distToNearest: number;
    activeZone: ZoneDef | null;
  };
}

/**
 * Builds the 3D driving portfolio spatial landmarks:
 * - Zone 01: Thick, flat matte-black knockable 3D letter blocks ("PRINSON ROYAL NAZARETH")
 * - Zone 02: 6-bay Race Paddock parking zone (1 open drop-off stall + 5 selectable showcase GLB vehicles)
 * - Zone 03: Full 3D extruded About installation with smashable headline letters & raised 3D bio/quote/actions
 */
export function createPortfolioWorld(scene: THREE.Scene): PortfolioWorld {
  const group = new THREE.Group();
  group.name = "PortfolioWorld";
  scene.add(group);

  const font = new FontLoader().parse(AUGMENTED_FONT_DATA as unknown as FontData);
  const getGlyph = createGlyphCache(font);

  const letterBlackMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x050608),
    metalness: 0.14,
    roughness: 0.48,
    envMapIntensity: 0.75,
  });

  const landmarkOpts: Omit<GlyphOpts, "size" | "depth"> = {
    origin: LANDMARK_POS,
    heading: LANDMARK_HEADING,
    curveSegments: 5,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.032,
    bevelSegments: 1,
    trackingFactor: 0.085,
  };
  const topRow = buildDynamicTextRow(getGlyph, "PRINSON", -1.65, letterBlackMat, group, {
    ...landmarkOpts,
    size: 2.55,
    depth: 0.64,
  });
  const bottomRow = buildDynamicTextRow(
    getGlyph,
    "ROYAL NAZARETH",
    topRow.rowDepth * 0.5 + 0.88 * 0.5 + 0.15,
    letterBlackMat,
    group,
    {
      ...landmarkOpts,
      size: 1.95,
      depth: 0.64,
    }
  );
  const symTopShift = -(bottomRow.rowDepth * 0.5 + 0.88 * 0.5 - 1.65);
  const sinH = Math.sin(LANDMARK_HEADING);
  for (const b of topRow.bodies) {
    const dz = symTopShift * Math.cos(LANDMARK_HEADING);
    const dx = symTopShift * sinH;
    b.homePos.x += dx;
    b.homePos.z += dz;
    b.pos.set(b.homePos.x, 0, b.homePos.z);
    b.mesh.position.set(b.homePos.x, 0, b.homePos.z);
  }

  const letters: DynamicLetterBody[] = [...topRow.bodies, ...bottomRow.bodies];

  const padWidth = Math.max(topRow.totalWidth, bottomRow.totalWidth) + 3.2;
  const padDepth = topRow.rowDepth + bottomRow.rowDepth + 0.88 + 3.8;
  const padTex = createZonePadTexture("01 // PRINSON ROYAL NAZARETH", "SMASH LETTERS · R RESET");
  const padGeo = new THREE.PlaneGeometry(padWidth, padDepth);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshBasicMaterial({
    map: padTex,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const padMesh = new THREE.Mesh(padGeo, padMat);
  padMesh.position.set(LANDMARK_POS.x, 0.008, LANDMARK_POS.z);
  padMesh.rotation.y = LANDMARK_HEADING;
  padMesh.renderOrder = 1;
  group.add(padMesh);

  const chevMat = new THREE.MeshBasicMaterial({
    color: 0x161b24,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const chevShape = new THREE.Shape();
  chevShape.moveTo(0, -0.85);
  chevShape.lineTo(1.1, 0.35);
  chevShape.lineTo(0.75, 0.35);
  chevShape.lineTo(0, -0.42);
  chevShape.lineTo(-0.75, 0.35);
  chevShape.lineTo(-1.1, 0.35);
  chevShape.closePath();
  const chevGeo = new THREE.ShapeGeometry(chevShape);
  chevGeo.rotateX(-Math.PI / 2);

  addGuideChevrons(LANDMARK_POS, chevGeo, chevMat, [10.0, 12.6, 15.2], group);
  addGuideChevrons(PADDOCK_POS, chevGeo, chevMat, [10.0, 12.8, 15.6], group);
  addGuideChevrons(ABOUT_POS, chevGeo, chevMat, [8.5, 11.0, 13.5, 16.0], group);
  addGuideChevrons(RAMP_POS, chevGeo, chevMat, [11.0, 15.5, 20.0, 24.5, 29.0, 33.5], group);

  const aboutW = 27.6;
  const aboutD = 18.8;
  const aboutPadTex = createAboutBorderTexture();
  const aboutGeo = new THREE.PlaneGeometry(aboutW, aboutD);
  aboutGeo.rotateX(-Math.PI / 2);
  const aboutMat = new THREE.MeshBasicMaterial({
    map: aboutPadTex,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const aboutMesh = new THREE.Mesh(aboutGeo, aboutMat);
  aboutMesh.position.set(ABOUT_POS.x, 0.006, ABOUT_POS.z);
  aboutMesh.rotation.y = ABOUT_HEADING;
  aboutMesh.renderOrder = 1;
  group.add(aboutMesh);

  const aboutLeftX = -12.1;
  const aboutHeadlineMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x161a22),
    metalness: 0.14,
    roughness: 0.45,
    envMapIntensity: 0.8,
  });
  const aboutHeadOpts: GlyphOpts = {
    origin: ABOUT_POS,
    heading: ABOUT_HEADING,
    align: "left",
    alignX: aboutLeftX,
    size: 1.24,
    scaleX: 0.78,
    depth: 0.34,
    curveSegments: 3,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.018,
    bevelSegments: 1,
    trackingFactor: 0.068,
    receiveShadow: false,
  };
  const aboutHeadlineLines: Array<[string, number]> = [
    ["I LOVE CLEAN CODE, ELEGANT", -6.05],
    ["TYPOGRAPHY, MODERN DEVELOPER", -4.55],
    ["TOOLING, AND SELF-HOSTED SOFTWARE", -3.05],
    ["WHERE YOU OWN YOUR DATA.", -1.55],
  ];
  for (const [text, rowZ] of aboutHeadlineLines) {
    const built = buildDynamicTextRow(getGlyph, text, rowZ, aboutHeadlineMat, group, aboutHeadOpts);
    letters.push(...built.bodies);
  }

  const inkDarkBucket: THREE.BufferGeometry[] = [];
  const inkMutedBucket: THREE.BufferGeometry[] = [];
  const inkBlueBucket: THREE.BufferGeometry[] = [];
  const inkRedBucket: THREE.BufferGeometry[] = [];

  appendStaticTextGeometries(
    getGlyph,
    "PRINSON ROYAL NAZARETH \u00B7 DEVELOPER & BUILDER",
    -7.6,
    { size: 0.42, depth: 0.10, curveSegments: 2, trackingFactor: 0.09, align: "left", alignX: aboutLeftX },
    inkMutedBucket
  );

  const bioLines: Array<[string, number]> = [
    ["I'm a developer with a deep passion for building", 0.35],
    ["clean, performant, and user-focused digital", 1.15],
    ["experiences.", 1.95],
  ];
  for (const [line, rowZ] of bioLines) {
    appendStaticTextGeometries(
      getGlyph,
      line,
      rowZ,
      { size: 0.47, depth: 0.10, curveSegments: 2, trackingFactor: 0.065, align: "left", alignX: aboutLeftX },
      inkDarkBucket
    );
  }

  const quoteLines: Array<[string, number]> = [
    ['"If I don\'t have to do it, I won\'t. If I have', 3.1],
    ['to do it, I\'ll make it quick." \u2014 Houtarou Oreki', 3.85],
  ];
  for (const [line, rowZ] of quoteLines) {
    appendStaticTextGeometries(
      getGlyph,
      line,
      rowZ,
      {
        size: 0.42,
        depth: 0.09,
        curveSegments: 2,
        trackingFactor: 0.065,
        italicShear: 0.22,
        align: "left",
        alignX: aboutLeftX,
      },
      inkMutedBucket
    );
  }

  const ruleGeo = new THREE.BoxGeometry(24.2, 0.055, 0.06).toNonIndexed();
  const ruleWorld = localToWorld(ABOUT_POS, ABOUT_HEADING, 0.0, 4.95);
  ruleGeo.rotateY(ABOUT_HEADING);
  ruleGeo.translate(ruleWorld.x, 0.0275, ruleWorld.z);
  inkMutedBucket.push(ruleGeo);

  appendStaticTextGeometries(
    getGlyph,
    "03 FLAGSHIPS \u00B7 09+ REPOS \u00B7 11 STACK \u00B7 SOUND OFF",
    5.8,
    { size: 0.39, depth: 0.095, curveSegments: 2, trackingFactor: 0.07, align: "left", alignX: aboutLeftX },
    inkMutedBucket
  );
  const resumeW = appendStaticTextGeometries(
    getGlyph,
    "RESUME.PDF \u2193",
    5.8,
    { size: 0.39, depth: 0.095, curveSegments: 2, trackingFactor: 0.07, align: "right", alignX: 12.1 },
    inkDarkBucket
  );
  const resumeLineGeo = new THREE.BoxGeometry(resumeW, 0.05, 0.05).toNonIndexed();
  const resumeLineWorld = localToWorld(ABOUT_POS, ABOUT_HEADING, 12.1 - resumeW * 0.5, 6.12);
  resumeLineGeo.rotateY(ABOUT_HEADING);
  resumeLineGeo.translate(resumeLineWorld.x, 0.025, resumeLineWorld.z);
  inkDarkBucket.push(resumeLineGeo);

  const sayHiW = appendStaticTextGeometries(
    getGlyph,
    "[SAY HI]",
    6.75,
    { size: 0.39, depth: 0.085, curveSegments: 2, trackingFactor: 0.07, align: "left", alignX: aboutLeftX },
    inkDarkBucket
  );
  const starX = aboutLeftX + sayHiW + 0.45;
  const starW = appendStaticTextGeometries(
    getGlyph,
    "\u2726",
    6.75,
    { size: 0.44, depth: 0.095, curveSegments: 2, align: "left", alignX: starX },
    inkBlueBucket
  );
  const countX = starX + starW + 0.32;
  const countBucket118: THREE.BufferGeometry[] = [];
  const countBucket119: THREE.BufferGeometry[] = [];
  const countW = appendStaticTextGeometries(
    getGlyph,
    "118",
    6.75,
    { size: 0.39, depth: 0.085, curveSegments: 2, trackingFactor: 0.07, align: "left", alignX: countX },
    countBucket118
  );
  appendStaticTextGeometries(
    getGlyph,
    "119",
    6.75,
    { size: 0.39, depth: 0.085, curveSegments: 2, trackingFactor: 0.07, align: "left", alignX: countX },
    countBucket119
  );
  appendStaticTextGeometries(
    getGlyph,
    "CHAI \u2197",
    6.75,
    {
      size: 0.38,
      depth: 0.08,
      curveSegments: 2,
      trackingFactor: 0.07,
      align: "left",
      alignX: countX + countW + 0.65,
    },
    inkMutedBucket
  );
  appendStaticTextGeometries(
    getGlyph,
    "03 // ABOUT ME",
    6.75,
    { size: 0.4, depth: 0.095, curveSegments: 2, trackingFactor: 0.08, align: "right", alignX: 12.1 },
    inkRedBucket
  );

  const aboutInkMat = new THREE.MeshStandardMaterial({ color: 0x1e242d, metalness: 0.14, roughness: 0.46 });
  const aboutMutedMat = new THREE.MeshStandardMaterial({ color: 0x525d6d, metalness: 0.10, roughness: 0.54 });
  const aboutBlueMat = new THREE.MeshStandardMaterial({ color: 0x2c74b3, metalness: 0.18, roughness: 0.38 });
  const aboutRedMat = new THREE.MeshStandardMaterial({ color: 0xd63418, metalness: 0.16, roughness: 0.42 });

  finalizeStaticBatch(inkDarkBucket, aboutInkMat, group, true);
  finalizeStaticBatch(inkMutedBucket, aboutMutedMat, group, true);
  finalizeStaticBatch(inkBlueBucket, aboutBlueMat, group, true);
  finalizeStaticBatch(inkRedBucket, aboutRedMat, group, true);
  const count118Mesh = finalizeStaticBatch(countBucket118, aboutInkMat, group, true);
  const count119Mesh = finalizeStaticBatch(countBucket119, aboutInkMat, group, true);
  if (count119Mesh) count119Mesh.visible = false;

  const obstacles: ObstacleOBB[] = [];
  const ramps: RampDef[] = [RAMP_DEF];
  buildStuntRampStructure(RAMP_DEF, obstacles, group);
  const totalSlots = 6;
  const halfMid = (totalSlots - 1) * 0.5;
  const parkedSlots: PaddockSlot[] = Array.from({ length: totalSlots }, (_, idx) => {
    const def = idx === 0 ? null : EXTRA_CAR_DEFS[idx - 1];
    const lx = (idx - halfMid) * BAY_SPACING;
    const lz = -0.15;
    const world = localToWorld(PADDOCK_POS, PADDOCK_HEADING, lx, lz);
    const exitWorld = localToWorld(PADDOCK_POS, PADDOCK_HEADING, lx, 6.5);
    const obstacle: ObstacleOBB = {
      x: world.x,
      z: world.z,
      heading: PADDOCK_HEADING,
      hx: def ? def.hx : 1.04,
      hz: def ? def.hz : 2.42,
      active: Boolean(def),
    };
    obstacles.push(obstacle);
    return {
      slotIndex: idx,
      bayNum: `0${idx + 1}`,
      carId: def ? def.id : null,
      url: def ? def.url : null,
      tag: def ? def.tag : "OPEN BAY",
      lx,
      lz,
      worldX: world.x,
      worldZ: world.z,
      exitX: exitWorld.x,
      exitZ: exitWorld.z,
      heading: PADDOCK_HEADING,
      obstacle,
    };
  });

  const paddockCenterWorld = localToWorld(PADDOCK_POS, PADDOCK_HEADING, 0, -0.15);
  obstacles.push({
    x: paddockCenterWorld.x,
    z: paddockCenterWorld.z,
    heading: PADDOCK_HEADING,
    hx: 11.7,
    hz: 3.7,
    active: true,
    aiKeepOut: true,
  });

  const paddockW = 23.4;
  const paddockD = 10.0;
  const paddockFloor = createPaddockFloorTexture(parkedSlots, paddockW, paddockD);
  const paddockGeo = new THREE.PlaneGeometry(paddockW, paddockD);
  paddockGeo.rotateX(-Math.PI / 2);
  const paddockMat = new THREE.MeshBasicMaterial({
    map: paddockFloor.tex,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const paddockMesh = new THREE.Mesh(paddockGeo, paddockMat);
  paddockMesh.position.set(PADDOCK_POS.x, 0.007, PADDOCK_POS.z);
  paddockMesh.rotation.y = PADDOCK_HEADING;
  paddockMesh.renderOrder = 1;
  group.add(paddockMesh);

  const openShape = new THREE.Shape();
  const fw = 1.56;
  const fd = 2.95;
  const ft = 0.09;
  openShape.moveTo(-fw, -fd);
  openShape.lineTo(fw, -fd);
  openShape.lineTo(fw, fd);
  openShape.lineTo(-fw, fd);
  openShape.closePath();
  const innerHole = new THREE.Path();
  innerHole.moveTo(-(fw - ft), -(fd - ft));
  innerHole.lineTo(-(fw - ft), fd - ft);
  innerHole.lineTo(fw - ft, fd - ft);
  innerHole.lineTo(fw - ft, -(fd - ft));
  innerHole.closePath();
  openShape.holes.push(innerHole);
  const openBayGeo = new THREE.ShapeGeometry(openShape);
  openBayGeo.rotateX(-Math.PI / 2);
  const openBayMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const openBayFrame = new THREE.Mesh(openBayGeo, openBayMat);
  openBayFrame.position.set(parkedSlots[0].worldX, 0.012, parkedSlots[0].worldZ);
  openBayFrame.rotation.y = PADDOCK_HEADING;
  openBayFrame.renderOrder = 2;
  group.add(openBayFrame);

  const stopGeos = parkedSlots.map((s) => {
    const g = new THREE.BoxGeometry(1.72, 0.13, 0.24);
    const w = localToWorld(PADDOCK_POS, PADDOCK_HEADING, s.lx, -3.02);
    g.rotateY(PADDOCK_HEADING);
    g.translate(w.x, 0.065, w.z);
    return g;
  });
  const mergedStopsGeo = mergeGeometries(stopGeos, false);
  for (const g of stopGeos) g.dispose();
  if (mergedStopsGeo) {
    const stopMesh = new THREE.Mesh(
      mergedStopsGeo,
      new THREE.MeshStandardMaterial({ color: 0x1a1e26, roughness: 0.85, metalness: 0.08 })
    );
    stopMesh.castShadow = true;
    group.add(stopMesh);
  }

  const zones: ZoneDef[] = [
    {
      id: "identity",
      code: "01",
      title: "PRINSON ROYAL NAZARETH",
      subtitle: "Creative Technologist & 3D Web Showcase",
      x: LANDMARK_POS.x,
      z: LANDMARK_POS.z,
      triggerRadius: 10.5,
    },
    {
      id: "paddock",
      code: "02",
      title: "RACE PADDOCK · CAR SWAP",
      subtitle: "Park in Open Bay to Select Any Car",
      x: PADDOCK_POS.x,
      z: PADDOCK_POS.z,
      triggerRadius: 15.5,
    },
    {
      id: "about",
      code: "03",
      title: "ABOUT · CLEAN CODE",
      subtitle: "Developer & Builder",
      x: ABOUT_POS.x,
      z: ABOUT_POS.z,
      triggerRadius: 15.0,
    },
    {
      id: "ramp",
      code: "04",
      title: "STUNT RAMP · AIR ZONE",
      subtitle: "Full Throttle Launch",
      x: RAMP_POS.x,
      z: RAMP_POS.z,
      triggerRadius: 13.5,
    },
  ];

  let lastAtZone = false;
  return {
    group,
    letters,
    obstacles,
    ramps,
    parkedSlots,
    zones,
    getEmptySlot() {
      return parkedSlots.find((s) => !s.carId) || parkedSlots[0];
    },
    updatePaddockFloor(carLabelLookup) {
      paddockFloor.redraw(carLabelLookup);
      const empty = parkedSlots.find((s) => !s.carId) || parkedSlots[0];
      openBayFrame.position.set(empty.worldX, 0.012, empty.worldZ);
    },
    pulsePaddockHighlight(timeSec, isParkedInOpenBay) {
      openBayMat.color.setHex(isParkedInOpenBay ? 0x2563eb : 0x10b981);
      openBayMat.opacity = isParkedInOpenBay
        ? 0.88
        : 0.42 + 0.34 * (0.5 + 0.5 * Math.sin(timeSec * 3.4));
    },
    resetLetters() {
      for (const b of letters) {
        b.pos.set(b.homePos.x, 0, b.homePos.z);
        b.vel.set(0, 0, 0);
        b.heading = b.homeHeading;
        b.yawRate = 0;
        b.tiltX = 0;
        b.tiltZ = 0;
        b.tiltVelX = 0;
        b.tiltVelZ = 0;
        b.mesh.position.set(b.homePos.x, 0, b.homePos.z);
        b.mesh.rotation.set(0, b.homeHeading, 0);
      }
    },
    setAboutSaidHi(said) {
      if (count118Mesh) count118Mesh.visible = !said;
      if (count119Mesh) count119Mesh.visible = Boolean(said);
    },
    evaluateProximity(carPos) {
      let nearest = zones[0];
      let nearestDist = Infinity;
      let activeZone: ZoneDef | null = null;
      for (const z of zones) {
        const d = Math.hypot(carPos.x - z.x, carPos.z - z.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = z;
        }
        if (d <= z.triggerRadius) {
          activeZone = z;
        }
      }
      const atZone = Boolean(activeZone);
      if (atZone !== lastAtZone) {
        lastAtZone = atZone;
        padMat.opacity = atZone ? 1.0 : 0.78;
      }
      return { nearest, distToNearest: Math.round(nearestDist), activeZone };
    },
  };
}
