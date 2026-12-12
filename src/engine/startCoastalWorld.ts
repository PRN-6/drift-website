import * as THREE from "three";
import { MapControls } from "three/examples/jsm/controls/MapControls.js";
import { addCoastalTerrain } from "./coastalTerrain.ts";
import { addFootballPitch, type PitchScore } from "./coastalFootball.ts";
import { createFireflyLantern } from "./coastalFireflies.ts";
import { createPaperAirfield, createReefKeys } from "./coastalPlaygrounds.ts";
import { createCoastalCollisions } from "./coastalPush.ts";
import { addRallyMarkers } from "./coastalRallyMarkers.ts";
import { addCoastalDetails, addCoastalGroves } from "./coastalGroves.ts";
import { createCoastalNameLetters } from "./coastalNameLetters.ts";
import { createCoastalSocialsPlaza, type CoastalSocialActive } from "./coastalSocialsPlaza.ts";
import { createCoastalHeroGarden } from "./coastalHeroGarden.ts";
import { createCoastalAreaProps } from "./coastalAreaProps.ts";
import { createStudioEnvironment } from "./createStudioEnvironment.ts";
import { createUfoCrashSite } from "./coastalUfoCrash.ts";
import { createCoastalDriver } from "./coastalDriver.ts";
import { createPortfolioAreas } from "./coastalAreas.ts";
import { coastalAudio } from "./coastalAudio.ts";
import { groundHeight, HERO_GARDEN, mapStand, portfolioSites, type PortfolioId } from "./coastalLayout.ts";
import { rallyFeatureAt } from "./coastalRally.ts";
import type { Destination } from "./coastalMap.ts";
import type { InputState } from "../types/arena.ts";
import type { WorkshopExhibit } from "../portfolioData.ts";

const bindings: Record<string, keyof InputState> = {
  KeyW: "forward", ArrowUp: "forward", KeyS: "backward", ArrowDown: "backward",
  KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right", Space: "handbrake",
};

export type NearbyLocation = PortfolioId | "map" | "fireflies" | "airfield" | "reefkeys" | "football";

export function startCoastalWorld(
  canvas: HTMLCanvasElement,
  onInput: (input: InputState) => void,
  onSocialChange: (social: CoastalSocialActive | null) => void,
  onLocation: (location: NearbyLocation | null) => void,
  onOpen: (location: PortfolioId | "map") => void,
  areaPrompt?: { current: HTMLButtonElement | null },
  options?: {
    waitForIntro?: boolean;
    onProgress?: (done: number, total: number) => void;
    onPitchScore?: (score: PitchScore) => void;
    onFireflyRelease?: (count: number) => void;
    onExhibitChange?: (item: WorkshopExhibit, index: number, total: number) => void;
  }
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
  const manager = new THREE.LoadingManager();
  const assets = new Promise<void>((resolve, reject) => {
    manager.onProgress = (_, done, total) => options?.onProgress?.(done, total);
    manager.onLoad = () => {
      manager.onProgress = manager.onError = () => {};
      resolve();
    };
    manager.onError = url => reject(new Error("Could not load " + url));
  });
  const terrainField = addCoastalTerrain(scene, time);
  const groves = addCoastalGroves(scene, time, manager);
  const pitch = addFootballPitch(scene, groves.obstacles, options?.onPitchScore);
  const lantern = createFireflyLantern(scene, groves.obstacles);
  const airfield = createPaperAirfield(scene, groves.obstacles);
  const reefKeys = createReefKeys(scene, groves.obstacles, hz => coastalAudio.playReefNote(hz));
  addRallyMarkers(scene, groves.obstacles);
  addCoastalDetails(scene, groves.obstacles);
  const nameLetters = createCoastalNameLetters(scene);
  const socialsPlaza = createCoastalSocialsPlaza(scene, groves.obstacles, manager);
  const heroGarden = createCoastalHeroGarden(scene, groves.obstacles, time);
  const areaProps = createCoastalAreaProps(scene);
  const vehicleReflections = createStudioEnvironment(renderer);
  const ufoCrash = createUfoCrashSite(scene, groves.obstacles, vehicleReflections, manager);
  const areas = createPortfolioAreas(scene, groves.obstacles, manager, [{ object: heroGarden.statue, id: "controls" }]);
  const { workshop, workBay } = areas;
  let activeBay = workshop;
  const notifyExhibit = (item: WorkshopExhibit, index: number, total: number) => {
    options?.onExhibitChange?.(item, index, total);
  };
  const unsubWorkshop = options?.onExhibitChange ? workshop.subscribe((item, index, total) => {
    if (activeBay === workshop) notifyExhibit(item, index, total);
  }) : null;
  const unsubWorkBay = options?.onExhibitChange ? workBay.subscribe((item, index, total) => {
    if (activeBay === workBay) notifyExhibit(item, index, total);
  }) : null;
  const closeUp = new THREE.PerspectiveCamera(26, 1, 0.1, 180);
  const focus = new THREE.Vector3();
  const projected = new THREE.Vector3();
  const socialAnchor = new THREE.Vector3();
  const promptAnchors: Record<NearbyLocation, THREE.Vector3> = {
    fireflies: lantern.anchor,
    airfield: airfield.anchor,
    reefkeys: reefKeys.anchor,
    football: pitch.anchor,
    work: new THREE.Vector3(-69.6, groundHeight(-69.6, 29.8) + 1.55, 29.8),
    projects: new THREE.Vector3(-49.8, groundHeight(-49.8, -26.8) + 1.45, -26.8),
    contact: new THREE.Vector3(89.0, groundHeight(89.0, -59.4) + 1.5, -59.4),
    about: new THREE.Vector3(19.6, groundHeight(19.6, -57.2) + 1.55, -57.2),
    controls: new THREE.Vector3(89.6, groundHeight(89.6, 30.2) + 1.5, 30.2),
    map: new THREE.Vector3(mapStand.x, groundHeight(mapStand.x, mapStand.z) + 1.85, mapStand.z),
  };
  const sky = new THREE.Color(0x87d9f6);
  const sea = scene.background.clone();
  let inspecting = false, transition = 0;
  let controlsOpen = false, controlsBlend = 0, preControlsZoom = 1;
  const shrinePos = new THREE.Vector3(HERO_GARDEN.x, groundHeight(HERO_GARDEN.x, HERO_GARDEN.z) + 1.05, HERO_GARDEN.z + 1.45);
  const shrineCamTarget = new THREE.Vector3();
  const driveCamTarget = new THREE.Vector3();
  const camRightVec = new THREE.Vector3();
  const camUpVec = new THREE.Vector3();
  const camGroundFwd = new THREE.Vector3();
  function renderWorkshop() {
    const t = transition * transition * (3 - 2 * transition);
    const aspect = camera.right / camera.top;
    const distance = activeBay.eye.distanceTo(activeBay.target);
    const height = Math.max(6.4, 12.6 / aspect);
    focus.lerpVectors(controls.target, activeBay.target, t);
    closeUp.position.lerpVectors(camera.position, activeBay.eye, t);
    closeUp.lookAt(focus);
    closeUp.aspect = aspect;
    closeUp.fov = THREE.MathUtils.radToDeg(2 * Math.atan(height / (2 * distance)));
    closeUp.updateProjectionMatrix();
    // Match the two projections at the focal plane so entering and leaving never snaps.
    const projection = closeUp.projectionMatrix;
    projection.multiplyScalar(1 / distance);
    for (let i = 0; i < 16; i++) {
      projection.elements[i] = THREE.MathUtils.lerp(camera.projectionMatrix.elements[i], projection.elements[i], t);
    }
    closeUp.projectionMatrixInverse.copy(projection).invert();
    (scene.background as THREE.Color).lerpColors(sea, sky, t);
    // A truck parked at the bay door can obscure the bottom row of controls.
    driver.setVisible(t < 0.72);
    renderer.render(scene, closeUp);
  }
  let nearby: NearbyLocation | null = null;
  let paused = false;
  let waitingIntro = Boolean(options?.waitForIntro);
  let entering = false;
  let entryProgress = 0;
  let activeSocial: CoastalSocialActive | null = null;
  let dynamicMoved = false;
  let dynamicWasActive = false;
  let lastDynamicShadowMs = 0;
  const collisions = createCoastalCollisions(groves.obstacles);
  const driver = createCoastalDriver(scene, renderer, {
    stepDynamic(dt, car) {
      const benchStep = groves.stepDynamic(dt, car);
      const letterStep = nameLetters.step(dt, car);
      const areaStep = areaProps.step(dt, car);
      const ufoStep = ufoCrash.step(dt, car);
      const contact = collisions.step(dt, car);
      pitch.checkGoal(collisions.resetOne);
      if (heroGarden.crush(car)) dynamicMoved = true;
      if (contact.moved || benchStep.moved || letterStep.dirtyShadows || areaStep.dirtyShadows || ufoStep.dirtyShadows) dynamicMoved = true;
      const propHit = Math.max(contact.propImpact, benchStep.impact, letterStep.impact, areaStep.impact, ufoStep.impact);
      const heavyHit = contact.heavyImpact * 0.14;
      if (heavyHit > 0.16 && heavyHit >= propHit) {
        coastalAudio.playCollision(heavyHit, "heavy");
      } else if (propHit > 0.14) {
        coastalAudio.playCollision(propHit, "prop");
      }
      return Math.max(contact.impact, benchStep.impact, letterStep.impact, areaStep.impact, ufoStep.impact);
    },
    onCollision(strength, heavy) {
      coastalAudio.playCollision(strength, heavy ? "heavy" : "prop");
    },
    onSplashBurst(strength, watery) {
      coastalAudio.playSplashBurst(strength, watery);
    },
    resetDynamic() {
      groves.resetDynamic();
      nameLetters.reset();
      areaProps.reset();
      ufoCrash.reset();
      collisions.reset();
      heroGarden.reset();
      dynamicMoved = false;
      dynamicWasActive = false;
      renderer.shadowMap.needsUpdate = true;
    },
  }, vehicleReflections, manager);
  let camShake = 0;
  let camGroundY = groundHeight(driver.position.x, driver.position.z);
  const target = new THREE.Vector3();
  function frameControlsView(blend: number, baseTarget: THREE.Vector3) {
    const smooth = blend * blend * (3 - 2 * blend);
    const width = Math.max(canvas.clientWidth, 1);
    const height = Math.max(canvas.clientHeight, 1);
    const portrait = width <= 820 && height > 520;
    const targetZoom = portrait ? 0.92 : 1.04;
    const zoom = THREE.MathUtils.lerp(preControlsZoom, targetZoom, smooth);
    camera.zoom = zoom;
    camera.updateProjectionMatrix();

    // Compute camera screen axes projected cleanly so Controls sits inside the left open frame (desktop)
    // or top open frame (portrait mobile).
    camRightVec.set(offset.z, 0, -offset.x).normalize();
    camGroundFwd.set(-offset.x, 0, -offset.z).normalize();
    const visibleHalfH = (camera.top - camera.bottom) * 0.5 / zoom;
    const visibleHalfW = (camera.right - camera.left) * 0.5 / zoom;

    shrineCamTarget.copy(shrinePos);
    if (portrait) {
      shrineCamTarget.addScaledVector(camGroundFwd, -visibleHalfH * 0.56);
    } else {
      shrineCamTarget.addScaledVector(camRightVec, visibleHalfW * 0.49);
      shrineCamTarget.addScaledVector(camGroundFwd, 0.25);
    }
    camUpVec.lerpVectors(baseTarget, shrineCamTarget, smooth);
    controls.target.copy(camUpVec);
    camera.position.copy(controls.target).add(offset);
    controls.update();
  }
  function follow(blend: number) {
    target.copy(driver.position);
    // Track smooth base island elevation instead of transient ramps, bumps, pits, or jump air
    // so vertical jumps, pothole drops, and bump bounces remain clearly visible on screen.
    const baseTerrainY = groundHeight(target.x, target.z) - rallyFeatureAt(target.x, target.z).height;
    camGroundY += (baseTerrainY - camGroundY) * blend;
    target.y = camGroundY + 0.48;
    // Frame the building and its approach together when parked in the forecourt.
    for (const site of portfolioSites) {
      const distance = Math.hypot(site.x - target.x, site.z - target.z);
      const amount = 1 - THREE.MathUtils.smoothstep(distance, 4, 11);
      // The angled roofs extend to the right in the fixed driving view.
      if (site.id === "work") target.x += 1.25 * amount;
      if (site.id === "projects") target.x += 0.74 * amount;
      if (site.id === "controls") target.z -= 1.0 * amount;
      target.z -= amount * 3.22;
      target.y += amount * 0.6;
    }
    driveCamTarget.lerp(target, blend);
    if (controlsBlend > 0) {
      frameControlsView(controlsBlend, driveCamTarget);
      return;
    }
    controls.target.copy(driveCamTarget);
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
    camGroundY = groundHeight(driver.position.x, driver.position.z);
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    controlsBlend = 0;
    controlsOpen = false;
    driveCamTarget.copy(driver.position);
    follow(1);
  }
  driveCamTarget.copy(driver.position);
  follow(1);
  if (waitingIntro) {
    driver.setVisible(false);
    camera.zoom = 0.64;
    offset.set(13.5, 36, 42);
    camera.updateProjectionMatrix();
    follow(1);
  }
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
    if (event.target instanceof HTMLElement && (event.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName))) {
      return;
    }
    if (event.type === "keydown") coastalAudio.unlock();
    if (inspecting && event.type === "keydown" && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey) {
      if (bindings[event.code] && event.code !== "Space") {
        event.preventDefault();
        coastalAudio.playClick();
        activeBay.navigate(["KeyA", "KeyW", "ArrowUp", "ArrowLeft"].includes(event.code) ? -1 : 1);
      }
      return;
    }
    if (waitingIntro || paused || controlsOpen || transition > 0 || event.target instanceof HTMLButtonElement && event.code === "Enter") return;
    const down = event.type === "keydown";
    if (down && (event.metaKey || event.ctrlKey || event.altKey)) return;
    if (down && event.code === "Space" && event.target instanceof HTMLButtonElement) return;
    if (event.code === "KeyR" && down && !event.repeat) {
      coastalAudio.playClick();
      reset();
    }
    if (!bindings[event.code]) return;
    event.preventDefault();
    setPressed(event.code, down);
  }
  function pointerRay(event: MouseEvent) {
    const bounds = canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(
      2 * (event.clientX - bounds.left) / bounds.width - 1,
      1 - 2 * (event.clientY - bounds.top) / bounds.height
    ), inspecting ? closeUp : camera);
    return ray;
  }
  function nearbyAttraction() {
    if (lantern.inRange(driver.position.x, driver.position.z)) return "fireflies";
    if (airfield.inRange(driver.position.x, driver.position.z)) return "airfield";
    if (reefKeys.inRange(driver.position.x, driver.position.z)) return "reefkeys";
    if (pitch.inRange(driver.position.x, driver.position.z)) return "football";
    return null;
  }
  function activateAttraction(id: "fireflies" | "airfield" | "reefkeys" | "football") {
    if (disposed || waitingIntro || paused || inspecting || transition || id !== nearbyAttraction()) return;
    if (id === "fireflies") {
      const count = lantern.release();
      options?.onFireflyRelease?.(count);
      coastalAudio.playClick();
    } else if (id === "airfield") {
      airfield.launch();
      coastalAudio.playClick();
    } else if (id === "reefkeys") {
      reefKeys.playSweep();
    } else {
      pitch.resetBall(collisions.resetOne);
      coastalAudio.playClick();
    }
  }
  function pickAttraction(ray: THREE.Raycaster) {
    const id = nearbyAttraction();
    if (!id) return null;
    const hit = id === "fireflies" ? lantern.hit(ray)
      : id === "airfield" ? airfield.hit(ray)
      : id === "reefkeys" ? reefKeys.hit(ray)
      : pitch.hit(ray);
    return hit ? id : null;
  }
  function hoverArea(event: MouseEvent) {
    if (inspecting && transition === 1) canvas.style.cursor = activeBay.pick(pointerRay(event)) ? "pointer" : "";
    else if (!paused && !controlsOpen && !transition) {
      const ray = pointerRay(event);
      canvas.style.cursor = pickAttraction(ray) || socialsPlaza.pick(ray) || areas.pick(ray) ? "pointer" : "";
    }
  }
  function pickArea(event: MouseEvent) {
    coastalAudio.unlock();
    if (paused || controlsOpen || waitingIntro) return;
    const ray = pointerRay(event);
    if (inspecting || transition > 0) {
      if (inspecting && transition === 1) {
        const action = activeBay.pick(ray);
        if (action) {
          coastalAudio.playClick();
          action();
        }
      }
      return;
    }
    const attraction = pickAttraction(ray);
    if (attraction) {
      activateAttraction(attraction);
      return;
    }
    const socialHit = socialsPlaza.pick(ray);
    if (socialHit) {
      coastalAudio.playEnter("open");
      window.open(socialHit.href, "_blank", "noopener,noreferrer");
      return;
    }
    const selected = areas.pick(ray);
    if (selected) {
      coastalAudio.playEnter("open");
      onOpen(selected);
    }
  }
  canvas.addEventListener("click", pickArea);
  canvas.addEventListener("pointermove", hoverArea);
  function clearInput() { pressed.clear(); syncInput(); }
  function visibility() { if (document.hidden) clearInput(); }
  window.addEventListener("keydown", keyboard);
  window.addEventListener("keyup", keyboard);
  window.addEventListener("blur", clearInput);
  document.addEventListener("visibilitychange", visibility);
  const ready = Promise.all([assets, driver.ready, groves.ready, socialsPlaza.ready, areas.ready]).then(() => {
    if (disposed) return;
    renderer.shadowMap.needsUpdate = true;
    // Compile the island materials and populate the shadow cache before the reveal.
    if (waitingIntro) renderer.render(scene, camera);
  });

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
    if (paused && transition === 0 && controlsBlend === 0) renderer.render(scene, camera);
    else if (controlsBlend > 0) {
      frameControlsView(controlsBlend, driveCamTarget);
      renderer.render(scene, camera);
    }
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  const idleInput: InputState = { forward: false, backward: false, left: false, right: false, handbrake: false };
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let lastFrame = 0;
  renderer.setAnimationLoop((ms: number) => {
    const dt = lastFrame ? Math.min(0.075, (ms - lastFrame) / 1000) : 0;
    lastFrame = ms;
    if (paused || waitingIntro) {
      coastalAudio.updateFrame({
        dt,
        drivingActive: false,
        paused,
        speedMs: 0,
        throttle: false,
        airborne: false,
        gravelIntensity: 0,
        waterIntensity: 0,
        mudIntensity: 0,
        coastProximity: 0.75,
        meadowAmount: 0.5,
      });
      return;
    }
    if (!motion.matches) time.value = ms * 0.001;
    if (entering) {
      entryProgress = Math.min(1, entryProgress + dt / 1.0);
      const ease = 1 - Math.pow(1 - entryProgress, 3);
      camera.zoom = THREE.MathUtils.lerp(0.64, 1.0, ease);
      offset.set(
        THREE.MathUtils.lerp(13.5, 8.5, ease),
        THREE.MathUtils.lerp(36, 26, ease),
        THREE.MathUtils.lerp(42, 30, ease)
      );
      camera.updateProjectionMatrix();
      if (entryProgress >= 1) {
        entering = false;
        offset.set(8.5, 26, 30);
        camera.zoom = 1.0;
        camera.updateProjectionMatrix();
      }
    }
    if (inspecting || transition > 0) {
      const step = motion.matches ? 1 : dt / 0.85;
      transition = THREE.MathUtils.clamp(transition + (inspecting ? step : -step), 0, 1);
      renderWorkshop();
      if (!transition) controls.enabled = true;
      return;
    }
    if (controlsOpen || controlsBlend > 0) {
      const step = motion.matches ? 1 : Math.max(dt, 0.016) / 0.34;
      controlsBlend = THREE.MathUtils.clamp(controlsBlend + (controlsOpen ? step : -step), 0, 1);
      if (controlsOpen) {
        coastalAudio.updateFrame({
          dt,
          drivingActive: false,
          paused: true,
          speedMs: 0,
          throttle: false,
          airborne: false,
          gravelIntensity: 0,
          waterIntensity: 0,
          mudIntensity: 0,
          coastProximity: 0.75,
          meadowAmount: 0.5,
        });
        frameControlsView(controlsBlend, driveCamTarget);
        lantern.update(dt, camera, motion.matches);
        renderer.render(scene, camera);
        return;
      }
      if (controlsBlend === 0) {
        camera.zoom = preControlsZoom;
        camera.updateProjectionMatrix();
        controls.enabled = !inspecting && !paused && !transition;
      }
    }
    const lockDrive = waitingIntro || (entering && entryProgress < 0.72) || controlsOpen;
    const { respawned, impact, audio } = driver.update(dt, lockDrive ? idleInput : input);
    coastalAudio.updateFrame({
      dt,
      drivingActive: !waitingIntro && (!entering || entryProgress >= 0.25),
      paused: inspecting,
      ...audio,
    });
    if (impact > 0) dynamicMoved = true;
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
    lantern.update(dt, camera, motion.matches);
    airfield.update(dt, motion.matches);
    ufoCrash.update(dt, motion.matches, camera);
    reefKeys.update(dt, driver.position.x, driver.position.z, audio.airborne);
    const location = nearbyAttraction() ?? portfolioSites.find(site =>
      Math.hypot(driver.position.x - site.x, driver.position.z - site.z) <= 10
    )?.id ?? (Math.hypot(driver.position.x - mapStand.x, driver.position.z - mapStand.z) < 5 ? "map" : null);
    if (nearby !== location) {
      canvas.style.cursor = "";
      nearby = location;
      if (location) coastalAudio.playZonePing();
      onLocation(location);
    }
    const nextSocial = socialsPlaza.step(time.value, driver.position.x, driver.position.z);
    if ((nextSocial?.id ?? null) !== (activeSocial?.id ?? null)) {
      activeSocial = nextSocial;
      if (nextSocial) coastalAudio.playZonePing();
      onSocialChange?.(activeSocial);
    }
    if ((location || activeSocial) && areaPrompt?.current) {
      camera.updateMatrixWorld();
      const targetPos = location
        ? promptAnchors[location]
        : socialAnchor.set(activeSocial!.anchor.x, activeSocial!.anchor.y, activeSocial!.anchor.z);
      projected.copy(targetPos).project(camera);
      const prompt = areaPrompt.current;
      prompt.style.left = `${THREE.MathUtils.clamp((projected.x + 1) * 50, 19, 81)}%`;
      prompt.style.top = `${THREE.MathUtils.clamp((1 - projected.y) * 50, 18, 70)}%`;
      prompt.hidden = projected.z > 1 || projected.z < -1;
    }
    renderer.render(scene,camera);
  });

  return {
    ready, reset, activateAttraction,
    workshopInfo: () => activeBay.getCurrent(),
    navigateWorkshop: (dir: number) => { coastalAudio.playClick(); activeBay.navigate(dir); },
    enterWorld() {
      waitingIntro = false;
      entering = true;
      entryProgress = 0;
      clearInput();
      driver.triggerSkyDrop(15.5);
      follow(1);
    },
    setView(view: PortfolioId | "map" | null) {
      inspecting = view === "projects" || view === "work";
      if (view === "work") activeBay = workBay;
      else if (view === "projects") activeBay = workshop;
      const nextControls = view === "controls";
      if (nextControls && !controlsOpen) {
        preControlsZoom = camera.zoom;
      }
      controlsOpen = nextControls;
      paused = !!view && !inspecting && !controlsOpen;
      controls.enabled = !view && !transition && controlsBlend === 0;
      canvas.style.cursor = "";
      if (view) clearInput();
      lastFrame = 0;
    },
    player() {
      return { x: driver.position.x, z: driver.position.z, heading: driver.heading };
    },
    travel(site: Destination) {
      clearInput();
      transition = 0;
      driver.setVisible(true);
      (scene.background as THREE.Color).copy(sea);
      camShake = 0;
      driver.travel(site.x, site.z, site.heading);
      follow(1);
    },
    setTouchInput: (key: keyof InputState, down: boolean) => {
      if (!paused && !inspecting && !controlsOpen && !transition) setPressed(key, down);
    },
    dispose() {
      disposed = true;
      unsubWorkshop?.();
      unsubWorkBay?.();
      coastalAudio.silenceDriving();
      renderer.setAnimationLoop(null);
      observer.disconnect();
      window.removeEventListener("keydown", keyboard);
      window.removeEventListener("keyup", keyboard);
      window.removeEventListener("blur", clearInput);
      document.removeEventListener("visibilitychange", visibility);
      canvas.removeEventListener("click", pickArea);
      canvas.removeEventListener("pointermove", hoverArea);
      controls.dispose();
      driver.dispose();
      nameLetters.dispose();
      socialsPlaza.dispose();
      heroGarden.dispose();
      areaProps.dispose();
      ufoCrash.dispose();
      vehicleReflections.dispose();
      areas.dispose();
      groves.dispose();
      pitch.dispose();
      lantern.dispose();
      airfield.dispose();
      reefKeys.dispose();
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
