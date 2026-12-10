import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { ObstacleOBB } from "../types/arena.ts";
import { groundHeight } from "./coastalLayout.ts";
import { benches, lanterns, type CoastalProp } from "./coastalPropSites.ts";

// Each folio file holds many placements of one model. Take the first prototype
// in its own coordinate system and keep any transforms inside that prototype.
async function loadParts(loader: GLTFLoader, asset: string) {
  const { scene } = await loader.loadAsync("/folio-env/models/" + asset + ".glb");
  const prototype = scene.children[0];
  prototype.updateWorldMatrix(true, true);
  const inverse = prototype.matrixWorld.clone().invert();
  const parts = new Map<string, THREE.BufferGeometry>();
  prototype.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    const geometry = node.geometry.clone().applyMatrix4(inverse.clone().multiply(node.matrixWorld));
    geometry.computeBoundingBox();
    parts.set(node === prototype ? asset : node.name, geometry);
  });
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const geometries = new Set<THREE.BufferGeometry>();
  scene.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    geometries.add(node.geometry);
    for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
      materials.add(mat);
      if (mat.map) textures.add(mat.map);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const mat of materials) mat.dispose();
  for (const texture of textures) texture.dispose();
  return parts;
}

function addInstances(
  scene: THREE.Scene, name: string, geometry: THREE.BufferGeometry, material: THREE.Material,
  sites: CoastalProp[], elevation: (x: number, z: number) => number, scale = 1
) {
  const mesh = new THREE.InstancedMesh(geometry, material, sites.length);
  mesh.name = name;
  const transform = new THREE.Object3D();
  sites.forEach(({ x, z, yaw }, i) => {
    transform.position.set(x, elevation(x, z), z);
    transform.rotation.y = yaw;
    transform.scale.setScalar(scale);
    transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix);
  });
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}

export async function addCoastalFurniture(
  scene: THREE.Scene, loader: GLTFLoader, palette: THREE.Material, obstacles: ObstacleOBB[], disposed: () => boolean
) {
  const assets = await Promise.allSettled(["benches", "bricks", "lanterns"].map(name => loadParts(loader, name)));
  // Geometries passed to the scene are released by the coastal world's teardown.
  const unused = new Set<THREE.BufferGeometry>();
  for (const asset of assets) if (asset.status === "fulfilled") {
    for (const geometry of asset.value.values()) unused.add(geometry);
  }
  try {
    if (disposed()) return;
    const [seat, stone, lamp] = assets.map(asset => {
      if (asset.status === "rejected") throw asset.reason;
      return asset.value;
    });
    const bench = seat.get("benches")!, brick = stone.get("bricks")!;
    const frame = lamp.get("base")!, glass = lamp.get("light")!;
    const seatBox = bench.boundingBox!, brickBox = brick.boundingBox!;
    const brickTop = (x: number, z: number) => groundHeight(x, z) + brickBox.max.y - brickBox.min.y - 0.14;
    const lampScale = 0.91;
    const lampY = (x: number, z: number) => brickTop(x, z) - frame.boundingBox!.min.y * lampScale;

    addInstances(scene, "Coastal benches", bench, palette, benches,
      (x, z) => groundHeight(x, z) - seatBox.min.y - 0.07);
    addInstances(scene, "Lantern plinths", brick, palette, lanterns, (x, z) => brickTop(x, z) - brickBox.max.y);
    addInstances(scene, "Lantern frames", frame, palette, lanterns, lampY, lampScale);
    const amber = new THREE.MeshBasicMaterial({ color: 0xffb945 });
    addInstances(scene, "Lantern glass", glass, amber, lanterns, lampY, lampScale);
    for (const geo of [bench, brick, frame, glass]) unused.delete(geo);

    function register(sites: CoastalProp[], box: THREE.Box3) {
      for (const { x, z, yaw } of sites) {
        obstacles.push({ x, z, heading: yaw, hx: Math.max(-box.min.x, box.max.x), hz: Math.max(-box.min.z, box.max.z) });
      }
    }
    register(benches, seatBox);
    register(lanterns, brickBox.clone().union(frame.boundingBox!.clone().applyMatrix4(
      new THREE.Matrix4().makeScale(lampScale, lampScale, lampScale)
    )));
  } finally {
    for (const geometry of unused) geometry.dispose();
  }
}
