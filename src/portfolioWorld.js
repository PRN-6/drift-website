import * as THREE from "three";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";
import boldFontData from "./assets/architecturalBoldFont.js";

const LANDMARK_POS = { x: 10, z: 24 };
// Oriented -135 deg so flat ground text reads left-to-right and bottom-to-top in the isometric topdown view
const LANDMARK_HEADING = (-3 * Math.PI) / 4;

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
    // Transform local landmark coords (lx, lz) with rotateY(LANDMARK_HEADING) into world space
    const wx = LANDMARK_POS.x + lx * cosH + lz * sinH;
    const wz = LANDMARK_POS.z - lx * sinH + lz * cosH;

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
  chevShape.moveTo(0, 0.85);
  chevShape.lineTo(1.1, -0.35);
  chevShape.lineTo(0.75, -0.35);
  chevShape.lineTo(0, 0.42);
  chevShape.lineTo(-0.75, -0.35);
  chevShape.lineTo(-1.1, -0.35);
  chevShape.closePath();
  const chevGeo = new THREE.ShapeGeometry(chevShape);
  chevGeo.rotateX(-Math.PI / 2);

  const dirToZone = new THREE.Vector2(LANDMARK_POS.x, LANDMARK_POS.z);
  const totalGuideLen = dirToZone.length();
  const guideYaw = Math.atan2(dirToZone.x, dirToZone.y);
  for (const dist of [10.0, 12.6, 15.2]) {
    if (dist >= totalGuideLen - 5.0) continue;
    const t = dist / totalGuideLen;
    const chev = new THREE.Mesh(chevGeo, chevMat);
    chev.position.set(dirToZone.x * t, 0.006, dirToZone.y * t);
    chev.rotation.y = guideYaw;
    chev.renderOrder = 1;
    group.add(chev);
  }

  const obstacles = [];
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
  ];

  let lastAtZone = false;
  return {
    group,
    letters,
    obstacles,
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
