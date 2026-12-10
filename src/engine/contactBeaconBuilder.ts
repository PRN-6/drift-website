import * as THREE from "three";
import type { ContactChannelId, ObstacleOBB } from "../types/arena.ts";

export const CONTACT_POS = { x: -28, z: -76 };
export const CONTACT_HEADING = (-3 * Math.PI) / 4;

interface ChannelPadSpec {
  id: ContactChannelId;
  num: string;
  label: string;
  sub: string;
  accentHex: number;
  accentCss: string;
  lx: number;
  lz: number;
}

const CHANNEL_PADS: ChannelPadSpec[] = [
  {
    id: "email",
    num: "01",
    label: "EMAIL",
    sub: "DIRECT MAIL",
    accentHex: 0x38bdf8,
    accentCss: "#38bdf8",
    lx: -7.5,
    lz: 5.4,
  },
  {
    id: "github",
    num: "02",
    label: "GITHUB",
    sub: "@PRN-6",
    accentHex: 0x10b981,
    accentCss: "#10b981",
    lx: -2.6,
    lz: 8.2,
  },
  {
    id: "linkedin",
    num: "03",
    label: "LINKEDIN",
    sub: "CONNECT",
    accentHex: 0x3b82f6,
    accentCss: "#3b82f6",
    lx: 2.6,
    lz: 8.2,
  },
  {
    id: "x",
    num: "04",
    label: "X / DM",
    sub: "@LEOZODIAC66",
    accentHex: 0xef4444,
    accentCss: "#ef4444",
    lx: 7.5,
    lz: 5.4,
  },
];

function createRelayPlazaTexture(): THREE.CanvasTexture {
  const s = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, s, s);
  const cx = s * 0.5;
  const cy = s * 0.5;

  // Outer radar fill disc
  ctx.beginPath();
  ctx.arc(cx, cy, 488, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(236, 240, 244, 0.90)";
  ctx.fill();
  ctx.strokeStyle = "rgba(15, 23, 42, 0.22)";
  ctx.lineWidth = 4;
  ctx.stroke();

  // Concentric drift rings around central beacon
  const rings = [430, 310, 175];
  rings.forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.setLineDash(idx === 1 ? [14, 14] : []);
    ctx.strokeStyle = idx === 2 ? "rgba(220, 38, 38, 0.36)" : "rgba(15, 23, 42, 0.14)";
    ctx.lineWidth = idx === 2 ? 3 : 2;
    ctx.stroke();
  });
  ctx.setLineDash([]);

  // Azimuth crosshairs
  ctx.strokeStyle = "rgba(15, 23, 42, 0.10)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, 36); ctx.lineTo(cx, s - 36);
  ctx.moveTo(36, cy); ctx.lineTo(s - 36, cy);
  ctx.stroke();

  // Orbit ring label
  ctx.fillStyle = "rgba(15, 23, 42, 0.45)";
  ctx.font = "700 18px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("DRIFT RING // ORBIT THE BEACON TO BOOST SIGNAL", cx, 118);

  // Bottom title badge
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(cx - 210, s - 82, 420, 44);
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(cx - 210, s - 82, 10, 44);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "800 19px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("09 // CONTACT · SIGNAL BEACON", cx + 4, s - 60);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createChannelPadTexture(spec: ChannelPadSpec): THREE.CanvasTexture {
  const w = 320;
  const h = 220;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(6, 6, w - 12, h - 12);

  ctx.strokeStyle = spec.accentCss;
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  ctx.fillStyle = spec.accentCss;
  ctx.fillRect(10, 10, w - 20, 14);

  ctx.textAlign = "center";
  ctx.fillStyle = spec.accentCss;
  ctx.font = "800 22px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(`CH ${spec.num}`, w / 2, 62);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "900 42px Inter, system-ui, sans-serif";
  ctx.fillText(spec.label, w / 2, 122);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "700 20px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(spec.sub, w / 2, 174);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export interface ContactBeaconHandle {
  padMeshes: THREE.Object3D[];
  triggerPulse: () => void;
  update: (
    dt: number,
    timeSec: number,
    carPos: THREE.Vector3,
    selectedChannel: ContactChannelId,
    onDriveOntoPad: (id: ContactChannelId) => void
  ) => void;
}

export function buildContactBeaconArea(obstacles: ObstacleOBB[], parent: THREE.Group): ContactBeaconHandle {
  const plaza = new THREE.Group();
  plaza.position.set(CONTACT_POS.x, 0, CONTACT_POS.z);
  plaza.rotation.y = CONTACT_HEADING;

  // 1. Circular tarmac relay pad
  const floorGeo = new THREE.PlaneGeometry(25.6, 25.6);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshBasicMaterial({
    map: createRelayPlazaTexture(),
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = 0.008;
  floorMesh.renderOrder = 1;
  plaza.add(floorMesh);

  // 2. Central Steel & Gyro Signal Tower
  const metalDark = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.36, metalness: 0.62 });
  const metalChrome = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.8 });

  const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.85, 0.44, 8), metalDark);
  basePlinth.position.y = 0.22;
  basePlinth.castShadow = true;
  basePlinth.receiveShadow = true;
  plaza.add(basePlinth);

  const ringBaseMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.8 });
  const baseGlowRing = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.62, 0.08, 24), ringBaseMat);
  baseGlowRing.position.y = 0.45;
  plaza.add(baseGlowRing);

  // Central tripod legs + mast spire
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.26, 4.4, 12), metalDark);
  mast.position.y = 2.6;
  mast.castShadow = true;
  plaza.add(mast);

  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3;
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.35, 0.14), metalChrome);
    strut.position.set(Math.sin(angle) * 0.65, 1.32, Math.cos(angle) * 0.65);
    strut.rotation.z = Math.sin(angle) * 0.36;
    strut.rotation.x = -Math.cos(angle) * 0.36;
    strut.castShadow = true;
    plaza.add(strut);
  }

  // Dual rotating gyro telemetry rings + hovering core octahedron
  const outerGyroMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const innerGyroMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.9,
    roughness: 0.18,
    metalness: 0.4,
  });

  const gyroCenterY = 5.45;
  const outerGyro = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.055, 12, 40), outerGyroMat);
  outerGyro.position.y = gyroCenterY;
  plaza.add(outerGyro);

  const innerGyro = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.05, 12, 36), innerGyroMat);
  innerGyro.position.y = gyroCenterY;
  plaza.add(innerGyro);

  const coreCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), coreMat);
  coreCrystal.position.y = gyroCenterY;
  plaza.add(coreCrystal);

  // Expanding ground pulse shockwave ring
  const pulseGeo = new THREE.RingGeometry(1.4, 1.85, 48);
  pulseGeo.rotateX(-Math.PI / 2);
  const pulseMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const pulseRing = new THREE.Mesh(pulseGeo, pulseMat);
  pulseRing.position.y = 0.035;
  plaza.add(pulseRing);

  // Solid tower base OBB + AI center avoid
  obstacles.push({
    x: CONTACT_POS.x,
    z: CONTACT_POS.z,
    heading: CONTACT_HEADING,
    hx: 1.65,
    hz: 1.65,
    active: true,
  });
  obstacles.push({
    x: CONTACT_POS.x,
    z: CONTACT_POS.z,
    heading: CONTACT_HEADING,
    hx: 2.8,
    hz: 2.8,
    active: true,
    aiKeepOut: true,
  });

  // 3. Four Drive-Thru Channel Floor Pads
  const cosH = Math.cos(CONTACT_HEADING);
  const sinH = Math.sin(CONTACT_HEADING);
  const padMeshes: THREE.Object3D[] = [];
  const padWorldPositions: Array<{ id: ContactChannelId; accentHex: number; wx: number; wz: number; ringMat: THREE.MeshBasicMaterial }> = [];

  for (const spec of CHANNEL_PADS) {
    const padGeo = new THREE.PlaneGeometry(3.5, 2.4);
    padGeo.rotateX(-Math.PI / 2);
    const padMat = new THREE.MeshBasicMaterial({
      map: createChannelPadTexture(spec),
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const padMesh = new THREE.Mesh(padGeo, padMat);
    padMesh.position.set(spec.lx, 0.018, spec.lz);
    padMesh.userData.contactChannelId = spec.id;
    padMesh.renderOrder = 2;
    plaza.add(padMesh);
    padMeshes.push(padMesh);

    const frameGeo = new THREE.RingGeometry(1.9, 2.12, 24);
    frameGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: spec.accentHex,
      transparent: true,
      opacity: spec.id === "email" ? 0.92 : 0.25,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(frameGeo, ringMat);
    ring.position.set(spec.lx, 0.015, spec.lz);
    plaza.add(ring);

    const wx = CONTACT_POS.x + spec.lx * cosH + spec.lz * sinH;
    const wz = CONTACT_POS.z - spec.lx * sinH + spec.lz * cosH;
    padWorldPositions.push({ id: spec.id, accentHex: spec.accentHex, wx, wz, ringMat });
  }

  parent.add(plaza);

  let pulseProgress = 1.0;
  let lastDrivenPad: ContactChannelId | null = null;

  return {
    padMeshes,
    triggerPulse() {
      pulseProgress = 0;
    },
    update(dt, timeSec, carPos, selectedChannel, onDriveOntoPad) {
      // Spin gyro rings faster during transmission burst
      const burstBoost = pulseProgress < 1 ? (1 - pulseProgress) * 6.5 : 0;
      outerGyro.rotation.y = timeSec * 1.15 + burstBoost * 0.4;
      outerGyro.rotation.x = Math.sin(timeSec * 0.9) * 0.48;
      innerGyro.rotation.x = timeSec * 1.65 + burstBoost * 0.5;
      innerGyro.rotation.z = timeSec * 0.85;
      coreCrystal.rotation.y = -timeSec * 2.1 - burstBoost * 0.6;
      coreCrystal.position.y = gyroCenterY + Math.sin(timeSec * 2.4) * 0.14;

      if (pulseProgress < 1) {
        pulseProgress = Math.min(1, pulseProgress + dt * 0.95);
        const s = 1 + pulseProgress * 7.2;
        pulseRing.scale.set(s, 1, s);
        pulseMat.opacity = (1 - pulseProgress) * 0.85;
      } else if (pulseMat.opacity > 0) {
        pulseMat.opacity = 0;
      }

      // Check if player drove onto one of the 4 floor channel pads
      let hitPad: ContactChannelId | null = null;
      for (const p of padWorldPositions) {
        const d = Math.hypot(carPos.x - p.wx, carPos.z - p.wz);
        if (d <= 2.05) {
          hitPad = p.id;
        }
        const isSel = p.id === selectedChannel;
        p.ringMat.opacity = isSel ? 0.68 + 0.3 * Math.sin(timeSec * 4.5) : 0.22;
        if (isSel) {
          ringBaseMat.color.setHex(p.accentHex);
          outerGyroMat.color.setHex(p.accentHex);
          coreMat.color.setHex(p.accentHex);
          coreMat.emissive.setHex(p.accentHex);
          pulseMat.color.setHex(p.accentHex);
        }
      }

      if (hitPad && hitPad !== lastDrivenPad) {
        lastDrivenPad = hitPad;
        pulseProgress = 0;
        if (hitPad !== selectedChannel) {
          onDriveOntoPad(hitPad);
        }
      } else if (!hitPad) {
        lastDrivenPad = null;
      }
    },
  };
}
