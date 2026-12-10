import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Find object by exact name or sanitized fallback (handles GLTFLoader colon sanitization).
 */
function findNode(root, targetName) {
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

const TEXTURE_SLOTS = [
  "map",
  "normalMap",
  "roughnessMap",
  "metalnessMap",
  "emissiveMap",
  "aoMap",
  "alphaMap",
];

function applyTextureAnisotropy(mat, maxAnisotropy) {
  if (!mat) return;
  const targetAniso = Math.max(1, Math.min(maxAnisotropy, 4));
  for (const slot of TEXTURE_SLOTS) {
    const tex = mat[slot];
    if (tex && tex.isTexture && tex.anisotropy !== targetAniso) {
      tex.anisotropy = targetAniso;
    }
  }
}

function cloneMaterialAs(MaterialCtor, mat, overrides) {
  if (!mat || !mat.isMeshStandardMaterial) return mat;
  if (mat.constructor === MaterialCtor) {
    Object.assign(mat, overrides);
    mat.needsUpdate = true;
    return mat;
  }
  const copy = new MaterialCtor({
    name: mat.name,
    color: mat.color.clone(),
    map: mat.map,
    normalMap: mat.normalMap,
    normalScale: mat.normalScale ? mat.normalScale.clone() : new THREE.Vector2(1, 1),
    roughnessMap: mat.roughnessMap,
    metalnessMap: mat.metalnessMap,
    aoMap: mat.aoMap,
    aoMapIntensity: mat.aoMapIntensity ?? 1.0,
    emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
    emissiveMap: mat.emissiveMap,
    emissiveIntensity: mat.emissiveIntensity ?? 1.0,
    roughness: mat.roughness,
    metalness: mat.metalness,
    transparent: mat.transparent,
    opacity: mat.opacity,
    alphaMap: mat.alphaMap,
    alphaTest: mat.alphaTest,
    depthWrite: mat.depthWrite,
    side: mat.side,
  });
  Object.assign(copy, overrides);
  copy.needsUpdate = true;
  return copy;
}

/**
 * Convert heavy GLB MeshPhysicalMaterial instances down to lean MeshStandardMaterial.
 */
function tuneStandard(mat, overrides) {
  return cloneMaterialAs(THREE.MeshStandardMaterial, mat, overrides);
}

/**
 * Upgrade a MeshStandardMaterial to MeshPhysicalMaterial with clearcoat while keeping maps.
 */
function upgradeToPhysical(mat, overrides) {
  const phys = cloneMaterialAs(THREE.MeshPhysicalMaterial, mat, overrides);
  if (phys) phys.userData._keepPhysical = true;
  return phys;
}

/**
 * Create a realistic multi-zone underbody ambient occlusion & tire-contact shadow catcher.
 */
function createContactShadowMesh(carSize) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, 256, 512);

  // Soft wide ambient bounce penumbra beneath entire silhouette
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

  // Deeper core chassis shadow directly under side skirts & bumpers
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

  // Four extra-dark grounded tire contact patch wells
  const tirePatches = [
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

function shouldMeshCastShadow(matNames) {
  return !/interior|int_color|engine|mat0|mm_sw|caliper|calliper|rotor|badge|grille|window|glass|light|emiss|red_galass|material_23|chassis/i.test(
    matNames
  );
}

function shouldMeshReceiveShadow(matNames) {
  return /painta|coloured_material|mm_ext1|carbon|chassis/i.test(matNames) &&
    !/interior|engine|window|glass|light/i.test(matNames);
}

function enhanceCarMaterials(root, materialMode, maxAnisotropy) {
  const matCache = new Map();
  const brakeMaterials = [];
  const targetAniso = materialMode === "showroom" ? Math.max(1, Math.min(maxAnisotropy, 8)) : maxAnisotropy;

  root.traverse((obj) => {
    if (!obj.isMesh) return;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const joinedNames = mats.map((m) => m?.name || "").join(" ");
    if (/enginea|engine_geo|geo_rim_blur/i.test(`${obj.name} ${joinedNames}`)) {
      // Hide occluded closed-hood engine bay meshes & static motion-blur rims
      obj.visible = false;
      return;
    }
    obj.castShadow = shouldMeshCastShadow(joinedNames);
    obj.receiveShadow = materialMode === "showroom" ? false : shouldMeshReceiveShadow(joinedNames);

    const upgraded = mats.map((m) => {
      if (!m) return m;
      if (matCache.has(m.uuid)) return matCache.get(m.uuid);

      applyTextureAnisotropy(m, targetAniso);
      const name = (m.name || "").toLowerCase();
      let result = m;

      if (materialMode === "lbworks") {
        if (name.includes("painta") || name.includes("coloured_material")) {
          // Deep metallic clearcoat pearl automotive lacquer (without expensive iridescence branch)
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
            emissive: m.emissiveMap ? m.emissive.clone() : new THREE.Color(0x000000),
            emissiveIntensity: m.emissiveMap ? 0.45 : 0.0,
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
          brakeMaterials.push(result);
        } else if (name.includes("lightc")) {
          result = tuneStandard(m, {
            emissive: new THREE.Color(0xfff7ea),
            emissiveIntensity: 3.6,
            roughness: 0.12,
            metalness: 0.85,
          });
        } else if (name.includes("windowa")) {
          result = upgradeToPhysical(m, {
            color: new THREE.Color(0x090d14),
            roughness: 0.02,
            metalness: 0.08,
            clearcoat: 1.0,
            clearcoatRoughness: 0.015,
            ior: 1.52,
            reflectivity: 1.0,
            transparent: true,
            opacity: 0.64,
            envMapIntensity: 2.25,
          });
        } else if (name.includes("light_glass")) {
          result = upgradeToPhysical(m, {
            color: new THREE.Color(0xe6effa),
            roughness: 0.02,
            metalness: 0.04,
            clearcoat: 1.0,
            clearcoatRoughness: 0.015,
            ior: 1.55,
            reflectivity: 1.0,
            transparent: true,
            opacity: 0.25,
            envMapIntensity: 2.1,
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
        const isHeroPaint = /paint|carpaint|ext1|wc_team_body|redbull_paint|redbull_decal|r8c_parts/.test(name);
        const isRearLight = /rear_light|emissive_light_rear/.test(name);

        if (isTire) {
          result = tuneStandard(m, { roughness: 0.84, metalness: 0.02, envMapIntensity: 0.45 });
        } else if (isRearLight) {
          result = tuneStandard(m, {
            emissive: m.emissive && m.emissive.r > 0.1 ? m.emissive.clone() : new THREE.Color(0xff180c),
            emissiveIntensity: 2.0,
            roughness: 0.1,
          });
          result.userData.baseEmissive = 2.0;
          result.userData.brakeEmissive = 8.0;
          brakeMaterials.push(result);
        } else if (isWindow) {
          result = upgradeToPhysical(m, {
            clearcoat: 1.0,
            clearcoatRoughness: 0.015,
            roughness: 0.02,
            metalness: 0.08,
            ior: 1.52,
            reflectivity: 1.0,
            envMapIntensity: 2.25,
            ...(m.map ? {} : { color: new THREE.Color(0x0b1018), transparent: true, opacity: 0.62 }),
          });
        } else if (isLightGlass) {
          result = upgradeToPhysical(m, {
            clearcoat: 1.0,
            clearcoatRoughness: 0.02,
            roughness: 0.03,
            metalness: 0.06,
            ior: 1.54,
            reflectivity: 1.0,
            envMapIntensity: 2.1,
          });
        } else if (isHeroPaint) {
          result = upgradeToPhysical(m, {
            clearcoat: 1.0,
            clearcoatRoughness: 0.03,
            ior: 1.52,
            specularIntensity: 1.0,
            roughness: Math.min(m.roughness ?? 0.16, 0.18),
            metalness: Math.max(m.metalness ?? 0.28, 0.25),
            envMapIntensity: 1.80,
          });
        } else {
          const isBrightUntextured =
            !m.map && m.color && m.color.r > 0.68 && m.color.g > 0.68 && m.color.b > 0.68;
          result = tuneStandard(
            m,
            isBrightUntextured
              ? { roughness: Math.max(m.roughness ?? 0.34, 0.34), envMapIntensity: 0.72 }
              : { roughness: Math.min(m.roughness ?? 0.35, 0.40), envMapIntensity: Math.max(m.envMapIntensity ?? 1.0, 1.35) }
          );
        }
      } else {
        if (name.includes("mm_ext1")) {
          result = upgradeToPhysical(m, {
            clearcoat: 1.0,
            clearcoatRoughness: 0.045,
            ior: 1.52,
            specularIntensity: 0.95,
            roughness: 0.18,
            metalness: 0.45,
            envMapIntensity: 1.85,
          });
        } else if (name.includes("mm_tyre")) {
          // Crucial realism fix: GLB exported tires metallic; convert to matte racing rubber without costly sheen BRDF
          result = tuneStandard(m, {
            roughness: 0.82,
            metalness: 0.02,
            envMapIntensity: 0.45,
          });
        } else if (name.includes("mm_wheel")) {
          result = tuneStandard(m, {
            metalness: 0.9,
            roughness: 0.16,
            envMapIntensity: 1.75,
          });
        } else if (name.includes("mm_rotor")) {
          result = tuneStandard(m, {
            metalness: 0.94,
            roughness: 0.22,
            envMapIntensity: 1.65,
          });
        } else if (name.includes("mm_misc_012")) {
          result = tuneStandard(m, {
            metalness: 0.8,
            roughness: 0.2,
            envMapIntensity: 1.55,
          });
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
          brakeMaterials.push(result);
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
          brakeMaterials.push(result);
        } else if (name.includes("mm_windows1")) {
          result = upgradeToPhysical(m, {
            color: new THREE.Color(0x090d14),
            roughness: 0.02,
            metalness: 0.08,
            clearcoat: 1.0,
            clearcoatRoughness: 0.015,
            ior: 1.52,
            reflectivity: 1.0,
            transparent: true,
            opacity: 0.62,
            envMapIntensity: 2.25,
          });
        } else if (name.includes("light_glass")) {
          result = upgradeToPhysical(m, {
            color: new THREE.Color(0xe6effa),
            roughness: 0.02,
            metalness: 0.04,
            clearcoat: 1.0,
            clearcoatRoughness: 0.015,
            ior: 1.55,
            reflectivity: 1.0,
            transparent: true,
            opacity: 0.24,
            envMapIntensity: 2.1,
          });
        } else if (name.includes("mm_badges1")) {
          result = tuneStandard(m, {
            metalness: 0.92,
            roughness: 0.14,
            envMapIntensity: 1.8,
          });
        }
      }

      if (result && !result.userData?._keepPhysical && result.isMeshPhysicalMaterial) {
        result = tuneStandard(result, {});
      }
      if (result && result.isMeshStandardMaterial) {
        if (/interior|int_color|caliper|calliper|rotor|chassis|mm_mat0/i.test(name)) {
          result.side = THREE.FrontSide;
        }
        if (!result.envMapIntensity) result.envMapIntensity = 1.2;
        applyTextureAnisotropy(result, targetAniso);
      }
      matCache.set(m.uuid, result);
      return result;
    });

    obj.material = Array.isArray(obj.material) ? upgraded : upgraded[0];
  });

  return brakeMaterials;
}

/**
 * Baked soft floor tailglow decal (zero dynamic Three.js lights in scene PBR loops).
 */
function addCarLights(bodyPivot) {
  const glowCanvas = document.createElement("canvas");
  glowCanvas.width = 64;
  glowCanvas.height = 64;
  const ctx = glowCanvas.getContext("2d");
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

/**
 * Merge static body meshes sharing identical upgraded materials & shadow flags so GPU draw calls drop ~3-4x.
 */
function mergeStaticBodyMeshes(bodyPivot, gltfScene) {
  bodyPivot.updateMatrixWorld(true);
  const invBodyWorld = bodyPivot.matrixWorld.clone().invert();
  const buckets = new Map();
  const sourceMeshes = [];

  gltfScene.traverse((obj) => {
    if (!obj.visible || !obj.isMesh || !obj.geometry || Array.isArray(obj.material) || !obj.material) return;
    if (obj.isSkinnedMesh) return;
    const mat = obj.material;
    const attrSig = Object.keys(obj.geometry.attributes).sort().join(",");
    const idxSig = obj.geometry.index ? 1 : 0;
    const key = `${mat.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}|${obj.renderOrder}|${attrSig}|${idxSig}`;
    if (!buckets.has(key)) {
      buckets.set(key, {
        mat,
        castShadow: obj.castShadow,
        receiveShadow: obj.receiveShadow,
        renderOrder: obj.renderOrder,
        geoms: [],
      });
    }
    const relMatrix = invBodyWorld.clone().multiply(obj.matrixWorld);
    const cloned = obj.geometry.clone();
    cloned.applyMatrix4(relMatrix);
    buckets.get(key).geoms.push(cloned);
    sourceMeshes.push(obj);
  });

  if (sourceMeshes.length === 0) return;

  const mergedGroup = new THREE.Group();
  mergedGroup.name = `${gltfScene.name || "Body"}_MergedStatic`;
  for (const b of buckets.values()) {
    const mergedGeo =
      b.geoms.length === 1 ? b.geoms[0] : mergeGeometries(b.geoms, false);
    if (mergedGeo) {
      const mesh = new THREE.Mesh(mergedGeo, b.mat);
      mesh.castShadow = b.castShadow;
      mesh.receiveShadow = b.receiveShadow;
      mesh.renderOrder = b.renderOrder;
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

function splitMeshByQuadrant(mesh, carRoot, invRoot) {
  const srcGeo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const posAttr = srcGeo.attributes.position;
  if (!posAttr) return null;

  const normAttr = srcGeo.attributes.normal || null;
  const uvAttr = srcGeo.attributes.uv || null;
  const toRoot = invRoot.clone().multiply(mesh.matrixWorld);
  const normalMat = new THREE.Matrix3().getNormalMatrix(toRoot);

  const buckets = {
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
    const corner = (cz >= 0 ? "F" : "R") + (cx >= 0 ? "L" : "R");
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

  const out = {};
  for (const [corner, b] of Object.entries(buckets)) {
    if (b.pos.length === 0) continue;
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

  if (mesh.parent) mesh.parent.remove(mesh);
  mesh.geometry.dispose();
  return out;
}

function collectAutoWheelSpecs(carRoot, modelScene) {
  const cornerMap = {
    FL: { spinObjs: [], caliperObjs: [], steerable: true },
    FR: { spinObjs: [], caliperObjs: [], steerable: true },
    RL: { spinObjs: [], caliperObjs: [], steerable: false },
    RR: { spinObjs: [], caliperObjs: [], steerable: false },
  };
  const invRoot = carRoot.matrixWorld.clone().invert();
  const candidates = [];

  modelScene.traverse((obj) => {
    if (!obj.visible || !obj.isMesh || !obj.geometry) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const matNames = mats.map((m) => m?.name || "").join(" ");
    const tag = `${obj.name || ""} ${matNames}`;
    if (/steering|interior|int_|dash|mirror|window|glass|banner|chassis/i.test(tag)) return;

    const isCaliper = /caliper|mat_tire_brake|^discs\./i.test(matNames) || /caliper|sm_brake/i.test(obj.name || "");
    const isSpin =
      !isCaliper &&
      (/tyre|tire|rim|wheel_hub|sidewall|alpina_gt3|mat_tire_hub|mat_tire_disk|ext_disc|brake_disk|^disc\./i.test(
        matNames
      ) ||
        /_tire|geo_tire|geo_rim(?!_blur)|geo_disc|sm_disk|sm_hub/i.test(obj.name || ""));

    if (isCaliper || isSpin) {
      candidates.push({ obj, isCaliper });
    }
  });

  const tmpBox = new THREE.Box3();
  const tmpCenter = new THREE.Vector3();

  for (const { obj, isCaliper } of candidates) {
    obj.geometry.computeBoundingBox();
    tmpBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld).applyMatrix4(invRoot);
    const crossesX = tmpBox.min.x < -0.05 && tmpBox.max.x > 0.05;
    const crossesZ = tmpBox.min.z < -0.05 && tmpBox.max.z > 0.05;

    if (!crossesX && !crossesZ) {
      tmpBox.getCenter(tmpCenter);
      const corner = (tmpCenter.z >= 0 ? "F" : "R") + (tmpCenter.x >= 0 ? "L" : "R");
      (isCaliper ? cornerMap[corner].caliperObjs : cornerMap[corner].spinObjs).push(obj);
    } else {
      const split = splitMeshByQuadrant(obj, carRoot, invRoot);
      if (split) {
        for (const [corner, cornerMesh] of Object.entries(split)) {
          (isCaliper ? cornerMap[corner].caliperObjs : cornerMap[corner].spinObjs).push(cornerMesh);
        }
      }
    }
  }

  return cornerMap;
}

function buildWheelRig(carRoot, modelScene, rigMode) {
  carRoot.updateMatrixWorld(true);
  const invRoot = carRoot.matrixWorld.clone().invert();
  const wheels = {};

  const specs =
    rigMode === "lbworks"
      ? {
          FL: { spinNames: ["3DWheel Front L"], caliperNames: ["Calliper Front L"], steerable: true },
          FR: { spinNames: ["3DWheel Front R"], caliperNames: ["Calliper Front R"], steerable: true },
          RL: { spinNames: ["3DWheel Rear L"], caliperNames: ["Calliper Rear L"], steerable: false },
          RR: { spinNames: ["3DWheel Rear R"], caliperNames: ["Calliper Rear R"], steerable: false },
        }
      : rigMode === "gt1"
      ? (() => {
          const mapCorner = (grpName, steerable) => {
            const grp = findNode(modelScene, grpName);
            const spinObjs = [];
            const caliperObjs = [];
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
      : collectAutoWheelSpecs(carRoot, modelScene);

  const box = new THREE.Box3();
  const tmpBox = new THREE.Box3();
  const vTmp = new THREE.Vector3();

  for (const [corner, spec] of Object.entries(specs)) {
    const spinTargets = spec.spinObjs
      ? spec.spinObjs
      : spec.spinNames.map((n) => findNode(modelScene, n)).filter(Boolean);
    const caliperTargets = spec.caliperObjs
      ? spec.caliperObjs
      : spec.caliperNames.map((n) => findNode(modelScene, n)).filter(Boolean);

    if (spinTargets.length === 0) continue;

    // Measure exact wheel center & radius in carRoot local space
    box.makeEmpty();
    for (const st of spinTargets) {
      st.traverse((m) => {
        if (m.isMesh && m.geometry) {
          m.geometry.computeBoundingBox();
          tmpBox.copy(m.geometry.boundingBox);
          tmpBox.applyMatrix4(m.matrixWorld);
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

    // Preserve axle orientation (camber / 180-flip) so SpinPivot spins with zero wobble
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

    // Check whether spinPivot local +X aligns with carRoot +X (left)
    vTmp.set(1, 0, 0).applyQuaternion(localAxleQuat);
    const spinSign = vTmp.x >= 0 ? 1 : -1;

    for (const st of spinTargets) {
      spinPivot.attach(st);
    }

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

/**
 * Normalize a loaded GLTF car into 1:1 meters flush on Y=0 with full steering/wheel rig.
 * Supports legacy signature setupCarRig(gltfScene, name, isLbWorks, maxAnisotropy) and
 * options object { unitScale, materialMode, rigMode, yPad }.
 */
export function setupCarRig(gltfScene, name, optionsOrIsLbWorks = true, maxAnisotropy = 8) {
  const opts =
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

  const brakeMaterials = enhanceCarMaterials(gltfScene, materialMode, maxAnisotropy);
  const wheels = buildWheelRig(carRoot, gltfScene, rigMode);
  mergeStaticBodyMeshes(bodyPivot, gltfScene);
  const { lightObjects, tailGlowMesh } = addCarLights(bodyPivot);

  let brakeLerp = 0;
  let lastBrakeState = -1;

  return {
    name,
    size,
    root: carRoot,
    body: bodyPivot,
    wheels,
    lights: lightObjects,
    tailGlow: tailGlowMesh,
    setLightsEnabled(enabled) {
      for (const l of lightObjects) {
        l.visible = enabled;
      }
    },
    applyTelemetry(frameData, dt = 0.016) {
      carRoot.position.set(frameData.pos[0], frameData.pos[1], frameData.pos[2]);
      carRoot.quaternion.set(frameData.quat[0], frameData.quat[1], frameData.quat[2], frameData.quat[3]);

      // Body suspension pitch (nose dive/squat around X) and roll (around Z)
      bodyPivot.rotation.set(-frameData.pitchRad, 0, -frameData.rollRad);

      for (const w of Object.values(wheels)) {
        if (w.steerable) {
          w.steerPivot.rotation.y = frameData.steerRad;
        }
        w.spinPivot.rotation.x = w.spinSign * (frameData.spinDist / w.radius);
      }

      // Dynamic brake light flare & rear bounce glow (only update materials when visibly changing)
      const targetBrake = frameData.braking ? 1.0 : 0.0;
      brakeLerp += (targetBrake - brakeLerp) * Math.min(1, dt * 16.0);
      if (Math.abs(brakeLerp - lastBrakeState) > 0.01) {
        lastBrakeState = brakeLerp;
        for (const bm of brakeMaterials) {
          const baseE = bm.userData.baseEmissive ?? 2.2;
          const peakE = bm.userData.brakeEmissive ?? 8.5;
          bm.emissiveIntensity = baseE + (peakE - baseE) * brakeLerp;
        }
        tailGlowMesh.material.opacity = 0.14 + 0.34 * brakeLerp;
      }
    },
  };
}

/**
 * Lightweight static showroom setup for parked extra cars (lean MeshStandardMaterial + merged static batches + AO pad).
 */
export function setupParkedCar(gltfScene, name, maxAnisotropy = 8) {
  const carRoot = new THREE.Group();
  carRoot.name = `${name}_ParkedRoot`;

  const bodyPivot = new THREE.Group();
  bodyPivot.name = `${name}_ParkedBody`;
  carRoot.add(bodyPivot);
  bodyPivot.add(gltfScene);
  carRoot.updateMatrixWorld(true);

  const bbox = new THREE.Box3().setFromObject(gltfScene);
  gltfScene.position.y -= bbox.min.y;
  carRoot.updateMatrixWorld(true);

  const size = new THREE.Vector3();
  bbox.getSize(size);
  carRoot.add(createContactShadowMesh(size));

  const targetAniso = Math.max(1, Math.min(maxAnisotropy, 8));
  const matCache = new Map();
  gltfScene.traverse((obj) => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const joinedNames = mats.map((m) => m?.name || "").join(" ");
    obj.castShadow = shouldMeshCastShadow(joinedNames);
    obj.receiveShadow = false;

    const converted = mats.map((m) => {
      if (!m) return m;
      if (matCache.has(m.uuid)) return matCache.get(m.uuid);

      const nameLow = (m.name || "").toLowerCase();
      const isTire = /tyre|tire|rubber/.test(nameLow);
      const isWindow = /window|windshield|mat_glass/.test(nameLow);
      const isLightGlass = /glass|lamp/.test(nameLow) && !isWindow;
      const isHeroPaint = /paint|carpaint|ext1|wc_team_body|redbull_paint|redbull_decal|r8c_parts/.test(nameLow);

      let result;
      if (isTire) {
        result = tuneStandard(m, { roughness: 0.84, metalness: 0.02, envMapIntensity: 0.45 });
      } else if (isWindow) {
        result = upgradeToPhysical(m, {
          clearcoat: 1.0,
          clearcoatRoughness: 0.015,
          roughness: 0.02,
          metalness: 0.08,
          ior: 1.52,
          reflectivity: 1.0,
          envMapIntensity: 2.25,
          ...(m.map ? {} : { color: new THREE.Color(0x0b1018), transparent: true, opacity: 0.62 }),
        });
      } else if (isLightGlass) {
        result = upgradeToPhysical(m, {
          clearcoat: 1.0,
          clearcoatRoughness: 0.02,
          roughness: 0.03,
          metalness: 0.06,
          ior: 1.54,
          reflectivity: 1.0,
          envMapIntensity: 2.1,
        });
      } else if (isHeroPaint) {
        result = upgradeToPhysical(m, {
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          ior: 1.52,
          specularIntensity: 1.0,
          roughness: Math.min(m.roughness ?? 0.16, 0.18),
          metalness: Math.max(m.metalness ?? 0.28, 0.25),
          envMapIntensity: 1.80,
        });
      } else {
        const isBrightUntextured =
          !m.map && m.color && m.color.r > 0.68 && m.color.g > 0.68 && m.color.b > 0.68;
        result = tuneStandard(
          m,
          isBrightUntextured
            ? { roughness: Math.max(m.roughness ?? 0.34, 0.34), envMapIntensity: 0.72 }
            : { roughness: Math.min(m.roughness ?? 0.35, 0.40), envMapIntensity: Math.max(m.envMapIntensity ?? 1.0, 1.35) }
        );
      }

      if (result && result.isMeshStandardMaterial) {
        for (const slot of TEXTURE_SLOTS) {
          const tex = result[slot];
          if (tex && tex.isTexture) tex.anisotropy = targetAniso;
        }
      }
      matCache.set(m.uuid, result);
      return result;
    });

    obj.material = Array.isArray(obj.material) ? converted : converted[0];
  });

  mergeStaticBodyMeshes(bodyPivot, gltfScene);
  return { name, root: carRoot, size };
}
