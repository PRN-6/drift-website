import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { FleetCarId, ObstacleOBB, PaddockSlot } from "../types/arena.ts";

export interface ParkingAreaController {
  group: THREE.Group;
  redrawFloor: (carLabelLookup?: Partial<Record<FleetCarId, string>>) => void;
  pulseHighlight: (timeSec: number, isParkedInOpenBay: boolean) => void;
  updateOpenBayPosition: (worldX: number, worldZ: number) => void;
}

function localToWorld(origin: { x: number; z: number }, heading: number, lx: number, lz: number) {
  const cosH = Math.cos(heading);
  const sinH = Math.sin(heading);
  return {
    x: origin.x + lx * cosH + lz * sinH,
    z: origin.z - lx * sinH + lz * cosH,
  };
}

function createLushGrassTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#889e36";
  ctx.fillRect(0, 0, size, size);

  // Subtle mowed lawn stripes
  for (let x = 0; x < size; x += 32) {
    ctx.fillStyle = (x / 32) % 2 === 0 ? "rgba(255, 245, 190, 0.06)" : "rgba(56, 62, 24, 0.06)";
    ctx.fillRect(x, 0, 32, size);
  }

  // Organic grass blades and turf speckling (deterministic pseudo-random blending into folio-2025 meadow)
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 3800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const bright = rand();
    ctx.fillStyle =
      bright > 0.65
        ? "rgba(212, 206, 72, 0.24)"
        : bright > 0.3
        ? "rgba(116, 134, 38, 0.26)"
        : "rgba(74, 88, 28, 0.22)";
    ctx.fillRect(x, y, 2, 3 + rand() * 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 2.5);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createSidewalkConcreteTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#d4dae3";
  ctx.fillRect(0, 0, size, size);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 2200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.16)" : "rgba(71,85,105,0.09)";
    ctx.fillRect(x, y, 2, 2);
  }

  // Sidewalk paver expansion seams
  ctx.strokeStyle = "rgba(100, 116, 139, 0.26)";
  ctx.lineWidth = 2;
  for (let g = 0; g <= size; g += 64) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(size, g);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 1);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createStreetLightPoolTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0.0, "rgba(255, 232, 178, 0.34)");
  g.addColorStop(0.45, "rgba(255, 224, 160, 0.14)");
  g.addColorStop(1.0, "rgba(255, 220, 150, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createParkingSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#121826";
  ctx.fillRect(0, 0, 256, 384);
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 236, 364);

  // Classic town Parking "P" emblem box
  ctx.fillStyle = "#1d4ed8";
  ctx.beginPath();
  ctx.roundRect(36, 28, 184, 184, 24);
  ctx.fill();
  ctx.strokeStyle = "#f8fafc";
  ctx.lineWidth = 7;
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.font = "900 132px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("P", 128, 126);

  ctx.fillStyle = "#10b981";
  ctx.fillRect(36, 234, 184, 34);
  ctx.fillStyle = "#062c22";
  ctx.font = "800 18px 'JetBrains Mono', monospace";
  ctx.fillText("OPEN SWAP", 128, 252);

  ctx.fillStyle = "#e2e8f0";
  ctx.font = "700 20px 'JetBrains Mono', monospace";
  ctx.fillText("CAR PARK 02", 128, 304);
  ctx.fillStyle = "#94a3b8";
  ctx.font = "600 15px 'JetBrains Mono', monospace";
  ctx.fillText("6 BAYS · FREE", 128, 336);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function drawParkingLotFloorCanvas(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  slots: PaddockSlot[],
  baySpacing: number,
  lotW: number,
  lotD: number,
  centerLz: number,
  carLabelLookup?: Partial<Record<FleetCarId, string>>
): void {
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const toPxX = (lx: number) => ((lx + lotW * 0.5) / lotW) * w;
  const toPxY = (lz: number) => ((lz - (centerLz - lotD * 0.5)) / lotD) * h;

  // 1. Weathered charcoal asphalt deck across bays + front drive lane
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#242934");
  grad.addColorStop(0.52, "#2a303c");
  grad.addColorStop(1, "#2f3542");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle deterministic asphalt aggregate noise
  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 4200; i++) {
    const x = rand() * w;
    const y = rand() * h;
    ctx.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.032)" : "rgba(10,14,20,0.09)";
    ctx.fillRect(x, y, 2, 2);
  }

  const stallTopY = toPxY(-3.45);
  const stallBotY = toPxY(3.15);
  const stallH = stallBotY - stallTopY;
  const halfSpan = slots.length * baySpacing * 0.5;

  // Corner buffer hatching outside bay 01 & bay 06 (inside lot shoulders)
  const drawHatchShoulder = (x0: number, x1: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, stallTopY + 8, x1 - x0, stallH - 12);
    ctx.clip();
    ctx.strokeStyle = "rgba(250, 204, 21, 0.42)";
    ctx.lineWidth = 4;
    for (let y = stallTopY - 80; y < stallBotY + 80; y += 20) {
      ctx.beginPath();
      ctx.moveTo(x0 - 10, y);
      ctx.lineTo(x1 + 10, y + 44);
      ctx.stroke();
    }
    ctx.restore();
  };
  drawHatchShoulder(toPxX(-11.8), toPxX(-halfSpan));
  drawHatchShoulder(toPxX(halfSpan), toPxX(11.8));

  // Subtle tire wear & open bay emerald fill
  for (const s of slots) {
    const bayLeft = toPxX(s.lx - baySpacing * 0.5) + 4;
    const bayRight = toPxX(s.lx + baySpacing * 0.5) - 4;
    const bayW = bayRight - bayLeft;
    const bayCx = toPxX(s.lx);

    if (!s.carId) {
      ctx.fillStyle = "rgba(16, 185, 129, 0.16)";
      ctx.fillRect(bayLeft, stallTopY + 6, bayW, stallH - 12);
      ctx.strokeStyle = "rgba(52, 211, 153, 0.85)";
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(bayLeft + 4, stallTopY + 10, bayW - 8, stallH - 20);
      ctx.setLineDash([]);

      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(209, 250, 229, 0.95)";
      ctx.font = "800 15px 'JetBrains Mono', monospace";
      ctx.fillText("PARK HERE", bayCx, toPxY(-0.45));
      ctx.font = "700 12px 'JetBrains Mono', monospace";
      ctx.fillStyle = "rgba(167, 243, 208, 0.78)";
      ctx.fillText("SWAP CAR", bayCx, toPxY(0.45));
    } else {
      // Darkened tire tread wear lanes inside each occupied stall
      ctx.fillStyle = "rgba(12, 16, 22, 0.28)";
      ctx.fillRect(bayCx - bayW * 0.30, stallTopY + 26, bayW * 0.16, stallH - 46);
      ctx.fillRect(bayCx + bayW * 0.14, stallTopY + 26, bayW * 0.16, stallH - 46);
    }
  }

  // Crisp white painted parking stall divider lines + T-caps
  ctx.strokeStyle = "rgba(248, 250, 252, 0.86)";
  ctx.lineWidth = 3.5;
  for (let i = 0; i <= slots.length; i++) {
    const px = toPxX(-halfSpan + i * baySpacing);
    ctx.beginPath();
    ctx.moveTo(px, stallTopY + 8);
    ctx.lineTo(px, stallBotY);
    ctx.stroke();

    // T-tip front tick
    ctx.beginPath();
    ctx.moveTo(px - 10, stallBotY);
    ctx.lineTo(px + 10, stallBotY);
    ctx.stroke();
  }

  // Red/white dashed bay threshold line
  const laneTopY = toPxY(3.30);
  ctx.strokeStyle = "rgba(239, 68, 68, 0.78)";
  ctx.lineWidth = 2.5;
  ctx.setLineDash([14, 12]);
  ctx.beginPath();
  ctx.moveTo(toPxX(-11.8), laneTopY);
  ctx.lineTo(toPxX(11.8), laneTopY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Bay labels along front edge
  ctx.textAlign = "center";
  ctx.font = "700 13px 'JetBrains Mono', monospace";
  const labelY = toPxY(3.92);
  for (const s of slots) {
    const px = toPxX(s.lx);
    const label = s.carId
      ? `${s.bayNum} · ${carLabelLookup?.[s.carId] || s.tag}`
      : `${s.bayNum} · OPEN BAY`;
    ctx.fillStyle = s.carId ? "rgba(226, 232, 240, 0.90)" : "rgba(110, 231, 183, 0.98)";
    ctx.fillText(label, px, labelY);
  }

  // Two-way drive lane center yellow dashed divider (lz ~ 6.1)
  const laneMidY = toPxY(6.15);
  ctx.strokeStyle = "rgba(250, 204, 21, 0.65)";
  ctx.lineWidth = 3;
  ctx.setLineDash([22, 18]);
  ctx.beginPath();
  ctx.moveTo(toPxX(-11.4), laneMidY);
  ctx.lineTo(toPxX(11.4), laneMidY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Painted directional drive arrows + large P lane icon
  const drawLaneArrow = (cx: number, cy: number, dirSign: 1 | -1) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(dirSign, 1);
    ctx.fillStyle = "rgba(241, 245, 249, 0.38)";
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(6, -13);
    ctx.lineTo(6, -5);
    ctx.lineTo(-24, -5);
    ctx.lineTo(-24, 5);
    ctx.lineTo(6, 5);
    ctx.lineTo(6, 13);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  drawLaneArrow(toPxX(-6.5), toPxY(5.05), 1);
  drawLaneArrow(toPxX(6.5), toPxY(5.05), 1);
  drawLaneArrow(toPxX(-6.5), toPxY(7.35), -1);
  drawLaneArrow(toPxX(6.5), toPxY(7.35), -1);

  // Subtle asphalt "P" stencil in center drive lane
  ctx.fillStyle = "rgba(241, 245, 249, 0.16)";
  ctx.font = "900 54px Inter, system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText("P", toPxX(0), toPxY(6.15));

  // Pedestrian zebra crosswalk along front entry edge (lz ~ 8.7 .. 9.65)
  const cwTop = toPxY(8.62);
  const cwBot = toPxY(9.62);
  ctx.fillStyle = "rgba(248, 250, 252, 0.72)";
  for (let lx = -10.8; lx <= 10.2; lx += 1.35) {
    const sx = toPxX(lx);
    const sw = toPxX(lx + 0.68) - sx;
    ctx.fillRect(sx, cwTop, sw, cwBot - cwTop);
  }
  ctx.fillStyle = "rgba(248, 250, 252, 0.55)";
  ctx.fillRect(toPxX(-11.8), toPxY(8.34), toPxX(11.8) - toPxX(-11.8), 4);
}

function addBoxGeo(
  bucket: THREE.BufferGeometry[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rotY = 0,
  rotZ = 0,
  rotX = 0
): void {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  if (rotX !== 0) g.rotateX(rotX);
  if (rotZ !== 0) g.rotateZ(rotZ);
  if (rotY !== 0) g.rotateY(rotY);
  g.translate(x, y, z);
  bucket.push(g);
}

function addCylinderGeo(
  bucket: THREE.BufferGeometry[],
  rTop: number,
  rBot: number,
  h: number,
  segs: number,
  x: number,
  y: number,
  z: number,
  rotX = 0,
  rotZ = 0
): void {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs).toNonIndexed();
  if (rotX !== 0) g.rotateX(rotX);
  if (rotZ !== 0) g.rotateZ(rotZ);
  g.translate(x, y, z);
  bucket.push(g);
}

function addFoliageSphere(
  bucket: THREE.BufferGeometry[],
  radius: number,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1
): void {
  const g = new THREE.IcosahedronGeometry(radius, 1);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  bucket.push(g);
}

function finalizeStaticBatch(
  geoms: THREE.BufferGeometry[],
  mat: THREE.Material,
  parent: THREE.Group,
  castShadow: boolean,
  receiveShadow: boolean
): THREE.Mesh | null {
  if (geoms.length === 0) return null;
  const merged = geoms.length === 1 ? geoms[0] : mergeGeometries(geoms, false);
  for (const g of geoms) {
    if (g !== merged) g.dispose();
  }
  if (!merged) return null;
  const mesh = new THREE.Mesh(merged, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  parent.add(mesh);
  return mesh;
}

/**
 * Builds the realistic town car parking lot around PADDOCK_POS:
 * speckled asphalt stalls & drive lanes, crosswalk, yellow-striped wheel stops,
 * raised concrete curbs & sidewalk, tiled green grass islands with trees/shrubs,
 * park bench/bin, P totem sign + raised gate arm, safety bollards, and 6 illuminated street lights.
 */
export function buildParkingArea(
  paddockPos: { x: number; z: number },
  paddockHeading: number,
  slots: PaddockSlot[],
  baySpacing: number,
  obstacles: ObstacleOBB[],
  parent: THREE.Group
): ParkingAreaController {
  const lotGroup = new THREE.Group();
  lotGroup.name = "TownParkingLot";
  lotGroup.position.set(paddockPos.x, 0, paddockPos.z);
  lotGroup.rotation.y = paddockHeading;
  lotGroup.matrixAutoUpdate = false;
  lotGroup.updateMatrix();
  parent.add(lotGroup);

  // 1. Dynamic Canvas Asphalt Floor (Stalls + 2-Lane Drive Aisle + Crosswalk)
  const lotW = 24.0;
  const lotD = 14.4;
  const lotCenterLz = 2.85; // covers lz in [-4.35 .. +10.05]
  const floorCanvas = document.createElement("canvas");
  floorCanvas.width = 1280;
  floorCanvas.height = 768;
  const floorCtx = floorCanvas.getContext("2d")!;
  drawParkingLotFloorCanvas(floorCanvas, floorCtx, slots, baySpacing, lotW, lotD, lotCenterLz);

  const floorTex = new THREE.CanvasTexture(floorCanvas);
  floorTex.colorSpace = THREE.SRGBColorSpace;
  floorTex.anisotropy = 4;
  floorTex.needsUpdate = true;

  const floorGeo = new THREE.PlaneGeometry(lotW, lotD);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshLambertMaterial({
    map: floorTex,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.set(0, 0.006, lotCenterLz);
  floorMesh.receiveShadow = true;
  floorMesh.matrixAutoUpdate = false;
  floorMesh.updateMatrix();
  floorMesh.renderOrder = 1;
  lotGroup.add(floorMesh);

  // 2. Pulsing Emerald Open Bay Indicator
  const openShape = new THREE.Shape();
  const fw = 1.56;
  const fd = 2.95;
  const ft = 0.095;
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
  openBayFrame.position.set(slots[0].lx, 0.016, slots[0].lz);
  openBayFrame.renderOrder = 2;
  lotGroup.add(openBayFrame);

  // 3. Raised Concrete Sidewalk, Curbs & Lush Grass Lawns (merged into 3 crisp draw calls)
  const grassBucket: THREE.BufferGeometry[] = [];
  const walkBucket: THREE.BufferGeometry[] = [];
  const curbBucket: THREE.BufferGeometry[] = [];

  // Rear concrete pedestrian walkway behind bays (lx: -12.0..12.0, lz: -4.75..-3.55)
  addBoxGeo(walkBucket, 24.0, 0.09, 1.20, 0, 0.045, -4.15);

  // Rear park lawn (lx: -14.6..14.6, lz: -6.95..-4.75)
  addBoxGeo(grassBucket, 29.0, 0.10, 2.15, 0, 0.05, -5.85);
  // Left flanking grass planter island (lx: -14.5..-12.05, lz: -4.75..+3.65)
  addBoxGeo(grassBucket, 2.40, 0.10, 8.35, -13.28, 0.05, -0.55);
  // Right flanking grass planter island (lx: +12.05..+14.5, lz: -4.75..+3.65)
  addBoxGeo(grassBucket, 2.40, 0.10, 8.35, 13.28, 0.05, -0.55);

  // Concrete curbs edging sidewalk + outer lot boundaries
  addBoxGeo(curbBucket, 24.0, 0.16, 0.18, 0, 0.08, -3.55); // behind wheel stops
  addBoxGeo(curbBucket, 29.4, 0.16, 0.22, 0, 0.08, -7.02); // rear outer perimeter
  addBoxGeo(curbBucket, 0.22, 0.16, 10.9, -14.59, 0.08, -1.65); // far left edge
  addBoxGeo(curbBucket, 0.22, 0.16, 10.9, 14.59, 0.08, -1.65); // far right edge
  addBoxGeo(curbBucket, 0.20, 0.16, 7.30, -12.02, 0.08, 0.00); // left island inner curb
  addBoxGeo(curbBucket, 0.20, 0.16, 7.30, 12.02, 0.08, 0.00); // right island inner curb
  addBoxGeo(curbBucket, 2.75, 0.16, 0.24, -13.30, 0.08, 3.68); // left island front nose curb
  addBoxGeo(curbBucket, 2.75, 0.16, 0.24, 13.30, 0.08, 3.68); // right island front nose curb

  const grassMat = new THREE.MeshStandardMaterial({
    map: createLushGrassTexture(),
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.55,
  });
  const walkMat = new THREE.MeshStandardMaterial({
    map: createSidewalkConcreteTexture(),
    roughness: 0.85,
    metalness: 0.02,
    envMapIntensity: 0.65,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x9aa3b2,
    roughness: 0.82,
    metalness: 0.04,
    envMapIntensity: 0.65,
  });

  finalizeStaticBatch(grassBucket, grassMat, lotGroup, false, true);
  finalizeStaticBatch(walkBucket, walkMat, lotGroup, false, true);
  finalizeStaticBatch(curbBucket, curbMat, lotGroup, true, true);

  // 4. Low Trimmed Perimeter Planter Hedges (cleanly tucked on islands; folio-2025 trees frame exterior)
  const leafDarkBucket: THREE.BufferGeometry[] = [];
  const leafLightBucket: THREE.BufferGeometry[] = [];
  const shrubCoords: Array<[number, number, number]> = [
    [-7.6, -5.85, 0.44],
    [-6.7, -5.90, 0.36],
    [-1.4, -5.85, 0.40],
    [1.4, -5.85, 0.42],
    [6.7, -5.90, 0.38],
    [7.6, -5.85, 0.44],
    [-13.3, -2.8, 0.42],
    [-13.3, 1.45, 0.38],
    [13.3, -2.8, 0.42],
    [13.3, 1.45, 0.38],
  ];
  for (const [sx, sz, sr] of shrubCoords) {
    addFoliageSphere(leafDarkBucket, sr, sx, 0.10 + sr * 0.42, sz, 1.35, 0.65, 1.15);
    addFoliageSphere(leafLightBucket, sr * 0.72, sx + sr * 0.32, 0.10 + sr * 0.54, sz + sr * 0.10, 1.12, 0.68, 1.04);
  }

  const leafDarkMat = new THREE.MeshStandardMaterial({ color: 0x7e9428, roughness: 0.86, metalness: 0.02, envMapIntensity: 0.52 });
  const leafLightMat = new THREE.MeshStandardMaterial({ color: 0xc8c436, roughness: 0.84, metalness: 0.02, envMapIntensity: 0.58 });

  finalizeStaticBatch(leafDarkBucket, leafDarkMat, lotGroup, true, true);
  finalizeStaticBatch(leafLightBucket, leafLightMat, lotGroup, true, false);

  // 5. Realistic Street Lights (6 LED Cobrahead Lampposts + Soft Warm Light Cones & Ground Pools)
  const poleMetalBucket: THREE.BufferGeometry[] = [];
  const lampLensBucket: THREE.BufferGeometry[] = [];
  const lightConeBucket: THREE.BufferGeometry[] = [];
  const lightPoolTex = createStreetLightPoolTexture();
  const lightPoolMat = new THREE.MeshBasicMaterial({
    map: lightPoolTex,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  const streetLights: Array<{ lx: number; lz: number; yaw: number }> = [
    // Rear walkway lights shining over the parked bays (+Z direction)
    { lx: -10.35, lz: -4.28, yaw: 0 },
    { lx: -3.45, lz: -4.28, yaw: 0 },
    { lx: 3.45, lz: -4.28, yaw: 0 },
    { lx: 10.35, lz: -4.28, yaw: 0 },
    // Entry/exit island street lights shining onto the front aisle (+X and -X)
    { lx: -12.75, lz: 2.95, yaw: Math.PI * 0.5 },
    { lx: 12.75, lz: 2.95, yaw: -Math.PI * 0.5 },
  ];

  const poolPlaneGeo = new THREE.PlaneGeometry(5.8, 5.8);
  poolPlaneGeo.rotateX(-Math.PI / 2);

  for (const sl of streetLights) {
    const sinY = Math.sin(sl.yaw);
    const cosY = Math.cos(sl.yaw);
    const toLot = (dx: number, dz: number) => ({
      x: sl.lx + dx * cosY + dz * sinY,
      z: sl.lz - dx * sinY + dz * cosY,
    });

    // Base plinth + tapered tall pole
    addCylinderGeo(poleMetalBucket, 0.13, 0.16, 0.44, 8, sl.lx, 0.22, sl.lz);
    addCylinderGeo(poleMetalBucket, 0.055, 0.09, 4.45, 8, sl.lx, 2.45, sl.lz);
    addCylinderGeo(poleMetalBucket, 0.11, 0.11, 0.07, 8, sl.lx, 4.65, sl.lz);

    // Swept horizontal cantilever arm extending forward toward bays
    const armMid = toLot(0, 0.62);
    addBoxGeo(poleMetalBucket, 0.08, 0.08, 1.32, armMid.x, 4.78, armMid.z, sl.yaw, 0, -0.10);

    // Sleek cobrahead luminaire housing + bright warm LED lens underneath
    const headPos = toLot(0, 1.28);
    addBoxGeo(poleMetalBucket, 0.36, 0.11, 0.62, headPos.x, 4.86, headPos.z, sl.yaw);
    addBoxGeo(lampLensBucket, 0.28, 0.03, 0.48, headPos.x, 4.795, headPos.z, sl.yaw);

    // Soft additive volumetric cone under luminaire
    const cone = new THREE.ConeGeometry(2.15, 4.7, 14, 1, true);
    cone.translate(headPos.x, 2.42, headPos.z);
    lightConeBucket.push(cone);

    // Subtle warm ground illumination pool on asphalt
    const pool = new THREE.Mesh(poolPlaneGeo, lightPoolMat);
    pool.position.set(headPos.x, 0.014, headPos.z);
    pool.renderOrder = 2;
    pool.matrixAutoUpdate = false;
    pool.updateMatrix();
    lotGroup.add(pool);
  }

  const poleMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e2530,
    roughness: 0.34,
    metalness: 0.72,
    envMapIntensity: 1.35,
  });
  const lampLensMat = new THREE.MeshStandardMaterial({
    color: 0xfff7e2,
    emissive: 0xffdf99,
    emissiveIntensity: 3.0,
    roughness: 0.15,
  });
  const lightConeMat = new THREE.MeshBasicMaterial({
    color: 0xfde68a,
    transparent: true,
    opacity: 0.028,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  finalizeStaticBatch(poleMetalBucket, poleMetalMat, lotGroup, true, false);
  finalizeStaticBatch(lampLensBucket, lampLensMat, lotGroup, false, false);
  finalizeStaticBatch(lightConeBucket, lightConeMat, lotGroup, false, false);

  // 6. Yellow-Striped Wheel Stops + Safety Bollards + Park Bench + Entry "P" Totem Sign & Gate Arm
  const stopDarkBucket: THREE.BufferGeometry[] = [];
  const yellowAccentBucket: THREE.BufferGeometry[] = [];
  const woodBucket: THREE.BufferGeometry[] = [];

  for (const s of slots) {
    // Low wheel stop per bay with twin yellow caution stripes
    addBoxGeo(stopDarkBucket, 1.72, 0.13, 0.24, s.lx, 0.065, -3.02);
    addBoxGeo(yellowAccentBucket, 0.34, 0.025, 0.25, s.lx - 0.52, 0.132, -3.02);
    addBoxGeo(yellowAccentBucket, 0.34, 0.025, 0.25, s.lx + 0.52, 0.132, -3.02);
  }

  // Yellow-capped steel bollards at entry island noses (protecting lampposts & P sign)
  const bollardCoords: Array<[number, number]> = [
    [-12.22, 3.45],
    [-12.88, 3.45],
    [12.22, 3.45],
    [12.88, 3.45],
  ];
  for (const [bx, bz] of bollardCoords) {
    addCylinderGeo(stopDarkBucket, 0.065, 0.075, 0.78, 8, bx, 0.39, bz);
    addCylinderGeo(yellowAccentBucket, 0.068, 0.068, 0.14, 8, bx, 0.66, bz);
  }

  // Wooden slatted park bench & litter bin along rear concrete walkway
  const benchX = -0.0;
  const benchZ = -4.22;
  addBoxGeo(stopDarkBucket, 0.07, 0.42, 0.44, benchX - 0.72, 0.26, benchZ);
  addBoxGeo(stopDarkBucket, 0.07, 0.42, 0.44, benchX + 0.72, 0.26, benchZ);
  addBoxGeo(woodBucket, 1.74, 0.06, 0.42, benchX, 0.48, benchZ + 0.04); // seat
  addBoxGeo(woodBucket, 1.74, 0.34, 0.06, benchX, 0.72, benchZ - 0.18, 0, 0, -0.14); // backrest
  // Roadside trash bin beside bench
  addCylinderGeo(stopDarkBucket, 0.20, 0.18, 0.74, 10, benchX + 1.45, 0.42, benchZ);

  // Entry "P" Parking Sign Totem + raised boom arm on Left Island (lx = -13.3, lz = 2.05)
  addBoxGeo(stopDarkBucket, 0.16, 2.35, 0.16, -13.3, 1.18, 2.05);
  const signTex = createParkingSignTexture();
  const signBoardMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissiveMap: signTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.22,
    roughness: 0.35,
  });
  const signFace = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.38, 0.08), signBoardMat);
  signFace.position.set(-13.3, 2.35, 2.05);
  signFace.castShadow = true;
  signFace.matrixAutoUpdate = false;
  signFace.updateMatrix();
  lotGroup.add(signFace);

  // Open toll/boom gate pedestal on left entry island (arm raised 72 deg so entrance is open)
  addBoxGeo(yellowAccentBucket, 0.36, 0.96, 0.36, -12.38, 0.52, 3.05);
  addBoxGeo(stopDarkBucket, 0.40, 0.12, 0.40, -12.38, 0.08, 3.05);
  addBoxGeo(woodBucket, 2.25, 0.07, 0.07, -11.95, 1.85, 3.05, 0, 1.18);

  const stopDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e242f, roughness: 0.72, metalness: 0.25 });
  const yellowAccentMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.42, metalness: 0.15 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9c6b43, roughness: 0.76, metalness: 0.04 });

  finalizeStaticBatch(stopDarkBucket, stopDarkMat, lotGroup, true, true);
  finalizeStaticBatch(yellowAccentBucket, yellowAccentMat, lotGroup, true, false);
  finalizeStaticBatch(woodBucket, woodMat, lotGroup, true, false);

  // 7. Solid Perimeter Curbs & Grass Island Physics Colliders (keeping all 6 bays & front aisle wide open!)
  const addLotCollider = (lx: number, lz: number, hx: number, hz: number, aiKeepOut = false) => {
    const w = localToWorld(paddockPos, paddockHeading, lx, lz);
    obstacles.push({
      x: w.x,
      z: w.z,
      heading: paddockHeading,
      hx,
      hz,
      active: true,
      ...(aiKeepOut ? { aiKeepOut: true } : {}),
    });
  };

  // Solid raised curb & tree planter colliders (player cleanly bumps off rear sidewalk & left/right lawns)
  addLotCollider(0, -5.35, 14.6, 1.75); // rear lawn + sidewalk curb behind wheel stops
  addLotCollider(-13.3, -0.55, 1.32, 4.25); // left lawn island (trees, P sign, bollards, lampposts)
  addLotCollider(13.3, -0.55, 1.32, 4.25); // right lawn island (trees, bollards, lampposts)

  // Expanded AI keep-out envelope so chase AI drifts cleanly around the curbed lot without clipping trees
  addLotCollider(0, -1.65, 15.1, 5.55, true);

  return {
    group: lotGroup,
    redrawFloor(carLabelLookup) {
      drawParkingLotFloorCanvas(floorCanvas, floorCtx, slots, baySpacing, lotW, lotD, lotCenterLz, carLabelLookup);
      floorTex.needsUpdate = true;
    },
    pulseHighlight(timeSec, isParkedInOpenBay) {
      openBayMat.color.setHex(isParkedInOpenBay ? 0x2563eb : 0x10b981);
      openBayMat.opacity = isParkedInOpenBay
        ? 0.88
        : 0.42 + 0.34 * (0.5 + 0.5 * Math.sin(timeSec * 3.4));
    },
    updateOpenBayPosition(worldX, worldZ) {
      // Derive local position cleanly from matching slot or world coords
      const matched = slots.find((s) => Math.abs(s.worldX - worldX) < 0.05 && Math.abs(s.worldZ - worldZ) < 0.05);
      if (matched) {
        openBayFrame.position.set(matched.lx, 0.016, matched.lz);
      }
    },
  };
}
