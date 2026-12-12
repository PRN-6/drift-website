import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CarRig, CarTelemetry, RigSetupOptions, WheelCorner, WheelCornerRig } from "../types/arena.ts";

function findNode(root: THREE.Object3D, targetName: string): THREE.Object3D | undefined {
  let found = root.getObjectByName(targetName);
  if (found) return found;
  const normalized = targetName.replace(/[:.\s_]/g, "").toLowerCase();
  root.traverse((o) => {
    if (!found && o.name && o.name.replace(/[:.\s_]/g, "").toLowerCase() === normalized) {
      found = o;
    }
  });
  return found;
}

const COLOR_TEXTURE_SLOTS = ["map", "emissiveMap"] as const;
const DATA_TEXTURE_SLOTS = ["normalMap", "roughnessMap", "metalnessMap", "aoMap", "alphaMap"] as const;

function capTextureResolution(tex: THREE.Texture | null | undefined, maxDim: number): void {
  if (!tex || !tex.isTexture || !tex.image) return;
  const img = tex.image as { width?: number; height?: number };
  const w = img.width || 0;
  const h = img.height || 0;
  if (w <= maxDim && h <= maxDim) return;
  if ((tex.userData._cappedMax as number | undefined) === maxDim) return;

  const scale = maxDim / Math.max(w, h);
  const nw = Math.max(1, Math.round(w * scale));
  const nh = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement("canvas");
  canvas.width = nw;
  canvas.height = nh;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  try {
    ctx.drawImage(img as CanvasImageSource, 0, 0, nw, nh);
    tex.image = canvas;
    tex.userData._cappedMax = maxDim;
    tex.needsUpdate = true;
  } catch {
    // Keep original image if Canvas2D cannot draw a custom texture source.
  }
}

function optimizeAndApplyTextureCaps(
  mat: THREE.Material | null | undefined,
  maxAnisotropy: number,
  colorCap = 1024,
  dataCap = 512
): void {
  if (!mat) return;
  const targetAniso = Math.max(1, Math.min(maxAnisotropy, 4));
  const record = mat as unknown as Record<string, THREE.Texture | null | undefined>;
  for (const slot of COLOR_TEXTURE_SLOTS) {
    const tex = record[slot];
    if (tex && tex.isTexture) {
      capTextureResolution(tex, colorCap);
      if (tex.anisotropy !== targetAniso) tex.anisotropy = targetAniso;
    }
  }
  for (const slot of DATA_TEXTURE_SLOTS) {
    const tex = record[slot];
    if (tex && tex.isTexture) {
      capTextureResolution(tex, dataCap);
      if (tex.anisotropy !== targetAniso) tex.anisotropy = targetAniso;
    }
  }
}

function cloneMaterialAs<T extends THREE.MeshStandardMaterial>(
  MaterialCtor: new (params?: THREE.MeshPhysicalMaterialParameters) => T,
  mat: THREE.Material,
  overrides: Record<string, unknown>
): T | THREE.Material {
  const std = mat as THREE.MeshStandardMaterial;
  if (!std || !std.isMeshStandardMaterial) return mat;
  if (std.constructor === MaterialCtor) {
    Object.assign(std, overrides);
    std.needsUpdate = true;
    return std;
  }
  const copy = new MaterialCtor({
    name: std.name,
    color: std.color.clone(),
    map: std.map,
    normalMap: std.normalMap,
    normalScale: std.normalScale ? std.normalScale.clone() : new THREE.Vector2(1, 1),
    roughnessMap: std.roughnessMap,
    metalnessMap: std.metalnessMap,
    aoMap: std.aoMap,
    aoMapIntensity: std.aoMapIntensity ?? 1.0,
    emissive: std.emissive ? std.emissive.clone() : new THREE.Color(0x000000),
    emissiveMap: std.emissiveMap,
    emissiveIntensity: std.emissiveIntensity ?? 1.0,
    roughness: std.roughness,
    metalness: std.metalness,
    transparent: std.transparent,
    opacity: std.opacity,
    alphaMap: std.alphaMap,
    alphaTest: std.alphaTest,
    depthWrite: std.depthWrite,
    side: std.side,
  });
  Object.assign(copy, overrides);
  copy.needsUpdate = true;
  return copy;
}

function tuneStandard(mat: THREE.Material, overrides: Record<string, unknown>): THREE.Material {
  return cloneMaterialAs(
    THREE.MeshStandardMaterial as unknown as new (p?: THREE.MeshPhysicalMaterialParameters) => THREE.MeshStandardMaterial,
    mat,
    overrides
  );
}

function upgradeToPhysical(mat: THREE.Material, overrides: Record<string, unknown>): THREE.Material {
  const phys = cloneMaterialAs(THREE.MeshPhysicalMaterial, mat, overrides);
  if (phys) phys.userData._keepPhysical = true;
  return phys;
}

function createContactShadowMesh(carSize: THREE.Vector3): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 512);

  ctx.save();
  ctx.translate(128, 256);
  ctx.scale(1.0, 2.05);
  const outer = ctx.createRadialGradient(0, 0, 12, 0, 0, 120);
  outer.addColorStop(0.0, "rgba(8, 12, 20, 0.72)");
  outer.addColorStop(0.45, "rgba(10, 15, 25, 0.44)");
  outer.addColorStop(0.78, "rgba(14, 20, 32, 0.14)");
  outer.addColorStop(1.0, "rgba(14, 20, 32, 0.0)");
  ctx.fillStyle = outer;
  ctx.fillRect(-130, -130, 260, 260);
  ctx.restore();

  ctx.save();
  ctx.translate(128, 256);
  ctx.scale(0.84, 1.92);
  const core = ctx.createRadialGradient(0, 0, 6, 0, 0, 96);
  core.addColorStop(0.0, "rgba(5, 8, 14, 0.74)");
  core.addColorStop(0.65, "rgba(6, 10, 18, 0.42)");
  core.addColorStop(1.0, "rgba(6, 10, 18, 0.0)");
  ctx.fillStyle = core;
  ctx.fillRect(-110, -110, 220, 220);
  ctx.restore();

  const tirePatches: Array<[number, number]> = [
    [68, 134],
    [188, 134],
    [68, 378],
    [188, 378],
  ];
  for (const [tx, ty] of tirePatches) {
    ctx.save();
    ctx.translate(tx, ty);
    ctx.scale(0.9, 1.45);
    const tg = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
    tg.addColorStop(0.0, "rgba(4, 6, 10, 0.78)");
    tg.addColorStop(0.55, "rgba(6, 9, 14, 0.36)");
    tg.addColorStop(1.0, "rgba(6, 9, 14, 0.0)");
    ctx.fillStyle = tg;
    ctx.fillRect(-30, -30, 60, 60);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const geo = new THREE.PlaneGeometry(carSize.x * 1.24, carSize.z * 1.15);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0.008, 0);
  mesh.renderOrder = 1;
  mesh.name = "ContactAOShadow";
  return mesh;
}

function shouldMeshCastShadow(matNames: string): boolean {
  return !/interior|int_|engine|mat0|mm_sw|caliper|calliper|rotor|disc|spoke|lug|badge|grille|window|glass|light|emiss|red_galass|material_23|chassis|underbody|floor|mirror|exhaust|rollcage|seat/i.test(
    matNames
  );
}

function shouldMeshReceiveShadow(matNames: string): boolean {
  return (
    /painta|coloured_material|mm_ext1|carbon|chassis/i.test(matNames) &&
    !/interior|engine|window|glass|light/i.test(matNames)
  );
}

interface CockpitGlassState {
  mat: THREE.MeshStandardMaterial;
  transparent: boolean;
  opacity: number;
  depthWrite: boolean;
  side: THREE.Side;
}

function getStdMaterialSignature(m: THREE.Material, bucketTag: string): string | null {
  const std = m as THREE.MeshStandardMaterial;
  if (!std || !std.isMeshStandardMaterial) return null;
  return [
    bucketTag,
    std.color ? std.color.getHexString() : "",
    std.emissive ? std.emissive.getHexString() : "",
    Math.round((std.roughness ?? 0.5) * 12),
    Math.round((std.metalness ?? 0) * 12),
    Math.round((std.opacity ?? 1) * 50),
    std.transparent ? 1 : 0,
    Math.round((std.alphaTest ?? 0) * 20),
    std.side,
    std.map?.uuid || "",
    std.normalMap?.uuid || "",
    std.roughnessMap?.uuid || "",
    std.metalnessMap?.uuid || "",
    std.aoMap?.uuid || "",
    std.emissiveMap?.uuid || "",
  ].join("|");
}

function enhanceCarMaterials(
  root: THREE.Object3D,
  materialMode: RigSetupOptions["materialMode"],
  maxAnisotropy: number
): { brakeMaterials: THREE.MeshStandardMaterial[]; cockpitGlass: CockpitGlassState[] } {
  const matCache = new Map<string, THREE.Material>();
  const matSigCache = new Map<string, THREE.Material>();
  const brakeMaterials: THREE.MeshStandardMaterial[] = [];
  const cockpitGlass: CockpitGlassState[] = [];
  const seenGlass = new Set<THREE.Material>();
  const targetAniso = Math.min(maxAnisotropy, 4);
  const colorTexCap = materialMode === "showroom" ? 768 : 1024;
  const dataTexCap = materialMode === "showroom" ? 256 : 512;

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const joinedNames = mats.map((m) => m?.name || "").join(" ");
    if (/enginea|engine_geo|geo_rim_blur/i.test(`${mesh.name} ${joinedNames}`)) {
      mesh.visible = false;
      return;
    }
    mesh.castShadow = shouldMeshCastShadow(joinedNames);
    mesh.receiveShadow = materialMode === "showroom" ? false : shouldMeshReceiveShadow(joinedNames);

    const upgraded = mats.map((m) => {
      if (!m) return m;
      const cached = matCache.get(m.uuid);
      if (cached) return cached;

      const name = (m.name || "").toLowerCase();
      const stdM = m as THREE.MeshStandardMaterial;
      let result: THREE.Material = m;

      const isCockpitGlassName =
        /(?:window|windshield|glass_wind|int_glass|int_banner|sunstrip|windshield_banner|glassmat_glass|bmwmat_glass|glass\.005|glass_clear)/i.test(
          name
        ) && !/light_glass|red_galass|rear_light|headlight|taillight|lamp/i.test(name);

      if (materialMode === "lbworks") {
        if (name.includes("painta") || name.includes("coloured_material")) {
          result = upgradeToPhysical(m, {
            clearcoat: 1.0,
            clearcoatRoughness: 0.025,
            ior: 1.54,
            specularIntensity: 1.0,
            roughness: 0.13,
            metalness: 0.54,
            envMapIntensity: 2.05,
          });
        } else if (name.includes("carbon1")) {
          result = tuneStandard(m, {
            roughness: 0.20,
            metalness: 0.30,
            normalScale: new THREE.Vector2(1.2, 1.2),
            envMapIntensity: 1.65,
          });
        } else if (name.includes("speculartinta")) {
          result = tuneStandard(m, {
            metalness: 0.94,
            roughness: 0.09,
            envMapIntensity: 1.85,
          });
        } else if (name.includes("badgeb")) {
          result = tuneStandard(m, {
            metalness: 0.95,
            roughness: 0.10,
            alphaTest: 0.15,
            envMapIntensity: 1.9,
          });
        } else if (name.includes("3dwheel3a_details")) {
          result = tuneStandard(m, {
            roughness: 0.28,
            metalness: 0.56,
            normalScale: new THREE.Vector2(1.15, 1.15),
            envMapIntensity: 1.5,
          });
        } else if (name.includes("calliperanodised") || name.includes("caliper_color")) {
          result = tuneStandard(m, {
            metalness: 0.78,
            roughness: 0.18,
            envMapIntensity: 1.7,
          });
        } else if (name.includes("interiorb") || name.includes("int_color") || name.includes("enginea")) {
          result = tuneStandard(m, {
            roughness: 0.66,
            metalness: 0.14,
            emissive: stdM.emissiveMap ? stdM.emissive.clone() : new THREE.Color(0x000000),
            emissiveIntensity: stdM.emissiveMap ? 0.45 : 0.0,
            envMapIntensity: 0.85,
          });
        } else if (name.includes("red_galass")) {
          result = tuneStandard(m, {
            color: new THREE.Color(0x990408),
            emissive: new THREE.Color(0xff1408),
            emissiveIntensity: 2.2,
            roughness: 0.08,
            transparent: true,
            opacity: 0.92,
            envMapIntensity: 1.6,
          });
          result.userData.baseEmissive = 2.2;
          result.userData.brakeEmissive = 8.4;
          brakeMaterials.push(result as THREE.MeshStandardMaterial);
        } else if (name.includes("lightc")) {
          result = tuneStandard(m, {
            emissive: new THREE.Color(0xfff7ea),
            emissiveIntensity: 3.6,
            roughness: 0.12,
            metalness: 0.85,
          });
        } else if (name.includes("windowa")) {
          result = tuneStandard(m, {
            color: new THREE.Color(0x090d14),
            roughness: 0.03,
            metalness: 0.16,
            transparent: true,
            opacity: 0.64,
            envMapIntensity: 2.05,
          });
        } else if (name.includes("light_glass")) {
          result = tuneStandard(m, {
            color: new THREE.Color(0xe6effa),
            roughness: 0.03,
            metalness: 0.12,
            transparent: true,
            opacity: 0.25,
            envMapIntensity: 1.9,
          });
        } else if (name.includes("grille")) {
          result = tuneStandard(m, {
            roughness: 0.32,
            metalness: 0.72,
            envMapIntensity: 1.3,
          });
        }
      } else if (materialMode === "showroom") {
        const isTire = /tyre|tire|rubber|sidewall/.test(name);
        const isWindow = /window|windshield|mat_glass/.test(name);
        const isLightGlass = (/glass|lamp/.test(name) && !isWindow) || /glass_clear|glass_00/.test(name);
        const isHeroPaint = /paint|carpaint|ext1|wc_team_body|redbull_paint|redbull_decal|r8c_parts|truck_texturehuman/.test(
          name
        );
        const isRearLight = /rear_light|emissive_light_rear/.test(name);

        const bucketTag = isTire
          ? "sr_tire"
          : isRearLight
          ? "sr_rear"
          : isWindow
          ? "sr_win"
          : isLightGlass
          ? "sr_lglass"
          : isHeroPaint
          ? "sr_paint"
          : isCockpitGlassName
          ? "sr_cglass"
          : "sr_misc";
        const sigKey = isRearLight ? null : getStdMaterialSignature(m, bucketTag);
        if (sigKey && matSigCache.has(sigKey)) {
          const sharedMat = matSigCache.get(sigKey)!;
          matCache.set(m.uuid, sharedMat);
          return sharedMat;
        }

        if (isTire) {
          result = tuneStandard(m, { roughness: 0.84, metalness: 0.02, envMapIntensity: 0.45 });
        } else if (isRearLight) {
          result = tuneStandard(m, {
            emissive: stdM.emissive && stdM.emissive.r > 0.1 ? stdM.emissive.clone() : new THREE.Color(0xff180c),
            emissiveIntensity: 2.0,
            roughness: 0.1,
          });
          result.userData.baseEmissive = 2.0;
          result.userData.brakeEmissive = 8.0;
          brakeMaterials.push(result as THREE.MeshStandardMaterial);
        } else if (isWindow) {
          result = tuneStandard(m, {
            roughness: 0.04,
            metalness: 0.16,
            envMapIntensity: 2.0,
            ...(stdM.map ? {} : { color: new THREE.Color(0x0b1018), transparent: true, opacity: 0.62 }),
          });
        } else if (isLightGlass) {
          result = tuneStandard(m, {
            roughness: 0.04,
            metalness: 0.14,
            envMapIntensity: 1.9,
          });
        } else if (isHeroPaint) {
          result = tuneStandard(m, {
            roughness: Math.min(stdM.roughness ?? 0.14, 0.14),
            metalness: Math.max(stdM.metalness ?? 0.34, 0.34),
            envMapIntensity: 1.95,
          });
        } else {
          const isBrightUntextured =
            !stdM.map && stdM.color && stdM.color.r > 0.68 && stdM.color.g > 0.68 && stdM.color.b > 0.68;
          result = tuneStandard(
            m,
            isBrightUntextured
              ? { roughness: Math.max(stdM.roughness ?? 0.34, 0.34), envMapIntensity: 0.72 }
              : {
                  roughness: Math.min(stdM.roughness ?? 0.35, 0.40),
                  envMapIntensity: Math.max(stdM.envMapIntensity ?? 1.0, 1.35),
                }
          );
        }

        if (sigKey) {
          matSigCache.set(sigKey, result);
        }
      } else {
        if (name.includes("mm_ext1")) {
          result = tuneStandard(m, {
            roughness: 0.14,
            metalness: 0.52,
            envMapIntensity: 1.95,
          });
        } else if (name.includes("mm_tyre")) {
          result = tuneStandard(m, { roughness: 0.82, metalness: 0.02, envMapIntensity: 0.45 });
        } else if (name.includes("mm_wheel")) {
          result = tuneStandard(m, { metalness: 0.9, roughness: 0.16, envMapIntensity: 1.75 });
        } else if (name.includes("mm_rotor")) {
          result = tuneStandard(m, { metalness: 0.94, roughness: 0.22, envMapIntensity: 1.65 });
        } else if (name.includes("mm_misc_012")) {
          result = tuneStandard(m, { metalness: 0.8, roughness: 0.2, envMapIntensity: 1.55 });
        } else if (name.includes("carbon")) {
          result = tuneStandard(m, {
            roughness: 0.22,
            metalness: 0.28,
            normalScale: new THREE.Vector2(1.2, 1.2),
            envMapIntensity: 1.55,
          });
        } else if (name.includes("mm_mat05") || name.includes("mm_mat07") || name.includes("mm_chassis1")) {
          result = tuneStandard(m, {
            metalness: name.includes("chassis") ? 0.22 : 0.06,
            roughness: name.includes("chassis") ? 0.62 : 0.78,
            envMapIntensity: 0.75,
          });
        } else if (name.includes("material_23")) {
          result = tuneStandard(m, {
            emissive: new THREE.Color(0xfff7ea),
            emissiveIntensity: 4.0,
          });
        } else if (name.includes("emiss_g")) {
          result = tuneStandard(m, {
            emissive: new THREE.Color(0xff1a0c),
            emissiveIntensity: 2.4,
          });
          result.userData.baseEmissive = 2.4;
          result.userData.brakeEmissive = 8.8;
          brakeMaterials.push(result as THREE.MeshStandardMaterial);
        } else if (name.includes("light_glass1")) {
          result = tuneStandard(m, {
            color: new THREE.Color(0x9e0508),
            emissive: new THREE.Color(0xff1608),
            emissiveIntensity: 2.0,
            roughness: 0.08,
            envMapIntensity: 1.65,
          });
          result.userData.baseEmissive = 2.0;
          result.userData.brakeEmissive = 8.2;
          brakeMaterials.push(result as THREE.MeshStandardMaterial);
        } else if (name.includes("mm_windows1")) {
          result = tuneStandard(m, {
            color: new THREE.Color(0x090d14),
            roughness: 0.03,
            metalness: 0.16,
            transparent: true,
            opacity: 0.62,
            envMapIntensity: 2.0,
          });
        } else if (name.includes("light_glass")) {
          result = tuneStandard(m, {
            color: new THREE.Color(0xe6effa),
            roughness: 0.04,
            metalness: 0.12,
            transparent: true,
            opacity: 0.24,
            envMapIntensity: 1.9,
          });
        } else if (name.includes("mm_badges1")) {
          result = tuneStandard(m, { metalness: 0.92, roughness: 0.14, envMapIntensity: 1.8 });
        }
      }

      if (result && !result.userData?._keepPhysical && (result as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
        result = tuneStandard(result, {});
      }
      if (result && (result as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        const resStd = result as THREE.MeshStandardMaterial;
        if (/interior|int_color|caliper|calliper|rotor|chassis|mm_mat0/i.test(name)) {
          resStd.side = THREE.FrontSide;
        }
        if (!resStd.envMapIntensity) resStd.envMapIntensity = 1.2;
        optimizeAndApplyTextureCaps(resStd, targetAniso, colorTexCap, dataTexCap);

        if (isCockpitGlassName && !seenGlass.has(resStd)) {
          seenGlass.add(resStd);
          cockpitGlass.push({
            mat: resStd,
            transparent: resStd.transparent,
            opacity: resStd.opacity,
            depthWrite: resStd.depthWrite,
            side: resStd.side,
          });
        }
      }
      matCache.set(m.uuid, result);
      return result;
    });

    mesh.material = Array.isArray(mesh.material) ? upgraded : upgraded[0];
  });

  return { brakeMaterials, cockpitGlass };
}

function addCarLights(bodyPivot: THREE.Group): {
  lightObjects: THREE.Object3D[];
  tailGlowMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
} {
  const glowCanvas = document.createElement("canvas");
  glowCanvas.width = 64;
  glowCanvas.height = 64;
  const ctx = glowCanvas.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, "rgba(255, 42, 22, 0.55)");
  g.addColorStop(0.45, "rgba(255, 24, 14, 0.22)");
  g.addColorStop(1.0, "rgba(255, 24, 14, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(glowCanvas);
  const geo = new THREE.PlaneGeometry(2.6, 2.2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const tailGlowMesh = new THREE.Mesh(geo, mat);
  tailGlowMesh.position.set(0, 0.012, -2.55);
  tailGlowMesh.renderOrder = 2;
  bodyPivot.add(tailGlowMesh);

  return { lightObjects: [tailGlowMesh], tailGlowMesh };
}

function mergeMeshesInsidePivot(targetPivot: THREE.Group, freezeMatrices = false): void {
  targetPivot.updateMatrixWorld(true);
  const invPivotWorld = targetPivot.matrixWorld.clone().invert();
  const buckets = new Map<
    string,
    {
      mat: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      renderOrder: number;
      geoms: THREE.BufferGeometry[];
    }
  >();
  const sourceMeshes: THREE.Mesh[] = [];
  const topChildrenToDrop = new Set<THREE.Object3D>();

  targetPivot.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.visible || !mesh.isMesh || !mesh.geometry || Array.isArray(mesh.material) || !mesh.material) return;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    const mat = mesh.material;
    const attrSig = Object.keys(mesh.geometry.attributes).sort().join(",");
    const idxSig = mesh.geometry.index ? 1 : 0;
    const key = `${mat.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${mesh.renderOrder}|${attrSig}|${idxSig}`;
    if (!buckets.has(key)) {
      buckets.set(key, {
        mat,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        renderOrder: mesh.renderOrder,
        geoms: [],
      });
    }
    const relMatrix = invPivotWorld.clone().multiply(mesh.matrixWorld);
    const cloned = mesh.geometry.clone();
    cloned.applyMatrix4(relMatrix);
    buckets.get(key)!.geoms.push(cloned);
    sourceMeshes.push(mesh);
    let top: THREE.Object3D | null = mesh;
    while (top && top.parent && top.parent !== targetPivot) {
      top = top.parent;
    }
    if (top && top.parent === targetPivot) {
      topChildrenToDrop.add(top);
    }
  });

  if (sourceMeshes.length <= buckets.size) return;

  for (const sm of sourceMeshes) {
    sm.geometry.dispose();
  }
  for (const child of topChildrenToDrop) {
    targetPivot.remove(child);
  }

  for (const b of buckets.values()) {
    const mergedGeo = b.geoms.length === 1 ? b.geoms[0] : mergeGeometries(b.geoms, false);
    if (mergedGeo) {
      const mesh = new THREE.Mesh(mergedGeo, b.mat);
      mesh.castShadow = b.castShadow;
      mesh.receiveShadow = b.receiveShadow;
      mesh.renderOrder = b.renderOrder;
      if (freezeMatrices) {
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
      }
      targetPivot.add(mesh);
      if (b.geoms.length > 1) {
        for (const g of b.geoms) g.dispose();
      }
    } else {
      for (const g of b.geoms) {
        const mesh = new THREE.Mesh(g, b.mat);
        mesh.castShadow = b.castShadow;
        mesh.receiveShadow = b.receiveShadow;
        mesh.renderOrder = b.renderOrder;
        if (freezeMatrices) {
          mesh.matrixAutoUpdate = false;
          mesh.updateMatrix();
        }
        targetPivot.add(mesh);
      }
    }
  }
}

function mergeStaticBodyMeshes(bodyPivot: THREE.Group, gltfScene: THREE.Object3D): void {
  bodyPivot.updateMatrixWorld(true);
  const invBodyWorld = bodyPivot.matrixWorld.clone().invert();
  const buckets = new Map<
    string,
    {
      mat: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      renderOrder: number;
      geoms: THREE.BufferGeometry[];
    }
  >();
  const sourceMeshes: THREE.Mesh[] = [];

  gltfScene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.visible || !mesh.isMesh || !mesh.geometry || Array.isArray(mesh.material) || !mesh.material) return;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    const mat = mesh.material;
    const attrSig = Object.keys(mesh.geometry.attributes).sort().join(",");
    const idxSig = mesh.geometry.index ? 1 : 0;
    const key = `${mat.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${mesh.renderOrder}|${attrSig}|${idxSig}`;
    if (!buckets.has(key)) {
      buckets.set(key, {
        mat,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        renderOrder: mesh.renderOrder,
        geoms: [],
      });
    }
    const relMatrix = invBodyWorld.clone().multiply(mesh.matrixWorld);
    const cloned = mesh.geometry.clone();
    cloned.applyMatrix4(relMatrix);
    buckets.get(key)!.geoms.push(cloned);
    sourceMeshes.push(mesh);
  });

  if (sourceMeshes.length === 0) return;

  const mergedGroup = new THREE.Group();
  mergedGroup.name = `${gltfScene.name || "Body"}_MergedStatic`;
  mergedGroup.matrixAutoUpdate = false;
  mergedGroup.updateMatrix();
  for (const b of buckets.values()) {
    const mergedGeo = b.geoms.length === 1 ? b.geoms[0] : mergeGeometries(b.geoms, false);
    if (mergedGeo) {
      const mesh = new THREE.Mesh(mergedGeo, b.mat);
      mesh.castShadow = b.castShadow;
      mesh.receiveShadow = b.receiveShadow;
      mesh.renderOrder = b.renderOrder;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      mergedGroup.add(mesh);
      if (b.geoms.length > 1) {
        for (const g of b.geoms) g.dispose();
      }
    } else {
      for (const g of b.geoms) {
        const mesh = new THREE.Mesh(g, b.mat);
        mesh.castShadow = b.castShadow;
        mesh.receiveShadow = b.receiveShadow;
        mesh.renderOrder = b.renderOrder;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        mergedGroup.add(mesh);
      }
    }
  }

  for (const sm of sourceMeshes) {
    sm.geometry.dispose();
  }
  bodyPivot.remove(gltfScene);
  bodyPivot.add(mergedGroup);
}

function splitMeshByQuadrant(
  mesh: THREE.Mesh,
  carRoot: THREE.Group,
  invRoot: THREE.Matrix4
): Partial<Record<WheelCorner, THREE.Mesh>> | null {
  const srcGeo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const posAttr = srcGeo.attributes.position;
  if (!posAttr) return null;

  const normAttr = srcGeo.attributes.normal || null;
  const uvAttr = srcGeo.attributes.uv || null;
  const toRoot = invRoot.clone().multiply(mesh.matrixWorld);
  const normalMat = new THREE.Matrix3().getNormalMatrix(toRoot);

  const buckets: Record<WheelCorner, { pos: number[]; norm: number[]; uv: number[] }> = {
    FL: { pos: [], norm: [], uv: [] },
    FR: { pos: [], norm: [], uv: [] },
    RL: { pos: [], norm: [], uv: [] },
    RR: { pos: [], norm: [], uv: [] },
  };
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const nVec = new THREE.Vector3();

  for (let i = 0; i < posAttr.count; i += 3) {
    v0.fromBufferAttribute(posAttr, i).applyMatrix4(toRoot);
    v1.fromBufferAttribute(posAttr, i + 1).applyMatrix4(toRoot);
    v2.fromBufferAttribute(posAttr, i + 2).applyMatrix4(toRoot);
    const cx = (v0.x + v1.x + v2.x) / 3;
    const cz = (v0.z + v1.z + v2.z) / 3;
    const corner = `${cz >= 0 ? "F" : "R"}${cx >= 0 ? "L" : "R"}` as WheelCorner;
    const b = buckets[corner];
    b.pos.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z);

    if (normAttr) {
      for (let k = 0; k < 3; k++) {
        nVec.fromBufferAttribute(normAttr, i + k).applyMatrix3(normalMat).normalize();
        b.norm.push(nVec.x, nVec.y, nVec.z);
      }
    }
    if (uvAttr) {
      for (let k = 0; k < 3; k++) {
        b.uv.push(uvAttr.getX(i + k), uvAttr.getY(i + k));
      }
    }
  }

  if (srcGeo !== mesh.geometry) srcGeo.dispose();

  const out: Partial<Record<WheelCorner, THREE.Mesh>> = {};
  (Object.entries(buckets) as Array<[WheelCorner, { pos: number[]; norm: number[]; uv: number[] }]>).forEach(
    ([corner, b]) => {
      if (b.pos.length === 0) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
      if (b.norm.length > 0) geo.setAttribute("normal", new THREE.Float32BufferAttribute(b.norm, 3));
      else geo.computeVertexNormals();
      if (b.uv.length > 0) geo.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));

      const cornerMesh = new THREE.Mesh(geo, mesh.material);
      cornerMesh.name = `${mesh.name || "Wheel"}_${corner}`;
      cornerMesh.castShadow = mesh.castShadow;
      cornerMesh.receiveShadow = mesh.receiveShadow;
      carRoot.add(cornerMesh);
      out[corner] = cornerMesh;
    }
  );

  if (mesh.parent) mesh.parent.remove(mesh);
  mesh.geometry.dispose();
  return out;
}

interface CornerSpec {
  spinNames?: string[];
  caliperNames?: string[];
  spinObjs?: THREE.Object3D[];
  caliperObjs?: THREE.Object3D[];
  steerable: boolean;
}

function collectAutoWheelSpecs(
  carRoot: THREE.Group,
  modelScene: THREE.Object3D
): Record<WheelCorner, CornerSpec> {
  const cornerMap: Record<WheelCorner, CornerSpec> = {
    FL: { spinObjs: [], caliperObjs: [], steerable: true },
    FR: { spinObjs: [], caliperObjs: [], steerable: true },
    RL: { spinObjs: [], caliperObjs: [], steerable: false },
    RR: { spinObjs: [], caliperObjs: [], steerable: false },
  };
  const invRoot = carRoot.matrixWorld.clone().invert();
  const candidates: Array<{ obj: THREE.Mesh; isCaliper: boolean }> = [];

  modelScene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.visible || !mesh.isMesh || !mesh.geometry) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const matNames = mats.map((m) => m?.name || "").join(" ");
    const tag = `${mesh.name || ""} ${matNames}`;
    if (/steering|interior|int_|dash|mirror|window|glass|banner|chassis/i.test(tag)) return;

    const isCaliper = /caliper|mat_tire_brake|^discs\./i.test(matNames) || /caliper|sm_brake/i.test(mesh.name || "");
    const isSpin =
      !isCaliper &&
      (/tyre|tire|rim|wheel_hub|sidewall|alpina_gt3|mat_tire_hub|mat_tire_disk|ext_disc|brake_disk|^disc\./i.test(
        matNames
      ) ||
        /_tire|geo_tire|geo_rim(?!_blur)|geo_disc|sm_disk|sm_hub/i.test(mesh.name || ""));

    if (isCaliper || isSpin) {
      candidates.push({ obj: mesh, isCaliper });
    }
  });

  const tmpBox = new THREE.Box3();
  const tmpCenter = new THREE.Vector3();

  for (const { obj, isCaliper } of candidates) {
    obj.geometry.computeBoundingBox();
    tmpBox.copy(obj.geometry.boundingBox!).applyMatrix4(obj.matrixWorld).applyMatrix4(invRoot);
    const crossesX = tmpBox.min.x < -0.05 && tmpBox.max.x > 0.05;
    const crossesZ = tmpBox.min.z < -0.05 && tmpBox.max.z > 0.05;

    if (!crossesX && !crossesZ) {
      tmpBox.getCenter(tmpCenter);
      const corner = `${tmpCenter.z >= 0 ? "F" : "R"}${tmpCenter.x >= 0 ? "L" : "R"}` as WheelCorner;
      (isCaliper ? cornerMap[corner].caliperObjs! : cornerMap[corner].spinObjs!).push(obj);
    } else {
      const split = splitMeshByQuadrant(obj, carRoot, invRoot);
      if (split) {
        for (const [corner, cornerMesh] of Object.entries(split) as Array<[WheelCorner, THREE.Mesh]>) {
          (isCaliper ? cornerMap[corner].caliperObjs! : cornerMap[corner].spinObjs!).push(cornerMesh);
        }
      }
    }
  }

  return cornerMap;
}

function buildWheelRig(
  carRoot: THREE.Group,
  modelScene: THREE.Object3D,
  rigMode: RigSetupOptions["rigMode"]
): Partial<Record<WheelCorner, WheelCornerRig>> {
  carRoot.updateMatrixWorld(true);
  const invRoot = carRoot.matrixWorld.clone().invert();
  const wheels: Partial<Record<WheelCorner, WheelCornerRig>> = {};

  const specs: Record<WheelCorner, CornerSpec> =
    rigMode === "lbworks"
      ? {
          FL: { spinNames: ["3DWheel Front L"], caliperNames: ["Calliper Front L"], steerable: true },
          FR: { spinNames: ["3DWheel Front R"], caliperNames: ["Calliper Front R"], steerable: true },
          RL: { spinNames: ["3DWheel Rear L"], caliperNames: ["Calliper Rear L"], steerable: false },
          RR: { spinNames: ["3DWheel Rear R"], caliperNames: ["Calliper Rear R"], steerable: false },
        }
      : rigMode === "gt1"
      ? (() => {
          const mapCorner = (grpName: string, steerable: boolean): CornerSpec => {
            const grp = findNode(modelScene, grpName);
            const spinObjs: THREE.Object3D[] = [];
            const caliperObjs: THREE.Object3D[] = [];
            if (grp) {
              for (const ch of grp.children) {
                if ((ch.name || "").toLowerCase().includes("caliper")) {
                  caliperObjs.push(ch);
                } else {
                  spinObjs.push(ch);
                }
              }
            }
            return { spinObjs, caliperObjs, steerable };
          };
          return {
            FL: mapCorner("group4", true),
            FR: mapCorner("group3", true),
            RL: mapCorner("group1", false),
            RR: mapCorner("group2", false),
          };
        })()
      : rigMode === "t100"
      ? {
          FL: {
            spinNames: ["Whl_HD_FL"],
            caliperNames: ["Caliper_FL__091614SSUV_HD_wheeltyre_0"],
            steerable: true,
          },
          FR: {
            spinNames: ["Whl_HD_FR"],
            caliperNames: ["Caliper_FR__091614SSUV_HD_wheeltyre_0"],
            steerable: true,
          },
          RL: {
            spinNames: ["Whl_HD_RL"],
            caliperNames: ["Caliper_RL__091614SSUV_HD_wheeltyre_0"],
            steerable: false,
          },
          RR: {
            spinNames: ["Whl_HD_RR"],
            caliperNames: ["Caliper_RR__091614SSUV_HD_wheeltyre_0"],
            steerable: false,
          },
        }
      : collectAutoWheelSpecs(carRoot, modelScene);

  const box = new THREE.Box3();
  const tmpBox = new THREE.Box3();
  const vTmp = new THREE.Vector3();

  for (const [corner, spec] of Object.entries(specs) as Array<[WheelCorner, CornerSpec]>) {
    const spinTargets = spec.spinObjs
      ? spec.spinObjs
      : (spec.spinNames || []).map((n) => findNode(modelScene, n)).filter((x): x is THREE.Object3D => Boolean(x));
    const caliperTargets = spec.caliperObjs
      ? spec.caliperObjs
      : (spec.caliperNames || []).map((n) => findNode(modelScene, n)).filter((x): x is THREE.Object3D => Boolean(x));

    if (spinTargets.length === 0) continue;

    box.makeEmpty();
    for (const st of spinTargets) {
      st.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry) {
          mesh.geometry.computeBoundingBox();
          tmpBox.copy(mesh.geometry.boundingBox!);
          tmpBox.applyMatrix4(mesh.matrixWorld);
          tmpBox.applyMatrix4(invRoot);
          box.union(tmpBox);
        }
      });
    }

    const centerLocal = new THREE.Vector3();
    box.getCenter(centerLocal);
    const size = new THREE.Vector3();
    box.getSize(size);
    const radius = Math.max(0.28, size.y * 0.5);

    const steerPivot = new THREE.Group();
    steerPivot.name = `Steer_${corner}`;
    steerPivot.position.copy(centerLocal);
    carRoot.add(steerPivot);
    steerPivot.updateMatrixWorld(true);

    for (const cal of caliperTargets) {
      steerPivot.attach(cal);
    }

    const spinRef = spinTargets[0];
    const refWorldQuat = new THREE.Quaternion();
    spinRef.getWorldQuaternion(refWorldQuat);
    const rootWorldQuat = new THREE.Quaternion();
    carRoot.getWorldQuaternion(rootWorldQuat);
    const localAxleQuat = rootWorldQuat.clone().invert().multiply(refWorldQuat);

    const axleAlign = new THREE.Group();
    axleAlign.name = `AxleAlign_${corner}`;
    axleAlign.quaternion.copy(localAxleQuat);
    steerPivot.add(axleAlign);

    const spinPivot = new THREE.Group();
    spinPivot.name = `Spin_${corner}`;
    axleAlign.add(spinPivot);
    spinPivot.updateMatrixWorld(true);

    vTmp.set(1, 0, 0).applyQuaternion(localAxleQuat);
    const spinSign: 1 | -1 = vTmp.x >= 0 ? 1 : -1;

    for (const st of spinTargets) {
      spinPivot.attach(st);
    }

    // Merge multi-piece spoke/tire/lug meshes sharing identical materials per wheel corner
    mergeMeshesInsidePivot(spinPivot, true);

    wheels[corner] = {
      steerPivot,
      spinPivot,
      steerable: spec.steerable,
      radius,
      spinSign,
      localCenter: centerLocal.clone(),
    };
  }

  return wheels;
}

function applyRallyDirtShader(
  mat: THREE.MeshStandardMaterial,
  isWheel: boolean,
  uTireDirt: { value: number },
  uBodyDirt: { value: number }
): void {
  mat.customProgramCacheKey = () => (isWheel ? "rally-dirt-wheel-v2" : "rally-dirt-body-v1");
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTireDirt = uTireDirt;
    shader.uniforms.uBodyDirt = uBodyDirt;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        ${isWheel ? "attribute vec3 wheelDirtCoord;" : ""}
        varying vec3 vDirtLocalPos;
        varying vec3 vDirtLocalNorm;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vDirtLocalPos = ${isWheel ? "wheelDirtCoord" : "position"};
        vDirtLocalNorm = normal;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTireDirt;
        uniform float uBodyDirt;
        varying vec3 vDirtLocalPos;
        varying vec3 vDirtLocalNorm;

        float dirtHash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float dirtNoise(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(dirtHash(i + vec3(0,0,0)), dirtHash(i + vec3(1,0,0)), f.x),
                mix(dirtHash(i + vec3(0,1,0)), dirtHash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(dirtHash(i + vec3(0,0,1)), dirtHash(i + vec3(1,0,1)), f.x),
                mix(dirtHash(i + vec3(0,1,1)), dirtHash(i + vec3(1,1,1)), f.x), f.y),
            f.z
          );
        }`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float vDirtAmt = 0.0;
        vec3 sandLight = vec3(0.70, 0.38, 0.13); // linear sRGB matching sunlit desert sand
        vec3 mudDark = vec3(0.24, 0.10, 0.032);  // darker packed mud/earth splatter

        ${
          isWheel
            ? `
        if (uTireDirt > 0.002) {
          // Wheel-local radius is one at the tread. Sample broad deposits that rotate with the rubber.
          float radius = length(vDirtLocalPos.yz);
          float shoulder = smoothstep(0.58, 0.92, radius);
          float tread = smoothstep(0.87, 0.98, radius);
          float buildup = dirtNoise(vDirtLocalPos * 2.7 + vec3(3.1, 0.8, 5.2));
          float breakup = dirtNoise(vDirtLocalPos * 6.5);
          float deposit = smoothstep(0.28, 0.72, buildup * 0.80 + breakup * 0.20);
          float load = smoothstep(0.0, 1.0, uTireDirt);
          vDirtAmt = load * (0.055 + shoulder * (0.12 + 0.53 * deposit) + tread * 0.12);

          // Retain the molded detail from the original tire texture under the coating.
          float relief = clamp(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * 4.0, 0.0, 1.0);
          vec3 earth = mix(vec3(0.073, 0.042, 0.024), vec3(0.19, 0.117, 0.063), buildup);
          diffuseColor.rgb = mix(diffuseColor.rgb, earth * (0.70 + 0.48 * relief), vDirtAmt);
        }
        `
            : `
        if (uBodyDirt > 0.002) {
          float nLarge = dirtNoise(vDirtLocalPos * 3.8);
          float nMed = dirtNoise(vDirtLocalPos * 11.5);
          float nFine = dirtNoise(vDirtLocalPos * 30.0);
          // Lower body rocker / bumper crust
          float heightGrad = 1.0 - smoothstep(0.28, 1.32, vDirtLocalPos.y + (nLarge - 0.5) * 0.32);
          // Heavy mud splatters thrown behind front (z~1.4) & rear (z~-1.4) wheels along sides
          float sideDist = smoothstep(0.32, 0.86, abs(vDirtLocalPos.x));
          float frontArch = exp(-pow((vDirtLocalPos.z - 0.85) / 0.72, 2.0));
          float rearArch = exp(-pow((vDirtLocalPos.z + 1.55) / 0.85, 2.0));
          float wheelRoostMask = sideDist * max(frontArch, rearArch) * (1.0 - smoothstep(0.45, 1.25, vDirtLocalPos.y));
          // Fine airborne settled sand dust across upward-facing hood / fenders / bed
          float upward = clamp(vDirtLocalNorm.y * 0.5 + 0.5, 0.0, 1.0);
          float dustSettled = upward * (0.28 + 0.42 * nLarge) * 0.46;
          float splatterBlobs = smoothstep(0.46, 0.78, nMed * 0.65 + nFine * 0.35);
          float combinedMask = max(heightGrad * (0.45 + 0.55 * splatterBlobs), wheelRoostMask * (0.55 + 0.55 * splatterBlobs));
          combinedMask = max(combinedMask, dustSettled);
          vDirtAmt = clamp(combinedMask * smoothstep(0.0, 1.0, uBodyDirt) * 1.15, 0.0, 0.88);
          vec3 bodyDirtCol = mix(sandLight, mudDark, splatterBlobs * heightGrad * 0.58);
          diffuseColor.rgb = mix(diffuseColor.rgb, bodyDirtCol, vDirtAmt);
        }
        `
        }`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, ${isWheel ? "0.79" : "0.96"}, vDirtAmt);`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.03, vDirtAmt);`
      );
  };
  mat.needsUpdate = true;
}

/**
 * Normalize a loaded GLTF car into 1:1 meters flush on Y=0 with full steering/wheel rig.
 */
export function setupCarRig(
  gltfScene: THREE.Object3D,
  name: string,
  optionsOrIsLbWorks: boolean | RigSetupOptions = true,
  maxAnisotropy = 8
): CarRig {
  const opts: RigSetupOptions =
    typeof optionsOrIsLbWorks === "object" && optionsOrIsLbWorks !== null
      ? optionsOrIsLbWorks
      : {
          unitScale: 100,
          materialMode: optionsOrIsLbWorks ? "lbworks" : "gt1",
          rigMode: optionsOrIsLbWorks ? "lbworks" : "gt1",
          yPad: 0.012,
        };
  const { unitScale = 1, materialMode = "showroom", rigMode = "auto", yPad = 0.0 } = opts;

  const carRoot = new THREE.Group();
  carRoot.name = `${name}_Root`;

  const bodyPivot = new THREE.Group();
  bodyPivot.name = `${name}_BodySuspension`;
  carRoot.add(bodyPivot);

  if (unitScale !== 1) {
    gltfScene.scale.multiplyScalar(unitScale);
  }
  bodyPivot.add(gltfScene);
  carRoot.updateMatrixWorld(true);

  const bbox = new THREE.Box3().setFromObject(gltfScene);
  gltfScene.position.y -= bbox.min.y + yPad;
  carRoot.updateMatrixWorld(true);

  const size = new THREE.Vector3();
  bbox.getSize(size);
  const contactShadow = createContactShadowMesh(size);
  carRoot.add(contactShadow);

  const { brakeMaterials, cockpitGlass } = enhanceCarMaterials(gltfScene, materialMode, maxAnisotropy);
  const wheels = buildWheelRig(carRoot, gltfScene, rigMode);
  mergeStaticBodyMeshes(bodyPivot, gltfScene);
  const { lightObjects, tailGlowMesh } = addCarLights(bodyPivot);

  const uTireDirt = { value: 0 };
  const uBodyDirt = { value: 0 };
  if (rigMode === "t100") {
    const patchedMats = new Set<THREE.Material>();
    for (const w of Object.values(wheels)) {
      w.spinPivot.updateWorldMatrix(true, true);
      const toAxle = w.spinPivot.matrixWorld.clone().invert();
      const radiusScale = new THREE.Matrix4().makeScale(1 / w.radius, 1 / w.radius, 1 / w.radius);
      const wheelFrame = radiusScale.multiply(toAxle);
      const point = new THREE.Vector3();
      w.spinPivot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        // Imported and merged meshes can use different origins and scales. Bake the same
        // normalized axle coordinates once for both, leaving their original geometry in place.
        const transform = new THREE.Matrix4().multiplyMatrices(wheelFrame, obj.matrixWorld);
        const positions = obj.geometry.getAttribute("position");
        const coords = new THREE.Int16BufferAttribute(new Int16Array(positions.count * 3), 3, true);
        for (let i = 0; i < positions.count; i++) {
          point.fromBufferAttribute(positions, i).applyMatrix4(transform).clampScalar(-1, 1);
          coords.setXYZ(i, point.x, point.y, point.z);
        }
        obj.geometry.setAttribute("wheelDirtCoord", coords);
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!(mat instanceof THREE.MeshStandardMaterial) || patchedMats.has(mat)) continue;
          patchedMats.add(mat);
          applyRallyDirtShader(mat, true, uTireDirt, uBodyDirt);
        }
      });
    }
    bodyPivot.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || m === tailGlowMesh || !m.material) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mat) => {
        if (mat && (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial && !patchedMats.has(mat)) {
          patchedMats.add(mat);
          applyRallyDirtShader(mat as THREE.MeshStandardMaterial, false, uTireDirt, uBodyDirt);
        }
      });
    });
  }
  contactShadow.matrixAutoUpdate = false;
  contactShadow.updateMatrix();
  tailGlowMesh.matrixAutoUpdate = false;
  tailGlowMesh.updateMatrix();

  const shadowEligibleMeshes: THREE.Mesh[] = [];
  const collectShadowMeshes = (obj: THREE.Object3D) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh && m !== contactShadow && m !== tailGlowMesh && m.castShadow) {
      shadowEligibleMeshes.push(m);
    }
  };
  bodyPivot.traverse(collectShadowMeshes);
  for (const w of Object.values(wheels)) {
    w?.steerPivot.traverse(collectShadowMeshes);
  }

  let brakeLerp = 0;
  let lastBrakeState = -1;
  let cockpitViewActive = false;
  let castShadowActive = true;
  const _shadowInvQ = new THREE.Quaternion();
  const _shadowPos = new THREE.Vector3();
  const _shadowScale = new THREE.Vector3();

  return {
    name,
    size,
    root: carRoot,
    body: bodyPivot,
    wheels,
    lights: lightObjects,
    tailGlow: tailGlowMesh,
    setLightsEnabled(enabled: boolean) {
      for (const l of lightObjects) {
        l.visible = enabled;
      }
    },
    setCastShadow(enabled: boolean) {
      if (castShadowActive === enabled) return;
      castShadowActive = enabled;
      for (const m of shadowEligibleMeshes) {
        m.castShadow = enabled;
      }
    },
    setCockpitView(enabled: boolean) {
      if (cockpitViewActive === enabled) return;
      cockpitViewActive = enabled;
      for (const entry of cockpitGlass) {
        const { mat } = entry;
        if (enabled) {
          mat.transparent = true;
          mat.opacity = 0.06;
          mat.depthWrite = false;
          mat.side = THREE.FrontSide;
        } else {
          mat.transparent = entry.transparent;
          mat.opacity = entry.opacity;
          mat.depthWrite = entry.depthWrite;
          mat.side = entry.side;
        }
        mat.needsUpdate = true;
      }
    },
    setDirt(tireDirt: number, bodyDirt: number) {
      uTireDirt.value = Math.max(0, Math.min(1, tireDirt));
      uBodyDirt.value = Math.max(0, Math.min(1, bodyDirt));
    },
    applyTelemetry(frameData: CarTelemetry, dt = 0.016) {
      carRoot.position.set(frameData.pos[0], frameData.pos[1], frameData.pos[2]);
      carRoot.quaternion.set(frameData.quat[0], frameData.quat[1], frameData.quat[2], frameData.quat[3]);

      bodyPivot.rotation.set(-frameData.pitchRad, 0, -frameData.rollRad);
      const aoMat = contactShadow.material as THREE.MeshBasicMaterial;
      const clear = Math.max(0, frameData.groundClearance ?? (frameData.airborne ? Math.max(0, frameData.pos[1]) : 0));
      if (clear > 0.005) {
        const shrink = Math.max(0.42, 1.0 - clear * 0.14);
        _shadowInvQ.copy(carRoot.quaternion).invert();
        _shadowPos.set(0, -clear + 0.025, 0).applyQuaternion(_shadowInvQ);
        _shadowScale.set(shrink, 1, shrink);
        contactShadow.matrix.compose(_shadowPos, _shadowInvQ, _shadowScale);
        aoMat.opacity = 0.92 / (1.0 + clear * 0.55);
      } else {
        contactShadow.matrix.makeTranslation(0, 0.008, 0);
        aoMat.opacity = Math.max(0.0, 0.92 * (1.0 - Math.max(0, frameData.pos[1]) * 0.14));
      }

      for (const [corner, w] of Object.entries(wheels) as Array<[WheelCorner, WheelCornerRig | undefined]>) {
        if (!w) continue;
        w.steerPivot.position.y = w.localCenter.y + (frameData.wheelOffsets?.[corner] ?? 0);
        if (w.steerable) {
          w.steerPivot.rotation.y = frameData.steerRad;
        }
        w.spinPivot.rotation.x = w.spinSign * (frameData.spinDist / w.radius);
      }

      const targetBrake = frameData.braking ? 1.0 : 0.0;
      brakeLerp += (targetBrake - brakeLerp) * Math.min(1, dt * 16.0);
      if (Math.abs(brakeLerp - lastBrakeState) > 0.01) {
        lastBrakeState = brakeLerp;
        for (const bm of brakeMaterials) {
          const baseE = (bm.userData.baseEmissive as number) ?? 2.2;
          const peakE = (bm.userData.brakeEmissive as number) ?? 8.5;
          bm.emissiveIntensity = baseE + (peakE - baseE) * brakeLerp;
        }
        tailGlowMesh.material.opacity = 0.14 + 0.34 * brakeLerp;
      }
    },
  };
}
