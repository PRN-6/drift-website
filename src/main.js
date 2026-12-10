import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

import "./styles.css";
import { setupCarRig } from "./carRig.js";
import {
  PlayerDriftPhysics,
  ChaseDriftAI,
  resolveCarCollision,
  resolveCarObstacleCollision,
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
        float horizonBand = 1.0 - smoothstep(0.0, 0.22, abs(d.y - 0.02));
        vec3 baseSky = mix(vec3(0.45, 0.50, 0.60), vec3(0.95, 0.97, 1.0), smoothstep(0.05, 0.72, d.y));
        vec3 floorBounce = vec3(0.72, 0.75, 0.80);
        vec3 col = d.y >= 0.0 ? baseSky : floorBounce;
        col = mix(col, vec3(0.06, 0.08, 0.12), horizonBand * 0.82);

        // Smooth studio cove glow behind primary sun key azimuth
        float keyGlow = pow(max(0.0, dot(d, normalize(vec3(0.55, 0.48, 0.42)))), 14.0);
        col += vec3(1.6, 1.48, 1.32) * keyGlow;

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
    { pos: [0, 26, 0], look: [0, 0, 0], scale: [46, 5.5, 1], color: [5.5, 5.4, 5.2] },
    { pos: [11, 24, 9], look: [0, 0, 0], scale: [34, 3.2, 1], color: [4.2, 4.6, 5.2] },
    { pos: [-12, 24, -8], look: [0, 0, 0], scale: [34, 3.2, 1], color: [4.8, 4.4, 3.8] },
    // Low side-body specular sweep ribbons
    { pos: [28, 7.5, 4], look: [0, 2, 0], scale: [38, 2.2, 1], color: [3.8, 3.6, 3.3] },
    { pos: [-28, 8.0, -4], look: [0, 2, 0], scale: [38, 2.0, 1], color: [2.8, 3.5, 4.8] },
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
  const size = 256;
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
  tex.anisotropy = Math.min(maxAnisotropy, 16);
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
  const pixelRatio = Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.02;

  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

  // Scene: Full crisp white ground plane blending seamlessly into bright studio horizon
  const scene = new THREE.Scene();
  const bgColor = new THREE.Color(0xf4f6f9);
  scene.background = bgColor;
  scene.fog = new THREE.Fog(0xf4f6f9, 115, 350);
  scene.environment = createStudioEnvironment(renderer);
  scene.environmentIntensity = 1.15;

  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.2, 600);
  camera.position.set(-17.5, 19.0, -19.7);

  // MSAA HalfFloat HDR Composer -> Subtle High-Threshold Bloom -> AgX OutputPass
  const msaaSamples = Math.min(4, renderer.capabilities.maxSamples || 0);
  const hdrTarget = new THREE.WebGLRenderTarget(
    Math.max(1, Math.floor(window.innerWidth * pixelRatio)),
    Math.max(1, Math.floor(window.innerHeight * pixelRatio)),
    {
      type: THREE.HalfFloatType,
      samples: msaaSamples,
    }
  );
  const composer = new EffectComposer(renderer, hdrTarget);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(window.innerWidth, window.innerHeight);
  composer.addPass(new RenderPass(scene, camera));

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.22, // crisp lens flare on headlights, braking taillights & specular chrome highlights
    0.48,
    1.35 // safely above sunlit white studio floor radiance so floor stays razor sharp
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  const orbitControls = new OrbitControls(camera, canvas);
  orbitControls.enableDamping = true;
  orbitControls.dampingFactor = 0.07;
  orbitControls.maxPolarAngle = Math.PI * 0.485;
  orbitControls.minDistance = 3.0;
  orbitControls.maxDistance = 85.0;
  orbitControls.enabled = false;

  // Studio Three-Point Key + Hemisphere Bounce + Cool Edge Rim Light
  const hemiLight = new THREE.HemisphereLight(0xfdfeff, 0xd8dfe8, 1.25);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff6ea, 2.55);
  sunLight.position.set(22, 36, 18);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 120;
  sunLight.shadow.camera.left = -30;
  sunLight.shadow.camera.right = 30;
  sunLight.shadow.camera.top = 30;
  sunLight.shadow.camera.bottom = -30;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.018;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Subtle cool rear rim directional light to sculpt fenders, diffusers, and carbon wings
  const rimLight = new THREE.DirectionalLight(0xd9e8ff, 0.72);
  rimLight.position.set(-22, 16, -24);
  scene.add(rimLight);
  scene.add(rimLight.target);

  // Full 3D White Studio Ground Plane with subtle micro-roughness texture
  const floorRoughMap = createStudioFloorRoughnessMap(maxAnisotropy);
  const planeGeo = new THREE.PlaneGeometry(1200, 1200);
  planeGeo.rotateX(-Math.PI / 2);
  const planeMat = new THREE.MeshStandardMaterial({
    color: 0xf7f8fb,
    roughness: 0.92,
    roughnessMap: floorRoughMap,
    bumpMap: floorRoughMap,
    bumpScale: 0.006,
    metalness: 0.04,
    envMapIntensity: 0.62,
  });
  const whiteGround = new THREE.Mesh(planeGeo, planeMat);
  whiteGround.receiveShadow = true;
  whiteGround.name = "WhiteLandPlane";
  scene.add(whiteGround);

  // Crisp architectural grid lines so driving speed & drift radius feel razor sharp
  const grid = new THREE.GridHelper(960, 96, 0xcad3e0, 0xe3e8f1);
  grid.position.y = 0.004;
  grid.material.transparent = true;
  grid.material.opacity = 0.62;
  scene.add(grid);

  // Tire skid marks, volumetric shader drift smoke, and 3D Portfolio Landmarks
  const skidMarks = new SkidMarkSystem(scene, 2800);
  const smokeSystem = new DriftSmokeSystem(scene, 520);
  const portfolioWorld = createPortfolioWorld(scene);

  // Load both GT-R 3D models
  loaderStatus.textContent = "Loading 2017 LB-Works GT-R R35 & 2011 GT-R GT1 #22...";
  loaderBar.style.width = "40%";

  const gltfLoader = new GLTFLoader();
  const loadModel = (url) =>
    new Promise((resolve, reject) => gltfLoader.load(url, resolve, undefined, reject));

  const [lbGltf, gt1Gltf] = await Promise.all([
    loadModel("/models/lbworks_gtr.glb"),
    loadModel("/models/gt1_jrm22.glb"),
  ]);

  loaderBar.style.width = "85%";
  const playerRig = setupCarRig(lbGltf.scene, "LBWorks_GTR", true, maxAnisotropy);
  const chaseRig = setupCarRig(gt1Gltf.scene, "GT1_JRM22", false, maxAnisotropy);
  scene.add(playerRig.root);
  scene.add(chaseRig.root);

  // Initialize drift physics & autonomous chase AI
  const playerPhysics = new PlayerDriftPhysics();
  const chaseAI = new ChaseDriftAI();
  playerPhysics.reset(0, 0, 0);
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

  function getInput() {
    const input = {
      forward: keys.has("KeyW") || keys.has("ArrowUp"),
      backward: keys.has("KeyS") || keys.has("ArrowDown"),
      left: keys.has("KeyA") || keys.has("ArrowLeft"),
      right: keys.has("KeyD") || keys.has("ArrowRight"),
      handbrake: keys.has("Space"),
    };
    keyChips.forward?.classList.toggle("active", input.forward);
    keyChips.backward?.classList.toggle("active", input.backward);
    keyChips.left?.classList.toggle("active", input.left);
    keyChips.right?.classList.toggle("active", input.right);
    keyChips.handbrake?.classList.toggle("active", input.handbrake);
    return input;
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
    const pr = Math.min(window.devicePixelRatio, 2);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setPixelRatio(pr);
    composer.setSize(window.innerWidth, window.innerHeight);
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

  const camDesiredPos = new THREE.Vector3();
  const camDesiredLook = new THREE.Vector3();
  const smoothLook = new THREE.Vector3(0, 0.4, -2.2);
  const camYawBlend = { value: 0 };
  const tmpDelta = new THREE.Vector3();
  const sunOffset = new THREE.Vector3(22, 36, 18);
  const rimOffset = new THREE.Vector3(-22, 16, -24);
  smokeSystem.setSunDirection(sunOffset);
  let camShake = 0;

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

    // Keep shadow map frustum & rim fill locked tightly around both cars
    sunLight.target.position.copy(playerPhysics.pos);
    sunLight.position.copy(playerPhysics.pos).add(sunOffset);
    rimLight.target.position.copy(playerPhysics.pos);
    rimLight.position.copy(playerPhysics.pos).add(rimOffset);

    // Skid marks & volumetric drift smoke
    skidMarks.recordCar(playerRig, leadTel.smoke, leadTel.braking);
    skidMarks.recordCar(chaseRig, chaseTel.smoke, chaseTel.braking);
    smokeSystem.update(dt, [
      [playerRig, leadTel],
      [chaseRig, chaseTel],
    ]);

    // Smooth camera follow (blends heading + velocity direction so drifts look epic!)
    const velSpeed = playerPhysics.vel.length();
    const moveYaw = velSpeed > 3.0 ? Math.atan2(playerPhysics.vel.x, playerPhysics.vel.z) : playerPhysics.heading;
    const targetCamYaw = playerPhysics.heading + wrapAngle(moveYaw - playerPhysics.heading) * 0.55;
    camYawBlend.value = wrapAngle(
      camYawBlend.value + wrapAngle(targetCamYaw - camYawBlend.value) * Math.min(1, 5.2 * dt)
    );

    if (camMode === "orbit") {
      const anchor = tmpDelta.copy(playerPhysics.pos).setY(0.75);
      const shift = anchor.clone().sub(lastOrbitTarget);
      camera.position.add(shift);
      orbitControls.target.add(shift);
      lastOrbitTarget.copy(anchor);
      orbitControls.update();
    } else {
      const cy = camYawBlend.value;
      const fwdX = Math.sin(cy);
      const fwdZ = Math.cos(cy);
      const rightX = -Math.cos(cy);
      const rightZ = Math.sin(cy);

      if (camMode === "topdown") {
        // SimCity / Clash of Clans style 45-deg isometric overhead diorama angle
        const focusX = playerPhysics.pos.x * 0.65 + chaseAI.pos.x * 0.35 + playerPhysics.vel.x * 0.14;
        const focusZ = playerPhysics.pos.z * 0.65 + chaseAI.pos.z * 0.35 + playerPhysics.vel.z * 0.14;
        const dynHeight = 18.5 + Math.min(7.0, velSpeed * 0.18);
        const isoDist = 17.5 + Math.min(6.0, velSpeed * 0.16);
        camDesiredPos.set(focusX - isoDist, dynHeight, focusZ - isoDist);
        camDesiredLook.set(focusX, 0.5, focusZ);
      } else if (camMode === "chase") {
        // Framed behind BOTH cars so the chasing GT1 #22 and player LB-Works R35 are both visible
        camDesiredPos.set(
          playerPhysics.pos.x - fwdX * 14.5 + rightX * 2.8,
          3.9,
          playerPhysics.pos.z - fwdZ * 14.5 + rightZ * 2.8
        );
        camDesiredLook.set(
          playerPhysics.pos.x * 0.68 + chaseAI.pos.x * 0.32 + fwdX * 0.6,
          0.9,
          playerPhysics.pos.z * 0.68 + chaseAI.pos.z * 0.32 + fwdZ * 0.6
        );
      } else {
        // Wide angled side-rear camera showing both LB-Works R35 and chasing GT1 #22 side-by-side
        camDesiredPos.set(
          playerPhysics.pos.x - fwdX * 13.5 + rightX * 6.0,
          4.6,
          playerPhysics.pos.z - fwdZ * 13.5 + rightZ * 6.0
        );
        camDesiredLook.set(
          (playerPhysics.pos.x + chaseAI.pos.x) * 0.5,
          0.9,
          (playerPhysics.pos.z + chaseAI.pos.z) * 0.5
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

    // Minimal HUD readout
    telSpeed.textContent = String(playerPhysics.speedKmh);
    telSlip.textContent = Math.abs(leadTel.yawDeg).toFixed(1);
    driftBadge.textContent = playerPhysics.isDrifting
      ? "TANDEM DRIFT"
      : velSpeed > 1.5
      ? "CRUISING"
      : chaseAI.isDrifting
      ? "DONUT SHOW"
      : "READY";
    driftBadge.classList.toggle("drifting", playerPhysics.isDrifting || chaseAI.isDrifting);

    const prox = portfolioWorld.evaluateProximity(playerPhysics.pos);
    if (zonePill) {
      const targetZone = prox.activeZone || prox.nearest;
      zonePill.classList.toggle("at-zone", Boolean(prox.activeZone));
      if (zoneCode) zoneCode.textContent = `ZONE ${targetZone.code}`;
      if (zoneName) zoneName.textContent = targetZone.title;
      if (zoneDist) {
        zoneDist.textContent = prox.activeZone ? "AT LANDMARK" : `${prox.distToNearest} m ahead`;
      }
    }

    composer.render();
  }

  animate();
}

init().catch((err) => {
  console.error("Failed to initialize 3D white-plane drift arena:", err);
  const status = document.getElementById("loader-status");
  if (status) status.textContent = `Error: ${err.message}`;
});
