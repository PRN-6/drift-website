import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import "./styles.css";
import { setupCarRig } from "./carRig.js";
import {
  PlayerDriftPhysics,
  ChaseDriftAI,
  resolveCarCollision,
  resolveCarObstacleCollision,
  stepDynamicLetters,
} from "./carPhysics.js";
import { DriftSmokeSystem } from "./smokeSystem.js";
import { SkidMarkSystem } from "./skidMarks.js";
import { createPortfolioWorld } from "./portfolioWorld.js";

/**
 * Procedural HDR Automotive Studio Cyclorama Environment for crisp car paint clearcoat reflections,
 * horizon contrast lines, and glowing overhead softbox light banks.
 */
function createStudioEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const disposables = [];

  const domeGeo = new THREE.SphereGeometry(60, 48, 24);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vPos;
      void main() {
        vec3 d = normalize(vPos);

        // Clean dark horizon blocker creates razor-sharp metallic & window reflections on car flanks
        float horizonBand = 1.0 - smoothstep(0.0, 0.24, abs(d.y - 0.02));
        vec3 baseSky = mix(vec3(0.38, 0.44, 0.54), vec3(0.84, 0.88, 0.94), smoothstep(0.05, 0.72, d.y));
        vec3 floorBounce = vec3(0.60, 0.64, 0.70);
        vec3 col = d.y >= 0.0 ? baseSky : floorBounce;
        col = mix(col, vec3(0.03, 0.04, 0.06), horizonBand * 0.88);

        // Smooth studio cove glow behind primary sun key azimuth
        float keyGlow = pow(max(0.0, dot(d, normalize(vec3(0.55, 0.48, 0.42)))), 14.0);
        col += vec3(1.15, 1.08, 0.96) * keyGlow;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));
  disposables.push(domeGeo, domeMat);

  // Discrete HDR softbox strips & negative-fill blockers (car commercial showroom lighting)
  const panelGeo = new THREE.PlaneGeometry(1, 1);
  disposables.push(panelGeo);

  const panels = [
    // Overhead primary softbox array
    { pos: [0, 26, 0], look: [0, 0, 0], scale: [46, 5.2, 1], color: [3.6, 3.55, 3.45] },
    { pos: [11, 24, 9], look: [0, 0, 0], scale: [34, 3.0, 1], color: [2.9, 3.2, 3.7] },
    { pos: [-12, 24, -8], look: [0, 0, 0], scale: [34, 3.0, 1], color: [3.3, 3.0, 2.7] },
    // Low side-body specular sweep ribbons
    { pos: [28, 7.5, 4], look: [0, 2, 0], scale: [38, 2.2, 1], color: [2.8, 2.6, 2.4] },
    { pos: [-28, 8.0, -4], look: [0, 2, 0], scale: [38, 2.0, 1], color: [2.1, 2.6, 3.4] },
    // Dark negative-fill vertical cards for deep chrome/glass contrast
    { pos: [0, 6.5, 30], look: [0, 2, 0], scale: [36, 9, 1], color: [0.02, 0.025, 0.035] },
    { pos: [0, 6.5, -30], look: [0, 2, 0], scale: [36, 9, 1], color: [0.02, 0.025, 0.035] },
  ];

  for (const p of panels) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(p.color[0], p.color[1], p.color[2]),
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(panelGeo, mat);
    mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
    mesh.scale.set(p.scale[0], p.scale[1], p.scale[2]);
    mesh.lookAt(p.look[0], p.look[1], p.look[2]);
    envScene.add(mesh);
    disposables.push(mat);
  }

  const envRT = pmrem.fromScene(envScene, 0.025);
  pmrem.dispose();
  for (const d of disposables) d.dispose();
  return envRT.texture;
}

/**
 * Subtle fine-troweled seamless architectural studio floor texture (roughness & micro-bump).
 */
function createStudioFloorRoughnessMap(maxAnisotropy) {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Tileable layered trig + pseudo-grain so studio floor has subtle sheen variation without tiling seams
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const macro =
        Math.sin(u * 2 + Math.cos(v * 3)) * 0.35 +
        Math.cos(v * 2 - Math.sin(u * 4)) * 0.35 +
        Math.sin((u + v) * 5) * 0.15;
      const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const grain = hash - Math.floor(hash) - 0.5;
      const rough = THREE.MathUtils.clamp(0.76 + macro * 0.08 + grain * 0.05, 0.52, 0.94);
      const val = Math.round(rough * 255);
      const i = (y * size + x) * 4;
      data[i] = val;
      data[i + 1] = val;
      data[i + 2] = val;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(95, 95);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(maxAnisotropy, 4);
  tex.needsUpdate = true;
  return tex;
}

async function init() {
  const canvas = document.getElementById("viewport");
  const loaderEl = document.getElementById("loader");
  const loaderStatus = document.getElementById("loader-status");
  const loaderBar = document.getElementById("loader-bar");

  // Renderer with AgX filmic tone mapping (matches Blender 5.3 filmic response)
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 0.94;

  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

  // Scene: Full crisp white ground plane blending seamlessly into distant studio horizon
  const scene = new THREE.Scene();
  const bgColor = new THREE.Color(0xf4f6f9);
  scene.background = bgColor;
  scene.fog = new THREE.Fog(0xf4f6f9, 200, 480);
  scene.environment = createStudioEnvironment(renderer);
  scene.environmentIntensity = 0.88;

  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.2, 600);
  camera.position.set(-17.5, 19.0, -19.7);

  const orbitControls = new OrbitControls(camera, canvas);
  orbitControls.enableDamping = true;
  orbitControls.dampingFactor = 0.07;
  orbitControls.maxPolarAngle = Math.PI * 0.485;
  orbitControls.minDistance = 3.0;
  orbitControls.maxDistance = 85.0;
  orbitControls.enabled = false;

  // Studio Three-Point Key + Controlled Hemisphere Fill + Cool Edge Rim Light
  const hemiLight = new THREE.HemisphereLight(0xfdfeff, 0xd0d7e2, 0.62);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff8ee, 1.88);
  sunLight.position.set(22, 36, 18);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 110;
  sunLight.shadow.camera.left = -20;
  sunLight.shadow.camera.right = 20;
  sunLight.shadow.camera.top = 20;
  sunLight.shadow.camera.bottom = -20;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.02;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Subtle cool rear rim directional light to sculpt fenders, diffusers, and carbon wings
  const rimLight = new THREE.DirectionalLight(0xd9e8ff, 0.50);
  rimLight.position.set(-22, 16, -24);
  scene.add(rimLight);
  scene.add(rimLight.target);

  // Full 3D White Studio Ground Plane with subtle micro-roughness texture
  const floorRoughMap = createStudioFloorRoughnessMap(maxAnisotropy);
  const planeGeo = new THREE.PlaneGeometry(1200, 1200);
  planeGeo.rotateX(-Math.PI / 2);
  const planeMat = new THREE.MeshStandardMaterial({
    color: 0xf7f8fb,
    roughness: 0.91,
    roughnessMap: floorRoughMap,
    metalness: 0.02,
    envMapIntensity: 0.45,
  });
  const whiteGround = new THREE.Mesh(planeGeo, planeMat);
  whiteGround.receiveShadow = true;
  whiteGround.name = "WhiteLandPlane";
  scene.add(whiteGround);

  // Crisp architectural grid lines so driving speed & drift radius feel razor sharp
  const grid = new THREE.GridHelper(960, 96, 0xc3cddb, 0xdfe5ef);
  grid.position.y = 0.004;
  grid.material.transparent = true;
  grid.material.opacity = 0.72;
  scene.add(grid);

  // Tire skid marks, compact volumetric shader drift smoke, and 3D Portfolio Landmarks
  const skidMarks = new SkidMarkSystem(scene, 1600);
  const smokeSystem = new DriftSmokeSystem(scene, 140);
  const portfolioWorld = createPortfolioWorld(scene);

  // Load both GT-Rs and all 5 Race Paddock cars as full drivable rigs so any car can be swapped & driven
  loaderStatus.textContent = "Loading GT-R showcase & Race Paddock lineup...";
  loaderBar.style.width = "30%";

  const FLEET_META = {
    lbworks_gtr: {
      name: "LB-WORKS GT-R R35",
      shortTag: "LB-WORKS R35",
      badge: "WIDEBODY DRIFT",
      rigOpts: { unitScale: 100, materialMode: "lbworks", rigMode: "lbworks", yPad: 0.012 },
    },
    audi_r8c: {
      name: "AUDI R8C",
      shortTag: "AUDI R8C",
      badge: "LE MANS PROTOTYPE",
      rigOpts: { unitScale: 1, materialMode: "showroom", rigMode: "auto", yPad: 0 },
    },
    mclaren_650s: {
      name: "McLAREN 650S GT3",
      shortTag: "650S GT3",
      badge: "GT3 RACE SPEC",
      rigOpts: { unitScale: 1, materialMode: "showroom", rigMode: "auto", yPad: 0 },
    },
    porsche_992: {
      name: "PORSCHE 992 GT3 R",
      shortTag: "992 GT3 R",
      badge: "MANTHEY #91 GT3",
      rigOpts: { unitScale: 1, materialMode: "showroom", rigMode: "auto", yPad: 0 },
    },
    bmw_m4: {
      name: "BMW M4 GT3 EVO",
      shortTag: "M4 GT3 EVO",
      badge: "MOTORSPORT GT3",
      rigOpts: { unitScale: 1, materialMode: "showroom", rigMode: "auto", yPad: 0 },
    },
    redbull_rb22: {
      name: "RED BULL RB22",
      shortTag: "REDBULL RB22",
      badge: "2026 F1 CAR",
      rigOpts: { unitScale: 1, materialMode: "showroom", rigMode: "auto", yPad: 0 },
    },
  };

  const carLabelLookup = Object.fromEntries(
    Object.entries(FLEET_META).map(([id, meta]) => [id, meta.shortTag])
  );

  const gltfLoader = new GLTFLoader();
  const loadModel = (url) =>
    new Promise((resolve, reject) => gltfLoader.load(url, resolve, undefined, reject));

  const occupiedInitSlots = portfolioWorld.parkedSlots.filter((s) => Boolean(s.url && s.carId));
  let loadedCount = 0;
  const totalAssets = 2 + occupiedInitSlots.length;
  const bumpProgress = () => {
    loadedCount++;
    loaderBar.style.width = `${Math.round(30 + (loadedCount / totalAssets) * 65)}%`;
  };

  const heroPromise = Promise.all([
    loadModel("/models/lbworks_gtr.glb").then((g) => {
      bumpProgress();
      return g;
    }),
    loadModel("/models/gt1_jrm22.glb").then((g) => {
      bumpProgress();
      return g;
    }),
  ]);

  const parkedPromise = Promise.allSettled(
    occupiedInitSlots.map(async (slot) => {
      const gltf = await loadModel(slot.url);
      bumpProgress();
      return { slot, gltf };
    })
  );

  const [[lbGltf, gt1Gltf], parkedResults] = await Promise.all([heroPromise, parkedPromise]);

  const carRigs = {};
  carRigs.lbworks_gtr = setupCarRig(
    lbGltf.scene,
    "LBWorks_GTR",
    FLEET_META.lbworks_gtr.rigOpts,
    maxAnisotropy
  );
  carRigs.lbworks_gtr.root.userData.fleetCarId = "lbworks_gtr";
  scene.add(carRigs.lbworks_gtr.root);

  const chaseRig = setupCarRig(gt1Gltf.scene, "GT1_JRM22", false, maxAnisotropy);
  scene.add(chaseRig.root);

  function parkRigInSlot(rig, slot) {
    rig.root.position.set(slot.worldX, 0, slot.worldZ);
    rig.root.rotation.set(0, slot.heading, 0);
    rig.body.rotation.set(0, 0, 0);
    for (const w of Object.values(rig.wheels)) {
      if (w.steerable) w.steerPivot.rotation.y = 0;
    }
    rig.setLightsEnabled(false);
    slot.obstacle.hx = rig.size.x * 0.48;
    slot.obstacle.hz = rig.size.z * 0.48;
    slot.obstacle.active = true;
  }

  parkedResults.forEach((res, idx) => {
    if (res.status === "rejected") {
      console.error(`[Paddock] Failed to load ${occupiedInitSlots[idx]?.carId}:`, res.reason);
      return;
    }
    const { slot, gltf } = res.value;
    const meta = FLEET_META[slot.carId];
    const rig = setupCarRig(gltf.scene, slot.carId, meta.rigOpts, maxAnisotropy);
    rig.root.userData.fleetCarId = slot.carId;
    carRigs[slot.carId] = rig;
    scene.add(rig.root);
    parkRigInSlot(rig, slot);
  });

  let activeCarId = "lbworks_gtr";
  let playerRig = carRigs[activeCarId];
  playerRig.setLightsEnabled(true);
  portfolioWorld.updatePaddockFloor(carLabelLookup);

  // Initialize drift physics & autonomous chase AI
  const playerPhysics = new PlayerDriftPhysics();
  const chaseAI = new ChaseDriftAI();
  // Spawn facing Zone 01, Zone 02 Paddock (?spawn=paddock / ?spawn=parked), or Zone 03 About (?spawn=about)
  const urlParams = new URLSearchParams(window.location.search);
  const spawnZone = urlParams.get("spawn");
  if (spawnZone === "paddock") {
    const emptySlot = portfolioWorld.getEmptySlot();
    playerPhysics.reset(emptySlot.exitX, emptySlot.exitZ, emptySlot.heading + Math.PI);
  } else if (spawnZone === "parked") {
    const emptySlot = portfolioWorld.getEmptySlot();
    playerPhysics.reset(emptySlot.worldX, emptySlot.worldZ, emptySlot.heading);
  } else if (spawnZone === "about") {
    playerPhysics.reset(23, -11, Math.PI / 4);
  } else {
    playerPhysics.reset(0, 0, 0);
  }
  chaseAI.reset(playerPhysics.pos, playerPhysics.heading);

  playerRig.applyTelemetry(playerPhysics.toTelemetry(), 0.016);
  chaseRig.applyTelemetry(chaseAI.toTelemetry(), 0.016);

  loaderBar.style.width = "100%";
  loaderStatus.textContent = "Ready to drive!";
  setTimeout(() => loaderEl.classList.add("done"), 200);

  // ---------------------------------------------------------------------------
  // Keyboard Input (WASD + Arrow Keys + Space Drift + C Cam + R Reset)
  // ---------------------------------------------------------------------------

  const keys = new Set();
  const keyChips = {
    forward: document.getElementById("key-up"),
    backward: document.getElementById("key-down"),
    left: document.getElementById("key-left"),
    right: document.getElementById("key-right"),
    handbrake: document.getElementById("key-space"),
  };

  const inputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
  };
  const lastKeys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
  };

  function getInput() {
    inputState.forward = keys.has("KeyW") || keys.has("ArrowUp");
    inputState.backward = keys.has("KeyS") || keys.has("ArrowDown");
    inputState.left = keys.has("KeyA") || keys.has("ArrowLeft");
    inputState.right = keys.has("KeyD") || keys.has("ArrowRight");
    inputState.handbrake = keys.has("Space");
    if (inputState.forward !== lastKeys.forward) {
      lastKeys.forward = inputState.forward;
      keyChips.forward?.classList.toggle("active", inputState.forward);
    }
    if (inputState.backward !== lastKeys.backward) {
      lastKeys.backward = inputState.backward;
      keyChips.backward?.classList.toggle("active", inputState.backward);
    }
    if (inputState.left !== lastKeys.left) {
      lastKeys.left = inputState.left;
      keyChips.left?.classList.toggle("active", inputState.left);
    }
    if (inputState.right !== lastKeys.right) {
      lastKeys.right = inputState.right;
      keyChips.right?.classList.toggle("active", inputState.right);
    }
    if (inputState.handbrake !== lastKeys.handbrake) {
      lastKeys.handbrake = inputState.handbrake;
      keyChips.handbrake?.classList.toggle("active", inputState.handbrake);
    }
    return inputState;
  }

  let camMode = "topdown"; // topdown | chase | tandem | orbit
  const camButtons = Array.from(document.querySelectorAll(".cam-pill"));
  const camOrder = ["topdown", "chase", "tandem", "orbit"];
  const lastOrbitTarget = new THREE.Vector3();

  function setCameraMode(mode) {
    camMode = mode;
    camButtons.forEach((b) => b.classList.toggle("active", b.dataset.cam === mode));
    const targetFov = mode === "topdown" ? 36 : 46;
    if (camera.fov !== targetFov) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
    const isOrbit = mode === "orbit";
    orbitControls.enabled = isOrbit;
    if (isOrbit) {
      lastOrbitTarget.copy(playerPhysics.pos).setY(0.75);
      orbitControls.target.copy(lastOrbitTarget);
      camera.position.copy(lastOrbitTarget).add(new THREE.Vector3(6.5, 2.8, -8.5));
      orbitControls.update();
    }
  }

  function resetArena() {
    playerPhysics.reset(0, 0, 0);
    chaseAI.reset(playerPhysics.pos, playerPhysics.heading);
    portfolioWorld.resetLetters();
    skidMarks.clear();
    smokeSystem.clear();
  }

  camButtons.forEach((btn) => btn.addEventListener("click", () => setCameraMode(btn.dataset.cam)));
  document.getElementById("btn-reset")?.addEventListener("click", resetArena);
  document.getElementById("btn-clear")?.addEventListener("click", () => skidMarks.clear());

  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    keys.add(e.code);
    if (e.code === "KeyR") resetArena();
    else if (e.code === "KeyC") {
      const idx = (camOrder.indexOf(camMode) + 1) % camOrder.length;
      setCameraMode(camOrder[idx]);
    } else if (e.key === "1") setCameraMode("topdown");
    else if (e.key === "2") setCameraMode("chase");
    else if (e.key === "3") setCameraMode("tandem");
    else if (e.key === "4") setCameraMode("orbit");
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  window.addEventListener("blur", () => keys.clear());

  window.addEventListener("resize", () => {
    const pr = Math.min(window.devicePixelRatio || 1, 1.5);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pr);
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // ---------------------------------------------------------------------------
  // Main Loop
  // ---------------------------------------------------------------------------

  const clock = new THREE.Clock();
  const telSpeed = document.getElementById("tel-speed");
  const telSlip = document.getElementById("tel-slip");
  const driftBadge = document.getElementById("drift-badge");
  const zonePill = document.getElementById("zone-pill");
  const zoneCode = document.getElementById("zone-code");
  const zoneName = document.getElementById("zone-name");
  const zoneDist = document.getElementById("zone-dist");
  const aboutPanel = document.getElementById("about-panel");
  const aboutCloseBtn = document.getElementById("about-close");
  const sayHiBtn = document.getElementById("btn-say-hi");
  const sayHiCount = document.getElementById("sayhi-count");

  const brandSub = document.getElementById("brand-sub");
  const garagePanel = document.getElementById("garage-panel");
  const garageCloseBtn = document.getElementById("garage-close");
  const garageNote = document.getElementById("garage-parked-note");
  const garageList = document.getElementById("garage-list");
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  let garageDismissed = false;
  let lastGarageVisible = false;
  let lastGarageSignature = "";
  let currentInOpenBay = false;

  function renderGarageSelector() {
    if (!garageList) return;
    const emptySlot = portfolioWorld.getEmptySlot();
    const activeMeta = FLEET_META[activeCarId];
    if (garageNote && activeMeta) {
      garageNote.textContent = `Keeping ${activeMeta.shortTag} in Bay ${emptySlot.bayNum} · Pick any parked car below or click on its bay`;
    }
    garageList.innerHTML = "";
    for (const slot of portfolioWorld.parkedSlots) {
      if (!slot.carId || !carRigs[slot.carId]) continue;
      const meta = FLEET_META[slot.carId];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "garage-card";
      btn.dataset.slotIndex = String(slot.slotIndex);
      btn.dataset.carId = slot.carId;
      btn.innerHTML = `
        <span class="garage-card-main">
          <span class="garage-bay-tag">BAY ${slot.bayNum}</span>
          <span class="garage-car-info">
            <span class="garage-car-name">${meta.name}</span>
            <span class="garage-car-badge">${meta.badge}</span>
          </span>
        </span>
        <span class="garage-drive-cta">DRIVE &rarr;</span>
      `;
      btn.addEventListener("click", () => swapToSlot(slot));
      garageList.appendChild(btn);
    }
  }

  function swapToSlot(targetSlot) {
    if (!targetSlot || !targetSlot.carId || !carRigs[targetSlot.carId]) return;
    const openSlot = portfolioWorld.getEmptySlot();

    // 1. Park the previously driven car cleanly inside the open parking bay
    const oldRig = playerRig;
    const oldCarId = activeCarId;
    openSlot.carId = oldCarId;
    parkRigInSlot(oldRig, openSlot);

    // 2. Claim the selected car and spawn it on the front pit apron ready to drive
    const newCarId = targetSlot.carId;
    const newRig = carRigs[newCarId];
    targetSlot.carId = null;
    targetSlot.obstacle.active = false;

    activeCarId = newCarId;
    playerRig = newRig;
    playerRig.setLightsEnabled(true);
    carPairs[0][0] = playerRig;

    playerPhysics.reset(targetSlot.exitX, targetSlot.exitZ, targetSlot.heading);
    playerRig.applyTelemetry(playerPhysics.toTelemetry(), 0.016);
    portfolioWorld.updatePaddockFloor(carLabelLookup);

    if (brandSub) {
      brandSub.textContent = `Driving: ${FLEET_META[activeCarId].shortTag} · Chase GT1 orbits when idle`;
    }

    garageDismissed = false;
    lastGarageVisible = false;
    lastGarageSignature = "";
    garagePanel?.classList.remove("visible");
    garagePanel?.setAttribute("aria-hidden", "true");
    canvas.style.cursor = "";
  }

  garageCloseBtn?.addEventListener("click", () => {
    garageDismissed = true;
    lastGarageVisible = false;
    garagePanel?.classList.remove("visible");
    garagePanel?.setAttribute("aria-hidden", "true");
  });

  function pickParkedCarAtEvent(e) {
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const parkedRoots = portfolioWorld.parkedSlots
      .filter((s) => s.carId && carRigs[s.carId])
      .map((s) => carRigs[s.carId].root);
    if (parkedRoots.length === 0) return null;
    const hits = raycaster.intersectObjects(parkedRoots, true);
    if (hits.length === 0) return null;
    let obj = hits[0].object;
    while (obj && !obj.userData.fleetCarId) obj = obj.parent;
    const clickedCarId = obj?.userData?.fleetCarId;
    return clickedCarId ? portfolioWorld.parkedSlots.find((s) => s.carId === clickedCarId) || null : null;
  }

  let hoverCheckAt = 0;
  canvas.addEventListener("pointermove", (e) => {
    if (!currentInOpenBay) {
      if (canvas.style.cursor) canvas.style.cursor = "";
      return;
    }
    const now = performance.now();
    if (now - hoverCheckAt < 65) return;
    hoverCheckAt = now;
    canvas.style.cursor = pickParkedCarAtEvent(e) ? "pointer" : "";
  });

  canvas.addEventListener("click", (e) => {
    if (!currentInOpenBay) return;
    const slot = pickParkedCarAtEvent(e);
    if (slot) swapToSlot(slot);
  });

  let aboutDismissed = false;
  let lastAboutVisible = false;
  aboutCloseBtn?.addEventListener("click", () => {
    aboutDismissed = true;
    lastAboutVisible = false;
    aboutPanel?.classList.remove("visible");
    aboutPanel?.setAttribute("aria-hidden", "true");
  });

  if (sayHiBtn && sayHiCount) {
    let hiGiven = false;
    sayHiBtn.addEventListener("click", () => {
      if (hiGiven) return;
      hiGiven = true;
      sayHiCount.textContent = "119";
      sayHiBtn.textContent = "[SAID HI]";
      sayHiBtn.classList.add("said");
      portfolioWorld.setAboutSaidHi(true);
    });
  }

  const camDesiredPos = new THREE.Vector3();
  const camDesiredLook = new THREE.Vector3();
  const smoothLook = new THREE.Vector3(0, 0.4, -2.2);
  const camYawBlend = { value: 0 };
  const tmpDelta = new THREE.Vector3();
  const tmpShift = new THREE.Vector3();
  const shadowMid = new THREE.Vector3();
  const sunOffset = new THREE.Vector3(22, 36, 18);
  const rimOffset = new THREE.Vector3(-22, 16, -24);
  smokeSystem.setSunDirection(sunOffset);
  let camShake = 0;

  let lastSpeedStr = "";
  let lastSlipStr = "";
  let lastBadgeStr = "";
  let lastDriftingFlag = false;
  let lastAtZoneFlag = false;
  let lastZoneCodeStr = "";
  let lastZoneNameStr = "";
  let lastZoneDistStr = "";

  const carPairs = [
    [playerRig, null],
    [chaseRig, null],
  ];
  const simCars = [playerPhysics, chaseAI];

  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);

    const input = getInput();
    playerPhysics.update(dt, input);
    chaseAI.update(dt, playerPhysics, portfolioWorld.obstacles);
    let impact = resolveCarCollision(playerPhysics, chaseAI);
    const { playerImpact } = stepDynamicLetters(dt, portfolioWorld.letters, simCars);
    impact = Math.max(impact, playerImpact);
    for (const obs of portfolioWorld.obstacles) {
      impact = Math.max(impact, resolveCarObstacleCollision(playerPhysics, obs));
      resolveCarObstacleCollision(chaseAI, obs);
    }
    if (impact > 1.2) {
      camShake = Math.min(0.42, camShake + impact * 0.018);
    }
    camShake *= Math.exp(-10.0 * dt);

    const leadTel = playerPhysics.toTelemetry();
    const chaseTel = chaseAI.toTelemetry();
    playerRig.applyTelemetry(leadTel, dt);
    chaseRig.applyTelemetry(chaseTel, dt);

    // Center shadow frustum halfway between both cars so crisp 1024px shadow box always frames both
    shadowMid.copy(playerPhysics.pos).add(chaseAI.pos).multiplyScalar(0.5);
    sunLight.target.position.copy(shadowMid);
    sunLight.position.copy(shadowMid).add(sunOffset);
    rimLight.target.position.copy(shadowMid);
    rimLight.position.copy(shadowMid).add(rimOffset);

    // Skid marks & volumetric drift smoke
    skidMarks.recordCar(playerRig, leadTel.smoke, leadTel.braking);
    skidMarks.recordCar(chaseRig, chaseTel.smoke, chaseTel.braking);
    carPairs[0][1] = leadTel;
    carPairs[1][1] = chaseTel;
    smokeSystem.update(dt, carPairs);

    // Smooth camera follow (blends heading + velocity direction so drifts look epic!)
    const velSpeed = playerPhysics.vel.length();
    const moveYaw = velSpeed > 3.0 ? Math.atan2(playerPhysics.vel.x, playerPhysics.vel.z) : playerPhysics.heading;
    const targetCamYaw = playerPhysics.heading + wrapAngle(moveYaw - playerPhysics.heading) * 0.55;
    camYawBlend.value = wrapAngle(
      camYawBlend.value + wrapAngle(targetCamYaw - camYawBlend.value) * Math.min(1, 5.2 * dt)
    );

    if (camMode === "orbit") {
      const anchor = tmpDelta.copy(playerPhysics.pos).setY(0.75);
      tmpShift.copy(anchor).sub(lastOrbitTarget);
      camera.position.add(tmpShift);
      orbitControls.target.add(tmpShift);
      lastOrbitTarget.copy(anchor);
      orbitControls.update();
    } else {
      const cy = camYawBlend.value;
      const fwdX = Math.sin(cy);
      const fwdZ = Math.cos(cy);
      const rightX = -Math.cos(cy);
      const rightZ = Math.sin(cy);

      if (camMode === "topdown") {
        // SimCity / Clash of Clans style 45-deg isometric overhead diorama angle following main car only
        const focusX = playerPhysics.pos.x + playerPhysics.vel.x * 0.16;
        const focusZ = playerPhysics.pos.z + playerPhysics.vel.z * 0.16;
        const dynHeight = 18.5 + Math.min(7.0, velSpeed * 0.18);
        const isoDist = 17.5 + Math.min(6.0, velSpeed * 0.16);
        camDesiredPos.set(focusX - isoDist, dynHeight, focusZ - isoDist);
        camDesiredLook.set(focusX, 0.5, focusZ);
      } else if (camMode === "chase") {
        // Dynamic chase camera locked onto the main player car only
        camDesiredPos.set(
          playerPhysics.pos.x - fwdX * 10.5 + rightX * 1.4,
          3.4,
          playerPhysics.pos.z - fwdZ * 10.5 + rightZ * 1.4
        );
        camDesiredLook.set(
          playerPhysics.pos.x + fwdX * 2.5,
          0.9,
          playerPhysics.pos.z + fwdZ * 2.5
        );
      } else {
        // Wide angled 3/4 drift camera locked onto the main player car only
        camDesiredPos.set(
          playerPhysics.pos.x - fwdX * 12.0 + rightX * 5.2,
          4.4,
          playerPhysics.pos.z - fwdZ * 12.0 + rightZ * 5.2
        );
        camDesiredLook.set(
          playerPhysics.pos.x + fwdX * 1.5,
          0.9,
          playerPhysics.pos.z + fwdZ * 1.5
        );
      }

      camera.position.lerp(camDesiredPos, Math.min(1, 7.0 * dt));
      smoothLook.lerp(camDesiredLook, Math.min(1, 9.0 * dt));
      if (camShake > 0.002) {
        camera.position.x += (Math.random() - 0.5) * camShake;
        camera.position.y += (Math.random() - 0.5) * camShake * 0.6;
        camera.position.z += (Math.random() - 0.5) * camShake;
      }
      camera.lookAt(smoothLook);
    }

    // Minimal HUD readout (dirty-checked to prevent 60Hz DOM reflows)
    const speedStr = String(playerPhysics.speedKmh);
    if (speedStr !== lastSpeedStr) {
      lastSpeedStr = speedStr;
      telSpeed.textContent = speedStr;
    }
    const slipStr = Math.abs(leadTel.yawDeg).toFixed(1);
    if (slipStr !== lastSlipStr) {
      lastSlipStr = slipStr;
      telSlip.textContent = slipStr;
    }
    const badgeStr = playerPhysics.isDrifting
      ? "TANDEM DRIFT"
      : velSpeed > 1.5
      ? "CRUISING"
      : chaseAI.isDrifting
      ? chaseAI.showLabel || "DRIFT SHOW"
      : "READY";
    if (badgeStr !== lastBadgeStr) {
      lastBadgeStr = badgeStr;
      driftBadge.textContent = badgeStr;
    }
    const driftingFlag = Boolean(playerPhysics.isDrifting || chaseAI.isDrifting);
    if (driftingFlag !== lastDriftingFlag) {
      lastDriftingFlag = driftingFlag;
      driftBadge.classList.toggle("drifting", driftingFlag);
    }

    const prox = portfolioWorld.evaluateProximity(playerPhysics.pos);
    const emptySlot = portfolioWorld.getEmptySlot();
    const distToOpenBay = Math.hypot(
      playerPhysics.pos.x - emptySlot.worldX,
      playerPhysics.pos.z - emptySlot.worldZ
    );
    const inOpenBay = distToOpenBay <= 2.75 && playerPhysics.speedKmh <= 12;
    currentInOpenBay = inOpenBay;
    portfolioWorld.pulsePaddockHighlight(clock.elapsedTime, inOpenBay);

    if (!inOpenBay) {
      garageDismissed = false;
      if (lastGarageVisible) {
        lastGarageVisible = false;
        garagePanel?.classList.remove("visible");
        garagePanel?.setAttribute("aria-hidden", "true");
        if (canvas.style.cursor) canvas.style.cursor = "";
      }
    } else if (!garageDismissed) {
      const sig = `${activeCarId}|${emptySlot.slotIndex}`;
      if (sig !== lastGarageSignature) {
        lastGarageSignature = sig;
        renderGarageSelector();
      }
      if (!lastGarageVisible) {
        lastGarageVisible = true;
        garagePanel?.classList.add("visible");
        garagePanel?.setAttribute("aria-hidden", "false");
      }
    }

    if (zonePill) {
      const targetZone = prox.activeZone || prox.nearest;
      const atZoneFlag = Boolean(prox.activeZone);
      if (atZoneFlag !== lastAtZoneFlag) {
        lastAtZoneFlag = atZoneFlag;
        zonePill.classList.toggle("at-zone", atZoneFlag);
      }
      const codeStr = `ZONE ${targetZone.code}`;
      if (zoneCode && codeStr !== lastZoneCodeStr) {
        lastZoneCodeStr = codeStr;
        zoneCode.textContent = codeStr;
      }
      if (zoneName && targetZone.title !== lastZoneNameStr) {
        lastZoneNameStr = targetZone.title;
        zoneName.textContent = targetZone.title;
      }
      const distStr = atZoneFlag
        ? prox.activeZone.id === "paddock"
          ? inOpenBay
            ? "SELECT A CAR"
            : "PARK IN OPEN BAY"
          : "AT LANDMARK"
        : `${prox.distToNearest} m ahead`;
      if (zoneDist && distStr !== lastZoneDistStr) {
        lastZoneDistStr = distStr;
        zoneDist.textContent = distStr;
      }
      const inAboutZone = prox.activeZone?.id === "about";
      if (!inAboutZone) {
        aboutDismissed = false;
      }
      const shouldShowAbout = inAboutZone && !aboutDismissed;
      if (aboutPanel && shouldShowAbout !== lastAboutVisible) {
        lastAboutVisible = shouldShowAbout;
        aboutPanel.classList.toggle("visible", shouldShowAbout);
        aboutPanel.setAttribute("aria-hidden", String(!shouldShowAbout));
      }
    }

    renderer.render(scene, camera);
  }

  animate();
}

init().catch((err) => {
  console.error("Failed to initialize 3D white-plane drift arena:", err);
  const status = document.getElementById("loader-status");
  if (status) status.textContent = `Error: ${err.message}`;
});
