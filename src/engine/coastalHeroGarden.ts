import type { PlayerDriftPhysics } from "./carPhysics.ts";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { makeDeterministicRng } from "./folioCanopy.ts";
import { controlsBedDepth, groundHeight, HERO_GARDEN } from "./coastalLayout.ts";
import type { ObstacleOBB } from "../types/arena.ts";

export interface CoastalHeroGardenController {
  group: THREE.Group;
  statue: THREE.Group;
  crush(car: PlayerDriftPhysics): boolean;
  reset(): void;
  dispose: () => void;
}

/**
 * Creates a weathered green-gray carved stone material with procedural world-space
 * lichen speckles and upward/base moss accumulation.
 */
function createMossyStoneMaterial(): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: 0x99a392, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vStoneWorldPos;\nvarying vec3 vStoneWorldNorm;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvec4 wpStone = modelMatrix * vec4(position, 1.0);\nvStoneWorldPos = wpStone.xyz;\nvStoneWorldNorm = normalize(mat3(modelMatrix) * objectNormal);"
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vStoneWorldPos;\nvarying vec3 vStoneWorldNorm;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float grain = fract(sin(dot(floor(vStoneWorldPos.xz * 12.0 + vStoneWorldPos.y * 8.0), vec2(127.1, 311.7))) * 43758.5453);
        float streak = sin(vStoneWorldPos.x * 4.5 + vStoneWorldPos.y * 2.2) * cos(vStoneWorldPos.z * 4.2 - vStoneWorldPos.y * 1.9);
        float upFace = clamp(vStoneWorldNorm.y * 0.7 + 0.3, 0.0, 1.0);
        float baseMoss = smoothstep(1.85, 0.65, vStoneWorldPos.y);
        float mossPatch = smoothstep(0.28, 0.78, upFace * 0.55 + baseMoss * 0.52 + streak * 0.24 + (grain - 0.5) * 0.18);
        vec3 stoneBase = mix(vec3(0.45, 0.49, 0.44), vec3(0.65, 0.69, 0.63), 0.45 + 0.55 * grain);
        vec3 mossTint = mix(vec3(0.32, 0.46, 0.24), vec3(0.46, 0.59, 0.32), grain);
        diffuseColor.rgb = mix(stoneBase, mossTint, mossPatch * 0.68);`
      );
  };
  return mat;
}

/** Builds a radial fluted drapery profile (cloak skirt or overlapping shoulder mantle). */
function createFlutedCloakGeometry(
  topR: number,
  botR: number,
  height: number,
  fluteAmp: number,
  flutes: number,
  thetaStart: number,
  thetaLength: number,
  radialSegs = 22,
  heightSegs = 10
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(topR, botR, height, radialSegs, heightSegs, false, thetaStart, thetaLength);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.001) continue;
    const tDown = 0.5 - y / height; // 0 at top, 1 at bottom hem
    const angle = Math.atan2(x, z);
    const fold = Math.sin(angle * flutes) * fluteAmp * (0.18 + 0.82 * tDown);
    const backFlare = z < 0 ? (-z / r) * 0.11 * tDown : 0;
    const scale = (r + fold + backFlare) / r;
    pos.setX(i, x * scale);
    pos.setZ(i, z * scale);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Builds a 5-petal open flower blossom geometry centered around local origin (0,0,0). */
function createFivePetalFlowerGeometry(petalLen: number, petalWidth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(petalWidth * 0.65, petalLen * 0.45, 0, petalLen);
  shape.quadraticCurveTo(-petalWidth * 0.65, petalLen * 0.45, 0, 0);
  const petalBase = new THREE.ShapeGeometry(shape, 3);
  petalBase.rotateX(-Math.PI / 2 + 0.26);

  const mergedPositions: number[] = [];
  const mergedNormals: number[] = [];
  const tmpPos = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();
  const rotMat = new THREE.Matrix4();

  for (let p = 0; p < 5; p++) {
    rotMat.makeRotationY((p * Math.PI * 2) / 5);
    const idx = petalBase.index!;
    const pAttr = petalBase.attributes.position;
    const nAttr = petalBase.attributes.normal;
    for (let k = 0; k < idx.count; k++) {
      const vi = idx.getX(k);
      tmpPos.fromBufferAttribute(pAttr, vi).applyMatrix4(rotMat);
      tmpNorm.fromBufferAttribute(nAttr, vi).transformDirection(rotMat);
      mergedPositions.push(tmpPos.x, tmpPos.y, tmpPos.z);
      mergedNormals.push(tmpNorm.x, tmpNorm.y, tmpNorm.z);
    }
  }
  petalBase.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(mergedPositions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(mergedNormals, 3));
  return geo;
}

/**
 * Places the Fantasy Hero mossy stone statue (Himmel style with broadsword, draped capelet,
 * flower crown, and ivy vines) inside an enchanted meadow garden carpeted with swaying blue flowers.
 */
export function createCoastalHeroGarden(
  scene: THREE.Scene,
  obstacles: ObstacleOBB[],
  time: { value: number }
): CoastalHeroGardenController {
  const rng = makeDeterministicRng(90421);
  const group = new THREE.Group();
  group.name = "Hero statue flower garden";
  scene.add(group);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const stoneMat = createMossyStoneMaterial();
  const darkDetailMat = new THREE.MeshLambertMaterial({ color: 0x454d42 });
  const gemAccentMat = new THREE.MeshLambertMaterial({ color: 0x86aec2 });
  const vineMat = new THREE.MeshLambertMaterial({ color: 0x4d7335 });
  const ivyLeafMat = new THREE.MeshLambertMaterial({ color: 0x629143, side: THREE.DoubleSide });
  const crownLeafMat = new THREE.MeshLambertMaterial({ color: 0x5c8c42 });
  const crownFlowerMat = new THREE.MeshLambertMaterial({ color: 0xa69bf5 });
  const crownCenterMat = new THREE.MeshLambertMaterial({ color: 0xf4efff });

  materials.push(
    stoneMat,
    darkDetailMat,
    gemAccentMat,
    vineMat,
    ivyLeafMat,
    crownLeafMat,
    crownFlowerMat,
    crownCenterMat
  );

  const reg = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // Root placement in garden meadow glade facing 3/4 toward camera & Socials Plaza
  const baseY = groundHeight(HERO_GARDEN.x, HERO_GARDEN.z);
  const statueRoot = new THREE.Group();
  statueRoot.name = "FantasyHeroStatue";
  statueRoot.position.set(HERO_GARDEN.x, baseY, HERO_GARDEN.z);
  // Orient Himmel facing toward the incoming Controls forecourt & camera
  statueRoot.rotation.y = HERO_GARDEN.yaw;
  group.add(statueRoot);

  const addPart = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(reg(geo), mat);
    m.castShadow = m.receiveShadow = true;
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    statueRoot.add(m);
    return m;
  };

  // 1. Rocky mossy boulder plinth (9 clustered low-poly rocks + center standing stone)
  const plinthSlab = reg(new THREE.CylinderGeometry(0.68, 0.86, 0.34, 7));
  addPart(plinthSlab, stoneMat, 0, 0.16, 0);
  const boulderBaseGeo = reg(new THREE.DodecahedronGeometry(0.42, 0));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rng() * 0.35;
    const dist = 0.58 + rng() * 0.42;
    const bMesh = new THREE.Mesh(boulderBaseGeo, stoneMat);
    bMesh.castShadow = bMesh.receiveShadow = true;
    bMesh.position.set(Math.cos(a) * dist, 0.14 + rng() * 0.08, Math.sin(a) * dist);
    bMesh.scale.set(0.75 + rng() * 0.65, 0.45 + rng() * 0.35, 0.72 + rng() * 0.55);
    bMesh.rotation.set(rng() * 0.8, rng() * 6.28, rng() * 0.6);
    statueRoot.add(bMesh);
  }
  obstacles.push({
    x: HERO_GARDEN.x,
    z: HERO_GARDEN.z,
    heading: 0.18,
    hx: 1.15,
    hz: 1.15,
  });

  // 2. Boots & legs standing atop the central rock
  const soleGeo = new THREE.BoxGeometry(0.17, 0.1, 0.32);
  const shinGeo = new THREE.CylinderGeometry(0.085, 0.095, 0.62, 8);
  const cuffGeo = new THREE.CylinderGeometry(0.105, 0.095, 0.12, 8);
  for (const [sx, fz, yaw] of [[-0.14, 0.02, -0.14], [0.15, -0.02, 0.12]] as Array<[number, number, number]>) {
    addPart(soleGeo.clone(), stoneMat, sx, 0.37, fz + 0.05, 0, yaw, 0);
    addPart(shinGeo.clone(), stoneMat, sx, 0.68, fz, 0, yaw, 0);
    addPart(cuffGeo.clone(), stoneMat, sx, 0.94, fz, 0, yaw, 0);
  }
  soleGeo.dispose();
  shinGeo.dispose();
  cuffGeo.dispose();

  // 3. Fluted long cloak open cleanly down the front revealing boots & vertical sword
  const longCloak = createFlutedCloakGeometry(0.35, 0.56, 1.38, 0.044, 11, 0.44, Math.PI * 2 - 0.88);
  addPart(longCloak, stoneMat, 0, 1.36, -0.04);

  // Tunic skirt below belt
  const tunicSkirt = createFlutedCloakGeometry(0.24, 0.35, 0.62, 0.022, 9, -Math.PI, Math.PI * 2, 16, 6);
  addPart(tunicSkirt, stoneMat, 0, 1.56, 0.02);

  // 4. Belted torso, sculpted shoulders, tunic placket rib & chest clasps
  addPart(new THREE.CylinderGeometry(0.3, 0.23, 0.76, 12), stoneMat, 0, 2.28, 0);
  addPart(new THREE.CylinderGeometry(0.25, 0.25, 0.1, 12), stoneMat, 0, 1.9, 0.01);
  addPart(new THREE.BoxGeometry(0.06, 0.62, 0.05), stoneMat, 0, 2.28, 0.25);
  for (let b = 0; b < 3; b++) {
    addPart(new THREE.BoxGeometry(0.11, 0.04, 0.04), darkDetailMat, 0, 2.12 + b * 0.14, 0.27);
  }

  // 5. Layered shoulder capelet with scalloped drapes + sculpted broad shoulders & neck cowl
  const capelet = createFlutedCloakGeometry(0.38, 0.49, 0.44, 0.028, 10, 0.48, Math.PI * 2 - 0.96, 20, 6);
  addPart(capelet, stoneMat, 0, 2.48, -0.02);
  addPart(new THREE.SphereGeometry(0.16, 8, 6), stoneMat, -0.31, 2.55, 0.01, 0, 0, 0.25);
  addPart(new THREE.SphereGeometry(0.16, 8, 6), stoneMat, 0.31, 2.55, 0.01, 0, 0, -0.25);
  addPart(new THREE.TorusGeometry(0.22, 0.072, 7, 14), stoneMat, 0, 2.71, -0.01, Math.PI / 2 - 0.12, 0, 0);
  addPart(new THREE.OctahedronGeometry(0.068, 0), gemAccentMat, 0, 2.58, 0.29);

  // 6. Left draped arm tucked under cloak + Right shoulder & forearm extending onto sword pommel
  addPart(new THREE.CapsuleGeometry(0.11, 0.44, 4, 8), stoneMat, -0.32, 2.2, 0.02, 0.08, 0, 0.14);
  addPart(new THREE.CapsuleGeometry(0.11, 0.36, 4, 8), stoneMat, 0.3, 2.34, 0.1, -0.45, 0, -0.18);
  addPart(new THREE.CapsuleGeometry(0.085, 0.34, 4, 8), stoneMat, 0.21, 2.08, 0.32, -1.05, 0.35, -0.22);
  // Hand resting directly over sword pommel
  addPart(new THREE.SphereGeometry(0.095, 8, 6), stoneMat, 0.1, 1.98, 0.47);

  // 7. Tall vertical broadsword planted into the rock base right in front of the hero
  const swordGroup = new THREE.Group();
  swordGroup.position.set(0.1, 0.34, 0.47);
  statueRoot.add(swordGroup);

  const addSwordPart = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number, z = 0, sx = 1, sz = 1) => {
    const m = new THREE.Mesh(reg(geo), mat);
    m.castShadow = m.receiveShadow = true;
    m.position.set(0, y, z);
    m.scale.set(sx, 1, sz);
    swordGroup.add(m);
  };
  // Diamond-profile tapered broadsword blade
  addSwordPart(new THREE.CylinderGeometry(0.092, 0.052, 1.18, 4), stoneMat, 0.68, 0, 1.25, 0.42);
  addSwordPart(new THREE.ConeGeometry(0.052, 0.22, 4), stoneMat, 0.02, 0, 1.25, 0.42);
  // Central fuller spine ridge down the blade
  addSwordPart(new THREE.BoxGeometry(0.036, 1.12, 0.065), darkDetailMat, 0.68, 0);
  // Curved winged crossguard (ExtrudeGeometry matching Details closeup)
  const guardShape = new THREE.Shape();
  guardShape.moveTo(-0.32, 0.08);
  guardShape.quadraticCurveTo(-0.14, 0.02, 0, 0.06);
  guardShape.quadraticCurveTo(0.14, 0.02, 0.32, 0.08);
  guardShape.lineTo(0.24, -0.04);
  guardShape.quadraticCurveTo(0, -0.1, -0.24, -0.04);
  guardShape.closePath();
  const guardGeo = new THREE.ExtrudeGeometry(guardShape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1 });
  guardGeo.translate(0, 0, -0.04);
  addSwordPart(guardGeo, stoneMat, 1.3);
  addSwordPart(new THREE.OctahedronGeometry(0.048, 0), gemAccentMat, 1.31, 0.045, 0.85, 0.55);
  // Sword grip & heavy pommel
  addSwordPart(new THREE.CylinderGeometry(0.045, 0.048, 0.26, 8), darkDetailMat, 1.47);
  addSwordPart(new THREE.SphereGeometry(0.072, 8, 6), stoneMat, 1.62);

  // 8. Youthful Head tilted softly forward, feathered bangs, closed eyes & lavender flower crown
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 2.95, 0.03);
  headPivot.rotation.set(0.1, 0, 0);
  statueRoot.add(headPivot);

  const addHeadPart = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(reg(geo), mat);
    m.castShadow = m.receiveShadow = true;
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.scale.set(sx, sy, sz);
    headPivot.add(m);
    return m;
  };
  // Neck & sculpted oval head
  addHeadPart(new THREE.CylinderGeometry(0.085, 0.105, 0.22, 8), stoneMat, 0, -0.14, -0.02);
  addHeadPart(new THREE.SphereGeometry(0.205, 12, 10), stoneMat, 0, 0.05, 0.01, 0, 0, 0, 0.92, 1.06, 0.96);
  // Subtle nose & peaceful closed eyes etched cleanly
  addHeadPart(new THREE.ConeGeometry(0.026, 0.075, 4), stoneMat, 0, 0.015, 0.2, 0.45);
  addHeadPart(new THREE.BoxGeometry(0.058, 0.012, 0.02), darkDetailMat, -0.068, 0.035, 0.18, 0, 0.15, -0.1);
  addHeadPart(new THREE.BoxGeometry(0.058, 0.012, 0.02), darkDetailMat, 0.068, 0.035, 0.18, 0, -0.15, 0.1);
  // Choppy downward-draping hair crown + layered bangs framing forehead, temples & nape
  addHeadPart(new THREE.SphereGeometry(0.222, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.66), stoneMat, 0, 0.085, -0.01);
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const isFront = Math.cos(ang) > 0.25;
    const lockLen = isFront ? 0.18 : 0.24;
    addHeadPart(
      new THREE.ConeGeometry(0.058, lockLen, 5),
      stoneMat,
      Math.sin(ang) * 0.185,
      0.03,
      Math.cos(ang) * 0.185,
      Math.PI + (isFront ? -0.18 : 0.12) * Math.cos(ang),
      ang,
      isFront ? 0.08 * Math.sin(ang) : -0.14 * Math.sin(ang)
    );
  }

  // Prominent Lavender-blue Flower Crown encircling the head
  addHeadPart(new THREE.TorusGeometry(0.215, 0.026, 6, 16), crownLeafMat, 0, 0.2, 0, Math.PI / 2, 0, 0);
  const crownBlossomGeo = reg(createFivePetalFlowerGeometry(0.082, 0.048));
  const crownDotGeo = reg(new THREE.SphereGeometry(0.024, 5, 4));
  for (let i = 0; i < 11; i++) {
    const ang = (i / 11) * Math.PI * 2;
    const fx = Math.sin(ang) * 0.22;
    const fz = Math.cos(ang) * 0.22;
    const flower = new THREE.Mesh(crownBlossomGeo, crownFlowerMat);
    flower.position.set(fx, 0.215, fz);
    flower.rotation.set(Math.PI * 0.42 * Math.cos(ang), 0, -Math.PI * 0.42 * Math.sin(ang));
    flower.castShadow = true;
    headPivot.add(flower);

    const center = new THREE.Mesh(crownDotGeo, crownCenterMat);
    center.position.set(fx * 1.03, 0.218, fz * 1.03);
    headPivot.add(center);
  }

  // 9. Winding Stone-Ivy Vines & Leaf Sprays up the Sword, Left Cloak & Back Cape
  const vineCurves = [
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.08, 0.36, 0.54),
      new THREE.Vector3(0.2, 0.72, 0.51),
      new THREE.Vector3(-0.02, 1.12, 0.49),
      new THREE.Vector3(0.18, 1.56, 0.54),
      new THREE.Vector3(0.32, 2.02, 0.32),
      new THREE.Vector3(0.26, 2.52, 0.12),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.5, 0.62, 0.22),
      new THREE.Vector3(-0.42, 1.24, 0.3),
      new THREE.Vector3(-0.34, 1.88, 0.28),
      new THREE.Vector3(-0.22, 2.48, 0.22),
      new THREE.Vector3(0.12, 2.66, 0.2),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.36, 0.85, -0.48),
      new THREE.Vector3(0.08, 1.48, -0.52),
      new THREE.Vector3(0.34, 2.15, -0.36),
      new THREE.Vector3(0.18, 2.66, -0.18),
    ]),
  ];

  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(0.055, 0.05, 0, 0.12);
  leafShape.quadraticCurveTo(-0.055, 0.05, 0, 0);
  const ivyLeafGeo = reg(new THREE.ShapeGeometry(leafShape, 2));

  const leafMatrices: THREE.Matrix4[] = [];
  const leafDummy = new THREE.Object3D();
  for (const curve of vineCurves) {
    addPart(new THREE.TubeGeometry(curve, 18, 0.02, 5, false), vineMat);
    const ptCount = 18;
    for (let k = 1; k < ptCount; k++) {
      const t = k / ptCount;
      const p = curve.getPoint(t);
      const tang = curve.getTangent(t);
      for (const side of [-1, 1]) {
        if (rng() < 0.28) continue;
        leafDummy.position.copy(p);
        leafDummy.lookAt(p.clone().add(tang));
        leafDummy.rotateY(side * (0.6 + rng() * 0.6));
        leafDummy.rotateX((rng() - 0.5) * 0.8);
        leafDummy.scale.setScalar(0.85 + rng() * 0.75);
        leafDummy.updateMatrix();
        leafMatrices.push(leafDummy.matrix.clone());
      }
    }
  }
  const ivyLeaves = new THREE.InstancedMesh(ivyLeafGeo, ivyLeafMat, leafMatrices.length);
  leafMatrices.forEach((m, i) => ivyLeaves.setMatrixAt(i, m));
  ivyLeaves.castShadow = true;
  statueRoot.add(ivyLeaves);

  // Staggered clumps cover the whole forecourt, following its terrain and curved entrance path.
  const clumps: { x: number; z: number }[] = [];
  for (let row = -13; row <= 19; row++) {
    for (let col = -15; col <= 15; col++) {
      const x = HERO_GARDEN.x + (col + (row & 1) * 0.5 + (rng() - 0.5) * 0.42) * 0.82;
      const z = HERO_GARDEN.z + (row + (rng() - 0.5) * 0.42) * 0.77;
      if (controlsBedDepth(x, z) > 0.22) clumps.push({ x, z });
    }
  }
  const bloomsPerClump = 5;
  const flowerCount = clumps.length * bloomsPerClump;
  const petalGeo = reg(createFivePetalFlowerGeometry(0.22, 0.26));
  const stalk = new THREE.CylinderGeometry(0.012, 0.018, 0.34, 4, 1, true).translate(0, 0.17, 0);
  const leafBlade = new THREE.Shape();
  leafBlade.moveTo(0, 0);
  leafBlade.quadraticCurveTo(0.1, 0.13, 0.035, 0.32);
  leafBlade.quadraticCurveTo(-0.09, 0.13, 0, 0);
  const leafA = new THREE.ShapeGeometry(leafBlade, 2).rotateZ(0.98).translate(0, 0.06, 0);
  const leafB = leafA.clone().rotateY(2.65).translate(0, 0.05, 0);
  const stemGeo = reg(mergeGeometries([stalk, leafA, leafB]));
  for (const part of [stalk, leafA, leafB]) part.dispose();
  const dotGeo = reg(new THREE.IcosahedronGeometry(0.037, 0));

  const windOnBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uWindTime = time;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uWindTime;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vec4 instWorld = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sway = sin(uWindTime * 1.9 + instWorld.x * 0.8 + instWorld.z * 0.6) * 0.045;
        transformed.x += sway * max(0.25, position.y + 0.15);`
      );
  };

  const stemMat = new THREE.MeshLambertMaterial({ color: 0x438652, side: THREE.DoubleSide });
  stemMat.onBeforeCompile = windOnBeforeCompile;
  const petalMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  petalMat.onBeforeCompile = windOnBeforeCompile;
  const centerMat = new THREE.MeshLambertMaterial({ color: 0xfff3c4 });
  centerMat.onBeforeCompile = windOnBeforeCompile;
  materials.push(stemMat, petalMat, centerMat);

  const stemsInst = new THREE.InstancedMesh(stemGeo, stemMat, flowerCount);
  const petalsInst = new THREE.InstancedMesh(petalGeo, petalMat, flowerCount);
  const centersInst = new THREE.InstancedMesh(dotGeo, centerMat, flowerCount);
  petalsInst.name = "Controls garden blue blossoms";
  petalsInst.castShadow = true;

  const bluePalette = [
    new THREE.Color("#2459d6"), new THREE.Color("#387dee"), new THREE.Color("#579efa"),
    new THREE.Color("#8bc5ff"), new THREE.Color("#435ed3"),
  ];

  const fObj = new THREE.Object3D();
  const tip = new THREE.Vector3();
  function plant(i: number, wx: number, wz: number, hue: number, height: number) {
    const wy = groundHeight(wx, wz);
    const hScale = height * (0.74 + rng() * 0.58);
    const tiltX = (rng() - 0.5) * 0.45;
    const tiltZ = (rng() - 0.5) * 0.45;
    const yaw = rng() * Math.PI * 2;

    fObj.position.set(wx, wy - 0.03, wz);
    fObj.rotation.set(tiltX, yaw, tiltZ);
    fObj.scale.set(0.9, hScale, 0.9);
    fObj.updateMatrix();
    stemsInst.setMatrixAt(i, fObj.matrix);

    // Blossom head perched atop stalk tip
    const stalkH = 0.34 * hScale;
    tip.set(0, stalkH, 0).applyEuler(fObj.rotation).add(fObj.position);
    fObj.position.copy(tip);
    fObj.rotation.set(tiltX * 0.7 + 0.15, yaw, tiltZ * 0.7);
    fObj.scale.setScalar(0.75 + rng() * 0.65);
    fObj.updateMatrix();
    petalsInst.setMatrixAt(i, fObj.matrix);
    petalsInst.setColorAt(i, bluePalette[hue]);

    fObj.scale.setScalar(0.85 + rng() * 0.4);
    fObj.updateMatrix();
    centersInst.setMatrixAt(i, fObj.matrix);
  }
  clumps.forEach(({ x, z }, index) => {
    const start = index * bloomsPerClump, phase = rng() * Math.PI * 2;
    // Neighbouring clumps share a dominant blue, with lighter flowers mixed through the bed.
    const band = Math.sin(x * 0.57 + Math.sin(z * 0.51)) + 0.65 * Math.cos(z * 0.72);
    const hue = band < -0.55 ? 0 : band > 0.72 ? 3 : 1;
    const height = 0.82 + rng() * 0.65;
    for (let j = 0; j < bloomsPerClump; j++) {
      const angle = phase + j * 2.4, r = Math.sqrt(j / bloomsPerClump) * 0.36;
      plant(start + j, x + r * Math.cos(angle), z + r * Math.sin(angle),
        rng() < 0.68 ? hue : Math.floor(rng() * bluePalette.length), height);
    }
  });
  stemsInst.instanceMatrix.needsUpdate = true;
  petalsInst.instanceMatrix.needsUpdate = true;
  if (petalsInst.instanceColor) petalsInst.instanceColor.needsUpdate = true;
  centersInst.instanceMatrix.needsUpdate = true;
  group.add(stemsInst, petalsInst, centersInst);

  const layers = [stemsInst, petalsInst, centersInst];
  const upright = layers.map(layer => layer.instanceMatrix.array.slice());
  const flattened = new Uint8Array(flowerCount);
  const roots = upright[0];

  return {
    group,
    statue: statueRoot,
    crush(car) {
      if (car.isAirborne || Math.abs(car.pos.x - HERO_GARDEN.x) > 16 || Math.abs(car.pos.z - HERO_GARDEN.z) > 20) return false;
      const sin = Math.sin(car.heading), cos = Math.cos(car.heading);
      let changed = false;
      for (let i = 0; i < flowerCount; i++) {
        if (flattened[i]) continue;
        const k = i * 16, dx = roots[k + 12] - car.pos.x, dz = roots[k + 14] - car.pos.z;
        if (Math.abs(dx * sin + dz * cos) > 2.15) continue;
        const across = Math.abs(dx * cos - dz * sin);
        if (Math.abs(across - 0.85) > 0.30 || car.pos.y > roots[k + 13] + 0.55) continue;
        flattened[i] = 1;
        changed = true;
        for (const layer of layers) {
          const m = layer.instanceMatrix.array;
          if (layer !== stemsInst) {
            for (const j of [0, 2, 8, 10]) m[k + j] *= 0.62;
          }
          // Compress the entire plant about its root, including the blossom and pollen center.
          for (const j of [1, 5, 9]) m[k + j] *= 0.12;
          const base = roots[k + 13];
          m[k + 13] = base + 0.035 + (m[k + 13] - base) * 0.12;
        }
      }
      if (changed) layers.forEach(layer => { layer.instanceMatrix.needsUpdate = true; });
      return changed;
    },
    reset() {
      if (!flattened.includes(1)) return;
      flattened.fill(0);
      layers.forEach((layer, i) => {
        layer.instanceMatrix.array.set(upright[i]);
        layer.instanceMatrix.needsUpdate = true;
      });
    },
    dispose() {
      scene.remove(group);
      stemsInst.dispose();
      petalsInst.dispose();
      centersInst.dispose();
      ivyLeaves.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
