import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { ObstacleOBB } from "../types/arena.ts";
import { groundHeight, portfolioSites } from "./coastalLayout.ts";

// Sample artwork and lettering from folio-2025, independent of the portfolio data.
const exhibits = [
  { title: "Three.js Journey", sign: "Three.js\nJourney", domain: "threejs-journey.com",
    gallery: "threejs-journey", count: 5, role: "Developer\nFormater", with: "Hervé Studio\nBonhomme Paris" },
  { title: "Bonhomme | 10 ans", sign: "Bonhomme\n10 ans", domain: "anniversary.bonhommeparis.com",
    gallery: "bonhomme-10-ans", count: 4, role: "WebGL developer", with: "Bonhomme Paris" },
  { title: "Citrix / Redbull", sign: "Citrix\nRedbull", domain: "thenewmobileworkforce.imm-g-prod.com",
    gallery: "citrix-redbull", count: 3, role: "WebGL developer", with: "Damien Doussaud\nQuentin Leclercq" },
];

const site = portfolioSites.find(s => s.id === "projects")!;
const base = "/folio-env/projects/";
const wrap = THREE.MathUtils.euclideanModulo;

export function createProjectWorkshop(scene: THREE.Scene, obstacles: ObstacleOBB[]) {
  const root = new THREE.Group();
  root.name = "Projects workshop";
  root.position.set(site.x, groundHeight(site.x, site.z), site.z);
  root.rotation.y = -0.18;
  root.scale.setScalar(1.38);
  scene.add(root);
  // The GLB is centred on the original interaction point. Keep its camera offsets in that space.
  const eye = root.localToWorld(new THREE.Vector3(4.65, 4, 4.85));
  const target = root.localToWorld(new THREE.Vector3(-3, 1.6, -4.6));
  const anchor = root.localToWorld(new THREE.Vector3(0, 1.5, 0));
  const textures = new Set<THREE.Texture>();
  const loader = new THREE.TextureLoader();
  const slides = new Map<string, THREE.Texture>();
  const controls = new Map<THREE.Object3D, () => void>();
  const labels = new Map<string, THREE.CanvasTexture>();
  const screen = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const dots: THREE.Mesh[] = [];
  const active = new THREE.MeshBasicMaterial({ color: 0xffe5db, side: THREE.DoubleSide });
  const idle = new THREE.MeshBasicMaterial({ color: 0xcc5683, side: THREE.DoubleSide });
  let disposed = false, exhibit = 0, slide = 0;

  function showImage(index: number) {
    const item = exhibits[exhibit];
    slide = wrap(index, item.count);
    const path = base + item.gallery + "-" + (slide + 1) + ".png";
    let texture = slides.get(path);
    if (!texture) {
      texture = loader.load(path);
      texture.flipY = false;
      texture.colorSpace = THREE.SRGBColorSpace;
      slides.set(path, texture);
      textures.add(texture);
    }
    screen.map = texture;
    dots.forEach((dot, i) => {
      dot.visible = i < item.count;
      dot.position.x = (i - (item.count - 1) / 2) * 0.2;
      dot.material = i === slide ? active : idle;
    });
  }

  function write(name: string, text: string) {
    const texture = labels.get(name)!;
    const ctx = (texture.image as HTMLCanvasElement).getContext("2d")!;
    const { width, height } = ctx.canvas;
    const lines = text.split("\n");
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#ffe4e0";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const line = height / Math.max(lines.length, name === "labelinner003" || name === "labelinner004" ? 1 : 2);
    ctx.font = `700 ${line * 0.91}px "Amatic SC", "Arial Narrow", sans-serif`;
    lines.forEach((value, i) => ctx.fillText(value, width / 2, height / 2 + (i - (lines.length - 1) / 2) * line, width * 0.96));
    texture.needsUpdate = true;
    return ctx.measureText(text).width / width;
  }

  function select(index: number) {
    exhibit = wrap(index, exhibits.length);
    const item = exhibits[exhibit];
    write("labelinner003", item.title);
    write("labelinner002", exhibits[wrap(exhibit - 1, exhibits.length)].sign);
    write("labelinner001", exhibits[(exhibit + 1) % exhibits.length].sign);
    write("labelrole", item.role);
    write("labelwith", item.with);
    const width = write("labelinner004", item.domain);
    root.getObjectByName("panel")!.scale.x = Math.min(4, width * 4 + 0.2);
    showImage(0);
  }

  const ready = new GLTFLoader().loadAsync("/folio-env/models/projects.glb").then(({ scene: model }) => {
    const original = new Set<THREE.MeshStandardMaterial>();
    model.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      const material = node.material as THREE.MeshStandardMaterial;
      original.add(material);
      if (material.map) textures.add(material.map);
      if (disposed) { node.geometry.dispose(); return; }
      node.castShadow = node.receiveShadow = material.name === "palette";
      if (node.name === "screen") node.material = screen;
      else if (node.name.startsWith("label")) {
        const canvas = document.createElement("canvas");
        node.geometry.computeBoundingBox();
        const size = node.geometry.boundingBox.getSize(new THREE.Vector3());
        canvas.width = Math.round(size.x * 384);
        canvas.height = Math.round(size.z * 384);
        const texture = new THREE.CanvasTexture(canvas);
        texture.flipY = false;
        texture.colorSpace = THREE.SRGBColorSpace;
        textures.add(texture);
        labels.set(node.name, texture);
        node.material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      } else if (material.name === "emissiveOrangeRadialGradient") {
        node.material = new THREE.MeshBasicMaterial({ color: 0xffad36 });
      } else if (material.name === "palette") {
        material.map!.magFilter = THREE.NearestFilter;
        material.roughness = 1;
      }
    });
    if (disposed) {
      original.forEach(m => m.dispose());
      textures.forEach(t => t.dispose());
      return;
    }
    root.add(model);
    const get = (name: string) => model.getObjectByName(name)!;
    for (const name of ["urlHit", "at", "cssda", "awwwards", "refBlackBoard002",
      "refBlackboardLabelsGamepadPlaystation", "refBlackboardLabelsGamepadXbox"]) get(name).visible = false;
    get("role").position.y = 0.38;
    get("with").position.y = -0.37;
    get("fwa").position.set(0, 0, 0);
    get("refPagination").children[0].children.forEach((dot, index) => {
      dots.push(dot as THREE.Mesh);
      controls.set(dot, () => showImage(index));
    });
    controls.set(get("refArrowPreviousImage"), () => showImage(slide - 1));
    controls.set(get("refArrowNextImage"), () => showImage(slide + 1));
    controls.set(get("refPrevious"), () => select(exhibit - 1));
    controls.set(get("refNext"), () => select(exhibit + 1));
    controls.set(get("screen"), () => showImage(slide + 1));
    model.updateWorldMatrix(true, true);
    // The original Blender scene includes oriented collision boxes for each prop.
    model.traverseVisible(node => {
      if (!node.name.startsWith("cuboid")) return;
      const { x, z } = node.getWorldPosition(new THREE.Vector3());
      const size = node.getWorldScale(new THREE.Vector3());
      const forward = node.getWorldDirection(new THREE.Vector3());
      obstacles.push({ x, z, hx: size.x / 2, hz: size.z / 2, heading: Math.atan2(forward.x, forward.z) });
    });
    const used = new Set<THREE.Material>();
    model.traverse(node => { if (node instanceof THREE.Mesh) used.add(node.material); });
    original.forEach(m => { if (!used.has(m)) m.dispose(); });
    select(0);
    void document.fonts.load('700 48px "Amatic SC"').then(() => {
      if (!disposed) { const current = slide; select(exhibit); showImage(current); }
    });
  });

  return {
    root, eye, target, anchor, ready,
    navigate(direction: number) { if (controls.size) select(exhibit + direction); },
    pick(ray: THREE.Raycaster) {
      for (const hit of ray.intersectObject(root, true)) {
        let node: THREE.Object3D | null = hit.object;
        while (node && node.visible) {
          const action = controls.get(node);
          if (action) return action;
          node = node.parent;
        }
      }
    },
    dispose() {
      disposed = true;
      textures.forEach(texture => texture.dispose());
      active.dispose();
      idle.dispose();
      screen.dispose();
    },
  };
}
