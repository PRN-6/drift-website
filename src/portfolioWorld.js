import * as THREE from "three";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";
import boldFontData from "./assets/architecturalBoldFont.js";

const LANDMARK_POS = { x: 10, z: 24 };
// Oriented -135 deg so flat ground text reads left-to-right and bottom-to-top in the isometric topdown view
const LANDMARK_HEADING = (-3 * Math.PI) / 4;

function createZonePadTexture(label, accentSub) {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, w, h);

  // Clean subtle corner framing around the flat 3D typography
  ctx.strokeStyle = "rgba(15, 20, 28, 0.20)";
  ctx.lineWidth = 5;
  const pad = 26;
  const bLen = 64;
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

  ctx.fillStyle = "rgba(15, 19, 28, 0.42)";
  ctx.font = "600 24px 'JetBrains Mono', monospace";
  ctx.textAlign = "left";
  ctx.fillText(label, pad + 26, h - 42);

  ctx.fillStyle = "rgba(214, 52, 24, 0.65)";
  ctx.font = "600 24px 'JetBrains Mono', monospace";
  ctx.textAlign = "right";
  ctx.fillText(accentSub, w - pad - 26, h - 42);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create a single row of 3D extruded typography laid flat on the XZ plane (resting on Y=0, extruded +Y upward).
 */
function createFlatGroundText(font, text, size, height) {
  const bevel = 0.025;
  const geo = new TextGeometry(text, {
    font,
    size,
    depth: height,
    curveSegments: 10,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: 0.022,
    bevelSegments: 2,
  });

  // Lay flat face-up on ground: local +X = right, local +Y (letter top) -> local -Z (screen up), extrude +Z -> +Y up
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  const box = geo.boundingBox;
  const width = box.max.x - box.min.x;
  const depth = box.max.z - box.min.z;

  // Center horizontally in X/Z and place bottom face flush on Y = 0.002
  geo.translate(
    -(box.min.x + box.max.x) * 0.5,
    -box.min.y + 0.002,
    -(box.min.z + box.max.z) * 0.5
  );
  geo.computeBoundingBox();
  return { geo, width, depth };
}

/**
 * Builds the 3D driving portfolio spatial landmarks:
 * - Matte jet-black 3D extruded typography ("PRINSON ROYAL NAZARETH") laid flat on the white floor
 * - Subtle directional floor chevrons from spawn (0, 0) & zone boundary pad
 */
export function createPortfolioWorld(scene) {
  const group = new THREE.Group();
  group.name = "PortfolioWorld";
  scene.add(group);

  const font = new FontLoader().parse(boldFontData);

  // Rich matte obsidian black so flat letter faces stay deep black against the bright studio white plane
  const flatBlackMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x050608),
    metalness: 0.08,
    roughness: 0.62,
    clearcoat: 0.16,
    clearcoatRoughness: 0.36,
    envMapIntensity: 0.45,
  });

  const landmarkGroup = new THREE.Group();
  landmarkGroup.name = "NameLandmark_PrinsonRoyalNazareth";
  landmarkGroup.position.set(LANDMARK_POS.x, 0, LANDMARK_POS.z);
  landmarkGroup.rotation.y = LANDMARK_HEADING;
  group.add(landmarkGroup);

  const extrudeHeight = 0.14;
  const topRow = createFlatGroundText(font, "PRINSON", 2.55, extrudeHeight);
  const bottomRow = createFlatGroundText(font, "ROYAL NAZARETH", 1.95, extrudeHeight);

  // Row gap on the ground plane: topRow sits in local -Z (screen upper), bottomRow in local +Z (screen lower)
  const gapZ = 0.72;
  const topMesh = new THREE.Mesh(topRow.geo, flatBlackMat);
  topMesh.position.set(0, 0, -(bottomRow.depth * 0.5 + gapZ * 0.5));
  topMesh.castShadow = true;
  topMesh.receiveShadow = true;
  landmarkGroup.add(topMesh);

  const bottomMesh = new THREE.Mesh(bottomRow.geo, flatBlackMat);
  bottomMesh.position.set(0, 0, topRow.depth * 0.5 + gapZ * 0.5);
  bottomMesh.castShadow = true;
  bottomMesh.receiveShadow = true;
  landmarkGroup.add(bottomMesh);

  // Minimal corner bracket framing around the flat ground lettering
  const padWidth = Math.max(topRow.width, bottomRow.width) + 2.8;
  const padDepth = topRow.depth + bottomRow.depth + gapZ + 3.4;
  const padTex = createZonePadTexture("01 // PORTFOLIO LANDMARK", "DRIFT OVER OR PARK");
  const padGeo = new THREE.PlaneGeometry(padWidth, padDepth);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshBasicMaterial({
    map: padTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const padMesh = new THREE.Mesh(padGeo, padMat);
  padMesh.position.set(0, 0.008, 0.25);
  padMesh.renderOrder = 1;
  landmarkGroup.add(padMesh);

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

  // Flat ground letters are drivable floor relief (no blocking invisible walls)
  const obstacles = [];

  const zones = [
    {
      id: "identity",
      code: "01",
      title: "PRINSON ROYAL NAZARETH",
      subtitle: "Creative Technologist & 3D Web Showcase",
      x: LANDMARK_POS.x,
      z: LANDMARK_POS.z,
      triggerRadius: 9.5,
    },
  ];

  return {
    group,
    obstacles,
    zones,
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
      padMat.opacity = activeZone ? 1.0 : 0.78;
      return { nearest, distToNearest: Math.round(nearestDist), activeZone };
    },
  };
}
