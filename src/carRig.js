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
    emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
    emissiveMap: mat.emissiveMap,
    emissiveIntensity: mat.emissiveIntensity ?? 1.0,
    roughness: mat.roughness,
    metalness: mat.metalness,
    transparent: mat.transparent,
    opacity: mat.opacity,
    alphaMap: mat.alphaMap,
    alphaTest: mat.alphaTest,
    side: mat.side,
  });
  Object.assign(phys, overrides);
  phys.needsUpdate = true;
  return phys;
}

function enhanceCarMaterials(root, isLbWorks) {
  const matCache = new Map();

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const upgraded = mats.map((m) => {
      if (!m) return m;
      if (matCache.has(m.uuid)) return matCache.get(m.uuid);

      const name = (m.name || "").toLowerCase();
      let result = m;

      if (isLbWorks) {
        if (name.includes("painta") || name.includes("coloured_material")) {
          result = upgradeToPhysical(m, {
            clearcoat: 1.0,
            clearcoatRoughness: 0.04,
            roughness: 0.2,
            metalness: 0.36,
            envMapIntensity: 1.55,
          });
        } else if (name.includes("carbon1")) {
          result = upgradeToPhysical(m, {
            clearcoat: 0.85,
            clearcoatRoughness: 0.08,
            envMapIntensity: 1.35,
          });
        } else if (name.includes("red_galass")) {
          result = upgradeToPhysical(m, {
            color: new THREE.Color(0xaa0606),
            emissive: new THREE.Color(0xff180a),
            emissiveIntensity: 3.4,
            roughness: 0.08,
            transparent: true,
            opacity: 0.9,
          });
        } else if (name.includes("lightc")) {
          m.emissiveIntensity = 2.8;
        } else if (name.includes("windowa")) {
          result = upgradeToPhysical(m, {
            color: new THREE.Color(0x0b0f16),
            roughness: 0.04,
            metalness: 0.1,
            clearcoat: 1.0,
            clearcoatRoughness: 0.02,
            transparent: true,
            opacity: 0.56,
            envMapIntensity: 1.75,
          });
        } else if (name.includes("light_glass")) {
          result = upgradeToPhysical(m, {
            roughness: 0.03,
            clearcoat: 1.0,
            transparent: true,
            opacity: 0.34,
            envMapIntensity: 1.6,
          });
        }
      } else {
        if (name.includes("mm_ext1")) {
          result = upgradeToPhysical(m, {
            clearcoat: 0.78,
            clearcoatRoughness: 0.09,
            roughness: 0.28,
            envMapIntensity: 1.35,
          });
        } else if (name.includes("carbon")) {
          result = upgradeToPhysical(m, {
            clearcoat: 0.65,
            clearcoatRoughness: 0.1,
            envMapIntensity: 1.25,
          });
        } else if (name.includes("emiss_g") || name.includes("material_23")) {
          m.emissiveIntensity = 3.6;
        } else if (name.includes("light_glass1")) {
          result = upgradeToPhysical(m, {
            color: new THREE.Color(0xaa0606),
            emissive: new THREE.Color(0xff180a),
            emissiveIntensity: 3.0,
            roughness: 0.08,
          });
        } else if (name.includes("mm_windows1")) {
          result = upgradeToPhysical(m, {
            color: new THREE.Color(0x0b0f16),
            roughness: 0.04,
            metalness: 0.1,
            clearcoat: 1.0,
            clearcoatRoughness: 0.02,
            transparent: true,
            opacity: 0.54,
            envMapIntensity: 1.75,
          });
        } else if (name.includes("light_glass")) {
          result = upgradeToPhysical(m, {
            roughness: 0.03,
            clearcoat: 1.0,
            transparent: true,
            opacity: 0.3,
            envMapIntensity: 1.6,
          });
        }
      }

      if (result && result.isMeshStandardMaterial && !result.envMapIntensity) {
        result.envMapIntensity = 1.15;
      }
      matCache.set(m.uuid, result);
      return result;
    });

    obj.material = Array.isArray(obj.material) ? upgraded : upgraded[0];
  });
}

function addCarLights(bodyPivot) {
  const lightObjects = [];
  const headTarget = new THREE.Object3D();
  headTarget.position.set(0, 0.2, 16);
  bodyPivot.add(headTarget);

  for (const xOff of [0.68, -0.68]) {
    const spot = new THREE.SpotLight(0xfff4df, 42, 46, Math.PI * 0.19, 0.55, 1.4);
    spot.position.set(xOff, 0.66, 2.15);
    spot.target = headTarget;
    spot.castShadow = false;
    bodyPivot.add(spot);
    lightObjects.push(spot);
  }

  // Subtle red rear glow illuminating tire smoke behind taillights
  const tailGlow = new THREE.PointLight(0xff1e0e, 4.5, 6.5, 1.8);
  tailGlow.position.set(0, 0.78, -2.55);
  bodyPivot.add(tailGlow);
  lightObjects.push(tailGlow);

  return lightObjects;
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
export function setupCarRig(gltfScene, name, isLbWorks) {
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

  enhanceCarMaterials(gltfScene, isLbWorks);
  const wheels = buildWheelRig(carRoot, gltfScene, isLbWorks);
  const lights = addCarLights(bodyPivot);

  return {
    name,
    root: carRoot,
    body: bodyPivot,
    wheels,
    lights,
    setLightsEnabled(enabled) {
      for (const l of lights) {
        l.visible = enabled;
      }
    },
    applyTelemetry(frameData) {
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
    },
  };
}
