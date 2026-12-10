import * as THREE from "three";
import { FontLoader, type FontData } from "three/examples/jsm/loaders/FontLoader.js";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";
import boldFontData from "../assets/architecturalBoldFont.js";
import type { ArchitecturalFontData } from "../assets/architecturalBoldFont.d.ts";
import type { ObstacleOBB, SocialId } from "../types/arena.ts";
import { groundHeight, SOCIAL_PLAZA } from "./coastalLayout.ts";

export interface CoastalSocialActive {
  id: SocialId;
  platform: string;
  handle: string;
  href: string;
}

export interface CoastalSocialsController {
  group: THREE.Group;
  sites: Array<{ id: SocialId; padX: number; padZ: number; plinthX: number; plinthZ: number; href: string }>;
  step: (timeSec: number, carX: number, carZ: number) => CoastalSocialActive | null;
  dispose: () => void;
}

interface SocialPlazaEntry extends CoastalSocialActive {
  phiDeg: number;
  accent: number;
}

const SOCIAL_ENTRIES: SocialPlazaEntry[] = [
  { id: "github", platform: "GITHUB", handle: "@PRN-6", href: "https://github.com/PRN-6", phiDeg: 156, accent: 0x3b4254 },
  { id: "linkedin", platform: "LINKEDIN", handle: "prinson-nazareth", href: "https://www.linkedin.com/in/prinson-nazareth/", phiDeg: 130, accent: 0x5c7ea6 },
  { id: "leetcode", platform: "LEETCODE", handle: "yfopwwimmb", href: "https://leetcode.com/u/yfopwwimmb/", phiDeg: 104, accent: 0xd99b38 },
  { id: "hackerrank", platform: "HACKERRANK", handle: "prinsonroyal2", href: "https://www.hackerrank.com/profile/prinsonroyal2", phiDeg: 76, accent: 0x3c9d6e },
  { id: "x", platform: "X / TWITTER", handle: "@leozodiac66", href: "https://x.com/leozodiac66", phiDeg: 50, accent: 0x4b4658 },
  { id: "email", platform: "EMAIL", handle: "prinsonroyal1@gmail.com", href: "mailto:prinsonroyal1@gmail.com", phiDeg: 24, accent: 0xc25444 },
];

function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function buildSculpture(
  entry: SocialPlazaEntry,
  font: ReturnType<FontLoader["parse"]>,
  mats: { stone: THREE.Material; ivory: THREE.Material; charcoal: THREE.Material },
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const extrudeOpts = { depth: 0.28, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 1, curveSegments: 5 };
  const accentMat = new THREE.MeshLambertMaterial({ color: entry.accent });
  materials.push(accentMat);

  const addMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, y = 0, z = 0, rotZ = 0) => {
    geometries.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    m.position.set(0, y, z);
    if (rotZ !== 0) m.rotation.z = rotZ;
    g.add(m);
    return m;
  };

  if (entry.id === "github") {
    // Stylized rounded Octocat silhouette medallion with twin ears
    const cat = new THREE.Shape();
    cat.absarc(0, 0.56, 0.48, -Math.PI * 0.65, Math.PI * 0.24, false);
    cat.lineTo(0.46, 1.18);
    cat.lineTo(0.22, 0.99);
    cat.lineTo(-0.22, 0.99);
    cat.lineTo(-0.46, 1.18);
    cat.absarc(0, 0.56, 0.48, Math.PI * 0.76, Math.PI * 1.35, false);
    cat.closePath();
    const geo = new THREE.ExtrudeGeometry(cat, extrudeOpts);
    geo.translate(0, 0, -0.14);
    addMesh(geo, accentMat, 0.06);
  } else if (entry.id === "linkedin") {
    // Rounded stone badge with raised off-white "in" typography
    const badgeGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(1.06, 1.06, 0.16), extrudeOpts);
    badgeGeo.translate(0, 0.58, -0.14);
    addMesh(badgeGeo, accentMat);
    const inGeo = new TextGeometry("in", { font, size: 0.56, depth: 0.12, curveSegments: 5, bevelEnabled: false });
    inGeo.computeBoundingBox();
    const b = inGeo.boundingBox!;
    inGeo.translate(-(b.min.x + b.max.x) * 0.5, 0.58 - (b.min.y + b.max.y) * 0.5, 0.12);
    addMesh(inGeo, mats.ivory);
  } else if (entry.id === "leetcode") {
    // Twin angled code brackets "< >" flanking a central tilted diamond bar
    const bracket = new THREE.Shape();
    bracket.moveTo(0.18, 0.42);
    bracket.lineTo(-0.18, 0.0);
    bracket.lineTo(0.18, -0.42);
    bracket.lineTo(0.02, -0.52);
    bracket.lineTo(-0.42, 0.0);
    bracket.lineTo(0.02, 0.52);
    bracket.closePath();
    const leftGeo = new THREE.ExtrudeGeometry(bracket, { ...extrudeOpts, depth: 0.24 });
    leftGeo.translate(-0.22, 0.62, -0.12);
    addMesh(leftGeo, accentMat);
    const rightGeo = leftGeo.clone();
    rightGeo.rotateY(Math.PI);
    addMesh(rightGeo, accentMat);
    const bar = new THREE.BoxGeometry(0.16, 0.72, 0.24);
    addMesh(bar, mats.ivory, 0.62, 0, -0.28);
  } else if (entry.id === "hackerrank") {
    // Faceted emerald hexagon crest with raised white H
    const hex = new THREE.Shape();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 6;
      const px = Math.cos(a) * 0.58, py = Math.sin(a) * 0.58;
      if (i === 0) hex.moveTo(px, py);
      else hex.lineTo(px, py);
    }
    hex.closePath();
    const hexGeo = new THREE.ExtrudeGeometry(hex, extrudeOpts);
    hexGeo.translate(0, 0.62, -0.14);
    addMesh(hexGeo, accentMat);
    const hGeo = new TextGeometry("H", { font, size: 0.52, depth: 0.12, curveSegments: 3, bevelEnabled: false });
    hGeo.computeBoundingBox();
    const hb = hGeo.boundingBox!;
    hGeo.translate(-(hb.min.x + hb.max.x) * 0.5, 0.62 - (hb.min.y + hb.max.y) * 0.5, 0.12);
    addMesh(hGeo, mats.ivory);
  } else if (entry.id === "x") {
    // Intersecting geometric X sculpture matching Bruno Simon style
    const barA = new THREE.BoxGeometry(0.24, 1.18, 0.28);
    addMesh(barA, mats.charcoal, 0.62, 0, 0.66);
    const barB = new THREE.BoxGeometry(0.18, 1.18, 0.24);
    addMesh(barB, mats.ivory, 0.62, 0.01, -0.66);
  } else if (entry.id === "email") {
    // Classic rounded coastal mailbox with red signal flag
    const boxShape = new THREE.Shape();
    boxShape.moveTo(-0.34, 0);
    boxShape.lineTo(0.34, 0);
    boxShape.lineTo(0.34, 0.34);
    boxShape.absarc(0, 0.34, 0.34, 0, Math.PI, false);
    boxShape.closePath();
    const bodyGeo = new THREE.ExtrudeGeometry(boxShape, { depth: 0.92, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 1, curveSegments: 6 });
    bodyGeo.translate(0, 0.26, -0.46);
    addMesh(bodyGeo, mats.stone);
    const postGeo = new THREE.BoxGeometry(0.22, 0.28, 0.22);
    addMesh(postGeo, mats.charcoal, 0.14);
    const flagGeo = new THREE.BoxGeometry(0.08, 0.42, 0.22);
    const flag = addMesh(flagGeo, accentMat, 0.72, 0.12);
    flag.position.x = 0.38;
  }
  return g;
}

/**
 * Builds the semicircular Socials Plaza along the North-East sand clearing with 6 interactive
 * sculpted pedestals, diamond trigger pads, flanking entrance lanterns, and an open central area.
 */
export function createCoastalSocialsPlaza(scene: THREE.Scene, obstacles: ObstacleOBB[]): CoastalSocialsController {
  const fontData = boldFontData as ArchitecturalFontData;
  const font = new FontLoader().parse(fontData as unknown as FontData);

  const group = new THREE.Group();
  group.name = "Coastal socials plaza";
  scene.add(group);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const plinthBaseMat = new THREE.MeshLambertMaterial({ color: 0x5c5368 });
  const plinthTopMat = new THREE.MeshLambertMaterial({ color: 0xc8beca });
  const sculptureMats = {
    stone: new THREE.MeshLambertMaterial({ color: 0xb9b0bf }),
    ivory: new THREE.MeshLambertMaterial({ color: 0xf5efe8 }),
    charcoal: new THREE.MeshLambertMaterial({ color: 0x2b2936 }),
  };
  const diamondRimMat = new THREE.MeshBasicMaterial({ color: 0x2a242c });
  const lanternAmberMat = new THREE.MeshBasicMaterial({ color: 0xffc04d });
  materials.push(plinthBaseMat, plinthTopMat, sculptureMats.stone, sculptureMats.ivory, sculptureMats.charcoal, diamondRimMat, lanternAmberMat);

  const plinthLowerGeo = new THREE.BoxGeometry(1.62, 0.24, 1.62);
  const plinthUpperGeo = new THREE.BoxGeometry(1.34, 0.26, 1.34);
  const diamondOuterGeo = new THREE.PlaneGeometry(1.16, 1.16);
  diamondOuterGeo.rotateX(-Math.PI / 2);
  diamondOuterGeo.rotateY(Math.PI / 4);
  const diamondInnerGeo = new THREE.PlaneGeometry(0.84, 0.84);
  diamondInnerGeo.rotateX(-Math.PI / 2);
  diamondInnerGeo.rotateY(Math.PI / 4);
  geometries.push(plinthLowerGeo, plinthUpperGeo, diamondOuterGeo, diamondInnerGeo);

  const arcRadius = 6.35;
  const padOffset = 4.15;

  const items: Array<{
    entry: SocialPlazaEntry;
    sculpture: THREE.Group;
    padGroup: THREE.Group;
    padFillMat: THREE.MeshBasicMaterial;
    padX: number;
    padZ: number;
    plinthX: number;
    plinthZ: number;
    baseYaw: number;
    sculptBaseY: number;
  }> = [];

  for (const entry of SOCIAL_ENTRIES) {
    const rad = (entry.phiDeg * Math.PI) / 180;
    const dirX = Math.cos(rad);
    const dirZ = -Math.sin(rad);

    const px = SOCIAL_PLAZA.x + dirX * arcRadius;
    const pz = SOCIAL_PLAZA.z + dirZ * arcRadius;
    const gy = groundHeight(px, pz);
    const faceYaw = Math.atan2((SOCIAL_PLAZA.x + 1.2) - px, (SOCIAL_PLAZA.z + 6.5) - pz);

    // 2-tier stone pedestal registered as static collision obstacle
    const ped = new THREE.Group();
    ped.position.set(px, gy, pz);
    ped.rotation.y = faceYaw;

    const lower = new THREE.Mesh(plinthLowerGeo, plinthBaseMat);
    lower.position.y = 0.11;
    lower.castShadow = lower.receiveShadow = true;
    const upper = new THREE.Mesh(plinthUpperGeo, plinthTopMat);
    upper.position.y = 0.34;
    upper.castShadow = upper.receiveShadow = true;
    ped.add(lower, upper);
    group.add(ped);

    obstacles.push({ x: px, z: pz, heading: faceYaw, hx: 0.84, hz: 0.84 });

    // 3D social icon standing atop the pedestal
    const sculptBaseY = gy + 0.47;
    const sculpture = buildSculpture(entry, font, sculptureMats, geometries, materials);
    sculpture.position.set(px, sculptBaseY, pz);
    sculpture.rotation.y = faceYaw;
    group.add(sculpture);

    // Glowing white diamond trigger pad flush on sand in front of each pedestal
    const padX = SOCIAL_PLAZA.x + dirX * padOffset;
    const padZ = SOCIAL_PLAZA.z + dirZ * padOffset;
    const padY = groundHeight(padX, padZ) + 0.025;
    const padGroup = new THREE.Group();
    padGroup.position.set(padX, padY, padZ);

    const rim = new THREE.Mesh(diamondOuterGeo, diamondRimMat);
    const padFillMat = new THREE.MeshBasicMaterial({ color: 0xfbf5ec });
    materials.push(padFillMat);
    const fill = new THREE.Mesh(diamondInnerGeo, padFillMat);
    fill.position.y = 0.008;
    padGroup.add(rim, fill);
    group.add(padGroup);

    items.push({
      entry,
      sculpture,
      padGroup,
      padFillMat,
      padX,
      padZ,
      plinthX: px,
      plinthZ: pz,
      baseYaw: faceYaw,
      sculptBaseY,
    });
  }

  // Twin entrance lanterns framing the sandy fork leading into the Socials Plaza
  const postBaseGeo = new THREE.BoxGeometry(0.92, 0.9, 0.92);
  const lanternCapGeo = new THREE.BoxGeometry(0.68, 0.56, 0.68);
  const lanternCoreGeo = new THREE.BoxGeometry(0.46, 0.38, 0.46);
  geometries.push(postBaseGeo, lanternCapGeo, lanternCoreGeo);
  for (const [lx, lz] of [[31.2, -14.6], [39.8, -13.4]] as Array<[number, number]>) {
    const ly = groundHeight(lx, lz);
    const post = new THREE.Group();
    post.position.set(lx, ly, lz);
    const base = new THREE.Mesh(postBaseGeo, plinthBaseMat);
    base.position.y = 0.42;
    base.castShadow = base.receiveShadow = true;
    const core = new THREE.Mesh(lanternCoreGeo, lanternAmberMat);
    core.position.y = 1.06;
    const cap = new THREE.Mesh(lanternCapGeo, plinthTopMat);
    cap.position.y = 1.38;
    cap.castShadow = true;
    post.add(base, core, cap);
    group.add(post);
    obstacles.push({ x: lx, z: lz, heading: 0, hx: 0.48, hz: 0.48 });
  }

  // Flat "SOCIALS" threshold marker flush on the entrance sand
  const titleGeo = new TextGeometry("SOCIALS", { font, size: 0.72, depth: 0.08, curveSegments: 3, bevelEnabled: false });
  titleGeo.rotateX(-Math.PI / 2);
  titleGeo.computeBoundingBox();
  const tb = titleGeo.boundingBox!;
  titleGeo.translate(-(tb.min.x + tb.max.x) * 0.5, -tb.min.y, -(tb.min.z + tb.max.z) * 0.5);
  geometries.push(titleGeo);
  const titleMesh = new THREE.Mesh(titleGeo, sculptureMats.charcoal);
  const tx = 35.8, tz = -14.4;
  titleMesh.position.set(tx, groundHeight(tx, tz) + 0.005, tz);
  titleMesh.rotation.y = 0.18;
  titleMesh.receiveShadow = true;
  group.add(titleMesh);

  let lastActiveId: SocialId | null = null;
  let lastResult: CoastalSocialActive | null = null;

  return {
    group,
    sites: items.map((it) => ({
      id: it.entry.id,
      padX: it.padX,
      padZ: it.padZ,
      plinthX: it.plinthX,
      plinthZ: it.plinthZ,
      href: it.entry.href,
    })),
    step(timeSec: number, carX: number, carZ: number): CoastalSocialActive | null {
      let best: typeof items[number] | null = null;
      let bestDistSq = 2.35 * 2.35;

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const dx = carX - it.padX;
        const dz = carZ - it.padZ;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          best = it;
        }
        const bob = Math.sin(timeSec * 1.9 + i * 0.9) * 0.035;
        it.sculpture.position.y = it.sculptBaseY + bob;
        it.sculpture.rotation.y = it.baseYaw + Math.sin(timeSec * 1.1 + i * 1.2) * 0.14;
        it.padGroup.scale.setScalar(1);
        it.padFillMat.color.setHex(0xfbf5ec);
      }

      if (best) {
        best.sculpture.position.y = best.sculptBaseY + 0.18 + Math.sin(timeSec * 4.5) * 0.04;
        best.sculpture.rotation.y = best.baseYaw + Math.sin(timeSec * 2.8) * 0.35;
        best.padGroup.scale.setScalar(1.22);
        best.padFillMat.color.setHex(0xffd770);
        if (lastActiveId !== best.entry.id) {
          lastActiveId = best.entry.id;
          lastResult = {
            id: best.entry.id,
            platform: best.entry.platform,
            handle: best.entry.handle,
            href: best.entry.href,
          };
        }
        return lastResult;
      }

      if (lastActiveId !== null) {
        lastActiveId = null;
        lastResult = null;
      }
      return null;
    },
    dispose() {
      scene.remove(group);
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
