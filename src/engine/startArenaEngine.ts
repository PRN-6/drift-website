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
import {
  ABOUT_POS,
  PADDOCK_POS,
  PROJECTS_POS,
  RAMP_POS,
  STACK_POS,
  buildDriftPropPlacements,
  createPortfolioWorld,
} from "./portfolioWorld.ts";
import { CIRCUIT_GATES, DriftCircuitSystem, type CircuitCallbacks } from "./driftCircuit.ts";
import { DriftPropsSystem } from "./driftPropsSystem.ts";
import { DriftAudioEngine } from "./driftAudio.ts";
import { SpeedLinesOverlay } from "./speedLinesOverlay.ts";
import { QualityGovernor } from "./qualityGovernor.ts";
import { CONTACT_POS } from "./contactBeaconBuilder.ts";
import { CUBES_POS } from "./projectCubesBuilder.ts";
import { SOCIALS_POS } from "./socialsStageBuilder.ts";
import { WORK_POS } from "./workBoardsBuilder.ts";
import { createStudioEnvironment } from "./createStudioEnvironment.ts";
import { createMeadowGrassGroundTexture } from "./townRoadsBuilder.ts";
import { createFolioEnvironmentSystem } from "./folioFoliageSystem.ts";
import {
  FLEET_META,
  type CameraMode,
  type CarRig,
  type CarTelemetry,
  type CircuitPhase,
  type ContactChannelId,
  type FleetCarId,
  type InputState,
  type PaddockSlot,
  type ParkedSlotSummary,
  type ProjectCubeId,
  type SocialId,
  type WorkProductId,
} from "../types/arena.ts";
import {
  publishLiveCircuit,
  publishLiveMinimap,
  publishLiveTelemetry,
  useArenaStore,
} from "../store/useArenaStore.ts";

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
  let activeDpr = 1;
  const qualityGovernor = new QualityGovernor((nextDpr) => {
    activeDpr = nextDpr;
    renderer.setPixelRatio(nextDpr);
  });
  activeDpr = qualityGovernor.getDpr();
  renderer.setPixelRatio(activeDpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 0.96;

  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  const bgColor = new THREE.Color(0xf2c6a2);
  scene.background = bgColor;
  scene.fog = new THREE.Fog(0xf2c6a2, 215, 490);
  scene.environment = createStudioEnvironment(renderer);
  scene.environmentIntensity = 0.86;

  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.2, 600);
  camera.position.set(-17.5, 19.0, -19.7);

  const orbitControls = new OrbitControls(camera, canvas);
  orbitControls.enableDamping = true;
  orbitControls.dampingFactor = 0.07;
  orbitControls.maxPolarAngle = Math.PI * 0.485;
  orbitControls.minDistance = 3.0;
  orbitControls.maxDistance = 85.0;
  orbitControls.enabled = false;

  const hemiLight = new THREE.HemisphereLight(0xb29ce6, 0x8c6646, 0.76);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffc682, 2.15);
  sunLight.position.set(22, 36, 18);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(768, 768);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 70;
  sunLight.shadow.camera.left = -14;
  sunLight.shadow.camera.right = 14;
  sunLight.shadow.camera.top = 14;
  sunLight.shadow.camera.bottom = -14;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.02;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const rimLight = new THREE.DirectionalLight(0x967ee6, 0.42);
  rimLight.position.set(-22, 16, -24);
  scene.add(rimLight);
  scene.add(rimLight.target);

  const grassGroundTex = createMeadowGrassGroundTexture(maxAnisotropy);
  const planeGeo = new THREE.PlaneGeometry(1200, 1200);
  planeGeo.rotateX(-Math.PI / 2);
  const planeMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: grassGroundTex,
  });
  const grassGround = new THREE.Mesh(planeGeo, planeMat);
  grassGround.receiveShadow = true;
  grassGround.matrixAutoUpdate = false;
  grassGround.updateMatrix();
  grassGround.name = "RallyMeadowGrassGround";
  scene.add(grassGround);

  const skidMarks = new SkidMarkSystem(scene, 1600);
  const smokeSystem = new DriftSmokeSystem(scene, 140);
  const portfolioWorld = createPortfolioWorld(scene);
  const folioEnv = createFolioEnvironmentSystem(
    scene,
    portfolioWorld.zoneCenters,
    portfolioWorld.sampledRoads,
    portfolioWorld.obstacles
  );
  const driftProps = new DriftPropsSystem(scene, buildDriftPropPlacements());
  const driftCircuit = new DriftCircuitSystem(scene, portfolioWorld.obstacles);
  const driftAudio = new DriftAudioEngine();
  const speedLines = new SpeedLinesOverlay(scene);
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
  const camOrder: CameraMode[] = ["topdown", "chase", "tandem", "driver", "orbit"];
  const lastOrbitTarget = new THREE.Vector3();

  let currentInOpenBay = false;
  let currentInWorkZone = false;
  let currentInCubesZone = false;
  let currentInContactZone = false;
  let currentInSocialsZone = false;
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
    rig.setCastShadow(false);
    slot.obstacle.hx = rig.size.x * 0.48;
    slot.obstacle.hz = rig.size.z * 0.48;
    slot.obstacle.active = true;
  }

  const driverEyeLocal = new THREE.Vector3();
  const driverLookLocal = new THREE.Vector3();

  function snapDriverCamera(rig: CarRig, carId: FleetCarId, eyeOut: THREE.Vector3, lookOut: THREE.Vector3): void {
    rig.root.updateMatrixWorld(true);
    const [ox, oy, oz] = FLEET_META[carId].cockpitOffset;
    eyeOut.copy(driverEyeLocal.set(ox, oy, oz));
    rig.body.localToWorld(eyeOut);
    lookOut.copy(driverLookLocal.set(ox, oy - 1.15, oz + 18.0));
    rig.body.localToWorld(lookOut);
  }

  function setCameraMode(mode: CameraMode): void {
    camMode = mode;
    store.setState({ camMode: mode });
    const targetFov = mode === "topdown" ? 36 : mode === "driver" ? 64 : 46;
    const targetNear = mode === "driver" ? 0.07 : 0.2;
    if (camera.fov !== targetFov || camera.near !== targetNear) {
      camera.fov = targetFov;
      camera.near = targetNear;
      camera.updateProjectionMatrix();
    }
    if (playerRig) {
      playerRig.setCockpitView(mode === "driver");
    }
    const isOrbit = mode === "orbit";
    orbitControls.enabled = isOrbit;
    if (isOrbit) {
      lastOrbitTarget.copy(playerPhysics.pos).setY(0.75);
      orbitControls.target.copy(lastOrbitTarget);
      camera.position.copy(lastOrbitTarget).add(new THREE.Vector3(6.5, 2.8, -8.5));
      orbitControls.update();
    } else if (mode === "driver" && playerRig) {
      snapDriverCamera(playerRig, activeCarId, camera.position, smoothLook);
      camera.lookAt(smoothLook);
    }
  }

  function formatLapTime(ms: number): string {
    const secs = Math.floor(ms / 1000);
    const mins = Math.floor(secs / 60);
    const remS = secs % 60;
    const remMs = Math.floor((ms % 1000) / 10);
    return `${String(mins).padStart(2, "0")}:${String(remS).padStart(2, "0")}.${String(remMs).padStart(2, "0")}`;
  }

  const visitedZones = new Set<string>();
  let conesKnockedCount = 0;
  let continuousDriftSec = 0;
  let wasAirborne = false;

  const circuitCallbacks: CircuitCallbacks = {
    onStartCountdown: () => {
      driftAudio.playChime(440, false);
    },
    onGo: () => {
      driftAudio.playChime(880, true);
      store.getState().pushToast({
        id: "circuit_go",
        badge: "CIRCUIT LIVE",
        title: "GO! CLEAR ALL 6 APEX GATES",
        detail: "Chain high-angle drifts for bonus telemetry points",
      });
    },
    onCheckpoint: (gateIdx, total) => {
      driftAudio.playChime(587 + gateIdx * 48, false);
      store.getState().pushToast({
        id: "circuit_gate",
        badge: `GATE ${gateIdx}/${total}`,
        title: "SECTOR CLEARED",
        detail: "Keep throttle pinned to the next blue apex beacon",
      });
    },
    onFinish: (lapMs, driftPts, isNewBest) => {
      driftAudio.playChime(784, true);
      store.getState().unlockAchievement(
        "circuit_finisher",
        "TIME ATTACK",
        "GYMKHANA LAP COMPLETE",
        `Finished in ${formatLapTime(lapMs)} with ${driftPts} drift pts`
      );
      store.getState().pushToast({
        id: "circuit_finish",
        badge: isNewBest ? "NEW TRACK RECORD" : "LAP COMPLETE",
        title: formatLapTime(lapMs),
        detail: `${driftPts} Drift Style pts · Press F at Start for another run`,
      });
    },
  };

  function resetArena(): void {
    playerPhysics.reset(0, 0, 0);
    chaseAI.reset(playerPhysics.pos, playerPhysics.heading, portfolioWorld.obstacles);
    portfolioWorld.resetLetters();
    driftProps.reset();
    driftCircuit.reset();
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
    oldRig.setCockpitView(false);
    oldRig.setCastShadow(false);
    openSlot.carId = oldCarId;
    parkRigInSlot(oldRig, openSlot);

    const newCarId = targetSlot.carId;
    targetSlot.carId = null;
    targetSlot.obstacle.active = false;

    activeCarId = newCarId;
    playerRig = nextRig;
    playerRig.setLightsEnabled(true);
    playerRig.setCastShadow(true);
    playerRig.setCockpitView(camMode === "driver");
    if (carPairs.length > 0) {
      carPairs[0][0] = playerRig;
    }

    playerPhysics.reset(targetSlot.exitX, targetSlot.exitZ, targetSlot.heading);
    playerRig.applyTelemetry(playerPhysics.toTelemetry(), 0.016);
    if (camMode === "driver") {
      snapDriverCamera(playerRig, activeCarId, camera.position, smoothLook);
      camera.lookAt(smoothLook);
    }
    portfolioWorld.updatePaddockFloor(carLabelLookup);
    canvas.style.cursor = "";

    const updatedEmpty = portfolioWorld.getEmptySlot();
    store.getState().unlockAchievement(
      "test_driver",
      "PADDOCK SWAP",
      `TEST DRIVER · ${FLEET_META[newCarId].shortTag}`,
      "Swapped rides inside the Race Paddock bay"
    );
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

  function pickWorkBoardAtEvent(e: MouseEvent): WorkProductId | null {
    if (portfolioWorld.workBoards.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(portfolioWorld.workBoards, false);
    if (hits.length === 0) return null;
    return (hits[0].object.userData.workProductId as WorkProductId) || null;
  }

  function pickProjectCubeAtEvent(e: MouseEvent): ProjectCubeId | null {
    if (portfolioWorld.projectCubes.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(portfolioWorld.projectCubes, false);
    if (hits.length === 0) return null;
    return (hits[0].object.userData.projectCubeId as ProjectCubeId) || null;
  }

  function pickContactPadAtEvent(e: MouseEvent): ContactChannelId | null {
    if (portfolioWorld.contactPads.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(portfolioWorld.contactPads, false);
    if (hits.length === 0) return null;
    return (hits[0].object.userData.contactChannelId as ContactChannelId) || null;
  }

  function pickSocialPylonAtEvent(e: MouseEvent): SocialId | null {
    if (portfolioWorld.socialPylons.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(portfolioWorld.socialPylons, false);
    if (hits.length === 0) return null;
    return (hits[0].object.userData.socialId as SocialId) || null;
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
    if (!currentInOpenBay && !currentInWorkZone && !currentInCubesZone && !currentInContactZone && !currentInSocialsZone) {
      if (canvas.style.cursor) canvas.style.cursor = "";
      return;
    }
    const now = performance.now();
    if (now - hoverCheckAt < 65) return;
    hoverCheckAt = now;
    const hovered =
      (currentInOpenBay && pickParkedCarAtEvent(e)) ||
      (currentInWorkZone && pickWorkBoardAtEvent(e)) ||
      (currentInCubesZone && pickProjectCubeAtEvent(e)) ||
      (currentInContactZone && pickContactPadAtEvent(e)) ||
      (currentInSocialsZone && pickSocialPylonAtEvent(e));
    canvas.style.cursor = hovered ? "pointer" : "";
  };

  const onCanvasClick = (e: MouseEvent) => {
    if (currentInOpenBay) {
      const slot = pickParkedCarAtEvent(e);
      if (slot) {
        swapToSlot(slot);
        return;
      }
    }
    const productId = pickWorkBoardAtEvent(e);
    if (productId) {
      store.getState().selectProduct(productId);
      portfolioWorld.highlightWorkBoard(productId);
      return;
    }
    const cubeId = pickProjectCubeAtEvent(e);
    if (cubeId) {
      store.getState().selectCube(cubeId);
      portfolioWorld.highlightProjectCube(cubeId);
      return;
    }
    const channelId = pickContactPadAtEvent(e);
    if (channelId) {
      store.getState().selectContactChannel(channelId);
      store.getState().triggerContactPing();
      return;
    }
    const socialId = pickSocialPylonAtEvent(e);
    if (socialId) {
      store.getState().selectSocial(socialId);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const targetTag = (e.target as HTMLElement | null)?.tagName;
    if (targetTag === "INPUT" || targetTag === "TEXTAREA" || targetTag === "SELECT") {
      return;
    }
    driftAudio.unlock();
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    keys.add(e.code);
    if (e.code === "KeyR") resetArena();
    else if (e.code === "KeyN") store.getState().toggleSoundMuted();
    else if (e.code === "KeyF" || (e.code === "Enter" && store.getState().circuitNearStart)) {
      if (store.getState().circuitNearStart || store.getState().circuitPhase !== "running") {
        driftCircuit.triggerStart(true, circuitCallbacks);
      }
    } else if (e.code === "KeyC") {
      const idx = (camOrder.indexOf(camMode) + 1) % camOrder.length;
      setCameraMode(camOrder[idx]);
    } else if (e.code === "KeyM") store.getState().toggleMinimap();
    else if (e.key === "1") setCameraMode("topdown");
    else if (e.key === "2") setCameraMode("chase");
    else if (e.key === "3") setCameraMode("tandem");
    else if (e.key === "4") setCameraMode("driver");
    else if (e.key === "5") setCameraMode("orbit");
  };

  const onPointerUnlock = () => {
    driftAudio.unlock();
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
    qualityGovernor.onResize();
    activeDpr = qualityGovernor.getDpr();
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(activeDpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
  };

  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("click", onCanvasClick);
  window.addEventListener("pointerdown", onPointerUnlock, { passive: true });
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
    pulseContactSignal: () => portfolioWorld.triggerContactPulse(),
    setTouchInput: (key, pressed) => {
      driftAudio.unlock();
      touchState[key] = pressed;
      getInput();
    },
    startCircuit: () => {
      driftAudio.unlock();
      driftCircuit.triggerStart(true, circuitCallbacks);
    },
    setSoundMuted: (muted) => {
      driftAudio.setMuted(muted);
    },
    setQualityPreset: (preset) => {
      qualityGovernor.setPreset(preset);
    },
  });

  // Boot asset loading asynchronously
  const gltfLoader = new GLTFLoader();
  const loadModel = (url: string): Promise<GLTF> =>
    new Promise((resolve, reject) => gltfLoader.load(url, resolve, undefined, reject));

  const occupiedInitSlots = portfolioWorld.parkedSlots.filter((s) => Boolean(s.url && s.carId));
  let loadedCount = 0;
  const totalAssets = 3 + occupiedInitSlots.length;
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
  let lastInProjectsFlag = false;
  let lastInStackFlag = false;
  let lastInWorkFlag = false;
  let lastInCubesFlag = false;
  let lastInContactFlag = false;
  let lastInSocialsFlag = false;
  let lastInOpenBayFlag = false;
  let lastHighlightedProduct: WorkProductId | null = null;
  let lastHighlightedCube: ProjectCubeId | null = null;
  let lastWallNow = performance.now();
  let lastCircuitPhase: CircuitPhase = "idle";
  let lastCircuitNearStart = false;
  let lastCircuitGate = 0;
  let lastCircuitCountdown = 3;
  let lastCircuitBestLap: number | null = null;
  let camRoll = 0;
  let camRollVel = 0;
  const viewFrustum = new THREE.Frustum();
  const projScreenMatrix = new THREE.Matrix4();

  function animate() {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    if (!playerRig || !chaseRig) return;

    const wallNow = performance.now();
    const rawWallMs = wallNow - lastWallNow;
    lastWallNow = wallNow;
    qualityGovernor.sampleFrame(wallNow, rawWallMs);

    const dt = Math.min(clock.getDelta(), 0.05);
    const input = getInput();

    playerPhysics.update(dt, input, portfolioWorld.ramps);
    chaseAI.update(dt, playerPhysics, portfolioWorld.obstacles, portfolioWorld.ramps);
    let impact = resolveCarCollision(playerPhysics, chaseAI);
    const { playerImpact } = stepDynamicLetters(dt, portfolioWorld.letters, [playerPhysics, chaseAI]);
    if (playerImpact > 1.6) {
      store.getState().unlockAchievement(
        "monument_smash",
        "MONUMENT SMASH",
        "3D TYPOGRAPHY DEMOLITION",
        "Slammed straight through extruded 3D portfolio letters"
      );
    }
    const propImpact = driftProps.step(dt, [playerPhysics, chaseAI], (kind, speed) => {
      if (kind === "cone") {
        conesKnockedCount++;
        if (conesKnockedCount >= 8) {
          store.getState().unlockAchievement(
            "cone_reaper",
            "APEX APEX",
            "CONES REAPER",
            "Launched 8+ clipping cones with instanced drift physics"
          );
        }
      }
      if (speed > 2.5) driftAudio.playImpact(Math.min(0.85, speed * 0.04));
    });
    impact = Math.max(impact, playerImpact * 0.45, propImpact * 0.25, playerPhysics.landingImpact * 0.85);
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
      camRollVel += (Math.random() < 0.5 ? -1 : 1) * Math.min(0.32, impact * 0.015);
      driftAudio.playImpact(impact * 0.14);
    }
    camShake *= Math.exp(-12 * dt);
    camRollVel += (-camRoll * 95 - camRollVel * 7.2) * dt;
    camRoll += camRollVel * dt;

    if (playerPhysics.isAirborne && !wasAirborne) {
      driftAudio.playAirLaunch();
    }
    if (!playerPhysics.isAirborne && wasAirborne && playerPhysics.lastJumpDistance >= 14) {
      store.getState().unlockAchievement(
        "big_air",
        "STUNT LAUNCH",
        `BIG AIR · ${Math.round(playerPhysics.lastJumpDistance)}m`,
        "Launched full-throttle across the Zone 04 stunt ramp"
      );
    }
    wasAirborne = playerPhysics.isAirborne;

    if (playerPhysics.isDrifting && playerPhysics.speedKmh > 25) {
      continuousDriftSec += dt;
      if (continuousDriftSec >= 1.5) {
        store.getState().unlockAchievement(
          "first_slide",
          "TANDEM ANGLE",
          "CLEAN SLIDE",
          "Sustained high-angle drift with the AI GT1 chase car"
        );
      }
    } else {
      continuousDriftSec = Math.max(0, continuousDriftSec - dt * 2.0);
    }

    const leadTel = playerPhysics.toTelemetry();
    const chaseTel = chaseAI.toTelemetry();
    playerRig.applyTelemetry(leadTel, dt);
    chaseRig.applyTelemetry(chaseTel, dt);
    driftAudio.updateVehicle(playerPhysics.speedKmh, leadTel.smoke, input.forward, playerPhysics.isAirborne);
    speedLines.update(dt, clock.elapsedTime, playerPhysics.speedKmh, playerPhysics.isAirborne);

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
    folioEnv.update(clock.elapsedTime, playerPhysics.pos);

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
    } else if (camMode === "driver") {
      playerRig.root.updateMatrixWorld(true);
      const [ox, oy, oz] = FLEET_META[activeCarId].cockpitOffset;
      driverEyeLocal.set(ox, oy, oz);
      camDesiredPos.copy(driverEyeLocal);
      playerRig.body.localToWorld(camDesiredPos);

      const driftLookRatio = Math.min(1, Math.max(0, (velSpeed - 2.0) / 8.0));
      const slipYaw = wrapAngle(moveYaw - playerPhysics.heading) * 0.45 * driftLookRatio;
      driverLookLocal.set(ox + Math.sin(slipYaw) * 18.0, oy - 1.15, oz + Math.cos(slipYaw) * 18.0);
      camDesiredLook.copy(driverLookLocal);
      playerRig.body.localToWorld(camDesiredLook);

      camera.position.copy(camDesiredPos);
      smoothLook.lerp(camDesiredLook, Math.min(1, 14.0 * dt));
      if (camShake > 0.002) {
        const s = camShake * 0.35;
        camera.position.x += (Math.random() - 0.5) * s;
        camera.position.y += (Math.random() - 0.5) * s * 0.5;
        camera.position.z += (Math.random() - 0.5) * s;
      }
      camera.lookAt(smoothLook);
      if (Math.abs(camRoll) > 0.0005) {
        camera.rotateZ(camRoll * 0.45);
      }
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
      if (Math.abs(camRoll) > 0.0005) {
        camera.rotateZ(camRoll);
      }
    }

    // Frustum cull offscreen zones & parked bays cleanly before scene updates / rendering
    camera.updateMatrixWorld();
    projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    viewFrustum.setFromProjectionMatrix(projScreenMatrix);
    const { paddockVisible, contactVisible, socialsVisible } = portfolioWorld.updateAreaVisibility(viewFrustum);
    for (const slot of portfolioWorld.parkedSlots) {
      const parkedRig = slot.carId ? carRigs[slot.carId] : null;
      if (parkedRig && parkedRig !== playerRig && parkedRig !== chaseRig) {
        parkedRig.root.visible = paddockVisible;
      }
    }

    const circState = driftCircuit.update(
      dt,
      clock.elapsedTime,
      playerPhysics.pos,
      playerPhysics.speedKmh,
      leadTel.yawDeg,
      playerPhysics.isDrifting,
      circuitCallbacks
    );
    publishLiveCircuit(circState.elapsedMs, circState.driftPoints);
    if (
      circState.phase !== lastCircuitPhase ||
      circState.nearStart !== lastCircuitNearStart ||
      circState.currentGate !== lastCircuitGate ||
      circState.countdownStep !== lastCircuitCountdown ||
      circState.bestLapMs !== lastCircuitBestLap
    ) {
      lastCircuitPhase = circState.phase;
      lastCircuitNearStart = circState.nearStart;
      lastCircuitGate = circState.currentGate;
      lastCircuitCountdown = circState.countdownStep;
      lastCircuitBestLap = circState.bestLapMs;
      store.setState({
        circuitPhase: circState.phase,
        circuitNearStart: circState.nearStart,
        circuitGate: circState.currentGate,
        circuitTotalGates: circState.totalGates,
        circuitCountdownStep: circState.countdownStep,
        circuitBestLapMs: circState.bestLapMs,
        circuitBestDriftPts: circState.bestDriftPts,
      });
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
    if (
      paddockVisible &&
      (Math.hypot(playerPhysics.pos.x - PADDOCK_POS.x, playerPhysics.pos.z - PADDOCK_POS.z) < 44 || inOpenBay)
    ) {
      portfolioWorld.pulsePaddockHighlight(clock.elapsedTime, inOpenBay);
    }

    if (contactVisible && Math.hypot(playerPhysics.pos.x - CONTACT_POS.x, playerPhysics.pos.z - CONTACT_POS.z) < 44) {
      portfolioWorld.updateContactBeacon(
        dt,
        clock.elapsedTime,
        playerPhysics.pos,
        store.getState().selectedContactChannel,
        (channelId) => store.getState().selectContactChannel(channelId)
      );
    }
    if (socialsVisible && Math.hypot(playerPhysics.pos.x - SOCIALS_POS.x, playerPhysics.pos.z - SOCIALS_POS.z) < 44) {
      portfolioWorld.updateSocialsStage(
        clock.elapsedTime,
        playerPhysics.pos,
        store.getState().selectedSocialId,
        (socialId) => store.getState().selectSocial(socialId)
      );
    }

    if (prox.activeZone) {
      visitedZones.add(prox.activeZone.id);
      if (visitedZones.size >= 5) {
        store.getState().unlockAchievement(
          "scout",
          "EXPLORER",
          "PROVING GROUND SCOUT",
          "Explored 5+ portfolio landmarks across the drift arena"
        );
      }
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
    const inProjectsZone = prox.activeZone?.id === "projects";
    const inStackZone = prox.activeZone?.id === "stack";
    const inWorkZone = prox.activeZone?.id === "work";
    const inCubesZone = prox.activeZone?.id === "cubes";
    const inContactZone = prox.activeZone?.id === "contact";
    const inSocialsZone = prox.activeZone?.id === "socials";
    currentInWorkZone = inWorkZone;
    currentInCubesZone = inCubesZone;
    currentInContactZone = inContactZone;
    currentInSocialsZone = inSocialsZone;

    if (!inOpenBay && !inWorkZone && !inCubesZone && !inContactZone && !inSocialsZone && canvas.style.cursor) {
      canvas.style.cursor = "";
    }

    const currentProduct = store.getState().selectedProduct;
    if (currentProduct !== lastHighlightedProduct) {
      lastHighlightedProduct = currentProduct;
      portfolioWorld.highlightWorkBoard(currentProduct);
    }
    const currentCube = store.getState().selectedCubeId;
    if (currentCube !== lastHighlightedCube) {
      lastHighlightedCube = currentCube;
      portfolioWorld.highlightProjectCube(currentCube);
    }

    if (
      badgeStr !== lastBadgeStr ||
      driftingFlag !== lastDriftingFlag ||
      atZoneFlag !== lastAtZoneFlag ||
      codeStr !== lastZoneCodeStr ||
      targetZone.title !== lastZoneTitleStr ||
      distStr !== lastZoneDistStr ||
      inAboutZone !== lastInAboutFlag ||
      inProjectsZone !== lastInProjectsFlag ||
      inStackZone !== lastInStackFlag ||
      inWorkZone !== lastInWorkFlag ||
      inCubesZone !== lastInCubesFlag ||
      inContactZone !== lastInContactFlag ||
      inSocialsZone !== lastInSocialsFlag ||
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
        inProjectsZone,
        inStackZone,
        inWorkZone,
        inCubesZone,
        inContactZone,
        inSocialsZone,
        inOpenBay,
      };
      if (!inAboutZone && lastInAboutFlag) statePatch.aboutDismissed = false;
      if (!inProjectsZone && lastInProjectsFlag) statePatch.projectsDismissed = false;
      if (!inStackZone && lastInStackFlag) statePatch.stackDismissed = false;
      if (!inWorkZone && lastInWorkFlag) statePatch.workDismissed = false;
      if (!inCubesZone && lastInCubesFlag) statePatch.cubesDismissed = false;
      if (!inContactZone && lastInContactFlag) statePatch.contactDismissed = false;
      if (!inSocialsZone && lastInSocialsFlag) statePatch.socialsDismissed = false;
      if (!inOpenBay && lastInOpenBayFlag) statePatch.garageDismissed = false;

      lastBadgeStr = badgeStr;
      lastDriftingFlag = driftingFlag;
      lastAtZoneFlag = atZoneFlag;
      lastZoneCodeStr = codeStr;
      lastZoneTitleStr = targetZone.title;
      lastZoneDistStr = distStr;
      lastInAboutFlag = inAboutZone;
      lastInProjectsFlag = inProjectsZone;
      lastInStackFlag = inStackZone;
      lastInWorkFlag = inWorkZone;
      lastInCubesFlag = inCubesZone;
      lastInContactFlag = inContactZone;
      lastInSocialsFlag = inSocialsZone;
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

    const folioPromise = folioEnv.loadAssets().then(() => {
      bumpProgress();
    });

    const [[lbGltf, gt1Gltf], parkedResults] = await Promise.all([heroPromise, parkedPromise, folioPromise]);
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
    playerRig.setCastShadow(true);
    chaseRig.setCastShadow(true);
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
      playerPhysics.reset(ABOUT_POS.x - 8, ABOUT_POS.z - 8, Math.PI / 4);
    } else if (spawnZone === "ramp") {
      playerPhysics.reset(
        RAMP_POS.x * 0.65,
        RAMP_POS.z * 0.65,
        Math.atan2(RAMP_POS.x, RAMP_POS.z)
      );
    } else if (spawnZone === "projects") {
      playerPhysics.reset(
        PROJECTS_POS.x - 3,
        PROJECTS_POS.z + 13,
        Math.atan2(PROJECTS_POS.x - (PROJECTS_POS.x - 3), PROJECTS_POS.z - (PROJECTS_POS.z + 13))
      );
    } else if (spawnZone === "stack") {
      playerPhysics.reset(
        STACK_POS.x + 11,
        STACK_POS.z + 5,
        Math.atan2(STACK_POS.x - (STACK_POS.x + 11), STACK_POS.z - (STACK_POS.z + 5))
      );
    } else if (spawnZone === "work") {
      playerPhysics.reset(WORK_POS.x - 7.8, WORK_POS.z - 7.8, Math.PI / 4);
    } else if (spawnZone === "cubes") {
      playerPhysics.reset(CUBES_POS.x - 11.2, CUBES_POS.z - 11.2, Math.PI / 4);
    } else if (spawnZone === "contact") {
      playerPhysics.reset(CONTACT_POS.x - 10, CONTACT_POS.z - 10, Math.PI / 4);
    } else if (spawnZone === "socials") {
      playerPhysics.reset(
        SOCIALS_POS.x - 11.5,
        SOCIALS_POS.z - 10,
        Math.atan2(11.5, 10)
      );
    } else if (spawnZone === "circuit") {
      const g0 = CIRCUIT_GATES[0];
      playerPhysics.reset(
        g0.x - Math.sin(g0.heading) * 6.5,
        g0.z - Math.cos(g0.heading) * 6.5,
        g0.heading
      );
    } else {
      playerPhysics.reset(0, 0, 0);
    }
    chaseAI.reset(playerPhysics.pos, playerPhysics.heading, portfolioWorld.obstacles);

    playerRig.applyTelemetry(playerPhysics.toTelemetry(), 0.016);
    chaseRig.applyTelemetry(chaseAI.toTelemetry(), 0.016);

    const camParam = urlParams.get("cam");
    if (
      camParam === "topdown" ||
      camParam === "chase" ||
      camParam === "tandem" ||
      camParam === "driver" ||
      camParam === "orbit"
    ) {
      setCameraMode(camParam);
    }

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
    window.removeEventListener("pointerdown", onPointerUnlock);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("resize", onResize);
    driftProps.dispose();
    folioEnv.dispose();
    driftAudio.dispose();
    speedLines.dispose();
    orbitControls.dispose();
    renderer.dispose();
  };
}
