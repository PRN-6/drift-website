import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { ObstacleOBB } from "../types/arena.ts";
import { groundHeight, mapStand, portfolioSites, type PortfolioId } from "./coastalLayout.ts";
import { islandAtlas } from "./coastalMap.ts";
import { createProjectWorkshop } from "./projectWorkshop.ts";

function signTexture(id: PortfolioId, title: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = { projects: "#165561", work: "#743849", contact: "#4b3961" }[id];
  ctx.fillRect(0, 0, 640, 360);
  ctx.strokeStyle = "#ffcd77";
  ctx.lineWidth = 5;
  ctx.strokeRect(17, 17, 606, 326);
  ctx.fillStyle = "#ffcf79";
  ctx.font = "bold 85px monospace";
  ctx.textAlign = "center";
  ctx.fillText({ projects: "</>", work: "{ }", contact: "@" }[id], 320, 141);
  ctx.fillStyle = "#ffefd0";
  ctx.font = "bold 96px sans-serif";
  ctx.fillText(title.toUpperCase(), 320, 265, 562);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createPortfolioAreas(scene: THREE.Scene, obstacles: ObstacleOBB[]) {
  const targets = new Map<THREE.Object3D, PortfolioId | "map">();
  const workshop = createProjectWorkshop(scene, obstacles);
  targets.set(workshop.root, "projects");
  const palette = new THREE.TextureLoader().load("/folio-env/palette.png");
  palette.flipY = false;
  palette.colorSpace = THREE.SRGBColorSpace;
  palette.magFilter = THREE.NearestFilter;
  const paint = new THREE.MeshLambertMaterial({ map: palette, side: THREE.DoubleSide });
  const textures: THREE.Texture[] = [palette];
  let disposed = false;
  const ready = new GLTFLoader().loadAsync("/folio-env/models/islandAreas.glb").then(({ scene: source }) => {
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

    for (const site of portfolioSites) {
      if (site.id === "projects") continue;
      const group = new THREE.Group();
      group.name = site.label + " pavilion";
      group.position.set(site.x - 1.6, groundHeight(site.x, site.z), site.z - 4.8);
      group.rotation.y = 0.27;
      scene.add(group);
      targets.set(group, site.id);
      const isWork = site.id === "work";
      const board = part(isWork ? "WorkshopDisplay" : "ProjectDisplay", group);
      board.position.y = isWork ? 1.81 : 0.12;
      const texture = signTexture(site.id, site.label);
      textures.push(texture);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.25), new THREE.MeshBasicMaterial({ map: texture }));
      sign.position.set(0, 1.83, 0.086);
      group.add(sign);
      const table = part(site.id === "contact" ? "SideTable" : "Desk", group);
      table.position.set(-3.7, 0.48, 0.48);
      table.rotation.y = Math.PI / 2;
      if (site.id === "contact") {
        const phone = part("Telephone", group);
        phone.position.set(-3.7, 1.17, 0.45);
        phone.rotation.y = 1.42;
        phone.scale.setScalar(0.66);
        const light = part("PhoneLight", group, new THREE.MeshBasicMaterial({ color: 0xffc466 }));
        light.position.copy(phone.position);
        light.rotation.copy(phone.rotation);
        light.scale.copy(phone.scale);
        const mail = part("Envelope", group);
        mail.position.set(5.9, 0.71, 0.4);
        mail.rotation.y = Math.PI * 0.5;
      }
      group.updateMatrixWorld(true);
      for (const object of group.children) {
        if (object === sign) continue;
        const bounds = new THREE.Box3().setFromObject(object, true);
        const mid = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());
        obstacles.push({ x: mid.x, z: mid.z, hx: size.x / 2, hz: size.z / 2, heading: 0 });
      }
    }
  });
  return {
    ready: Promise.all([ready, workshop.ready]),
    workshop,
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
      for (const texture of textures) texture.dispose();
      paint.dispose();
    },
  };
}
