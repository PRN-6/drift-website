import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import "./styles.css";
import { setupCarRig } from "./carRig.js";
import { PlayerDriftPhysics, ChaseDriftAI, resolveCarCollision } from "./carPhysics.js";
import { DriftSmokeSystem } from "./smokeSystem.js";
import { SkidMarkSystem } from "./skidMarks.js";

function createStudioEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  // Bright minimalist studio dome for crisp automotive clearcoat reflections
  const domeGeo = new THREE.SphereGeometry(60, 32, 16);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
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
        vec3 floorCol = vec3(0.92, 0.93, 0.96);
        vec3 horizonCol = vec3(0.99, 0.99, 1.00);
        vec3 zenithCol = vec3(0.84, 0.88, 0.95);
        vec3 col = d.y >= 0.0
          ? mix(horizonCol, zenithCol, pow(d.y, 0.65))
          : mix(horizonCol, floorCol, clamp(-d.y * 2.0, 0.0, 1.0));
        // Soft overhead studio light strips for sleek car body highlights
        float strip1 = smoothstep(0.92, 0.985, abs(d.y * 0.7 + d.x * 0.5));
        col += vec3(0.45) * strip1;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));
  const envRT = pmrem.fromScene(envScene, 0.03);
  pmrem.dispose();
  return envRT.texture;
}

async function init() {
  const canvas = document.getElementById("viewport");
  const loaderEl = document.getElementById("loader");
  const loaderStatus = document.getElementById("loader-status");
  const loaderBar = document.getElementById("loader-bar");

  // Renderer
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  // Scene: Full crisp white ground plane blending seamlessly into bright studio horizon
  const scene = new THREE.Scene();
  const bgColor = new THREE.Color(0xf4f6f9);
  scene.background = bgColor;
  scene.fog = new THREE.Fog(0xf4f6f9, 110, 340);
  scene.environment = createStudioEnvironment(renderer);

  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.2, 600);
  camera.position.set(-17.5, 19.0, -19.7);

  const orbitControls = new OrbitControls(camera, canvas);
  orbitControls.enableDamping = true;
  orbitControls.dampingFactor = 0.07;
  orbitControls.maxPolarAngle = Math.PI * 0.485;
  orbitControls.minDistance = 3.0;
  orbitControls.maxDistance = 85.0;
  orbitControls.enabled = false;

  // Studio Lights
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0xe4e8f0, 1.35);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff9f0, 2.4);
  sunLight.position.set(22, 38, 18);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 140;
  sunLight.shadow.camera.left = -32;
  sunLight.shadow.camera.right = 32;
  sunLight.shadow.camera.top = 32;
  sunLight.shadow.camera.bottom = -32;
  sunLight.shadow.bias = -0.0004;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Full 3D White Land Plane
  const planeGeo = new THREE.PlaneGeometry(1200, 1200);
  planeGeo.rotateX(-Math.PI / 2);
  const planeMat = new THREE.MeshStandardMaterial({
    color: 0xf7f8fb,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.75,
  });
  const whiteGround = new THREE.Mesh(planeGeo, planeMat);
  whiteGround.receiveShadow = true;
  whiteGround.name = "WhiteLandPlane";
  scene.add(whiteGround);

  // Subtle architectural grid lines so driving speed & drift radius feel razor sharp
  const grid = new THREE.GridHelper(960, 96, 0xd4dbe6, 0xe6ebf2);
  grid.position.y = 0.004;
  grid.material.transparent = true;
  grid.material.opacity = 0.65;
  scene.add(grid);

  // Tire skid marks + drift smoke
  const skidMarks = new SkidMarkSystem(scene, 1800);
  const smokeSystem = new DriftSmokeSystem(scene, 240);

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
  const playerRig = setupCarRig(lbGltf.scene, "LBWorks_GTR", true);
  const chaseRig = setupCarRig(gt1Gltf.scene, "GT1_JRM22", false);
  scene.add(playerRig.root);
  scene.add(chaseRig.root);

  // Initialize drift physics & autonomous chase AI
  const playerPhysics = new PlayerDriftPhysics();
  const chaseAI = new ChaseDriftAI();
  playerPhysics.reset(0, 0, 0);
  chaseAI.reset(playerPhysics.pos, playerPhysics.heading);

  playerRig.applyTelemetry(playerPhysics.toTelemetry());
  chaseRig.applyTelemetry(chaseAI.toTelemetry());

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
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // ---------------------------------------------------------------------------
  // Main Loop
  // ---------------------------------------------------------------------------

  const clock = new THREE.Clock();
  const telSpeed = document.getElementById("tel-speed");
  const telSlip = document.getElementById("tel-slip");
  const driftBadge = document.getElementById("drift-badge");

  const camDesiredPos = new THREE.Vector3();
  const camDesiredLook = new THREE.Vector3();
  const smoothLook = new THREE.Vector3(0, 0.4, -2.2);
  const camYawBlend = { value: 0 };
  const tmpDelta = new THREE.Vector3();
  const sunOffset = new THREE.Vector3(24, 38, 18);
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
    chaseAI.update(dt, playerPhysics);
    const impact = resolveCarCollision(playerPhysics, chaseAI);
    if (impact > 1.2) {
      camShake = Math.min(0.42, camShake + impact * 0.018);
    }
    camShake *= Math.exp(-10.0 * dt);

    const leadTel = playerPhysics.toTelemetry();
    const chaseTel = chaseAI.toTelemetry();
    playerRig.applyTelemetry(leadTel);
    chaseRig.applyTelemetry(chaseTel);

    // Keep shadow map frustum locked around both cars
    sunLight.target.position.copy(playerPhysics.pos);
    sunLight.position.copy(playerPhysics.pos).add(sunOffset);

    // Skid marks & tire smoke
    skidMarks.recordCar(playerRig, leadTel.smoke);
    skidMarks.recordCar(chaseRig, chaseTel.smoke);
    smokeSystem.update(dt, [
      [playerRig, leadTel.smoke],
      [chaseRig, chaseTel.smoke],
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
    driftBadge.textContent = playerPhysics.isDrifting ? "TANDEM DRIFT" : velSpeed > 1.5 ? "CRUISING" : "READY";
    driftBadge.classList.toggle("drifting", playerPhysics.isDrifting);

    renderer.render(scene, camera);
  }

  animate();
}

init().catch((err) => {
  console.error("Failed to initialize 3D white-plane drift arena:", err);
  const status = document.getElementById("loader-status");
  if (status) status.textContent = `Error: ${err.message}`;
});
