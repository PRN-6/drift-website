import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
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
  ready: Promise<void>;
  sites: Array<{ id: SocialId; padX: number; padZ: number; plinthX: number; plinthZ: number; href: string }>;
  step: (timeSec: number, carX: number, carZ: number) => CoastalSocialActive | null;
  dispose: () => void;
}

interface SocialPlazaEntry extends CoastalSocialActive {
  phiDeg: number;
  meshKey?: string;
}

const SOCIAL_ENTRIES: SocialPlazaEntry[] = [
  { id: "github", platform: "GITHUB", handle: "@PRN-6", href: "https://github.com/PRN-6", phiDeg: 165, meshKey: "socialGithub" },
  { id: "linkedin", platform: "LINKEDIN", handle: "prinson-nazareth", href: "https://www.linkedin.com/in/prinson-nazareth/", phiDeg: 135, meshKey: "socialLinkedin" },
  { id: "leetcode", platform: "LEETCODE", handle: "yfopwwimmb", href: "https://leetcode.com/u/yfopwwimmb/", phiDeg: 105 },
  { id: "hackerrank", platform: "HACKERRANK", handle: "prinsonroyal2", href: "https://www.hackerrank.com/profile/prinsonroyal2", phiDeg: 75 },
  { id: "x", platform: "X / TWITTER", handle: "@leozodiac66", href: "https://x.com/leozodiac66", phiDeg: 45, meshKey: "socialX" },
  { id: "email", platform: "EMAIL", handle: "prinsonroyal1@gmail.com", href: "mailto:prinsonroyal1@gmail.com", phiDeg: 15, meshKey: "socialMail" },
];

// Matches the exact UV swatch (0.421, 0.5) on folio-2025 palette.png used by all extracted social sculptures.
function applySocialPaletteUv(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const count = geo.getAttribute("position").count;
  const uvs = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    uvs[i * 2] = 0.421;
    uvs[i * 2 + 1] = 0.5;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  return geo;
}

function buildFallbackCodingSculpture(
  id: "leetcode" | "hackerrank",
  font: ReturnType<FontLoader["parse"]>,
  paletteMat: THREE.Material,
  geometries: THREE.BufferGeometry[]
): THREE.Group {
  const g = new THREE.Group();
  const extrudeOpts = { depth: 0.24, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 1, curveSegments: 4 };

  const add = (geo: THREE.BufferGeometry, y = 0, z = 0, rz = 0) => {
    applySocialPaletteUv(geo);
    geometries.push(geo);
    const m = new THREE.Mesh(geo, paletteMat);
    m.castShadow = m.receiveShadow = true;
    m.position.set(0, y, z);
    if (rz) m.rotation.z = rz;
    g.add(m);
  };

  if (id === "leetcode") {
    const bracket = new THREE.Shape();
    bracket.moveTo(0.18, 0.42);
    bracket.lineTo(-0.18, 0.0);
    bracket.lineTo(0.18, -0.42);
    bracket.lineTo(0.02, -0.52);
    bracket.lineTo(-0.42, 0.0);
    bracket.lineTo(0.02, 0.52);
    bracket.closePath();
    const leftGeo = new THREE.ExtrudeGeometry(bracket, extrudeOpts);
    leftGeo.translate(-0.22, 0.62, -0.12);
    add(leftGeo);
    const rightGeo = leftGeo.clone();
    rightGeo.rotateY(Math.PI);
    add(rightGeo);
    add(new THREE.BoxGeometry(0.16, 0.72, 0.24), 0.62, 0, -0.28);
  } else {
    const hexPts = (radius: number) =>
      Array.from({ length: 6 }, (_, i) => {
        const a = (i * Math.PI) / 3 + Math.PI / 6;
        return new THREE.Vector2(Math.cos(a) * radius, Math.sin(a) * radius);
      });
    // Stepped outer frame + recessed core + symmetrical raised "H" so relief stays sharp in 360° spin.
    const frameShape = new THREE.Shape(hexPts(0.62));
    frameShape.holes.push(new THREE.Path(hexPts(0.47).reverse()));
    const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
      depth: 0.26, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.018, bevelSegments: 1,
    });
    frameGeo.translate(0, 0.64, -0.13);
    add(frameGeo);

    const coreShape = new THREE.Shape(hexPts(0.49));
    const coreGeo = new THREE.ExtrudeGeometry(coreShape, { depth: 0.14, bevelEnabled: false });
    coreGeo.translate(0, 0.64, -0.07);
    add(coreGeo);

    const hGeo = new TextGeometry("H", {
      font, size: 0.50, depth: 0.28, curveSegments: 3, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.014, bevelSegments: 1,
    });
    hGeo.computeBoundingBox();
    const hb = hGeo.boundingBox!;
    hGeo.translate(-(hb.min.x + hb.max.x) * 0.5, 0.64 - (hb.min.y + hb.max.y) * 0.5, -(hb.min.z + hb.max.z) * 0.5);
    add(hGeo);
  }
  return g;
}

function extractFirstPrototype(root: THREE.Object3D): Map<string, THREE.BufferGeometry> {
  const parts = new Map<string, THREE.BufferGeometry>();
  const prototype = root.children[0];
  if (!prototype) return parts;
  prototype.updateWorldMatrix(true, true);
  const inv = prototype.matrixWorld.clone().invert();
  prototype.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const g = node.geometry.clone().applyMatrix4(inv.clone().multiply(node.matrixWorld));
    g.computeBoundingBox();
    parts.set(node === prototype ? "root" : node.name, g);
  });
  return parts;
}

/**
 * Builds the semicircular Socials Plaza along the North-East sand clearing using authentic
 * folio-2025 3D assets (stepped pedestals, social sculptures, brick plinths, lanterns, crates)
 * with glowing diamond trigger pads and an open empty center left clear for a future statue.
 */
export function createCoastalSocialsPlaza(scene: THREE.Scene, obstacles: ObstacleOBB[]): CoastalSocialsController {
  const fontData = boldFontData as ArchitecturalFontData;
  const font = new FontLoader().parse(fontData as unknown as FontData);

  const group = new THREE.Group();
  group.name = "Coastal socials plaza";
  scene.add(group);

  let disposed = false;
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const textures = new THREE.TextureLoader();
  const paletteTex = textures.load("/folio-env/palette.png");
  paletteTex.flipY = false;
  paletteTex.colorSpace = THREE.SRGBColorSpace;
  paletteTex.magFilter = THREE.NearestFilter;
  const paletteMat = new THREE.MeshLambertMaterial({ map: paletteTex, side: THREE.DoubleSide });

  const charcoalMat = new THREE.MeshLambertMaterial({ color: 0x2b2936 });
  const diamondRimMat = new THREE.MeshBasicMaterial({ color: 0x2a242c });
  const lanternAmberMat = new THREE.MeshBasicMaterial({ color: 0xffb945 });
  materials.push(paletteMat, charcoalMat, diamondRimMat, lanternAmberMat);

  const diamondOuterGeo = new THREE.PlaneGeometry(1.16, 1.16);
  diamondOuterGeo.rotateX(-Math.PI / 2);
  diamondOuterGeo.rotateY(Math.PI / 4);
  const diamondInnerGeo = new THREE.PlaneGeometry(0.84, 0.84);
  diamondInnerGeo.rotateX(-Math.PI / 2);
  diamondInnerGeo.rotateY(Math.PI / 4);
  geometries.push(diamondOuterGeo, diamondInnerGeo);

  const arcRadius = 12.6;
  const padOffset = 9.4;

  const items: Array<{
    entry: SocialPlazaEntry;
    holder: THREE.Group;
    padGroup: THREE.Group;
    padFillMat: THREE.MeshBasicMaterial;
    padX: number;
    padZ: number;
    plinthX: number;
    plinthZ: number;
    baseYaw: number;
    spinYaw: number;
    activeBlend: number;
    sculptBaseY: number;
  }> = [];

  for (const entry of SOCIAL_ENTRIES) {
    const rad = (entry.phiDeg * Math.PI) / 180;
    const dirX = Math.cos(rad);
    const dirZ = -Math.sin(rad);

    const px = SOCIAL_PLAZA.x + dirX * arcRadius;
    const pz = SOCIAL_PLAZA.z + dirZ * arcRadius;
    const gy = groundHeight(px, pz);
    const arcYaw = Math.atan2((SOCIAL_PLAZA.x + 1.5) - px, (SOCIAL_PLAZA.z + 9.5) - pz);
    const faceYaw = arcYaw * 0.48 + 0.276 * 0.52;

    // Register solid pedestal collision box immediately
    obstacles.push({ x: px, z: pz, heading: faceYaw, hx: 0.86, hz: 0.86 });

    const sculptBaseY = gy + 0.48;
    const holder = new THREE.Group();
    holder.position.set(px, sculptBaseY, pz);
    holder.rotation.order = "YXZ";
    holder.rotation.y = faceYaw;
    group.add(holder);

    // Diamond trigger pad flush on sand in front of each pedestal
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
      holder,
      padGroup,
      padFillMat,
      padX,
      padZ,
      plinthX: px,
      plinthZ: pz,
      baseYaw: faceYaw,
      spinYaw: faceYaw + items.length * 0.55,
      activeBlend: 0,
      sculptBaseY,
    });
  }

  // Register flanking entrance lantern collision boxes + crate stack collider on East margin
  const entranceSites: Array<[number, number]> = [
    [SOCIAL_PLAZA.x - 5.6, SOCIAL_PLAZA.z + 13.0],
    [SOCIAL_PLAZA.x + 5.6, SOCIAL_PLAZA.z + 13.8],
  ];
  for (const [lx, lz] of entranceSites) {
    obstacles.push({ x: lx, z: lz, heading: 0, hx: 0.58, hz: 0.75 });
  }
  const crateCenter = { x: SOCIAL_PLAZA.x + 11.2, z: SOCIAL_PLAZA.z + 7.4 };
  obstacles.push({ x: crateCenter.x, z: crateCenter.z, heading: 0.3, hx: 1.05, hz: 1.05 });

  // Flat "SOCIALS" threshold marker flush on the entrance sand
  const titleGeo = new TextGeometry("SOCIALS", { font, size: 0.96, depth: 0.08, curveSegments: 3, bevelEnabled: false });
  titleGeo.rotateX(-Math.PI / 2);
  titleGeo.computeBoundingBox();
  const tb = titleGeo.boundingBox!;
  titleGeo.translate(-(tb.min.x + tb.max.x) * 0.5, -tb.min.y, -(tb.min.z + tb.max.z) * 0.5);
  geometries.push(titleGeo);
  const titleMesh = new THREE.Mesh(titleGeo, charcoalMat);
  const tx = SOCIAL_PLAZA.x, tz = SOCIAL_PLAZA.z + 13.3;
  titleMesh.position.set(tx, groundHeight(tx, tz) + 0.005, tz);
  titleMesh.rotation.y = 0.14;
  titleMesh.receiveShadow = true;
  group.add(titleMesh);

  // Load real folio-2025 social sculptures, pedestals, crates, bricks & lanterns cleanly
  const draco = new DRACOLoader().setDecoderPath("/folio-env/draco/");
  const loader = new GLTFLoader().setDRACOLoader(draco);

  const ready = Promise.all([
    loader.loadAsync("/folio-env/models/socials.glb"),
    loader.loadAsync("/folio-env/models/bricks.glb"),
    loader.loadAsync("/folio-env/models/lanterns.glb"),
  ])
    .then(([socialsGltf, bricksGltf, lanternsGltf]) => {
      if (disposed) return;

      const socialGeos = new Map<string, THREE.BufferGeometry>();
      socialsGltf.scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const g = obj.geometry.clone();
        g.computeBoundingBox();
        socialGeos.set(obj.name, g);
        geometries.push(g);
      });

      const pedGeo = socialGeos.get("socialPedestal");
      const crateGeo = socialGeos.get("socialCrate");

      for (const it of items) {
        const gy = groundHeight(it.plinthX, it.plinthZ);
        if (pedGeo) {
          const pedMesh = new THREE.Mesh(pedGeo, paletteMat);
          pedMesh.castShadow = pedMesh.receiveShadow = true;
          pedMesh.position.set(it.plinthX, gy, it.plinthZ);
          pedMesh.rotation.y = it.baseYaw;
          pedMesh.name = `SocialPedestal_${it.entry.id}`;
          group.add(pedMesh);
        }

        const iconGeo = it.entry.meshKey ? socialGeos.get(it.entry.meshKey) : undefined;
        if (iconGeo) {
          const m = new THREE.Mesh(iconGeo, paletteMat);
          m.name = `FolioSocialSculpture_${it.entry.id}`;
          m.castShadow = m.receiveShadow = true;
          // Anchor icon cleanly atop pedestal step
          if (it.entry.id === "email") {
            m.position.y = 0.04;
          } else {
            m.position.y = 0.04;
          }
          it.holder.add(m);
        } else if (it.entry.id === "leetcode" || it.entry.id === "hackerrank") {
          const custom = buildFallbackCodingSculpture(it.entry.id, font, paletteMat, geometries);
          custom.name = `FolioSocialSculpture_${it.entry.id}`;
          it.holder.add(custom);
        }
      }

      // Folio wooden crate cluster beside outer East plaza edge (clear of entrance lane)
      if (crateGeo) {
        const cy = groundHeight(crateCenter.x, crateCenter.z);
        const crateSpecs: Array<[number, number, number, number]> = [
          [crateCenter.x - 0.4, cy, crateCenter.z + 0.2, 0.2],
          [crateCenter.x + 0.65, cy, crateCenter.z - 0.2, -0.35],
          [crateCenter.x + 0.15, cy + 1.06, crateCenter.z + 0.02, 0.65],
        ];
        for (const [cx, py, cz, yaw] of crateSpecs) {
          const crate = new THREE.Mesh(crateGeo, paletteMat);
          crate.castShadow = crate.receiveShadow = true;
          crate.position.set(cx, py, cz);
          crate.rotation.y = yaw;
          crate.name = "FolioSocialCrate";
          group.add(crate);
        }
      }

      // Real Folio stone brick plinths + wooden amber lanterns flanking entrance
      const brickParts = extractFirstPrototype(bricksGltf.scene);
      const lanternParts = extractFirstPrototype(lanternsGltf.scene);
      const brickGeo = brickParts.get("root");
      const frameGeo = lanternParts.get("base");
      const glassGeo = lanternParts.get("light");
      if (brickGeo) geometries.push(brickGeo);
      if (frameGeo) geometries.push(frameGeo);
      if (glassGeo) geometries.push(glassGeo);

      if (brickGeo && frameGeo && glassGeo) {
        const brickBox = brickGeo.boundingBox!;
        const frameBox = frameGeo.boundingBox!;
        const lampScale = 0.91;
        for (const [lx, lz] of entranceSites) {
          const brickTop = groundHeight(lx, lz) + brickBox.max.y - brickBox.min.y - 0.14;
          const bMesh = new THREE.Mesh(brickGeo, paletteMat);
          bMesh.castShadow = bMesh.receiveShadow = true;
          bMesh.position.set(lx, brickTop - brickBox.max.y, lz);
          const fMesh = new THREE.Mesh(frameGeo, paletteMat);
          fMesh.castShadow = fMesh.receiveShadow = true;
          fMesh.position.set(lx, brickTop - frameBox.min.y * lampScale, lz);
          fMesh.scale.setScalar(lampScale);
          const gMesh = new THREE.Mesh(glassGeo, lanternAmberMat);
          gMesh.position.copy(fMesh.position);
          gMesh.scale.setScalar(lampScale);
          group.add(bMesh, fMesh, gMesh);
        }
      }
      for (const gltf of [socialsGltf, bricksGltf, lanternsGltf]) {
        gltf.scene.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          obj.geometry.dispose();
          for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) mat.dispose();
        });
      }
    })
    .catch((err) => {
      if (!disposed) console.warn("Could not load Folio Socials assets", err);
    })
    .finally(() => {
      draco.dispose();
    });

  let lastActiveId: SocialId | null = null;
  let lastResult: CoastalSocialActive | null = null;
  let prevTimeSec = -1;
  const padRestColor = new THREE.Color(0xfbf5ec);
  const padActiveColor = new THREE.Color(0xffd770);

  return {
    group,
    ready,
    sites: items.map((it) => ({
      id: it.entry.id,
      padX: it.padX,
      padZ: it.padZ,
      plinthX: it.plinthX,
      plinthZ: it.plinthZ,
      href: it.entry.href,
    })),
    step(timeSec: number, carX: number, carZ: number): CoastalSocialActive | null {
      const dt = prevTimeSec < 0 ? 0.016 : Math.min(0.08, Math.max(0, timeSec - prevTimeSec));
      prevTimeSec = timeSec;
      const damp = 1 - Math.exp(-10 * dt);

      let best: typeof items[number] | null = null;
      let bestDistSq = 2.25 * 2.25;

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const dx = carX - it.padX;
        const dz = carZ - it.padZ;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          best = it;
        }
      }

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const isActive = it === best;
        it.activeBlend += ((isActive ? 1 : 0) - it.activeBlend) * damp;
        const a = it.activeBlend;

        const phase = i * 1.05;
        const idleBob = timeSec > 0 ? 0.22 + Math.sin(timeSec * 2.1 + phase) * 0.11 : 0;
        const activeLift = a * (0.28 + Math.sin(timeSec * 4.4) * 0.06);
        it.holder.position.y = it.sculptBaseY + idleBob + activeLift;

        if (dt > 0) {
          it.spinYaw += dt * (0.9 + a * 2.3);
        } else if (timeSec === 0) {
          it.spinYaw = it.baseYaw;
        }
        it.holder.rotation.y = it.spinYaw;
        it.holder.rotation.z = timeSec > 0 ? Math.sin(timeSec * 1.85 + phase) * (0.065 + a * 0.04) : 0;
        it.holder.rotation.x = timeSec > 0 ? Math.cos(timeSec * 1.55 + phase * 0.8) * (0.045 + a * 0.025) : 0;
        it.holder.scale.setScalar(1 + a * (0.16 + 0.03 * Math.sin(timeSec * 4.8)));

        const padPulse = timeSec > 0 ? 0.045 * Math.sin(timeSec * 2.9 + i * 0.85) : 0;
        it.padGroup.scale.setScalar(1 + padPulse + a * 0.22);
        it.padFillMat.color.copy(padRestColor).lerp(padActiveColor, a);
      }

      if (best) {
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
      disposed = true;
      scene.remove(group);
      paletteTex.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
