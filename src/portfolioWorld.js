import * as THREE from "three";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import boldFontData from "./assets/architecturalBoldFont.js";

const LANDMARK_POS = { x: 10, z: 24 };
// Oriented -135 deg so flat ground elements read left-to-right and bottom-to-top in the isometric topdown view
const LANDMARK_HEADING = (-3 * Math.PI) / 4;

const PADDOCK_POS = { x: -24, z: 15 };
const PADDOCK_HEADING = (-3 * Math.PI) / 4;
const BAY_SPACING = 3.45;

const ABOUT_POS = { x: 31, z: -3 };
const ABOUT_HEADING = (-3 * Math.PI) / 4;

const EXTRA_CAR_DEFS = [
  { id: "audi_r8c", url: "/models/parked_audi_r8c.glb", tag: "AUDI R8C", hx: 0.99, hz: 2.38 },
  { id: "mclaren_650s", url: "/models/parked_mclaren_650s.glb", tag: "650S GT3", hx: 1.04, hz: 2.32 },
  { id: "porsche_992", url: "/models/parked_porsche_992.glb", tag: "992 GT3 R", hx: 1.02, hz: 2.38 },
  { id: "bmw_m4", url: "/models/parked_bmw_m4.glb", tag: "M4 GT3 EVO", hx: 1.02, hz: 2.50 },
  { id: "redbull_rb22", url: "/models/parked_rb22.glb", tag: "REDBULL RB22", hx: 0.96, hz: 2.70 },
];

function localToWorld(origin, heading, lx, lz) {
  const cosH = Math.cos(heading);
  const sinH = Math.sin(heading);
  return {
    x: origin.x + lx * cosH + lz * sinH,
    z: origin.z - lx * sinH + lz * cosH,
  };
}

function drawPaddockFloorCanvas(canvas, ctx, slots, padW, padD, carLabelLookup) {
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const pxPerM_X = w / padW;
  const pxPerM_Z = h / padD;
  const cx = w * 0.5;
  const cz = h * 0.5;

  // Clean outer light architectural border + dark asphalt parking pad for 6 stalls (1 open + 5 parked)
  const pad = 14;
  ctx.fillStyle = "rgba(218, 224, 234, 0.90)";
  ctx.fillRect(pad, pad, w - pad * 2, h - pad * 2);

  const innerPadX = pad + 18;
  const innerTop = cz - 3.45 * pxPerM_Z;
  const innerBot = cz + 3.10 * pxPerM_Z;
  ctx.fillStyle = "rgba(32, 38, 48, 0.92)";
  ctx.fillRect(innerPadX, innerTop, w - innerPadX * 2, innerBot - innerTop);

  // Subtle stall center guidelines, painted dividers, and empty drop-off bay indicator
  const halfSpan = (slots.length * BAY_SPACING) * 0.5;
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

  // Crisp crimson race-paddock pit lane edge line in front of noses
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

  // Architectural corner brackets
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

function createPaddockFloorTexture(slots, padW, padD, carLabelLookup) {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  drawPaddockFloorCanvas(canvas, ctx, slots, padW, padD, carLabelLookup);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return {
    tex,
    redraw(nextLookup) {
      drawPaddockFloorCanvas(canvas, ctx, slots, padW, padD, nextLookup || carLabelLookup);
      tex.needsUpdate = true;
    },
  };
}

function addGuideChevrons(targetPos, chevGeo, chevMat, distances, group) {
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

const EXTRA_FONT_GLYPHS = {
  "\u00b7": { ha: 380, o: "m 140 240 l 240 240 l 240 340 l 140 340" }, // ·
  "'": { ha: 260, o: "m 95 490 l 165 490 l 190 710 l 80 710" },
  '"': { ha: 440, o: "m 75 490 l 145 490 l 170 710 l 60 710 m 255 490 l 325 490 l 350 710 l 240 710" },
  "\u2014": { ha: 720, o: "m 40 250 l 680 250 l 680 330 l 40 330" }, // —
  "[": { ha: 360, o: "m 80 -100 l 300 -100 l 300 -15 l 175 -15 l 175 635 l 300 635 l 300 720 l 80 720" },
  "]": { ha: 360, o: "m 60 -100 l 280 -100 l 280 720 l 60 720 l 60 635 l 185 635 l 185 -15 l 60 -15" },
  "\u2193": { ha: 560, o: "m 245 190 l 245 700 l 315 700 l 315 190 l 435 190 l 280 -20 l 125 190" }, // ↓
  "\u2197": { ha: 620, o: "m 110 75 l 415 380 l 285 380 l 285 450 l 540 450 l 540 195 l 470 195 l 470 325 l 165 20" }, // ↗
  "\u2726": { ha: 640, o: "m 320 690 l 395 405 l 680 330 l 395 255 l 320 -30 l 245 255 l -40 330 l 245 405" }, // ✦
};

const AUGMENTED_FONT_DATA = {
  ...boldFontData,
  glyphs: { ...boldFontData.glyphs, ...EXTRA_FONT_GLYPHS },
};

function createGlyphCache(font) {
  const cache = new Map();
  return (ch, opts) => {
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
    if (cache.has(key)) return cache.get(key);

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
    // Lay thick 3D letter flat face-up on floor: +X right, -Z letter up, +Y extrude height upward
    geo.rotateX(-Math.PI / 2);
    geo.computeBoundingBox();
    const box = geo.boundingBox;
    const width = box.max.x - box.min.x;
    const depthZ = box.max.z - box.min.z;
    const centerX = (box.min.x + box.max.x) * 0.5;
    const centerZ = (box.min.z + box.max.z) * 0.5;
    geo.translate(-centerX, -box.min.y, -centerZ);
    geo.computeBoundingBox();

    const entry = { geo, width, depth: depthZ, centerX, centerZ };
    cache.set(key, entry);
    return entry;
  };
}

function layoutRowGlyphs(getGlyph, text, opts) {
  const { size, scaleX = 1.0, trackingFactor = 0.075 } = opts;
  const scale = (size / AUGMENTED_FONT_DATA.resolution) * scaleX;
  const tracking = size * trackingFactor;

  const items = [];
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

function createAboutBorderTexture() {
  const w = 512;
  const h = 360;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, w, h);

  // Subtle architectural floor slab framing under the 3D About text (zero 2D typography)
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

function createZonePadTexture(label, accentSub) {
  const w = 512;
  const h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(15, 20, 28, 0.22)";
  ctx.lineWidth = 3;
  const pad = 14;
  const bLen = 34;
  ctx.beginPath();
  ctx.moveTo(pad, pad + bLen);
  ctx.lineTo(pad, pad);
  ctx.lineTo(pad + bLen, pad);
  ctx.moveTo(w - pad - bLen, pad);
  ctx.lineTo(w - pad, pad);
  ctx.lineTo(w - pad, pad + bLen);
  ctx.moveTo(pad, h - pad - bLen);
  ctx.lineTo(pad, h - pad);
  ctx.lineTo(pad + bLen, h - pad);
  ctx.moveTo(w - pad - bLen, h - pad);
  ctx.lineTo(w - pad, h - pad);
  ctx.lineTo(w - pad, h - pad - bLen);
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

function buildDynamicTextRow(getGlyph, text, rowOffsetZ, mat, parentGroup, opts) {
  const {
    origin = LANDMARK_POS,
    heading = LANDMARK_HEADING,
    align = "center",
    alignX = 0,
    receiveShadow = true,
  } = opts;
  const row = layoutRowGlyphs(getGlyph, text, opts);
  const anchorShift = align === "left" ? row.leftEdge - alignX : row.centerX - alignX;

  const bodies = row.items.map((item) => {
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

function appendStaticTextGeometries(getGlyph, text, rowOffsetZ, opts, bucket) {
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

function finalizeStaticBatch(geoms, mat, parentGroup, castShadow = true) {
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

/**
 * Builds the 3D driving portfolio spatial landmarks:
 * - Thick, flat matte-black knockable 3D letter blocks ("PRINSON ROYAL NAZARETH") with full rigid-body physics
 * - Race Paddock parking zone with 5 optimized GLB vehicles
 * - Zone 03 full 3D extruded About installation with smashable 3D headline letters & raised 3D bio/quote/actions
 */
export function createPortfolioWorld(scene) {
  const group = new THREE.Group();
  group.name = "PortfolioWorld";
  scene.add(group);

  const font = new FontLoader().parse(AUGMENTED_FONT_DATA);
  const getGlyph = createGlyphCache(font);

  // Satin matte obsidian black material: fast standard PBR without expensive clearcoat overhead
  const letterBlackMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x050608),
    metalness: 0.14,
    roughness: 0.48,
    envMapIntensity: 0.75,
  });

  // Chunky ~0.72m tall beveled flat blocks (hood/fender height of GT-Rs for satisfying smashing!)
  const landmarkOpts = {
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
  // Adjust topRow Z offset symmetrically based on actual row depths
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

  const letters = [...topRow.bodies, ...bottomRow.bodies];

  // Minimalist corner bracket framing placed flat on the floor beneath the letter arrangement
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

  // Subtle floor directional chevrons from spawn (0, 0) leading to the landmark
  const chevMat = new THREE.MeshBasicMaterial({
    color: 0x161b24,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const chevShape = new THREE.Shape();
  // Oriented -Y in 2D shape so after rotateX(-PI/2) tip points along +Z local (direction of yaw)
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

  // Zone 03: Full 3D extruded editorial "ABOUT" installation laid flat on the ground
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

  // Smashable 3D beveled black headline blocks ("I LOVE CLEAN CODE...")
  const aboutLeftX = -12.1;
  const aboutHeadlineMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x161a22),
    metalness: 0.14,
    roughness: 0.45,
    envMapIntensity: 0.8,
  });
  const aboutHeadOpts = {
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
  const aboutHeadlineLines = [
    ["I LOVE CLEAN CODE, ELEGANT", -6.05],
    ["TYPOGRAPHY, MODERN DEVELOPER", -4.55],
    ["TOOLING, AND SELF-HOSTED SOFTWARE", -3.05],
    ["WHERE YOU OWN YOUR DATA.", -1.55],
  ];
  for (const [text, rowZ] of aboutHeadlineLines) {
    const built = buildDynamicTextRow(getGlyph, text, rowZ, aboutHeadlineMat, group, aboutHeadOpts);
    letters.push(...built.bodies);
  }

  // Batched 3D extruded relief typography for Eyebrow, Bio, Italic Quote, Rule Bar, Stats & Actions
  const inkDarkBucket = [];
  const inkMutedBucket = [];
  const inkBlueBucket = [];
  const inkRedBucket = [];

  appendStaticTextGeometries(
    getGlyph,
    "PRINSON ROYAL NAZARETH \u00B7 DEVELOPER & BUILDER",
    -7.6,
    { size: 0.42, depth: 0.10, curveSegments: 2, trackingFactor: 0.09, align: "left", alignX: aboutLeftX },
    inkMutedBucket
  );

  const bioLines = [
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

  const quoteLines = [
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

  // Real 3D extruded horizontal rule strip on the floor (non-indexed to match TextGeometry)
  const ruleGeo = new THREE.BoxGeometry(24.2, 0.055, 0.06).toNonIndexed();
  const ruleWorld = localToWorld(ABOUT_POS, ABOUT_HEADING, 0.0, 4.95);
  ruleGeo.rotateY(ABOUT_HEADING);
  ruleGeo.translate(ruleWorld.x, 0.0275, ruleWorld.z);
  inkMutedBucket.push(ruleGeo);

  // Bottom Row 1: Stats + RESUME.PDF with real 3D underline bar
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

  // Bottom Row 2: [SAY HI] + blue ✦ + 118/119 + CHAI ↗ + 03 // ABOUT ME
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
  const countBucket118 = [];
  const countBucket119 = [];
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

  const aboutInkMat = new THREE.MeshStandardMaterial({
    color: 0x1e242d,
    metalness: 0.14,
    roughness: 0.46,
  });
  const aboutMutedMat = new THREE.MeshStandardMaterial({
    color: 0x525d6d,
    metalness: 0.10,
    roughness: 0.54,
  });
  const aboutBlueMat = new THREE.MeshStandardMaterial({
    color: 0x2c74b3,
    metalness: 0.18,
    roughness: 0.38,
  });
  const aboutRedMat = new THREE.MeshStandardMaterial({
    color: 0xd63418,
    metalness: 0.16,
    roughness: 0.42,
  });

  finalizeStaticBatch(inkDarkBucket, aboutInkMat, group, true);
  finalizeStaticBatch(inkMutedBucket, aboutMutedMat, group, true);
  finalizeStaticBatch(inkBlueBucket, aboutBlueMat, group, true);
  finalizeStaticBatch(inkRedBucket, aboutRedMat, group, true);
  const count118Mesh = finalizeStaticBatch(countBucket118, aboutInkMat, group, true);
  const count119Mesh = finalizeStaticBatch(countBucket119, aboutInkMat, group, true);
  if (count119Mesh) count119Mesh.visible = false;

  // Dedicated Zone 02: Race Paddock 6-bay Parking Pit (1 open bay for your current car + 5 selectable showcase cars)
  const obstacles = [];
  const totalSlots = 6;
  const halfMid = (totalSlots - 1) * 0.5;
  const parkedSlots = Array.from({ length: totalSlots }, (_, idx) => {
    const def = idx === 0 ? null : EXTRA_CAR_DEFS[idx - 1];
    const lx = (idx - halfMid) * BAY_SPACING;
    const lz = -0.15;
    const world = localToWorld(PADDOCK_POS, PADDOCK_HEADING, lx, lz);
    const exitWorld = localToWorld(PADDOCK_POS, PADDOCK_HEADING, lx, 6.5);
    const obstacle = {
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

  // Subtle glowing 3D perimeter frame highlight on the currently open parking stall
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

  // Batched dark rubber wheel stops behind every parked bay (1 draw call)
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

  const zones = [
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
  ];

  let lastAtZone = false;
  return {
    group,
    letters,
    obstacles,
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
      let activeZone = null;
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
