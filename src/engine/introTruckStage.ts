import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { CarRig, CarTelemetry } from "../types/arena.ts";
import { setupCarRig } from "./carRig.ts";
import { createStudioEnvironment } from "./createStudioEnvironment.ts";

export interface IntroTruckStageController {
  ready: Promise<void>;
  launchDive: () => void;
  setPointerTilt: (nx: number, ny: number) => void;
  dispose: () => void;
}

/** Renders the #28 Toyota T100 Rally Truck on a dark orbital telemetry stage before diving into the island. */
export function createIntroTruckStage(canvas: HTMLCanvasElement): IntroTruckStageController {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 80);
  camera.position.set(0, 2.05, 6.85);
  camera.lookAt(0, 0.48, 0);

  const reflections = createStudioEnvironment(renderer);
  scene.add(new THREE.HemisphereLight(0xd9e0ff, 0x261d3a, 1.55));
  const keyLight = new THREE.DirectionalLight(0xfff0d6, 2.55);
  keyLight.position.set(5.5, 8.5, 6.0);
  const rimViolet = new THREE.DirectionalLight(0xa385ff, 2.1);
  rimViolet.position.set(-6.0, 4.5, -5.0);
  const rimCyan = new THREE.DirectionalLight(0x5ae2ff, 1.35);
  rimCyan.position.set(4.5, 2.5, -6.5);
  const underGlow = new THREE.PointLight(0xffb547, 2.6, 10, 1.6);
  underGlow.position.set(0, -1.2, 1.2);
  scene.add(keyLight, rimViolet, rimCyan, underGlow);

  const truckPivot = new THREE.Group();
  truckPivot.position.set(0, -0.18, 0);
  scene.add(truckPivot);

  let disposed = false;
  let rig: CarRig | null = null;
  let pointerX = 0;
  let pointerY = 0;
  let smoothPx = 0;
  let smoothPy = 0;
  let diving = false;
  let diveProgress = 0;
  let wheelSpinDist = 0;
  const idleYaw = -0.82;
  let yaw = idleYaw;
  let orbitTime = 0;

  const quatHelper = new THREE.Quaternion();
  const eulerHelper = new THREE.Euler(0, 0, 0, "YXZ");
  const telemetry: CarTelemetry = {
    pos: [0, 0, 0],
    vel: [0, 0, 0],
    heading: 0,
    speedKmh: 0,
    quat: [0, 0, 0, 1],
    yawDeg: 0,
    steerRad: 0,
    spinDist: 0,
    rollRad: 0,
    pitchRad: 0,
    smoke: 0,
    braking: false,
    airborne: false,
  };

  const ready = new GLTFLoader().loadAsync("/models/toyota_t100_28_race.glb").then(({ scene: model }) => {
    if (disposed) return;
    rig = setupCarRig(
      model,
      "Intro_Toyota_T100_Rally",
      { unitScale: 1.06, materialMode: "showroom", rigMode: "t100", yPad: 0 },
      renderer.capabilities.getMaxAnisotropy()
    );
    const removeList: THREE.Object3D[] = [];
    rig.root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.geometry.type === "PlaneGeometry" && obj.position.y < 0.25) {
        removeList.push(obj);
        return;
      }
      for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
        if (mat instanceof THREE.MeshStandardMaterial) mat.envMap = reflections;
      }
    });
    for (const obj of removeList) obj.parent?.remove(obj);
    rig.setCastShadow(false);
    rig.setLightsEnabled(true);
    truckPivot.add(rig.root);
    rig.applyTelemetry(telemetry);
  });

  function resize() {
    const w = Math.max(canvas.clientWidth, 1);
    const h = Math.max(canvas.clientHeight, 1);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let lastMs = 0;

  renderer.setAnimationLoop((ms) => {
    const dt = lastMs ? Math.min(0.05, (ms - lastMs) / 1000) : 0.016;
    lastMs = ms;

    smoothPx += (pointerX - smoothPx) * Math.min(1, dt * 6);
    smoothPy += (pointerY - smoothPy) * Math.min(1, dt * 6);

    // Keep the entire truck unclipped even in tall/narrow center columns or portrait viewports
    const fitScale = Math.max(1, 1.16 / Math.max(camera.aspect, 0.52));
    const idleZ = 7.45 * fitScale;
    const idleY = 2.05 * Math.sqrt(fitScale);

    if (diving) {
      diveProgress = motion.matches ? 1 : Math.min(1, diveProgress + dt / 0.56);
      const e = diveProgress * diveProgress * (3 - 2 * diveProgress);
      camera.position.set(0, THREE.MathUtils.lerp(idleY, 6.2, e), THREE.MathUtils.lerp(idleZ, 2.1, e));
      camera.fov = THREE.MathUtils.lerp(35, 54, e);
      camera.updateProjectionMatrix();
      camera.lookAt(0, THREE.MathUtils.lerp(0.42, -0.35, e), 0);
      wheelSpinDist += dt * 14.0;
    } else {
      camera.position.set(smoothPx * 0.22, idleY + smoothPy * 0.14, idleZ);
      camera.lookAt(0, 0.42, 0);
    }

    if (!diving) {
      orbitTime = motion.matches ? 0 : orbitTime + dt;
      yaw = idleYaw + 0.22 * Math.sin(orbitTime * 0.7);
    } else if (!motion.matches) {
      yaw += dt * 1.4;
      wheelSpinDist += dt * 12.0;
    }

    if (rig) {
      const hoverY = 0.055 * Math.sin(orbitTime * 1.5) - diveProgress * 1.1;
      const pitch = diving ? -diveProgress * 0.42 : 0.03;
      const roll = smoothPx * 0.025;
      eulerHelper.set(pitch, yaw + smoothPx * 0.12, roll);
      quatHelper.setFromEuler(eulerHelper);
      telemetry.pos[1] = hoverY;
      telemetry.quat[0] = quatHelper.x;
      telemetry.quat[1] = quatHelper.y;
      telemetry.quat[2] = quatHelper.z;
      telemetry.quat[3] = quatHelper.w;
      telemetry.spinDist = wheelSpinDist;
      telemetry.steerRad = diving ? 0 : 0.18;
      rig.applyTelemetry(telemetry);
    }

    renderer.render(scene, camera);
  });

  return {
    ready,
    launchDive() {
      diving = true;
    },
    setPointerTilt(nx: number, ny: number) {
      pointerX = THREE.MathUtils.clamp(nx, -1, 1);
      pointerY = THREE.MathUtils.clamp(ny, -1, 1);
    },
    dispose() {
      disposed = true;
      renderer.setAnimationLoop(null);
      observer.disconnect();
      if (rig) {
        rig.root.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          obj.geometry.dispose();
          for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
            for (const val of Object.values(mat)) {
              if (val instanceof THREE.Texture) val.dispose();
            }
            mat.dispose();
          }
        });
      }
      reflections.dispose();
      renderer.dispose();
    },
  };
}
