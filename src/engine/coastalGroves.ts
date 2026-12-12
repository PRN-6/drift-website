import * as THREE from "three";
import type { ObstacleOBB } from "../types/arena.ts";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { buildFoliageSpherePuffGeometry, createFoliageCanopyMaterial, makeDeterministicRng } from "./folioCanopy.ts";
import { bankDistance, coast, controlsBedDepth, groundHeight, HERO_GARDEN, meadow, mudBogAt, pitchEdge, playAreaEdge, SOCIAL_PLAZA, trailDistance, UFO_CRASH } from "./coastalLayout.ts";

import type { PlayerDriftPhysics } from "./carPhysics.ts";
import { addCoastalFurniture, type CoastalFurnitureController } from "./coastalFurniture.ts";
import { nearCoastalProp } from "./coastalPropSites.ts";

type Tree = [x: number, z: number, scale: number];
const groves: Record<string, { colors: [string, string]; trees: Tree[] }> = {
  cherry: {
    colors: ["#b94d72", "#ff9e9b"],
    trees: [[-7,-2.1,1.03],[-12,-3,0.84],[14.2,-15.3,0.88],[5,16,1.12],[-18,17,0.95],
      [-9,-17,0.81],[17,-17,1],[-25,-12,1.1],[28,19,0.92],[-30,20,0.9],[34,-13,1.08]],
  },
  oak: {
    colors: ["#ac5342", "#f9a24e"],
    trees: [[-15,-14,1.12],[19,-13,1.1],[-4,-14.4,0.9],[-11,19,0.91],[24,17,1.1],
      [26,-16,0.9],[-25,-22,0.9],[9,-24,1.14],[35,14,1.03],[-38,-3,1.05]],
  },
  birch: {
    colors: ["#9f8734", "#e8ce63"],
    trees: [[-11,-14,0.94],[10,-12,0.95],[13,-11,0.76],[-2,17,0.86],
      [-23,18,0.84],[26,-2,0.76],[21,-2,0.61],[-17,-18,0.93],[-27,-2,1],[-32,-4,0.81]],
  },
};

// Extend the established groves in small stands with open meadow between them.
const forestRng = makeDeterministicRng(24419);
const speciesNames = Object.keys(groves);
const planted = Object.values(groves).flatMap(grove => grove.trees);
for (let i = 0; i < 220; i++) {
  const cx = (forestRng() * 2 - 1) * coast.halfWidth;
  const cz = (forestRng() * 2 - 1) * coast.halfDepth;
  const grove = groves[speciesNames[Math.floor(forestRng() * speciesNames.length)]];
  const count = 2 + Math.floor(forestRng() * 5);
  for (let j = 0; j < count; j++) {
    const x = cx + (forestRng() - 0.5) * 16, z = cz + (forestRng() - 0.5) * 16;
    if (Math.abs(x) < 40 && Math.abs(z) < 34) continue;
    if (bankDistance(x, z) < 2.5 || trailDistance(x, z) < 5.8 || nearCoastalProp(x, z, 2.4)) continue;
    if (planted.some(([tx, tz]) => (tx - x) ** 2 + (tz - z) ** 2 < 15)) continue;
    const tree: Tree = [x, z, 0.75 + forestRng() * 0.48];
    grove.trees.push(tree);
    planted.push(tree);
  }
}

// Clear the pitch and UFO crash zone after laying out the seeded forest.
for (const grove of Object.values(groves)) {
  grove.trees = grove.trees.filter(([x, z]) => pitchEdge(x, z) > 4.4 && Math.hypot(x - UFO_CRASH.x, z - UFO_CRASH.z) > 11.5);
}

export const mapTrees = Object.values(groves).flatMap(({ trees, colors }) =>
  trees.map(([x, z, scale]) => ({ x, z, scale, color: colors[1] }))
);

export function addCoastalGroves(scene: THREE.Scene, time: { value: number }, manager?: THREE.LoadingManager) {
  let disposed = false;
  const rng = makeDeterministicRng(729);
  const draco = new DRACOLoader(manager).setDecoderPath("/folio-env/draco/");
  const loader = new GLTFLoader(manager).setDRACOLoader(draco);
  const textures = new THREE.TextureLoader(manager);
  const sdf = textures.load("/folio-env/foliage/foliageSDF.png");
  const palette = textures.load("/folio-env/palette.png");
  palette.flipY = false;
  palette.colorSpace = THREE.SRGBColorSpace;
  palette.magFilter = THREE.NearestFilter;
  const bark = new THREE.MeshLambertMaterial({ map: palette });
  const puff = buildFoliageSpherePuffGeometry();
  const transform = new THREE.Object3D();

  const obstacles: ObstacleOBB[] = [];
  function addCrowns(matrices: THREE.Matrix4[], colors: [string, string], name?: string) {
    const { mat, depthMat } = createFoliageCanopyMaterial(sdf, ...colors, time);
    const sectors = new Map<string, THREE.Matrix4[]>();
    for (const matrix of matrices) {
      const key = Math.floor(matrix.elements[12] / 32) + "," + Math.floor(matrix.elements[14] / 32);
      const sector = sectors.get(key);
      if (sector) sector.push(matrix);
      else sectors.set(key, [matrix]);
    }
    for (const sector of sectors.values()) {
      const mesh = new THREE.InstancedMesh(puff, mat, sector.length);
      if (name) mesh.name = name;
      sector.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.castShadow = true;
      mesh.customDepthMaterial = depthMat;
      scene.add(mesh);
    }
  }

  const shrubs: THREE.Matrix4[] = [];
  for (let i = 0; i < 1900; i++) {
    const local = i < 320;
    const x = (rng() - 0.5) * (local ? 73 : 2 * coast.halfWidth);
    const z = (rng() - 0.5) * (local ? 57 : 2 * coast.halfDepth);
    if (!local && Math.abs(x) < 36.5 && Math.abs(z) < 28.5) continue;
    if (meadow(x, z) < 0.87 || rng() < 0.36) continue;
    const size = 0.35 + rng() * 0.68;
    transform.position.set(x, groundHeight(x, z) + size * 0.25, z);
    transform.scale.set(size * 1.25, size * 0.84, size);
    transform.rotation.y = rng() * 6.28;
    transform.updateMatrix();
    if (
      !nearCoastalProp(x, z, size * 1.4) &&
      controlsBedDepth(x, z) <= -0.6 &&
      mudBogAt(x, z).mudMask <= 0.1 &&
      Math.hypot(x - HERO_GARDEN.x, z - HERO_GARDEN.z) > 4.2 &&
      Math.hypot(x - UFO_CRASH.x, z - UFO_CRASH.z) > 10.5
    ) shrubs.push(transform.matrix.clone());
  }
  addCrowns(shrubs, ["#85743a", "#c2b54e"], "Coastal bushes");

  let furnitureCtrl: CoastalFurnitureController | null = null;
  const furniture = addCoastalFurniture(scene, loader, bark, obstacles, () => disposed, ctrl => {
    furnitureCtrl = ctrl;
  });
  const treesReady = Object.entries(groves).map(async ([species, { colors, trees }]) => {
    const gltf = await loader.loadAsync("/folio-env/models/" + species + "TreesVisual.glb");
    const anchors: THREE.Matrix4[] = [];
    let trunk: THREE.BufferGeometry | undefined;
    for (const node of gltf.scene.children) {
      if (!(node instanceof THREE.Mesh)) continue;
      if (!disposed && node.name.startsWith("treeBody")) trunk = node.geometry;
      else {
        if (node.name.startsWith("treeLeaves")) anchors.push(node.matrix);
        node.geometry.dispose();
      }
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) material.dispose();
    }
    if (!trunk) return;
    const trunks = new THREE.InstancedMesh(trunk, bark, trees.length);
    trunks.name = `${species}Trees`;
    const matrices: THREE.Matrix4[] = [];
    trees.forEach(([x,z,s], i) => {
      transform.position.set(x, groundHeight(x,z), z);
      transform.rotation.y = i * 2.399 + (species === "cherry" ? 0.3 : 1.8);
      transform.scale.setScalar(s);
      transform.updateMatrix();
      trunks.setMatrixAt(i, transform.matrix);
      obstacles.push({ x, z, heading: 0, hx: 0.36 * s, hz: 0.36 * s });
      for (const anchor of anchors) {
        const matrix = transform.matrix.clone().multiply(anchor);
        matrix.scale(new THREE.Vector3(1.36, 1.28, 1.36));
        matrices.push(matrix);
      }
    });
    trunks.castShadow = trunks.receiveShadow = true;
    scene.add(trunks);
    addCrowns(matrices, colors);
  });
  const ready = Promise.allSettled([furniture, ...treesReady]).then(results => {
    draco.dispose();
    const failure = results.find(result => result.status === "rejected");
    if (!disposed && failure) throw failure.reason;
  });
  return {
    ready,
    obstacles,
    stepDynamic: (dt: number, car: PlayerDriftPhysics) => furnitureCtrl?.stepAndCollide(dt, car) ?? { impact: 0, moved: false },
    resetDynamic: () => furnitureCtrl?.reset(),
    dispose() { disposed = true; palette.dispose(); sdf.dispose(); bark.dispose(); },
  };
}

export function addCoastalDetails(scene: THREE.Scene, obstacles?: ObstacleOBB[]) {
  const rng = makeDeterministicRng(571);
  const item = new THREE.Object3D();
  const stones: THREE.Matrix4[] = [], petals: THREE.Matrix4[] = [];
  const stoneColors: THREE.Color[] = [], petalColors: THREE.Color[] = [];
  const stonesPalette = ["#ddad9d", "#bb948a", "#efe0c3", "#d2b2ad"];
  for (let i = 0; i < 1600; i++) {
    const local = i < 240;
    const x = (rng() - 0.5) * (local ? 74 : 2 * coast.halfWidth);
    const z = (rng() - 0.5) * (local ? 55 : 2 * coast.halfDepth);
    if (!local && (Math.abs(x) < 37 && Math.abs(z) < 27.5 || trailDistance(x, z) < 5)) continue;
    const bank = bankDistance(x,z);
    if (bank < 0.12 || (bank > 2.3 && rng() < 0.8)) continue;
    for (let j = 0; j < 2 + i % 4; j++) {
      const px = x + rng() * 1.4, pz = z + rng() * 0.85;
      const size = (0.16 + rng() ** 3 * 0.82) / (1 + j * 0.35);
      const rotY = rng() * 6.28;
      item.position.set(px, groundHeight(px,pz) + size * 0.11, pz);
      item.scale.set(size * 1.3, size * 0.8, size);
      item.rotation.set(rng(), rotY, rng() * 0.3);
      item.updateMatrix();
      if (
        bankDistance(px, pz) < 0.08 ||
        controlsBedDepth(px, pz) > -0.6 ||
        playAreaEdge(px, pz) < size || pitchEdge(px, pz) < 2 + size * 1.3 || nearCoastalProp(px, pz, size * 1.3) ||
        mudBogAt(px, pz).mudMask > 0.15 ||
        Math.hypot(px - SOCIAL_PLAZA.x, pz - SOCIAL_PLAZA.z) < SOCIAL_PLAZA.radius + 1.2 ||
        Math.hypot(px - HERO_GARDEN.x, pz - HERO_GARDEN.z) < 3.6
      ) continue;
      if (size >= 0.42 && trailDistance(px, pz) < 0.9) continue;
      stones.push(item.matrix.clone());
      stoneColors.push(new THREE.Color(stonesPalette[i % 4]));
      if (obstacles && size >= 0.52 && trailDistance(px, pz) >= 1.1) {
        obstacles.push({
          x: px,
          z: pz,
          heading: rotY,
          hx: size * 0.92,
          hz: size * 0.70,
        });
      }
    }
  }
  for (const [x,z] of groves.cherry.trees) {
    for (let i = 0; i < 100; i++) {
      const a = rng() * Math.PI * 2, d = rng() * 6;
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      item.position.set(px, Math.max(0,groundHeight(px,pz)) + 0.025, pz);
      item.rotation.set(-Math.PI / 2, 0, rng() * 6.28);
      item.scale.set(0.048 + rng() * 0.085, 0.04 + rng() * 0.075, 1);
      item.updateMatrix();
      petals.push(item.matrix.clone());
      petalColors.push(new THREE.Color(i % 3 ? "#ed927b" : "#ffcfb6"));
    }
  }

  function addInstances(name: string, geo: THREE.BufferGeometry, matrices: THREE.Matrix4[], colors: THREE.Color[], castsShadow: boolean) {
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ flatShading: true }), matrices.length);
    mesh.name = name;
    matrices.forEach((m, i) => { mesh.setMatrixAt(i,m); mesh.setColorAt(i,colors[i]); });
    mesh.castShadow = castsShadow;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  addInstances("Coastal stones", new THREE.DodecahedronGeometry(1), stones, stoneColors, true);
  addInstances("Cherry petals", new THREE.CircleGeometry(1, 4), petals, petalColors, false);
}
