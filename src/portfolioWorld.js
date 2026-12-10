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
const BAY_SPACING = 3.20;

const ABOUT_POS = { x: 25, z: 0 };
const ABOUT_HEADING = (-3 * Math.PI) / 4;

const EXTRA_CAR_DEFS = [
  { id: "audi_r8c", url: "/models/parked_audi_r8c.glb", tag: "01 · AUDI R8C", hx: 0.99, hz: 2.38 },
  { id: "mclaren_650s", url: "/models/parked_mclaren_650s.glb", tag: "02 · 650S GT3", hx: 1.04, hz: 2.32 },
  { id: "porsche_992", url: "/models/parked_porsche_992.glb", tag: "03 · 992 GT3 R", hx: 1.02, hz: 2.38 },
  { id: "bmw_m4", url: "/models/parked_bmw_m4.glb", tag: "04 · M4 GT3 EVO", hx: 1.02, hz: 2.50 },
  { id: "redbull_rb22", url: "/models/parked_rb22.glb", tag: "05 · REDBULL RB22", hx: 0.96, hz: 2.70 },
];

function localToWorld(origin, heading, lx, lz) {
  const cosH = Math.cos(heading);
  const sinH = Math.sin(heading);
  return {
    x: origin.x + lx * cosH + lz * sinH,
    z: origin.z - lx * sinH + lz * cosH,
  };
}

function createPaddockFloorTexture(slots, padW, padD) {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, w, h);

  const pxPerM_X = w / padW;
  const pxPerM_Z = h / padD;
  const cx = w * 0.5;
  const cz = h * 0.5;

  // Clean outer light architectural border + dark asphalt parking pad so white/silver cars pop crisply
  const pad = 14;
  ctx.fillStyle = "rgba(218, 224, 234, 0.88)";
  ctx.fillRect(pad, pad, w - pad * 2, h - pad * 2);

  const innerPadX = pad + 18;
  const innerTop = cz - 3.45 * pxPerM_Z;
  const innerBot = cz + 3.10 * pxPerM_Z;
  ctx.fillStyle = "rgba(32, 38, 48, 0.92)";
  ctx.fillRect(innerPadX, innerTop, w - innerPadX * 2, innerBot - innerTop);

  // Subtle stall center guidelines & painted bay separators
  ctx.strokeStyle = "rgba(241, 245, 249, 0.78)";
  ctx.lineWidth = 3;
  const halfSpan = (slots.length * BAY_SPACING) * 0.5;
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
    ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
    ctx.fillText(s.tag, px, innerBot + 24);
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
  ctx.fillText("02 // RACE PADDOCK · PARKING BAY", pad + 18, h - 22);

  ctx.fillStyle = "rgba(214, 52, 24, 0.88)";
  ctx.textAlign = "right";
  ctx.fillText("5 SHOWCASE CARS", w - pad - 18, h - 22);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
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

function createAboutFloorTexture() {
  const w = 2048;
  const h = 1440;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  const paint = () => {
    ctx.clearRect(0, 0, w, h);

    // Subtle frosted architectural stone/concrete studio plate matching world palette
    const pad = 34;
    ctx.fillStyle = "rgba(232, 236, 241, 0.88)";
    ctx.fillRect(pad, pad, w - pad * 2, h - pad * 2);

    ctx.strokeStyle = "rgba(31, 36, 44, 0.16)";
    ctx.lineWidth = 4;
    ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);

    // Architectural corner brackets
    ctx.strokeStyle = "rgba(31, 36, 44, 0.36)";
    ctx.lineWidth = 7;
    const bLen = 68;
    ctx.beginPath();
    ctx.moveTo(pad, pad + bLen); ctx.lineTo(pad, pad); ctx.lineTo(pad + bLen, pad);
    ctx.moveTo(w - pad - bLen, pad); ctx.lineTo(w - pad, pad); ctx.lineTo(w - pad, pad + bLen);
    ctx.moveTo(pad, h - pad - bLen); ctx.lineTo(pad, h - pad); ctx.lineTo(pad + bLen, h - pad);
    ctx.moveTo(w - pad - bLen, h - pad); ctx.lineTo(w - pad, h - pad); ctx.lineTo(w - pad, h - pad - bLen);
    ctx.stroke();

    const left = 104;
    let y = 148;

    // Eyebrow
    ctx.fillStyle = "#4d5562";
    ctx.font = "500 30px 'JetBrains Mono', monospace";
    ctx.textAlign = "left";
    ctx.fillText("PRINSON ROYAL NAZARETH \u00B7 DEVELOPER & BUILDER", left, y);
    y += 136;

    // Hero Condensed Headline (4 lines matching reference screenshot with balanced right padding)
    ctx.fillStyle = "#1f242c";
    ctx.font = "700 104px 'Anton', 'Arial Narrow', Impact, sans-serif";
    const lines = [
      "I LOVE CLEAN CODE, ELEGANT",
      "TYPOGRAPHY, MODERN DEVELOPER",
      "TOOLING, AND SELF-HOSTED SOFTWARE",
      "WHERE YOU OWN YOUR DATA.",
    ];
    for (const line of lines) {
      ctx.fillText(line, left, y);
      y += 116;
    }

    y += 42;
    // Bio paragraph
    ctx.fillStyle = "#363d48";
    ctx.font = "500 42px 'JetBrains Mono', monospace";
    const bioLines = [
      "I'm a developer with a deep passion for building",
      "clean, performant, and user-focused digital",
      "experiences.",
    ];
    for (const bl of bioLines) {
      ctx.fillText(bl, left, y);
      y += 62;
    }

    y += 38;
    // Houtarou Oreki italic quote
    ctx.fillStyle = "#626d7d";
    ctx.font = "italic 400 37px 'JetBrains Mono', monospace";
    const quoteLines = [
      '"If I don\'t have to do it, I won\'t. If I have',
      'to do it, I\'ll make it quick." \u2014 Houtarou Oreki',
    ];
    for (const ql of quoteLines) {
      ctx.fillText(ql, left, y);
      y += 54;
    }

    // Bottom rule + stats metadata bar
    const ruleY = h - 220;
    ctx.strokeStyle = "rgba(31, 36, 44, 0.16)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(left, ruleY);
    ctx.lineTo(w - left, ruleY);
    ctx.stroke();

    ctx.fillStyle = "#4d5562";
    ctx.font = "600 32px 'JetBrains Mono', monospace";
    ctx.fillText("03 FLAGSHIPS  \u00B7  09+ REPOS  \u00B7  11 STACK  \u00B7  SOUND OFF", left, ruleY + 62);

    ctx.fillStyle = "#1f242c";
    ctx.textAlign = "right";
    ctx.fillText("RESUME.PDF \u21E3", w - left, ruleY + 62);

    ctx.textAlign = "left";
    ctx.fillStyle = "#1f242c";
    ctx.fillText("[SAY HI]", left, ruleY + 122);
    ctx.fillStyle = "#2c74b3";
    ctx.fillText("\u2726 118", left + 195, ruleY + 122);
    ctx.fillStyle = "#5b6472";
    ctx.fillText("CHAI \u2197", left + 355, ruleY + 122);

    ctx.fillStyle = "rgba(214, 52, 24, 0.85)";
    ctx.textAlign = "right";
    ctx.fillText("03 // ABOUT ME", w - left, ruleY + 122);

    tex.needsUpdate = true;
  };

  paint();
  if (typeof document !== "undefined" && document.fonts?.ready) {
    document.fonts.ready.then(paint);
  }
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

/**
 * Generates an independent thick dynamic 3D mesh & rigid-body descriptor for every visible letter in a row.
 */
function buildRowLetterBodies(font, text, size, height, rowOffsetZ, mat, parentGroup) {
  const scale = size / boldFontData.resolution;
  const tracking = size * 0.085; // Clean gap avoids bevel touching neighbor colliders at rest
  const bevel = 0.04;
  const bevelSize = 0.032;

  const built = [];
  let cursorX = 0;
  let minZRow = Infinity;
  let maxZRow = -Infinity;

  for (const ch of text) {
    const glyph = boldFontData.glyphs[ch] || boldFontData.glyphs[" "];
    const adv = (glyph?.ha || 400) * scale;
    if (ch === " ") {
      cursorX += adv + tracking;
      continue;
    }

    const geo = new TextGeometry(ch, {
      font,
      size,
      depth: height,
      curveSegments: 5,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize,
      bevelSegments: 1,
    });
    // Lay thick 3D letter flat face-up on floor: +X right, -Z letter up, +Y extrude height upward
    geo.rotateX(-Math.PI / 2);
    geo.computeBoundingBox();
    const box = geo.boundingBox;

    const width = box.max.x - box.min.x;
    const depth = box.max.z - box.min.z;
    const centerX = (box.min.x + box.max.x) * 0.5;
    const centerZ = (box.min.z + box.max.z) * 0.5;

    minZRow = Math.min(minZRow, box.min.z);
    maxZRow = Math.max(maxZRow, box.max.z);

    // Recenter each glyph geometry cleanly on its own center of mass with bottom flush at Y = 0
    geo.translate(-centerX, -box.min.y, -centerZ);
    geo.computeBoundingBox();

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.rotation.order = "YXZ";
    parentGroup.add(mesh);

    built.push({
      char: ch,
      mesh,
      localX: cursorX + centerX,
      localZ: centerZ,
      hx: Math.max(0.18, width * 0.46),
      hz: Math.max(0.24, depth * 0.46),
      width,
      depth,
    });

    cursorX += adv + tracking;
  }

  const totalWidth = Math.max(0, cursorX - tracking);
  const rowCenterX =
    built.length > 0
      ? (built[0].localX - built[0].width * 0.5 + built[built.length - 1].localX + built[built.length - 1].width * 0.5) * 0.5
      : totalWidth * 0.5;
  const rowCenterZ = (minZRow + maxZRow) * 0.5;

  const cosH = Math.cos(LANDMARK_HEADING);
  const sinH = Math.sin(LANDMARK_HEADING);

  const bodies = built.map((b) => {
    const lx = b.localX - rowCenterX;
    const lz = b.localZ - rowCenterZ + rowOffsetZ;
    const { x: wx, z: wz } = localToWorld(LANDMARK_POS, LANDMARK_HEADING, lx, lz);

    const area = b.width * b.depth;
    const mass = Math.max(130, Math.min(340, area * 125));

    const body = {
      char: b.char,
      mesh: b.mesh,
      homePos: { x: wx, z: wz },
      homeHeading: LANDMARK_HEADING,
      pos: new THREE.Vector3(wx, 0, wz),
      vel: new THREE.Vector3(0, 0, 0),
      heading: LANDMARK_HEADING,
      yawRate: 0,
      hx: b.hx,
      hz: b.hz,
      mass,
      tiltX: 0,
      tiltZ: 0,
      tiltVelX: 0,
      tiltVelZ: 0,
    };

    body.mesh.position.set(wx, 0, wz);
    body.mesh.rotation.set(0, LANDMARK_HEADING, 0);
    return body;
  });

  return {
    bodies,
    totalWidth,
    rowDepth: Math.max(0.5, maxZRow - minZRow),
  };
}

/**
 * Builds the 3D driving portfolio spatial landmarks:
 * - Thick, flat matte-black knockable 3D letter blocks ("PRINSON ROYAL NAZARETH") with full rigid-body physics
 * - Subtle directional floor chevrons from spawn & zone discovery pad
 */
export function createPortfolioWorld(scene) {
  const group = new THREE.Group();
  group.name = "PortfolioWorld";
  scene.add(group);

  const font = new FontLoader().parse(boldFontData);

  // Satin matte obsidian black material: fast standard PBR without expensive clearcoat overhead
  const letterBlackMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x050608),
    metalness: 0.14,
    roughness: 0.48,
    envMapIntensity: 0.75,
  });

  // Chunky ~0.72m tall beveled flat blocks (hood/fender height of GT-Rs for satisfying smashing!)
  const extrudeHeight = 0.64;
  const gapZ = 0.88;
  const topRow = buildRowLetterBodies(font, "PRINSON", 2.55, extrudeHeight, -1.65, letterBlackMat, group);
  const bottomRow = buildRowLetterBodies(
    font,
    "ROYAL NAZARETH",
    1.95,
    extrudeHeight,
    topRow.rowDepth * 0.5 + gapZ * 0.5 + 0.15,
    letterBlackMat,
    group
  );
  // Adjust topRow Z offset symmetrically based on actual row depths
  const symTopShift = -(bottomRow.rowDepth * 0.5 + gapZ * 0.5 - 1.65);
  const sinH = Math.sin(LANDMARK_HEADING);
  for (const b of topRow.bodies) {
    // Re-shift local Z cleanly using symTopShift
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
  const padDepth = topRow.rowDepth + bottomRow.rowDepth + gapZ + 3.8;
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
  addGuideChevrons(ABOUT_POS, chevGeo, chevMat, [8.5, 11.0, 13.5], group);

  // Zone 03: Editorial "ABOUT" flat floor installation (drivable surface with crisp typography)
  const aboutW = 20.0;
  const aboutD = 14.0;
  const aboutTex = createAboutFloorTexture();
  const aboutGeo = new THREE.PlaneGeometry(aboutW, aboutD);
  aboutGeo.rotateX(-Math.PI / 2);
  const aboutMat = new THREE.MeshBasicMaterial({
    map: aboutTex,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const aboutMesh = new THREE.Mesh(aboutGeo, aboutMat);
  aboutMesh.position.set(ABOUT_POS.x, 0.007, ABOUT_POS.z);
  aboutMesh.rotation.y = ABOUT_HEADING;
  aboutMesh.renderOrder = 1;
  group.add(aboutMesh);

  // Dedicated Zone 02: Race Paddock Parking Bay for all 5 cars from extra cars/
  const obstacles = [];
  const halfMid = (EXTRA_CAR_DEFS.length - 1) * 0.5;
  const parkedSlots = EXTRA_CAR_DEFS.map((def, idx) => {
    const lx = (idx - halfMid) * BAY_SPACING;
    const lz = -0.15;
    const world = localToWorld(PADDOCK_POS, PADDOCK_HEADING, lx, lz);
    const obstacle = {
      x: world.x,
      z: world.z,
      heading: PADDOCK_HEADING,
      hx: def.hx,
      hz: def.hz,
    };
    obstacles.push(obstacle);
    return {
      ...def,
      lx,
      lz,
      worldX: world.x,
      worldZ: world.z,
      heading: PADDOCK_HEADING,
      obstacle,
    };
  });

  const paddockW = 18.6;
  const paddockD = 9.8;
  const paddockTex = createPaddockFloorTexture(parkedSlots, paddockW, paddockD);
  const paddockGeo = new THREE.PlaneGeometry(paddockW, paddockD);
  paddockGeo.rotateX(-Math.PI / 2);
  const paddockMat = new THREE.MeshBasicMaterial({
    map: paddockTex,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const paddockMesh = new THREE.Mesh(paddockGeo, paddockMat);
  paddockMesh.position.set(PADDOCK_POS.x, 0.007, PADDOCK_POS.z);
  paddockMesh.rotation.y = PADDOCK_HEADING;
  paddockMesh.renderOrder = 1;
  group.add(paddockMesh);

  // Batched dark rubber wheel stops behind every parked bay (1 draw call)
  const stopGeos = parkedSlots.map((s) => {
    const g = new THREE.BoxGeometry(1.65, 0.13, 0.24);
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
      title: "RACE PADDOCK · 5 CARS",
      subtitle: "Audi R8C · 650S GT3 · 992 GT3 R · M4 GT3 · RB22",
      x: PADDOCK_POS.x,
      z: PADDOCK_POS.z,
      triggerRadius: 13.5,
    },
    {
      id: "about",
      code: "03",
      title: "ABOUT · CLEAN CODE",
      subtitle: "Developer & Builder",
      x: ABOUT_POS.x,
      z: ABOUT_POS.z,
      triggerRadius: 12.0,
    },
  ];

  let lastAtZone = false;
  return {
    group,
    letters,
    obstacles,
    parkedSlots,
    zones,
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
