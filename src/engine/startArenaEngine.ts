import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import { setupCarRig } from "./carRig.ts";
import {
  ChaseDriftAI,
  PlayerDriftPhysics,
  resolveCarCollision,
  resolveCarObstacleCollision,
  resolveCarRampWallCollision,
  stepDynamicLetters,
} from "./carPhysics.ts";
import { DriftSmokeSystem } from "./smokeSystem.ts";
import { SkidMarkSystem } from "./skidMarks.ts";
import { createPortfolioWorld } from "./portfolioWorld.ts";
import { createStudioEnvironment, createStudioFloorRoughnessMap } from "./createStudioEnvironment.ts";
import {
  FLEET_META,
  type CameraMode,
  type CarRig,
  type CarTelemetry,
  type FleetCarId,
  type InputState,
  type PaddockSlot,
  type ParkedSlotSummary,
} from "../types/arena.ts";
import { publishLiveMinimap, publishLiveTelemetry, useArenaStore } from "../store/useArenaStore.ts";

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Boots the imperative 60 FPS Three.js drift arena and synchronizes low-frequency state to React/Zustand.
 * Returns a deterministic cleanup callback safe for React 19 StrictMode remounts.
 */
export function startArenaEngine(canvas: HTMLCanvasElement): () => void {
  let disposed = false;
  let rafId = 0;

  const store = useArenaStore;
  store.getState().setLoader(8, "Initializing 3D white-plane studio arena...", false);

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

  const rimLight = new THREE.DirectionalLight(0xd9e8ff, 0.50);
  rimLight.position.set(-22, 16, -24);
  scene.add(rimLight);
  scene.add(rimLight.target);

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

  const grid = new THREE.GridHelper(960, 96, 0xc3cddb, 0xdfe5ef);
  grid.position.y = 0.004;
  grid.material.transparent = true;
  grid.material.opacity = 0.72;
  scene.add(grid);

  const skidMarks = new SkidMarkSystem(scene, 1600);
  const smokeSystem = new DriftSmokeSystem(scene, 140);
  const portfolioWorld = createPortfolioWorld(scene);
  store.getState().setMinimapWorldData(portfolioWorld.zones, portfolioWorld.ramps);

  const carLabelLookup: Partial<Record<FleetCarId, string>> = Object.fromEntries(
    Object.values(FLEET_META).map((m) => [m.id, m.shortTag])
  );

  const keys = new Set<string>();
  const touchState: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
  };
  const inputState: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
  };
  let lastKeys: InputState = { ...inputState };

  const playerPhysics = new PlayerDriftPhysics();
  const chaseAI = new ChaseDriftAI();
  const carRigs: Partial<Record<FleetCarId, CarRig>> = {};
  let activeCarId: FleetCarId = "lbworks_gtr";
  let playerRig: CarRig | null = null;
  let chaseRig: CarRig | null = null;
  let camMode: CameraMode = "topdown";
  const camOrder: CameraMode[] = ["topdown", "chase", "tandem", "orbit"];
  const lastOrbitTarget = new THREE.Vector3();

  let currentInOpenBay = false;
  let camShake = 0;

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  function buildParkedSummaries(): ParkedSlotSummary[] {
    return portfolioWorld.parkedSlots
      .filter((s): s is PaddockSlot & { carId: FleetCarId } => Boolean(s.carId && carRigs[s.carId]))
      .map((s) => ({
        slotIndex: s.slotIndex,
        bayNum: s.bayNum,
        carId: s.carId,
      }));
  }

  function parkRigInSlot(rig: CarRig, slot: PaddockSlot): void {
    rig.root.position.set(slot.worldX, 0, slot.worldZ);
    rig.root.rotation.set(0, slot.heading, 0);
    rig.body.rotation.set(0, 0, 0);
    for (const w of Object.values(rig.wheels)) {
      if (w?.steerable) w.steerPivot.rotation.y = 0;
    }
    rig.setLightsEnabled(false);
    slot.obstacle.hx = rig.size.x * 0.48;
    slot.obstacle.hz = rig.size.z * 0.48;
    slot.obstacle.active = true;
  }

  function setCameraMode(mode: CameraMode): void {
    camMode = mode;
    store.setState({ camMode: mode });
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

  function resetArena(): void {
    playerPhysics.reset(0, 0, 0);
    chaseAI.reset(playerPhysics.pos, playerPhysics.heading, portfolioWorld.obstacles);
    portfolioWorld.resetLetters();
    skidMarks.clear();
    smokeSystem.clear();
  }

  const carPairs: Array<[CarRig, CarTelemetry | null]> = [];

  function swapToSlot(targetSlot: PaddockSlot): void {
    if (!playerRig || !targetSlot.carId) return;
    const nextRig = carRigs[targetSlot.carId];
    if (!nextRig) return;

    const openSlot = portfolioWorld.getEmptySlot();

    const oldRig = playerRig;
    const oldCarId = activeCarId;
    openSlot.carId = oldCarId;
    parkRigInSlot(oldRig, openSlot);

    const newCarId = targetSlot.carId;
    targetSlot.carId = null;
    targetSlot.obstacle.active = false;

    activeCarId = newCarId;
    playerRig = nextRig;
    playerRig.setLightsEnabled(true);
    if (carPairs.length > 0) {
      carPairs[0][0] = playerRig;
    }

    playerPhysics.reset(targetSlot.exitX, targetSlot.exitZ, targetSlot.heading);
    playerRig.applyTelemetry(playerPhysics.toTelemetry(), 0.016);
    portfolioWorld.updatePaddockFloor(carLabelLookup);
    canvas.style.cursor = "";

    const updatedEmpty = portfolioWorld.getEmptySlot();
    store.setState({
      activeCarId,
      openBayNum: updatedEmpty.bayNum,
      parkedCars: buildParkedSummaries(),
      garageDismissed: false,
      inOpenBay: false,
    });
  }

  function swapToSlotIndex(slotIndex: number): void {
    const slot = portfolioWorld.parkedSlots.find((s) => s.slotIndex === slotIndex);
    if (slot) swapToSlot(slot);
  }

  function pickParkedCarAtEvent(e: MouseEvent): PaddockSlot | null {
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const parkedRoots = portfolioWorld.parkedSlots
      .filter((s) => s.carId && carRigs[s.carId])
      .map((s) => carRigs[s.carId!]!.root);
    if (parkedRoots.length === 0) return null;
    const hits = raycaster.intersectObjects(parkedRoots, true);
    if (hits.length === 0) return null;
    let obj: THREE.Object3D | null = hits[0].object;
    while (obj && !obj.userData.fleetCarId) obj = obj.parent;
    const clickedCarId = obj?.userData?.fleetCarId as FleetCarId | undefined;
    return clickedCarId ? portfolioWorld.parkedSlots.find((s) => s.carId === clickedCarId) || null : null;
  }

  function getInput(): InputState {
    inputState.forward = keys.has("KeyW") || keys.has("ArrowUp") || touchState.forward;
    inputState.backward = keys.has("KeyS") || keys.has("ArrowDown") || touchState.backward;
    inputState.left = keys.has("KeyA") || keys.has("ArrowLeft") || touchState.left;
    inputState.right = keys.has("KeyD") || keys.has("ArrowRight") || touchState.right;
    inputState.handbrake = keys.has("Space") || touchState.handbrake;

    if (
      inputState.forward !== lastKeys.forward ||
      inputState.backward !== lastKeys.backward ||
      inputState.left !== lastKeys.left ||
      inputState.right !== lastKeys.right ||
      inputState.handbrake !== lastKeys.handbrake
    ) {
      lastKeys = { ...inputState };
      store.setState({ activeKeys: lastKeys });
    }
    return inputState;
  }

  let hoverCheckAt = 0;
  const onPointerMove = (e: PointerEvent) => {
    if (!currentInOpenBay) {
      if (canvas.style.cursor) canvas.style.cursor = "";
      return;
    }
    const now = performance.now();
    if (now - hoverCheckAt < 65) return;
    hoverCheckAt = now;
    canvas.style.cursor = pickParkedCarAtEvent(e) ? "pointer" : "";
  };

  const onCanvasClick = (e: MouseEvent) => {
    if (!currentInOpenBay) return;
    const slot = pickParkedCarAtEvent(e);
    if (slot) swapToSlot(slot);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    keys.add(e.code);
    if (e.code === "KeyR") resetArena();
    else if (e.code === "KeyC") {
      const idx = (camOrder.indexOf(camMode) + 1) % camOrder.length;
      setCameraMode(camOrder[idx]);
    } else if (e.code === "KeyM") store.getState().toggleMinimap();
    else if (e.key === "1") setCameraMode("topdown");
    else if (e.key === "2") setCameraMode("chase");
    else if (e.key === "3") setCameraMode("tandem");
    else if (e.key === "4") setCameraMode("orbit");
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };

  const onBlur = () => {
    keys.clear();
    touchState.forward = false;
    touchState.backward = false;
    touchState.left = false;
    touchState.right = false;
    touchState.handbrake = false;
    getInput();
  };

  const onResize = () => {
    const pr = Math.min(window.devicePixelRatio || 1, 1.5);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pr);
    renderer.setSize(window.innerWidth, window.innerHeight);
  };

  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("click", onCanvasClick);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  window.addEventListener("resize", onResize);

  store.getState().setActions({
    setCameraMode,
    clearMarks: () => skidMarks.clear(),
    resetArena,
    swapToSlotIndex,
    sayHi: () => portfolioWorld.setAboutSaidHi(true),
    setTouchInput: (key, pressed) => {
      touchState[key] = pressed;
      getInput();
    },
  });

  // Boot asset loading asynchronously
  const gltfLoader = new GLTFLoader();
  const loadModel = (url: string): Promise<GLTF> =>
    new Promise((resolve, reject) => gltfLoader.load(url, resolve, undefined, reject));

  const occupiedInitSlots = portfolioWorld.parkedSlots.filter((s) => Boolean(s.url && s.carId));
  let loadedCount = 0;
  const totalAssets = 2 + occupiedInitSlots.length;
  const bumpProgress = () => {
    loadedCount++;
    if (!disposed) {
      store.getState().setLoader(
        Math.round(30 + (loadedCount / totalAssets) * 65),
        "Loading GT-R showcase & Race Paddock lineup...",
        false
      );
    }
  };

  const clock = new THREE.Clock();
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

  let lastBadgeStr = "";
  let lastDriftingFlag = false;
  let lastAtZoneFlag = false;
  let lastZoneCodeStr = "";
  let lastZoneTitleStr = "";
  let lastZoneDistStr = "";
  let lastInAboutFlag = false;
  let lastInOpenBayFlag = false;

  function animate() {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    if (!playerRig || !chaseRig) return;

    const dt = Math.min(clock.getDelta(), 0.05);
    const input = getInput();

    playerPhysics.update(dt, input, portfolioWorld.ramps);
    chaseAI.update(dt, playerPhysics, portfolioWorld.obstacles, portfolioWorld.ramps);
    let impact = resolveCarCollision(playerPhysics, chaseAI);
    const { playerImpact } = stepDynamicLetters(dt, portfolioWorld.letters, [playerPhysics, chaseAI]);
    impact = Math.max(impact, playerImpact * 0.45, playerPhysics.landingImpact * 0.85);
    for (const obs of portfolioWorld.obstacles) {
      impact = Math.max(impact, resolveCarObstacleCollision(playerPhysics, obs));
      resolveCarObstacleCollision(chaseAI, obs);
    }
    impact = Math.max(
      impact,
      resolveCarRampWallCollision(playerPhysics, portfolioWorld.ramps, playerPhysics.pos.y, playerPhysics.onRamp)
    );
    resolveCarRampWallCollision(chaseAI, portfolioWorld.ramps, chaseAI.pos.y, chaseAI.onRamp);
    if (impact > 1.8) {
      camShake = Math.max(camShake, Math.min(0.45, impact * 0.032));
    }
    camShake *= Math.exp(-12 * dt);

    const leadTel = playerPhysics.toTelemetry();
    const chaseTel = chaseAI.toTelemetry();
    playerRig.applyTelemetry(leadTel, dt);
    chaseRig.applyTelemetry(chaseTel, dt);

    shadowMid.copy(playerPhysics.pos).add(chaseAI.pos).multiplyScalar(0.5);
    if (playerPhysics.pos.y > 0.4) {
      shadowMid.lerp(playerPhysics.pos, 0.65);
    }
    sunLight.target.position.copy(shadowMid);
    sunLight.position.copy(shadowMid).add(sunOffset);
    rimLight.target.position.copy(shadowMid);
    rimLight.position.copy(shadowMid).add(rimOffset);

    skidMarks.recordCar(playerRig, leadTel.smoke, leadTel.braking, leadTel.airborne);
    skidMarks.recordCar(chaseRig, chaseTel.smoke, chaseTel.braking, chaseTel.airborne);
    carPairs[0][1] = leadTel;
    carPairs[1][1] = chaseTel;
    smokeSystem.update(dt, carPairs);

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

      const playerLift = playerPhysics.pos.y;
      if (camMode === "topdown") {
        const focusX = playerPhysics.pos.x + playerPhysics.vel.x * 0.16;
        const focusZ = playerPhysics.pos.z + playerPhysics.vel.z * 0.16;
        const dynHeight = 18.5 + Math.min(7.0, velSpeed * 0.18) + playerLift * 0.85;
        const isoDist = 17.5 + Math.min(6.0, velSpeed * 0.16);
        camDesiredPos.set(focusX - isoDist, dynHeight, focusZ - isoDist);
        camDesiredLook.set(focusX, 0.5 + playerLift * 0.75, focusZ);
      } else if (camMode === "chase") {
        camDesiredPos.set(
          playerPhysics.pos.x - fwdX * 10.5 + rightX * 1.4,
          3.4 + playerLift * 0.85,
          playerPhysics.pos.z - fwdZ * 10.5 + rightZ * 1.4
        );
        camDesiredLook.set(playerPhysics.pos.x + fwdX * 2.5, 0.9 + playerLift * 0.75, playerPhysics.pos.z + fwdZ * 2.5);
      } else {
        camDesiredPos.set(
          playerPhysics.pos.x - fwdX * 12.0 + rightX * 5.2,
          4.4 + playerLift * 0.85,
          playerPhysics.pos.z - fwdZ * 12.0 + rightZ * 5.2
        );
        camDesiredLook.set(playerPhysics.pos.x + fwdX * 1.5, 0.9 + playerLift * 0.75, playerPhysics.pos.z + fwdZ * 1.5);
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

    // 60 Hz direct DOM/canvas pub/sub for SPEED, DRIFT & Mini-Map (0 React renders while driving)
    publishLiveTelemetry(String(playerPhysics.speedKmh), Math.abs(leadTel.yawDeg).toFixed(1));
    publishLiveMinimap(
      playerPhysics.pos.x,
      playerPhysics.pos.z,
      playerPhysics.heading,
      chaseAI.pos.x,
      chaseAI.pos.z,
      chaseAI.heading,
      playerPhysics.isAirborne
    );

    // Low-frequency Zustand sync ONLY when badges/zones/open-bay flags actually change
    const badgeStr = playerPhysics.isAirborne
      ? "AIRBORNE"
      : playerPhysics.landingFlashTimer > 0 && playerPhysics.lastJumpDistance >= 4
      ? `BIG AIR · ${Math.round(playerPhysics.lastJumpDistance)}m`
      : playerPhysics.isDrifting
      ? "TANDEM DRIFT"
      : velSpeed > 1.5
      ? "CRUISING"
      : chaseAI.isDrifting
      ? chaseAI.showLabel || "DRIFT SHOW"
      : "READY";
    const driftingFlag = Boolean(
      playerPhysics.isAirborne ||
      (playerPhysics.landingFlashTimer > 0 && playerPhysics.lastJumpDistance >= 4) ||
      playerPhysics.isDrifting ||
      chaseAI.isDrifting
    );

    const prox = portfolioWorld.evaluateProximity(playerPhysics.pos);
    const emptySlot = portfolioWorld.getEmptySlot();
    const distToOpenBay = Math.hypot(
      playerPhysics.pos.x - emptySlot.worldX,
      playerPhysics.pos.z - emptySlot.worldZ
    );
    const inOpenBay = distToOpenBay <= 2.75 && playerPhysics.speedKmh <= 12;
    currentInOpenBay = inOpenBay;
    portfolioWorld.pulsePaddockHighlight(clock.elapsedTime, inOpenBay);

    if (!inOpenBay && canvas.style.cursor) {
      canvas.style.cursor = "";
    }

    const targetZone = prox.activeZone || prox.nearest;
    const atZoneFlag = Boolean(prox.activeZone);
    const codeStr = `ZONE ${targetZone.code}`;
    const distStr = atZoneFlag
      ? prox.activeZone!.id === "paddock"
        ? inOpenBay
          ? "SELECT A CAR"
          : "PARK IN OPEN BAY"
        : prox.activeZone!.id === "ramp"
        ? playerPhysics.isAirborne
          ? "AIRBORNE"
          : "LAUNCH READY"
        : "AT LANDMARK"
      : `${prox.distToNearest} m ahead`;
    const inAboutZone = prox.activeZone?.id === "about";

    if (
      badgeStr !== lastBadgeStr ||
      driftingFlag !== lastDriftingFlag ||
      atZoneFlag !== lastAtZoneFlag ||
      codeStr !== lastZoneCodeStr ||
      targetZone.title !== lastZoneTitleStr ||
      distStr !== lastZoneDistStr ||
      inAboutZone !== lastInAboutFlag ||
      inOpenBay !== lastInOpenBayFlag
    ) {
      const statePatch: Partial<ReturnType<typeof store.getState>> = {
        driftBadge: badgeStr,
        isDrifting: driftingFlag,
        atZone: atZoneFlag,
        zoneCode: codeStr,
        zoneTitle: targetZone.title,
        zoneDistLabel: distStr,
        inAboutZone,
        inOpenBay,
      };
      if (!inAboutZone && lastInAboutFlag) statePatch.aboutDismissed = false;
      if (!inOpenBay && lastInOpenBayFlag) statePatch.garageDismissed = false;

      lastBadgeStr = badgeStr;
      lastDriftingFlag = driftingFlag;
      lastAtZoneFlag = atZoneFlag;
      lastZoneCodeStr = codeStr;
      lastZoneTitleStr = targetZone.title;
      lastZoneDistStr = distStr;
      lastInAboutFlag = inAboutZone;
      lastInOpenBayFlag = inOpenBay;
      store.setState(statePatch);
    }

    renderer.render(scene, camera);
  }

  void (async () => {
    store.getState().setLoader(30, "Loading GT-R showcase & Race Paddock lineup...", false);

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
        const gltf = await loadModel(slot.url!);
        bumpProgress();
        return { slot, gltf };
      })
    );

    const [[lbGltf, gt1Gltf], parkedResults] = await Promise.all([heroPromise, parkedPromise]);
    if (disposed) return;

    carRigs.lbworks_gtr = setupCarRig(
      lbGltf.scene,
      "LBWorks_GTR",
      FLEET_META.lbworks_gtr.rigOpts,
      maxAnisotropy
    );
    carRigs.lbworks_gtr.root.userData.fleetCarId = "lbworks_gtr";
    scene.add(carRigs.lbworks_gtr.root);

    chaseRig = setupCarRig(gt1Gltf.scene, "GT1_JRM22", false, maxAnisotropy);
    scene.add(chaseRig.root);

    parkedResults.forEach((res, idx) => {
      if (res.status === "rejected") {
        console.error(`[Paddock] Failed to load ${occupiedInitSlots[idx]?.carId}:`, res.reason);
        return;
      }
      const { slot, gltf } = res.value;
      const cid = slot.carId!;
      const meta = FLEET_META[cid];
      const rig = setupCarRig(gltf.scene, cid, meta.rigOpts, maxAnisotropy);
      rig.root.userData.fleetCarId = cid;
      carRigs[cid] = rig;
      scene.add(rig.root);
      parkRigInSlot(rig, slot);
    });

    playerRig = carRigs[activeCarId]!;
    playerRig.setLightsEnabled(true);
    portfolioWorld.updatePaddockFloor(carLabelLookup);

    carPairs.push([playerRig, null], [chaseRig, null]);

    const urlParams = new URLSearchParams(window.location.search);
    const spawnZone = urlParams.get("spawn");
    const initEmpty = portfolioWorld.getEmptySlot();
    if (spawnZone === "paddock") {
      playerPhysics.reset(initEmpty.exitX, initEmpty.exitZ, initEmpty.heading + Math.PI);
    } else if (spawnZone === "parked") {
      playerPhysics.reset(initEmpty.worldX, initEmpty.worldZ, initEmpty.heading);
    } else if (spawnZone === "about") {
      playerPhysics.reset(23, -11, Math.PI / 4);
    } else if (spawnZone === "ramp") {
      playerPhysics.reset(-5.0, 22.0, Math.atan2(-10, 44));
    } else {
      playerPhysics.reset(0, 0, 0);
    }
    chaseAI.reset(playerPhysics.pos, playerPhysics.heading, portfolioWorld.obstacles);

    playerRig.applyTelemetry(playerPhysics.toTelemetry(), 0.016);
    chaseRig.applyTelemetry(chaseAI.toTelemetry(), 0.016);

    store.setState({
      activeCarId,
      openBayNum: initEmpty.bayNum,
      parkedCars: buildParkedSummaries(),
    });
    store.getState().setLoader(100, "Ready to drive!", false);
    setTimeout(() => {
      if (!disposed) store.setState({ loaderDone: true });
    }, 200);

    animate();
  })().catch((err: unknown) => {
    if (disposed) return;
    const msg = err instanceof Error ? err.message : String(err);
    console.error("Failed to initialize 3D white-plane drift arena:", err);
    store.getState().setLoader(100, `Error: ${msg}`, false);
  });

  return () => {
    disposed = true;
    cancelAnimationFrame(rafId);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("click", onCanvasClick);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("resize", onResize);
    orbitControls.dispose();
    renderer.dispose();
  };
}
