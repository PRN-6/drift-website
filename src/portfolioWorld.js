import * as THREE from "three";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";
import boldFontData from "./assets/architecturalBoldFont.js";

const MONUMENT_POS = { x: 10, z: 26 };
// Oriented -135 deg so letters read left-to-right straight toward the isometric top-down camera
const MONUMENT_HEADING = (-3 * Math.PI) / 4;

// Zone pad lies 6.2m directly in front of the monument along its facing vector (-0.707, -0.707)
const FRONT_DIR_X = Math.sin(MONUMENT_HEADING);
const FRONT_DIR_Z = Math.cos(MONUMENT_HEADING);
const ZONE_CENTER = {
  x: MONUMENT_POS.x + FRONT_DIR_X * 6.4,
  z: MONUMENT_POS.z + FRONT_DIR_Z * 6.4,
};

function createZonePadTexture(label, accentSub) {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, w, h);

  // Subtle architectural corner brackets on white arena plane
  ctx.strokeStyle = "rgba(17, 21, 30, 0.24)";
  ctx.lineWidth = 6;
  const pad = 28;
  const bLen = 70;
  // Top-left bracket
  ctx.beginPath();
  ctx.moveTo(pad, pad + bLen);
  ctx.lineTo(pad, pad);
  ctx.lineTo(pad + bLen, pad);
  // Top-right bracket
  ctx.moveTo(w - pad - bLen, pad);
  ctx.lineTo(w - pad, pad);
  ctx.lineTo(w - pad, pad + bLen);
  // Bottom-left bracket
  ctx.moveTo(pad, h - pad - bLen);
  ctx.lineTo(pad, h - pad);
  ctx.lineTo(pad + bLen, h - pad);
  // Bottom-right bracket
  ctx.moveTo(w - pad - bLen, h - pad);
  ctx.lineTo(w - pad, h - pad);
  ctx.lineTo(w - pad, h - pad - bLen);
  ctx.stroke();

  // Crisp subtle horizontal divider & architectural stencil typography on the floor
  ctx.fillStyle = "rgba(15, 19, 28, 0.11)";
  ctx.fillRect(pad + 20, h - 118, w - (pad + 20) * 2, 2);

  ctx.fillStyle = "rgba(15, 19, 28, 0.45)";
  ctx.font = "700 34px 'Space Grotesk', 'Segoe UI', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(label, pad + 26, h - 62);

  ctx.fillStyle = "rgba(214, 52, 24, 0.68)";
  ctx.font = "600 26px 'JetBrains Mono', monospace";
  ctx.textAlign = "right";
  ctx.fillText(accentSub, w - pad - 26, h - 62);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createExtrudedLine(font, text, size, depth) {
  const geo = new TextGeometry(text, {
    font,
    size,
    depth,
    curveSegments: 10,
    bevelEnabled: true,
    bevelThickness: 0.038,
    bevelSize: 0.032,
    bevelSegments: 3,
  });
  geo.computeBoundingBox();
  const box = geo.boundingBox;
  const width = box.max.x - box.min.x;
  const height = box.max.y - box.min.y;
  // Center X horizontally and sit bottom baseline flush on Y = 0
  geo.translate(-(box.min.x + box.max.x) * 0.5, -box.min.y, -(box.min.z + box.max.z) * 0.5);
  geo.computeBoundingBox();
  return { geo, width, height };
}

/**
 * Builds the 3D driving portfolio spatial landmarks:
 * - Architectural matte-black extruded 3D name monument: "PRINSON ROYAL NAZARETH"
 * - Recessed floor directional chevrons guiding from spawn (0,0) toward the plaza
 * - Stenciled zone floor pad + physics OBB collider + interactive zone trigger data
 */
export function createPortfolioWorld(scene) {
  const group = new THREE.Group();
  group.name = "PortfolioWorld";
  scene.add(group);

  const font = new FontLoader().parse(boldFontData);

  // Satin obsidian black architectural material: deep ink black faces with sharp specular edge highlights
  const blackMonumentMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x090b0f),
    metalness: 0.18,
    roughness: 0.34,
    clearcoat: 0.72,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.5,
  });

  // Slightly deeper matte charcoal structural plinth & truss rail
  const plinthMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x11151d),
    metalness: 0.24,
    roughness: 0.52,
    clearcoat: 0.35,
    clearcoatRoughness: 0.28,
    envMapIntensity: 1.1,
  });

  const monumentGroup = new THREE.Group();
  monumentGroup.name = "NameMonument_PrinsonRoyalNazareth";
  monumentGroup.position.set(MONUMENT_POS.x, 0, MONUMENT_POS.z);
  monumentGroup.rotation.y = MONUMENT_HEADING;
  group.add(monumentGroup);

  const lineDepth = 0.68;
  const bottomLine = createExtrudedLine(font, "ROYAL NAZARETH", 1.48, lineDepth);
  const topLine = createExtrudedLine(font, "PRINSON", 1.92, lineDepth);

  const plinthHeight = 0.16;
  const plinthWidth = Math.max(bottomLine.width, topLine.width) + 1.4;
  const plinthDepth = 1.42;

  const plinthGeo = new THREE.BoxGeometry(plinthWidth, plinthHeight, plinthDepth);
  const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
  plinthMesh.position.set(0, plinthHeight * 0.5, 0);
  plinthMesh.castShadow = true;
  plinthMesh.receiveShadow = true;
  monumentGroup.add(plinthMesh);

  // Lower row resting cleanly on top of plinth
  const bottomMesh = new THREE.Mesh(bottomLine.geo, blackMonumentMat);
  bottomMesh.position.set(0, plinthHeight - 0.01, 0);
  bottomMesh.castShadow = true;
  bottomMesh.receiveShadow = true;
  monumentGroup.add(bottomMesh);

  // Slim architectural beam binding the bottom row to the stacked top name block
  const tieHeight = 0.09;
  const tieGeo = new THREE.BoxGeometry(topLine.width + 0.65, tieHeight, lineDepth * 0.76);
  const tieMesh = new THREE.Mesh(tieGeo, plinthMat);
  tieMesh.position.set(0, plinthHeight + bottomLine.height + tieHeight * 0.5 - 0.015, -0.02);
  tieMesh.castShadow = true;
  tieMesh.receiveShadow = true;
  monumentGroup.add(tieMesh);

  // Upper hero row: PRINSON
  const topMesh = new THREE.Mesh(topLine.geo, blackMonumentMat);
  topMesh.position.set(0, plinthHeight + bottomLine.height + tieHeight - 0.025, 0);
  topMesh.castShadow = true;
  topMesh.receiveShadow = true;
  monumentGroup.add(topMesh);

  // Minimalist floor discovery plaza pad in front of the monument
  const padWidth = plinthWidth + 0.8;
  const padDepth = 7.4;
  const padTex = createZonePadTexture("01 // PRINSON ROYAL NAZARETH", "PORTFOLIO LANDMARK");
  const padGeo = new THREE.PlaneGeometry(padWidth, padDepth);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshBasicMaterial({
    map: padTex,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const padMesh = new THREE.Mesh(padGeo, padMat);
  padMesh.position.set(ZONE_CENTER.x, 0.009, ZONE_CENTER.z);
  padMesh.rotation.y = MONUMENT_HEADING;
  padMesh.renderOrder = 1;
  group.add(padMesh);

  // Subtle architectural floor chevron wayfinding markers from spawn (0, 0) to the monument plaza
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

  const dirToZone = new THREE.Vector2(ZONE_CENTER.x, ZONE_CENTER.z);
  const totalGuideLen = dirToZone.length();
  const guideYaw = Math.atan2(dirToZone.x, dirToZone.y);
  for (const dist of [10.5, 13.5, 16.5]) {
    if (dist >= totalGuideLen - 3.0) continue;
    const t = dist / totalGuideLen;
    const chev = new THREE.Mesh(chevGeo, chevMat);
    chev.position.set(dirToZone.x * t, 0.007, dirToZone.y * t);
    chev.rotation.y = guideYaw;
    chev.renderOrder = 1;
    group.add(chev);
  }

  // OBB obstacle bounds for physical car collision + AI path clearance
  const obstacles = [
    {
      name: "NameMonument",
      x: MONUMENT_POS.x,
      z: MONUMENT_POS.z,
      heading: MONUMENT_HEADING,
      hx: plinthWidth * 0.5,
      hz: plinthDepth * 0.5 + 0.1,
    },
  ];

  // Portfolio interactive location zones
  const zones = [
    {
      id: "identity",
      code: "01",
      title: "PRINSON ROYAL NAZARETH",
      subtitle: "Creative Technologist & 3D Web Showcase",
      x: ZONE_CENTER.x,
      z: ZONE_CENTER.z,
      landmarkX: MONUMENT_POS.x,
      landmarkZ: MONUMENT_POS.z,
      triggerRadius: 8.5,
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
        const dx = carPos.x - z.x;
        const dz = carPos.z - z.z;
        const d = Math.hypot(dx, dz);
        const ldx = carPos.x - z.landmarkX;
        const ldz = carPos.z - z.landmarkZ;
        const ld = Math.hypot(ldx, ldz);
        const effDist = Math.min(d, ld);
        if (effDist < nearestDist) {
          nearestDist = effDist;
          nearest = z;
        }
        if (d <= z.triggerRadius || ld <= z.triggerRadius + 2.5) {
          activeZone = z;
        }
      }
      // Subtle floor highlight boost when car parks or drifts inside the landmark zone
      padMat.opacity = activeZone ? 1.0 : 0.78;
      return { nearest, distToNearest: Math.round(nearestDist), activeZone };
    },
  };
}
