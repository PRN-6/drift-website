import * as THREE from "three";
import type { ObstacleOBB, SocialId } from "../types/arena.ts";

export const SOCIALS_POS = { x: 62, z: -58 };
export const SOCIALS_HEADING = (-3 * Math.PI) / 4;

interface SocialPylonSpec {
  id: SocialId;
  num: string;
  platform: string;
  handle: string;
  metric: string;
  tagline: string;
  accentHex: number;
  accentCss: string;
  lx: number;
  lz: number;
  yawOffset: number;
}

const SOCIAL_SPECS: SocialPylonSpec[] = [
  {
    id: "github",
    num: "01",
    platform: "GITHUB",
    handle: "@PRN-6",
    metric: "CODE & REPOS",
    tagline: "Open source & builds",
    accentHex: 0x22c55e,
    accentCss: "#22c55e",
    lx: -10.5,
    lz: 0.4,
    yawOffset: 0.34,
  },
  {
    id: "linkedin",
    num: "02",
    platform: "LINKEDIN",
    handle: "PRINSON-NAZARETH",
    metric: "NETWORK",
    tagline: "Career & roles",
    accentHex: 0x0ea5e9,
    accentCss: "#0ea5e9",
    lx: -6.4,
    lz: -3.2,
    yawOffset: 0.20,
  },
  {
    id: "leetcode",
    num: "03",
    platform: "LEETCODE",
    handle: "YFOPWWIMMB",
    metric: "ALGORITHMS",
    tagline: "DSA problem track",
    accentHex: 0xf59e0b,
    accentCss: "#f59e0b",
    lx: -2.2,
    lz: -5.2,
    yawOffset: 0.07,
  },
  {
    id: "hackerrank",
    num: "04",
    platform: "HACKERRANK",
    handle: "PRINSONROYAL2",
    metric: "CHALLENGES",
    tagline: "Core CS proficiency",
    accentHex: 0x10b981,
    accentCss: "#10b981",
    lx: 2.2,
    lz: -5.2,
    yawOffset: -0.07,
  },
  {
    id: "x",
    num: "05",
    platform: "X / TWITTER",
    handle: "@LEOZODIAC66",
    metric: "BUILD LOGS",
    tagline: "Shipped notes & threads",
    accentHex: 0x38bdf8,
    accentCss: "#38bdf8",
    lx: 6.4,
    lz: -3.2,
    yawOffset: -0.20,
  },
  {
    id: "email",
    num: "06",
    platform: "EMAIL",
    handle: "PRINSONROYAL1",
    metric: "@GMAIL.COM",
    tagline: "Direct inbox link",
    accentHex: 0xef4444,
    accentCss: "#ef4444",
    lx: 10.5,
    lz: 0.4,
    yawOffset: -0.34,
  },
];

function createSocialsStageTexture(stageW: number, stageD: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 768;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, w, h);

  // Light concrete stage mat
  ctx.fillStyle = "rgba(236, 239, 243, 0.90)";
  ctx.fillRect(14, 14, w - 28, h - 28);
  ctx.strokeStyle = "rgba(15, 23, 42, 0.16)";
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, w - 28, h - 28);

  // Corner L brackets
  ctx.strokeStyle = "rgba(15, 23, 42, 0.44)";
  ctx.lineWidth = 6;
  const b = 34;
  ctx.beginPath();
  ctx.moveTo(14, 14 + b); ctx.lineTo(14, 14); ctx.lineTo(14 + b, 14);
  ctx.moveTo(w - 14 - b, 14); ctx.lineTo(w - 14, 14); ctx.lineTo(w - 14, 14 + b);
  ctx.moveTo(14, h - 14 - b); ctx.lineTo(14, h - 14); ctx.lineTo(14 + b, h - 14);
  ctx.moveTo(w - 14 - b, h - 14); ctx.lineTo(w - 14, h - 14); ctx.lineTo(w - 14, h - 14 - b);
  ctx.stroke();

  // Map local world (lx, lz) into canvas pixel space
  const toCanvas = (lx: number, lz: number) => ({
    x: (lx / stageW + 0.5) * w,
    y: ((lz - 1.2) / stageD + 0.5) * h,
  });

  const hub = toCanvas(0, 1.4);

  // Outer sweeping semicircle guide arc connecting pylons
  ctx.beginPath();
  ctx.arc(hub.x, hub.y, 260, Math.PI, Math.PI * 2);
  ctx.setLineDash([10, 10]);
  ctx.strokeStyle = "rgba(15, 23, 42, 0.14)";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.setLineDash([]);

  // Colored constellation network rays from central monument to every Social Pylon
  for (const spec of SOCIAL_SPECS) {
    const pt = toCanvas(spec.lx, spec.lz);
    ctx.beginPath();
    ctx.moveTo(hub.x, hub.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.strokeStyle = spec.accentCss;
    ctx.globalAlpha = 0.36;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.globalAlpha = 1.0;

    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 26, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(15, 23, 42, 0.12)";
    ctx.fill();
  }

  // Front entrance signage bar
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(w / 2 - 210, h - 78, 420, 44);
  ctx.fillStyle = "#22c55e";
  ctx.fillRect(w / 2 - 210, h - 78, 10, 44);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "800 19px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("10 // SOCIALS · CREATOR HUB", w / 2 + 4, h - 56);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createPylonBannerTexture(spec: SocialPylonSpec): THREE.CanvasTexture {
  const w = 384;
  const h = 640;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#0b111e");
  grad.addColorStop(1, "#131c2e");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Glowing top + side borders
  ctx.fillStyle = spec.accentCss;
  ctx.fillRect(0, 0, w, 18);
  ctx.fillRect(0, h - 18, w, 18);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 30, w - 36, h - 60);

  // Number badge
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.fillRect(38, 52, 92, 40);
  ctx.fillStyle = spec.accentCss;
  ctx.font = "800 22px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`NODE ${spec.num}`, 84, 72);

  // Geometric emblem ring in upper center
  ctx.beginPath();
  ctx.arc(w / 2, 200, 66, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
  ctx.fill();
  ctx.strokeStyle = spec.accentCss;
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.fillStyle = spec.accentCss;
  ctx.font = "900 44px Inter, system-ui, sans-serif";
  const shortGlyph =
    spec.id === "github"
      ? "{}"
      : spec.id === "linkedin"
      ? "in"
      : spec.id === "leetcode"
      ? "</>"
      : spec.id === "hackerrank"
      ? "HR"
      : spec.id === "x"
      ? "X"
      : "@";
  ctx.fillText(shortGlyph, w / 2, 202);

  // Platform title
  ctx.fillStyle = "#f8fafc";
  ctx.font = "900 44px Inter, system-ui, sans-serif";
  ctx.fillText(spec.platform, w / 2, 324);

  // Divider bar
  ctx.fillStyle = spec.accentCss;
  ctx.fillRect(w / 2 - 48, 360, 96, 5);

  // Handle pill
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.fillRect(30, 396, w - 60, 66);
  ctx.strokeStyle = spec.accentCss;
  ctx.lineWidth = 2;
  ctx.strokeRect(30, 396, w - 60, 66);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "800 22px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(spec.handle, w / 2, 430);

  // Category & tagline
  ctx.fillStyle = spec.accentCss;
  ctx.font = "700 18px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(spec.metric, w / 2, 502);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "600 19px Inter, system-ui, sans-serif";
  ctx.fillText(spec.tagline, w / 2, 540);

  ctx.fillStyle = spec.accentCss;
  ctx.font = "800 17px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("CLICK OR APPROACH ↗", w / 2, 594);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export interface SocialsStageHandle {
  pylonMeshes: THREE.Object3D[];
  update: (
    timeSec: number,
    carPos: THREE.Vector3,
    selectedId: SocialId,
    onApproachPylon: (id: SocialId) => void
  ) => void;
}

export function buildSocialsStageArea(obstacles: ObstacleOBB[], parent: THREE.Group): SocialsStageHandle {
  const stage = new THREE.Group();
  stage.position.set(SOCIALS_POS.x, 0, SOCIALS_POS.z);
  stage.rotation.y = SOCIALS_HEADING;

  const stageW = 30.0;
  const stageD = 22.0;
  const floorGeo = new THREE.PlaneGeometry(stageW, stageD);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshBasicMaterial({
    map: createSocialsStageTexture(stageW, stageD),
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.set(0, 0.008, 1.2);
  floorMesh.renderOrder = 1;
  stage.add(floorMesh);

  // Central sculpted rotating PRN Constellation Sculpture
  const hubMatDark = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.36, metalness: 0.58 });
  const hubBase = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, 0.42, 6), hubMatDark);
  hubBase.position.set(0, 0.21, 1.4);
  hubBase.castShadow = true;
  stage.add(hubBase);

  const hubSpindle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 2.2, 8), hubMatDark);
  hubSpindle.position.set(0, 1.4, 1.4);
  hubSpindle.castShadow = true;
  stage.add(hubSpindle);

  const hubOrbMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x22c55e,
    emissiveIntensity: 0.72,
    roughness: 0.2,
    metalness: 0.35,
  });
  const hubOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), hubOrbMat);
  hubOrb.position.set(0, 2.95, 1.4);
  stage.add(hubOrb);

  const hubRingMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const hubRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.045, 10, 32), hubRingMat);
  hubRing.position.set(0, 2.95, 1.4);
  stage.add(hubRing);

  const cosH = Math.cos(SOCIALS_HEADING);
  const sinH = Math.sin(SOCIALS_HEADING);
  // Central sculpture collider
  obstacles.push({
    x: SOCIALS_POS.x + 1.4 * sinH,
    z: SOCIALS_POS.z + 1.4 * cosH,
    heading: SOCIALS_HEADING,
    hx: 1.25,
    hz: 1.25,
    active: true,
  });

  // Six vertical Social Totem Pylons
  const pylonMeshes: THREE.Object3D[] = [];
  const pylonData: Array<{
    id: SocialId;
    accentHex: number;
    frontZoneX: number;
    frontZoneZ: number;
    haloMat: THREE.MeshBasicMaterial;
  }> = [];
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.42, metalness: 0.5 });

  for (const spec of SOCIAL_SPECS) {
    const unit = new THREE.Group();
    unit.position.set(spec.lx, 0, spec.lz);
    unit.rotation.y = spec.yawOffset;

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.34, 0.85), darkMetal);
    plinth.position.y = 0.17;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    unit.add(plinth);

    const tex = createPylonBannerTexture(spec);
    const faceMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: 0xffffff,
      emissiveIntensity: 0.42,
      roughness: 0.28,
      metalness: 0.08,
    });
    const pylonMats = [darkMetal, darkMetal, darkMetal, darkMetal, faceMat, faceMat];
    const totem = new THREE.Mesh(new THREE.BoxGeometry(1.92, 3.3, 0.32), pylonMats);
    totem.position.y = 0.34 + 1.65;
    totem.castShadow = true;
    totem.receiveShadow = true;
    totem.userData.socialId = spec.id;
    unit.add(totem);
    pylonMeshes.push(totem);

    // Highlight ground ring slightly forward of each pylon
    const haloGeo = new THREE.RingGeometry(1.15, 1.34, 24);
    haloGeo.rotateX(-Math.PI / 2);
    const haloMat = new THREE.MeshBasicMaterial({
      color: spec.accentHex,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.set(0, 0.02, 1.55);
    unit.add(halo);

    stage.add(unit);

    // Solid base pedestal collider so cars can weave around every pylon
    obstacles.push({
      x: SOCIALS_POS.x + spec.lx * cosH + spec.lz * sinH,
      z: SOCIALS_POS.z - spec.lx * sinH + spec.lz * cosH,
      heading: SOCIALS_HEADING + spec.yawOffset,
      hx: 1.08,
      hz: 0.45,
      active: true,
    });

    // Proximity halo center in world coordinates (+1.55 along unit local +Z)
    const totYaw = SOCIALS_HEADING + spec.yawOffset;
    const fzX = SOCIALS_POS.x + spec.lx * cosH + spec.lz * sinH + Math.sin(totYaw) * 1.65;
    const fzZ = SOCIALS_POS.z - spec.lx * sinH + spec.lz * cosH + Math.cos(totYaw) * 1.65;
    pylonData.push({ id: spec.id, accentHex: spec.accentHex, frontZoneX: fzX, frontZoneZ: fzZ, haloMat });
  }

  parent.add(stage);

  let lastApproachedId: SocialId | null = null;

  return {
    pylonMeshes,
    update(timeSec, carPos, selectedId, onApproachPylon) {
      hubOrb.rotation.y = timeSec * 1.1;
      hubOrb.rotation.x = Math.sin(timeSec * 0.7) * 0.35;
      hubOrb.position.y = 2.95 + Math.sin(timeSec * 2.1) * 0.14;
      hubRing.rotation.x = Math.PI * 0.35 + Math.sin(timeSec * 0.8) * 0.3;
      hubRing.rotation.y = -timeSec * 1.4;

      let nearId: SocialId | null = null;
      for (const item of pylonData) {
        const d = Math.hypot(carPos.x - item.frontZoneX, carPos.z - item.frontZoneZ);
        if (d <= 2.2) nearId = item.id;
        const isSel = item.id === selectedId;
        item.haloMat.opacity = isSel ? 0.72 + 0.25 * Math.sin(timeSec * 4.2) : 0.24;
        if (isSel) {
          hubOrbMat.color.setHex(item.accentHex);
          hubOrbMat.emissive.setHex(item.accentHex);
        }
      }
      if (nearId && nearId !== lastApproachedId) {
        lastApproachedId = nearId;
        if (nearId !== selectedId) onApproachPylon(nearId);
      } else if (!nearId) {
        lastApproachedId = null;
      }
    },
  };
}
