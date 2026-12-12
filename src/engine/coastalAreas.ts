import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { ObstacleOBB } from "../types/arena.ts";
import { groundHeight, mapStand, type PortfolioId } from "./coastalLayout.ts";
import { islandAtlas } from "./coastalMap.ts";
import { createProjectWorkshop, createWorkShowcase } from "./projectWorkshop.ts";
import { createStop } from "./rallyScenery.ts";
import { buildControlsShrine, buildDriverPodium, buildRadioTrailer } from "./rallyLocations.ts";

export function createPortfolioAreas(
  scene: THREE.Scene,
  obstacles: ObstacleOBB[],
  manager?: THREE.LoadingManager,
  extras?: Array<{ object: THREE.Object3D; id: PortfolioId | "map" }>
) {
  const targets = new Map<THREE.Object3D, PortfolioId | "map">();
  for (const extra of extras ?? []) targets.set(extra.object, extra.id);
  const workshop = createProjectWorkshop(scene, obstacles, manager);
  const workBay = createWorkShowcase(scene, obstacles, manager);
  targets.set(workshop.root, "projects");
  targets.set(workBay.root, "work");
  const stops = [
    { id: "contact", build: buildRadioTrailer, yaw: 0.08 },
    { id: "about", build: buildDriverPodium, yaw: 0.43 },
    { id: "controls", build: buildControlsShrine, yaw: 0.18 },
  ] as const;
  const models = stops.map(({ id, build, yaw }) => {
    const model = createStop(scene, obstacles, id, yaw);
    build(model);
    model.finish();
    targets.set(model.root, id);
    return model;
  });
  const palette = new THREE.TextureLoader(manager).load("/folio-env/palette.png");
  palette.flipY = false;
  palette.colorSpace = THREE.SRGBColorSpace;
  palette.magFilter = THREE.NearestFilter;
  const paint = new THREE.MeshLambertMaterial({ map: palette, side: THREE.DoubleSide });
  const textures: THREE.Texture[] = [palette];
  let disposed = false;
  const ready = new GLTFLoader(manager).loadAsync("/folio-env/models/islandAreas.glb").then(({ scene: source }) => {
    const parts = new Map<string, THREE.Mesh>();
    source.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) material.dispose();
      if (disposed) node.geometry.dispose();
      else parts.set(node.name, node);
    });
    if (disposed) return;
    function part(name: string, parent: THREE.Object3D, material: THREE.Material = paint) {
      const mesh = parts.get(name)!.clone();
      mesh.material = material;
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }
    const atlas = new THREE.CanvasTexture(islandAtlas());
    atlas.flipY = false;
    atlas.colorSpace = THREE.SRGBColorSpace;
    textures.push(atlas);
    const stand = new THREE.Group();
    stand.name = "Island atlas";
    part("AtlasStand", stand);
    part("AtlasSheet", stand, new THREE.MeshBasicMaterial({ map: atlas, side: THREE.DoubleSide }));
    const box = new THREE.Box3().setFromObject(stand, true);
    const center = box.getCenter(new THREE.Vector3());
    stand.position.set(mapStand.x - center.x, groundHeight(mapStand.x, mapStand.z) - box.min.y - 0.08, mapStand.z - center.z);
    scene.add(stand);
    targets.set(stand, "map");
    obstacles.push({ ...mapStand, heading: 0.43, hx: 1.55, hz: 0.48 });

    for (const [name, mesh] of parts) {
      if (name !== "AtlasStand" && name !== "AtlasSheet") mesh.geometry.dispose();
    }
  });
  return {
    ready,
    workshop,
    workBay,
    pick(ray: THREE.Raycaster) {
      for (const hit of ray.intersectObjects([...targets.keys()], true)) {
        let node: THREE.Object3D | null = hit.object;
        while (node && node.visible) {
          if (targets.has(node)) return targets.get(node);
          node = node.parent;
        }
      }
    },
    dispose() {
      disposed = true;
      workshop.dispose();
      workBay.dispose();
      models.forEach(model => model.dispose());
      for (const texture of textures) texture.dispose();
      paint.dispose();
    },
  };
}
