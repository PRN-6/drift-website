import * as THREE from "three";
import { MapControls } from "three/examples/jsm/controls/MapControls.js";
import { addCoastalTerrain } from "./coastalTerrain.ts";
import { addCoastalDetails, addCoastalGroves } from "./coastalGroves.ts";
import { createCoastalNameLetters } from "./coastalNameLetters.ts";
import { createCoastalSocialsPlaza, type CoastalSocialActive } from "./coastalSocialsPlaza.ts";
import { createCoastalHeroGarden } from "./coastalHeroGarden.ts";
import { createCoastalDriver } from "./coastalDriver.ts";
import type { InputState } from "../types/arena.ts";

const bindings: Record<string, keyof InputState> = {
  KeyW: "forward", ArrowUp: "forward", KeyS: "backward", ArrowDown: "backward",
  KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right", Space: "handbrake",
};

export function startCoastalWorld(
  canvas: HTMLCanvasElement,
  onInput: (input: InputState) => void,
  onSocialChange?: (social: CoastalSocialActive | null) => void
) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // The trees cast cached shadows. The moving car has its own contact shadow.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#477d80");
  const camera = new THREE.OrthographicCamera(-20,20,11,-11,0.1,180);
  const offset = new THREE.Vector3(8.5,26,30);
  camera.position.copy(offset);
  const controls = new MapControls(camera, canvas);
  controls.enablePan = false;
  controls.enableRotate = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.13;
  controls.minZoom = 0.74;
  controls.maxZoom = 1.95;
  controls.update();

  scene.add(new THREE.HemisphereLight(0xbec8ff, 0xc496cd, 1.55));
  const sun = new THREE.DirectionalLight(0xffdab1, 2.2);
  sun.position.set(22,36,18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera, { left: -52, right: 52, top: 48, bottom: -48, near: 0.1, far: 125 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.035;
  sun.shadow.bias = -0.00015;
  scene.add(sun, sun.target);
  const time = { value: 0 };
  const terrainField = addCoastalTerrain(scene, time);
  const groves = addCoastalGroves(scene, time);
  addCoastalDetails(scene, groves.obstacles);
  const nameLetters = createCoastalNameLetters(scene);
  const socialsPlaza = createCoastalSocialsPlaza(scene, groves.obstacles);
  const heroGarden = createCoastalHeroGarden(scene, groves.obstacles, time);
  let activeSocial: CoastalSocialActive | null = null;
  let dynamicMoved = false;
  let dynamicWasActive = false;
  let lastDynamicShadowMs = 0;
  const driver = createCoastalDriver(scene, groves.obstacles, renderer, {
    stepDynamic(dt, car) {
      const propImpact = groves.stepDynamic(dt, car);
      const letterStep = nameLetters.step(dt, car);
      if (propImpact > 0.05 || letterStep.dirtyShadows) dynamicMoved = true;
      return Math.max(propImpact, letterStep.impact);
    },
    resetDynamic() {
      groves.resetDynamic();
      nameLetters.reset();
      dynamicMoved = false;
      dynamicWasActive = false;
      renderer.shadowMap.needsUpdate = true;
    },
  });
  let camShake = 0;
  const target = new THREE.Vector3();
  function follow(blend: number) {
    target.copy(driver.position);
    target.y += 0.48;
    controls.target.lerp(target, blend);
    camera.position.copy(controls.target).add(offset);
    if (camShake > 0.003) {
      camera.position.x += (Math.random() - 0.5) * camShake;
      camera.position.y += (Math.random() - 0.5) * camShake * 0.6;
      camera.position.z += (Math.random() - 0.5) * camShake;
    }
    controls.update();
  }
  function reset() {
    driver.reset();
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    follow(1);
  }
  follow(1);
  let disposed = false;
  const pressed = new Set<string>();
  const input: InputState = { forward: false, backward: false, left: false, right: false, handbrake: false };
  function syncInput() {
    const active = new Set([...pressed].map(code => bindings[code] ?? code));
    for (const key of Object.keys(input) as (keyof InputState)[]) input[key] = active.has(key);
    onInput({ ...input });
  }
  function setPressed(code: string, down: boolean) {
    if (pressed.has(code) === down) return;
    if (down) pressed.add(code);
    else pressed.delete(code);
    syncInput();
  }
  function keyboard(event: KeyboardEvent) {
    const down = event.type === "keydown";
    if (down && (event.metaKey || event.ctrlKey || event.altKey)) return;
    if (down && event.code === "Space" && event.target instanceof HTMLButtonElement) return;
    if (event.code === "KeyR" && down && !event.repeat) reset();
    if ((event.code === "Enter" || event.code === "KeyE") && down && !event.repeat && activeSocial) {
      window.open(activeSocial.href, "_blank", "noopener,noreferrer");
      return;
    }
    if (!bindings[event.code]) return;
    event.preventDefault();
    setPressed(event.code, down);
  }
  function clearInput() { pressed.clear(); syncInput(); }
  function visibility() { if (document.hidden) clearInput(); }
  window.addEventListener("keydown", keyboard);
  window.addEventListener("keyup", keyboard);
  window.addEventListener("blur", clearInput);
  document.addEventListener("visibilitychange", visibility);
  void Promise.all([groves.ready, socialsPlaza.ready]).then(() => { if (!disposed) renderer.shadowMap.needsUpdate = true; });

  function resize() {
    const width = Math.max(canvas.clientWidth, 1), height = Math.max(canvas.clientHeight, 1);
    const aspect = width / height;
    const span = Math.min(62 / aspect, Math.max(19, 15 / aspect));
    camera.top = span / 2;
    camera.bottom = -camera.top;
    camera.right = camera.top * aspect;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let lastFrame = 0;
  renderer.setAnimationLoop((ms: number) => {
    const dt = lastFrame ? Math.min(0.075, (ms - lastFrame) / 1000) : 0;
    lastFrame = ms;
    if (!motion.matches) time.value = ms * 0.001;
    const { respawned, impact } = driver.update(dt, input);
    if (impact > 1.2) {
      camShake = Math.max(camShake, Math.min(0.45, impact * 0.036));
    }
    camShake *= Math.exp(-14 * dt);
    follow(respawned ? 1 : -Math.expm1(-12 * dt));
    // Move the cached shadow coverage in blocks as the car explores the island.
    const sx = Math.round(driver.position.x / 24) * 24, sz = Math.round(driver.position.z / 24) * 24;
    if (sun.target.position.x !== sx || sun.target.position.z !== sz) {
      sun.target.position.set(sx, 0, sz);
      sun.position.set(sx + 22, 36, sz + 18);
      renderer.shadowMap.needsUpdate = true;
    } else if (dynamicMoved) {
      dynamicWasActive = true;
      if (ms - lastDynamicShadowMs > 180) {
        renderer.shadowMap.needsUpdate = true;
        lastDynamicShadowMs = ms;
      }
    } else if (dynamicWasActive) {
      dynamicWasActive = false;
      renderer.shadowMap.needsUpdate = true;
    }
    dynamicMoved = false;
    const nextSocial = socialsPlaza.step(time.value, driver.position.x, driver.position.z);
    if ((nextSocial?.id ?? null) !== (activeSocial?.id ?? null)) {
      activeSocial = nextSocial;
      onSocialChange?.(activeSocial);
    }
    renderer.render(scene,camera);
  });

  return {
    ready: driver.ready, reset,
    setTouchInput: (key: keyof InputState, down: boolean) => setPressed(key, down),
    dispose() {
      disposed = true;
      renderer.setAnimationLoop(null);
      observer.disconnect();
      window.removeEventListener("keydown", keyboard);
      window.removeEventListener("keyup", keyboard);
      window.removeEventListener("blur", clearInput);
      document.removeEventListener("visibilitychange", visibility);
      controls.dispose();
      driver.dispose();
      nameLetters.dispose();
      socialsPlaza.dispose();
      heroGarden.dispose();
      groves.dispose();
      terrainField.dispose();
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      scene.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        geometries.add(node.geometry);
        for (const mat of Array.isArray(node.material) ? node.material : [node.material]) materials.add(mat);
        if (node.customDepthMaterial) materials.add(node.customDepthMaterial);
        if (node instanceof THREE.InstancedMesh) node.dispose();
      });
      for (const geo of geometries) geo.dispose();
      for (const mat of materials) mat.dispose();
      sun.shadow.dispose();
      renderer.dispose();
    }
  };
}
