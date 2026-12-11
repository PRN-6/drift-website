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
  camera.position.set(0, 2.85, 8.75);
  camera.lookAt(0, 0.52, 0);

  const reflections = createStudioEnvironment(renderer);
  scene.add(new THREE.HemisphereLight(0xd9e0ff, 0x261d3a, 1.45));
  const keyLight = new THREE.DirectionalLight(0xfff0d6, 2.45);
  keyLight.position.set(5.5, 8.5, 6.0);
  const rimViolet = new THREE.DirectionalLight(0xa385ff, 2.1);
  rimViolet.position.set(-6.0, 4.5, -5.0);
  const rimCyan = new THREE.DirectionalLight(0x5ae2ff, 1.35);
  rimCyan.position.set(4.5, 2.5, -6.5);
  const underGlow = new THREE.PointLight(0xffb547, 2.8, 10, 1.6);
  underGlow.position.set(0, -1.2, 1.2);
  scene.add(keyLight, rimViolet, rimCyan, underGlow);

  const orbitalGroup = new THREE.Group();
  orbitalGroup.position.set(0, 0.58, 0);
  scene.add(orbitalGroup);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const orbitRings: Array<{ mesh: THREE.Mesh; speedY: number; speedZ: number }> = [];

  // Glowing fiber-optic orbital arcs circling the central rally truck cleanly inside the frame
  const arcConfigs = [
    { radius: 2.55, tiltX: 0.42, tiltZ: -0.32, start: 0.2, arc: Math.PI * 1.45, tube: 0.022, color: 0xb08cff, sy: 0.55, sz: 0.14 },
    { radius: 2.70, tiltX: -0.52, tiltZ: 0.28, start: 1.4, arc: Math.PI * 1.25, tube: 0.02, color: 0x58dcff, sy: -0.68, sz: -0.18 },
    { radius: 2.40, tiltX: 0.92, tiltZ: 0.45, start: 2.8, arc: Math.PI * 1.15, tube: 0.018, color: 0xff7048, sy: 0.78, sz: 0.22 },
    { radius: 2.84, tiltX: -0.24, tiltZ: -0.68, start: 0.6, arc: Math.PI * 1.55, tube: 0.016, color: 0xffd770, sy: -0.42, sz: 0.1 },
  ];
  for (const cfg of arcConfigs) {
    const pts: THREE.Vector3[] = [];
    const steps = 42;
    for (let i = 0; i <= steps; i++) {
      const a = cfg.start + (i / steps) * cfg.arc;
      pts.push(new THREE.Vector3(Math.cos(a) * cfg.radius, 0, Math.sin(a) * cfg.radius));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 44, cfg.tube, 6, false);
    const mat = new THREE.MeshBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.85 });
    geometries.push(tubeGeo);
    materials.push(mat);
    const mesh = new THREE.Mesh(tubeGeo, mat);
    mesh.rotation.set(cfg.tiltX, 0, cfg.tiltZ);
    orbitalGroup.add(mesh);
    orbitRings.push({ mesh, speedY: cfg.sy, speedZ: cfg.sz });
  }

  // Faint equatorial latitude circle and orbiting speed sparks
  const eqGeo = new THREE.TorusGeometry(2.65, 0.009, 6, 72);
  eqGeo.rotateX(Math.PI / 2 - 0.18);
  const eqMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16 });
  geometries.push(eqGeo);
  materials.push(eqMat);
  const eqMesh = new THREE.Mesh(eqGeo, eqMat);
  orbitalGroup.add(eqMesh);

  const sparkPositions = new Float32Array(72 * 3);
  for (let i = 0; i < 72; i++) {
    const theta = (i * 2.39996) % (Math.PI * 2);
    const phi = Math.acos(1 - 2 * ((i + 0.5) / 72));
    const r = 2.6 + (i % 5) * 0.22;
    sparkPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    sparkPositions[i * 3 + 1] = r * Math.cos(phi) * 0.68;
    sparkPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPositions, 3));
  const sparkMat = new THREE.PointsMaterial({ color: 0xd9c6ff, size: 0.055, transparent: true, opacity: 0.72 });
  geometries.push(sparkGeo);
  materials.push(sparkMat);
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  orbitalGroup.add(sparks);

  const truckPivot = new THREE.Group();
  truckPivot.position.set(0, -0.35, 0);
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
  let yaw = -0.65;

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
      { unitScale: 0.9, materialMode: "showroom", rigMode: "t100", yPad: 0 },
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
    const t = ms * 0.001;

    smoothPx += (pointerX - smoothPx) * Math.min(1, dt * 6);
    smoothPy += (pointerY - smoothPy) * Math.min(1, dt * 6);

    if (diving) {
      diveProgress = motion.matches ? 1 : Math.min(1, diveProgress + dt / 0.56);
      const e = diveProgress * diveProgress * (3 - 2 * diveProgress);
      camera.position.set(0, THREE.MathUtils.lerp(2.85, 6.4, e), THREE.MathUtils.lerp(8.75, 2.3, e));
      camera.fov = THREE.MathUtils.lerp(35, 54, e);
      camera.updateProjectionMatrix();
      camera.lookAt(0, THREE.MathUtils.lerp(0.52, -0.3, e), 0);
      wheelSpinDist += dt * 14.0;
    } else {
      camera.position.set(smoothPx * 0.45, 2.85 + smoothPy * 0.25, 8.75);
      camera.lookAt(0, 0.52, 0);
    }

    if (!motion.matches) {
      yaw += dt * (diving ? 1.8 : 0.55);
      wheelSpinDist += dt * (diving ? 12.0 : 2.6);
      for (const ring of orbitRings) {
        ring.mesh.rotation.y += ring.speedY * dt;
        ring.mesh.rotation.z += ring.speedZ * dt * 0.35;
      }
      sparks.rotation.y -= dt * 0.22;
      eqMesh.rotation.y += dt * 0.15;
    }

    if (rig) {
      const hoverY = motion.matches ? 0 : Math.sin(t * 2.1) * 0.11 - (diving ? diveProgress * 1.1 : 0);
      const pitch = motion.matches ? 0.04 : Math.sin(t * 1.4) * 0.035 + (diving ? -diveProgress * 0.42 : 0.04);
      const roll = motion.matches ? 0 : Math.cos(t * 1.7) * 0.03 + smoothPx * 0.04;
      eulerHelper.set(pitch, yaw + smoothPx * 0.22, roll);
      quatHelper.setFromEuler(eulerHelper);
      telemetry.pos[1] = hoverY;
      telemetry.quat[0] = quatHelper.x;
      telemetry.quat[1] = quatHelper.y;
      telemetry.quat[2] = quatHelper.z;
      telemetry.quat[3] = quatHelper.w;
      telemetry.spinDist = wheelSpinDist;
      telemetry.steerRad = Math.sin(t * 1.1) * 0.14;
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
      for (const geo of geometries) geo.dispose();
      for (const mat of materials) mat.dispose();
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
