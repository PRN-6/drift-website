import * as THREE from "three";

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
  const targetAniso = Math.max(1, Math.min(maxAnisotropy, 16));
  for (const slot of TEXTURE_SLOTS) {
    const tex = mat[slot];
    if (tex && tex.isTexture && tex.anisotropy < targetAniso) {
      tex.anisotropy = targetAniso;
    }
  }
}

/**
 * Upgrade a MeshStandardMaterial to MeshPhysicalMaterial with clearcoat while keeping maps.
 */
function upgradeToPhysical(mat, overrides) {
  if (!mat || !mat.isMeshStandardMaterial) return mat;
  if (mat.isMeshPhysicalMaterial) {
    Object.assign(mat, overrides);
    mat.needsUpdate = true;
    return mat;
  }
  const phys = new THREE.MeshPhysicalMaterial({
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
  Object.assign(phys, overrides);
  phys.needsUpdate = true;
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

function enhanceCarMaterials(root, isLbWorks, maxAnisotropy) {
  const matCache = new Map();
  const brakeMaterials = [];

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const upgraded = mats.map((m) => {
      if (!m) return m;
      if (matCache.has(m.uuid)) return matCache.get(m.uuid);

      applyTextureAnisotropy(m, maxAnisotropy);
      const name = (m.name || "").toLowerCase();
      let result = m;

      if (isLbWorks) {
        if (name.includes("painta") || name.includes("coloured_material")) {
          // Deep metallic clearcoat pearl automotive lacquer
          result = upgradeToPhysical(m, {
            clearcoat: 1.0,
            clearcoatRoughness: 0.025,
            ior: 1.54,
            specularIntensity: 1.0,
            roughness: 0.13,
            metalness: 0.52,
            iridescence: 0.14,
            iridescenceIOR: 1.32,
            iridescenceThicknessMinimum: 120,
            iridescenceThicknessMaximum: 320,
            envMapIntensity: 2.05,
          });
        } else if (name.includes("carbon1")) {
          // High-gloss resin-cleared CFRP aero weave
          result = upgradeToPhysical(m, {
            clearcoat: 0.95,
            clearcoatRoughness: 0.045,
            roughness: 0.22,
            metalness: 0.28,
            normalScale: new THREE.Vector2(1.25, 1.25),
            envMapIntensity: 1.65,
          });
        } else if (name.includes("speculartinta")) {
          // Dark satin titanium / metallic chrome trim
          result = upgradeToPhysical(m, {
            clearcoat: 0.65,
            clearcoatRoughness: 0.06,
            metalness: 0.96,
            roughness: 0.08,
            envMapIntensity: 1.85,
          });
        } else if (name.includes("badgeb")) {
          result = upgradeToPhysical(m, {
            metalness: 0.95,
            roughness: 0.1,
            clearcoat: 0.8,
            alphaTest: 0.15,
            envMapIntensity: 1.95,
          });
        } else if (name.includes("3dwheel3a_details")) {
          // Multi-spoke forged rims, tires, and vented rotors
          result = upgradeToPhysical(m, {
            clearcoat: 0.35,
            clearcoatRoughness: 0.12,
            roughness: 0.28,
            metalness: 0.56,
            normalScale: new THREE.Vector2(1.15, 1.15),
            envMapIntensity: 1.55,
          });
        } else if (name.includes("calliperanodised") || name.includes("caliper_color")) {
          // Metallic anodized Brembo brake calipers
          result = upgradeToPhysical(m, {
            clearcoat: 1.0,
            clearcoatRoughness: 0.04,
            metalness: 0.78,
            roughness: 0.16,
            envMapIntensity: 1.75,
          });
        } else if (name.includes("interiorb") || name.includes("int_color") || name.includes("enginea")) {
          // Fix CSR2 specular-alpha export on cabin/engine trim so seats & dash look solid leather/carbon
          result = upgradeToPhysical(m, {
            roughness: 0.66,
            metalness: 0.14,
            emissive: m.emissiveMap ? m.emissive.clone() : new THREE.Color(0x000000),
            emissiveIntensity: m.emissiveMap ? 0.45 : 0.0,
            envMapIntensity: 0.9,
          });
        } else if (name.includes("red_galass")) {
          result = upgradeToPhysical(m, {
            color: new THREE.Color(0x990408),
            emissive: new THREE.Color(0xff1408),
            emissiveIntensity: 2.2,
            roughness: 0.06,
            clearcoat: 1.0,
            clearcoatRoughness: 0.02,
            transparent: true,
            opacity: 0.92,
            envMapIntensity: 1.8,
          });
          result.userData.baseEmissive = 2.2;
          result.userData.brakeEmissive = 8.4;
          brakeMaterials.push(result);
        } else if (name.includes("lightc")) {
          m.emissive = new THREE.Color(0xfff7ea);
          m.emissiveIntensity = 3.6;
          m.roughness = 0.12;
          m.metalness = 0.85;
        } else if (name.includes("windowa")) {
          result = upgradeToPhysical(m, {
            color: new THREE.Color(0x090d14),
            roughness: 0.015,
            metalness: 0.08,
            clearcoat: 1.0,
            clearcoatRoughness: 0.01,
            ior: 1.52,
            reflectivity: 1.0,
            transparent: true,
            opacity: 0.64,
            envMapIntensity: 2.35,
          });
        } else if (name.includes("light_glass")) {
          result = upgradeToPhysical(m, {
            color: new THREE.Color(0xe6effa),
            roughness: 0.015,
            metalness: 0.04,
            clearcoat: 1.0,
            clearcoatRoughness: 0.01,
            ior: 1.55,
            reflectivity: 1.0,
            transparent: true,
            opacity: 0.25,
            envMapIntensity: 2.2,
          });
        } else if (name.includes("grille")) {
          result = upgradeToPhysical(m, {
            roughness: 0.32,
            metalness: 0.72,
            envMapIntensity: 1.35,
          });
        }
      } else {
        if (name.includes("mm_ext1")) {
          // 2011 GT1 #22 endurance livery clearcoat lacquer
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
          // Crucial realism fix: GLB exported tires at 0.626 metalness; convert to matte racing rubber!
          result = upgradeToPhysical(m, {
            roughness: 0.78,
            metalness: 0.02,
            sheen: 0.18,
            sheenColor: new THREE.Color(0x323741),
            sheenRoughness: 0.88,
            envMapIntensity: 0.45,
          });
        } else if (name.includes("mm_wheel")) {
          // Forged magnesium racing wheels
          result = upgradeToPhysical(m, {
            metalness: 0.9,
            roughness: 0.16,
            clearcoat: 0.65,
            clearcoatRoughness: 0.08,
            envMapIntensity: 1.85,
          });
        } else if (name.includes("mm_rotor")) {
          // Carbon-steel vented brake discs
          result = upgradeToPhysical(m, {
            metalness: 0.95,
            roughness: 0.22,
            envMapIntensity: 1.75,
          });
        } else if (name.includes("mm_misc_012")) {
          // Anodized racing brake calipers
          result = upgradeToPhysical(m, {
            metalness: 0.8,
            roughness: 0.18,
            clearcoat: 0.85,
            clearcoatRoughness: 0.06,
            envMapIntensity: 1.65,
          });
        } else if (name.includes("carbon")) {
          result = upgradeToPhysical(m, {
            clearcoat: 0.9,
            clearcoatRoughness: 0.06,
            roughness: 0.22,
            metalness: 0.26,
            normalScale: new THREE.Vector2(1.25, 1.25),
            envMapIntensity: 1.6,
          });
        } else if (name.includes("mm_mat05") || name.includes("mm_mat07") || name.includes("mm_chassis1")) {
          result = upgradeToPhysical(m, {
            metalness: name.includes("chassis") ? 0.22 : 0.06,
            roughness: name.includes("chassis") ? 0.62 : 0.78,
            sheen: name.includes("chassis") ? 0.0 : 0.22,
            sheenRoughness: 0.86,
            envMapIntensity: 0.75,
          });
        } else if (name.includes("material_23")) {
          m.emissive = new THREE.Color(0xfff7ea);
          m.emissiveIntensity = 4.0;
        } else if (name.includes("emiss_g")) {
          m.emissive = new THREE.Color(0xff1a0c);
          m.emissiveIntensity = 2.4;
          m.userData.baseEmissive = 2.4;
          m.userData.brakeEmissive = 8.8;
          brakeMaterials.push(m);
        } else if (name.includes("light_glass1")) {
          result = upgradeToPhysical(m, {
            color: new THREE.Color(0x9e0508),
            emissive: new THREE.Color(0xff1608),
            emissiveIntensity: 2.0,
            roughness: 0.06,
            clearcoat: 1.0,
            envMapIntensity: 1.75,
          });
          result.userData.baseEmissive = 2.0;
          result.userData.brakeEmissive = 8.2;
          brakeMaterials.push(result);
        } else if (name.includes("mm_windows1")) {
          result = upgradeToPhysical(m, {
            color: new THREE.Color(0x090d14),
            roughness: 0.015,
            metalness: 0.08,
            clearcoat: 1.0,
            clearcoatRoughness: 0.01,
            ior: 1.52,
            reflectivity: 1.0,
            transparent: true,
            opacity: 0.62,
            envMapIntensity: 2.35,
          });
        } else if (name.includes("light_glass")) {
          result = upgradeToPhysical(m, {
            color: new THREE.Color(0xe6effa),
            roughness: 0.015,
            metalness: 0.04,
            clearcoat: 1.0,
            clearcoatRoughness: 0.01,
            ior: 1.55,
            reflectivity: 1.0,
            transparent: true,
            opacity: 0.24,
            envMapIntensity: 2.2,
          });
        } else if (name.includes("mm_badges1")) {
          result = upgradeToPhysical(m, {
            metalness: 0.92,
            roughness: 0.14,
            clearcoat: 0.75,
            envMapIntensity: 1.85,
          });
        }
      }

      if (result && result.isMeshStandardMaterial) {
        if (!result.envMapIntensity) result.envMapIntensity = 1.2;
        applyTextureAnisotropy(result, maxAnisotropy);
      }
      matCache.set(m.uuid, result);
      return result;
    });

    obj.material = Array.isArray(obj.material) ? upgraded : upgraded[0];
  });

  return brakeMaterials;
}

function addCarLights(bodyPivot) {
  const lightObjects = [];
  const headTarget = new THREE.Object3D();
  headTarget.position.set(0, 0.15, 16);
  bodyPivot.add(headTarget);

  // Dual Xenon projectors (subtle studio reflection on bright floor without overexposing white)
  for (const xOff of [0.68, -0.68]) {
    const spot = new THREE.SpotLight(0xf6f8ff, 6.5, 28, Math.PI * 0.18, 0.65, 1.6);
    spot.position.set(xOff, 0.66, 2.15);
    spot.target = headTarget;
    spot.castShadow = false;
    bodyPivot.add(spot);
    lightObjects.push(spot);
  }

  // Dynamic rear ruby brake/taillight glow that illuminates drifting tire smoke
  const tailGlow = new THREE.PointLight(0xff1e0e, 1.4, 7.5, 1.75);
  tailGlow.position.set(0, 0.78, -2.55);
  bodyPivot.add(tailGlow);
  lightObjects.push(tailGlow);

  return { lightObjects, tailGlow };
}

function buildWheelRig(carRoot, modelScene, isLbWorks) {
  carRoot.updateMatrixWorld(true);
  const invRoot = carRoot.matrixWorld.clone().invert();
  const wheels = {};

  const specs = isLbWorks
    ? {
        FL: { spinNames: ["3DWheel Front L"], caliperNames: ["Calliper Front L"], steerable: true },
        FR: { spinNames: ["3DWheel Front R"], caliperNames: ["Calliper Front R"], steerable: true },
        RL: { spinNames: ["3DWheel Rear L"], caliperNames: ["Calliper Rear L"], steerable: false },
        RR: { spinNames: ["3DWheel Rear R"], caliperNames: ["Calliper Rear R"], steerable: false },
      }
    : (() => {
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
      })();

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
 */
export function setupCarRig(gltfScene, name, isLbWorks, maxAnisotropy = 8) {
  const carRoot = new THREE.Group();
  carRoot.name = `${name}_Root`;

  const bodyPivot = new THREE.Group();
  bodyPivot.name = `${name}_BodySuspension`;
  carRoot.add(bodyPivot);

  // Source GLBs are 0.01x (centimeter export); normalize to 1.0m scale
  gltfScene.scale.multiplyScalar(100);
  bodyPivot.add(gltfScene);
  carRoot.updateMatrixWorld(true);

  const bbox = new THREE.Box3().setFromObject(gltfScene);
  gltfScene.position.y -= bbox.min.y + 0.012;
  carRoot.updateMatrixWorld(true);

  const size = new THREE.Vector3();
  bbox.getSize(size);
  const contactShadow = createContactShadowMesh(size);
  carRoot.add(contactShadow);

  const brakeMaterials = enhanceCarMaterials(gltfScene, isLbWorks, maxAnisotropy);
  const wheels = buildWheelRig(carRoot, gltfScene, isLbWorks);
  const { lightObjects, tailGlow } = addCarLights(bodyPivot);

  let brakeLerp = 0;

  return {
    name,
    root: carRoot,
    body: bodyPivot,
    wheels,
    lights: lightObjects,
    tailGlow,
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

      // Dynamic brake light flare & rear bounce glow
      const targetBrake = frameData.braking ? 1.0 : 0.0;
      brakeLerp += (targetBrake - brakeLerp) * Math.min(1, dt * 16.0);
      for (const bm of brakeMaterials) {
        const baseE = bm.userData.baseEmissive ?? 2.2;
        const peakE = bm.userData.brakeEmissive ?? 8.5;
        bm.emissiveIntensity = baseE + (peakE - baseE) * brakeLerp;
      }
      tailGlow.intensity = 1.4 + 3.6 * brakeLerp;
    },
  };
}
