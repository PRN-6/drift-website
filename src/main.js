import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

import "./styles.css";
import { setupCarRig } from "./carRig.js";
import { DriftSmokeSystem } from "./smokeSystem.js";

// ---------------------------------------------------------------------------
// Procedural Sunset / Twilight Sky Dome
// ---------------------------------------------------------------------------

function createSkyDome(sunDir) {
  const skyGeo = new THREE.SphereGeometry(1800, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
      uZenithColor: { value: new THREE.Color(0x1b345c) },
      uHorizonColor: { value: new THREE.Color(0xf29a58) },
      uGroundColor: { value: new THREE.Color(0x282120) },
      uSunColor: { value: new THREE.Color(0xffe1b0) },
      uSunGlowStrength: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunColor;
      uniform float uSunGlowStrength;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;
        vec3 sky = mix(uHorizonColor, uZenithColor, pow(clamp(h, 0.0, 1.0), 0.55));
        if (h < 0.0) {
          sky = mix(uHorizonColor, uGroundColor, clamp(-h * 3.5, 0.0, 1.0));
        }

        float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
        float mieWide = pow(sunCos, 6.0) * 0.42 * uSunGlowStrength;
        float mieCore = pow(sunCos, 64.0) * 0.85 * uSunGlowStrength;
        float sunDisc = smoothstep(0.99935, 0.99975, sunCos) * 4.5 * uSunGlowStrength;

        vec3 col = sky + uSunColor * (mieWide + mieCore + sunDisc);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(skyGeo, skyMat);
}

// ---------------------------------------------------------------------------
// Track Interpolation Helpers
// ---------------------------------------------------------------------------

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function sampleCarState(a, b, alpha, out) {
  out.pos[0] = lerp(a.pos[0], b.pos[0], alpha);
  out.pos[1] = lerp(a.pos[1], b.pos[1], alpha);
  out.pos[2] = lerp(a.pos[2], b.pos[2], alpha);

  const qa = new THREE.Quaternion(a.quat[0], a.quat[1], a.quat[2], a.quat[3]);
  const qb = new THREE.Quaternion(b.quat[0], b.quat[1], b.quat[2], b.quat[3]);
  qa.slerp(qb, alpha);
  out.quat[0] = qa.x;
  out.quat[1] = qa.y;
  out.quat[2] = qa.z;
  out.quat[3] = qa.w;

  out.yawDeg = lerp(a.yawDeg, b.yawDeg, alpha);
  out.steerRad = lerp(a.steerRad, b.steerRad, alpha);
  out.spinDist = lerp(a.spinDist, b.spinDist, alpha);
  out.rollRad = lerp(a.rollRad, b.rollRad, alpha);
  out.pitchRad = lerp(a.pitchRad, b.pitchRad, alpha);
  out.smoke = lerp(a.smoke, b.smoke, alpha);
  out.dist = lerp(a.dist, b.dist, alpha);
}

function getInterpolatedFrame(frames, tNorm) {
  const clamped = Math.max(0, Math.min(1, tNorm));
  const fIdx = clamped * (frames.length - 1);
  const i0 = Math.min(frames.length - 2, Math.floor(fIdx));
  const alpha = fIdx - i0;
  const a = frames[i0];
  const b = frames[i0 + 1];

  const lead = { pos: [0, 0, 0], quat: [0, 0, 0, 1] };
  const chase = { pos: [0, 0, 0], quat: [0, 0, 0, 1] };
  sampleCarState(a.lead, b.lead, alpha, lead);
  sampleCarState(a.chase, b.chase, alpha, chase);

  const cams = {};
  for (const key of ["drone", "chase", "apex", "exit"]) {
    const ca = a.cams[key];
    const cb = b.cams[key];
    cams[key] = {
      pos: [lerp(ca.pos[0], cb.pos[0], alpha), lerp(ca.pos[1], cb.pos[1], alpha), lerp(ca.pos[2], cb.pos[2], alpha)],
      tgt: [lerp(ca.tgt[0], cb.tgt[0], alpha), lerp(ca.tgt[1], cb.tgt[1], alpha), lerp(ca.tgt[2], cb.tgt[2], alpha)],
      fov: lerp(ca.fov, cb.fov, alpha),
    };
  }

  return {
    frameFloat: 1 + fIdx,
    tNorm: clamped,
    lead,
    chase,
    cams,
  };
}

// ---------------------------------------------------------------------------
// Application Bootstrap
// ---------------------------------------------------------------------------

async function init() {
  const canvas = document.getElementById("viewport");
  const loaderEl = document.getElementById("loader");
  const loaderStatus = document.getElementById("loader-status");
  const loaderBar = document.getElementById("loader-bar");

  // Renderer setup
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
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2(0xd89e6c, 0.0019);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.2, 2600);
  const orbitControls = new OrbitControls(camera, canvas);
  orbitControls.enableDamping = true;
  orbitControls.dampingFactor = 0.07;
  orbitControls.maxDistance = 160;
  orbitControls.minDistance = 2.6;
  orbitControls.maxPolarAngle = Math.PI * 0.495;
  orbitControls.enabled = false;

  // Post-processing bloom
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.26,
    0.55,
    0.92
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  // 1. Load Track Telemetry JSON
  loaderStatus.textContent = "Loading mountain spline & tandem drift telemetry...";
  loaderBar.style.width = "15%";
  const trackResp = await fetch("/data/scene_track.json");
  const trackData = await trackResp.json();

  const sunDir = new THREE.Vector3(...trackData.sunDir).normalize();
  const skyDome = createSkyDome(sunDir);
  scene.add(skyDome);

  // Lights
  const hemiLight = new THREE.HemisphereLight(0x88b4e6, 0x3b2f26, 0.85);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffcf96, 3.6);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 160;
  sunLight.shadow.camera.left = -28;
  sunLight.shadow.camera.right = 28;
  sunLight.shadow.camera.top = 28;
  sunLight.shadow.camera.bottom = -28;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Build PMREM reflection cubemap from the procedural Sky Dome
  const pmrem = new THREE.PMREMGenerator(renderer);
  const skyOnlyScene = new THREE.Scene();
  const reflectionSky = createSkyDome(sunDir);
  skyOnlyScene.add(reflectionSky);

  function refreshAtmosphere(isTwilight) {
    if (isTwilight) {
      skyDome.material.uniforms.uZenithColor.value.setHex(0x091326);
      skyDome.material.uniforms.uHorizonColor.value.setHex(0x3a4e73);
      skyDome.material.uniforms.uGroundColor.value.setHex(0x0b0e14);
      skyDome.material.uniforms.uSunColor.value.setHex(0x9ab8f5);
      skyDome.material.uniforms.uSunGlowStrength.value = 0.25;
      fog.color.setHex(0x28354d);
      fog.density = 0.0026;
      hemiLight.color.setHex(0x526fa3);
      hemiLight.groundColor.setHex(0x161922);
      hemiLight.intensity = 0.72;
      sunLight.color.setHex(0x8aa8e8);
      sunLight.intensity = 1.15;
      renderer.toneMappingExposure = 1.2;
      bloomPass.strength = 0.42;
    } else {
      skyDome.material.uniforms.uZenithColor.value.setHex(0x1b345c);
      skyDome.material.uniforms.uHorizonColor.value.setHex(0xf29a58);
      skyDome.material.uniforms.uGroundColor.value.setHex(0x282120);
      skyDome.material.uniforms.uSunColor.value.setHex(0xffe1b0);
      skyDome.material.uniforms.uSunGlowStrength.value = 1.0;
      fog.color.setHex(0xd89e6c);
      fog.density = 0.0018;
      hemiLight.color.setHex(0x8cb5e6);
      hemiLight.groundColor.setHex(0x3b2f26);
      hemiLight.intensity = 0.85;
      sunLight.color.setHex(0xffcb8c);
      sunLight.intensity = 3.6;
      renderer.toneMappingExposure = 1.04;
      bloomPass.strength = 0.25;
    }

    reflectionSky.material.uniforms.uZenithColor.value.copy(skyDome.material.uniforms.uZenithColor.value);
    reflectionSky.material.uniforms.uHorizonColor.value.copy(skyDome.material.uniforms.uHorizonColor.value);
    reflectionSky.material.uniforms.uGroundColor.value.copy(skyDome.material.uniforms.uGroundColor.value);
    reflectionSky.material.uniforms.uSunColor.value.copy(skyDome.material.uniforms.uSunColor.value);
    reflectionSky.material.uniforms.uSunGlowStrength.value = skyDome.material.uniforms.uSunGlowStrength.value;

    const envRT = pmrem.fromScene(skyOnlyScene, 0.02);
    if (scene.environment) scene.environment.dispose();
    scene.environment = envRT.texture;
  }

  refreshAtmosphere(false);

  // 2. Load 3D Environment + Both Nissan GT-Rs concurrently
  const gltfLoader = new GLTFLoader();
  const loadModel = (url) =>
    new Promise((resolve, reject) => gltfLoader.load(url, resolve, undefined, reject));

  loaderStatus.textContent = "Loading mountain terrain, 2K asphalt road & pine forest...";
  loaderBar.style.width = "35%";
  const envGltf = await loadModel("/models/mountain_pass_env.glb");
  envGltf.scene.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !o.name.includes("Road") && !o.name.includes("Distant");
      o.receiveShadow = true;
      if (o.material && o.material.name === "Mat_AmberReflector") {
        o.material.emissiveIntensity = 2.0;
      }
    }
  });
  scene.add(envGltf.scene);

  loaderStatus.textContent = "Loading 2017 LB-Works GT-R R35 & 2011 GT-R GT1 #22...";
  loaderBar.style.width = "70%";
  const [lbGltf, gt1Gltf] = await Promise.all([
    loadModel("/models/lbworks_gtr.glb"),
    loadModel("/models/gt1_jrm22.glb"),
  ]);

  const leadRig = setupCarRig(lbGltf.scene, "LBWorks_GTR", true);
  const chaseRig = setupCarRig(gt1Gltf.scene, "GT1_JRM22", false);
  scene.add(leadRig.root);
  scene.add(chaseRig.root);

  const smokeSystem = new DriftSmokeSystem(scene, 240);

  loaderBar.style.width = "100%";
  loaderStatus.textContent = "Ready!";
  setTimeout(() => loaderEl.classList.add("done"), 250);

  // ---------------------------------------------------------------------------
  // State & UI Controls
  // ---------------------------------------------------------------------------

  const state = {
    playing: true,
    tNorm: 0.0,
    speed: 1.0,
    camMode: "auto", // auto | drone | chase | apex | exit | orbit
    focusTarget: "tandem", // tandem | lead | chase
    lightsOn: true,
    twilight: false,
    lastOrbitAnchor: new THREE.Vector3(),
  };

  // UI Elements
  const hudEl = document.getElementById("hud");
  const btnShowUi = document.getElementById("btn-show-ui");
  const btnHideUi = document.getElementById("btn-hide-ui");
  const btnPlay = document.getElementById("btn-play");
  const timelineEl = document.getElementById("timeline");
  const timeReadout = document.getElementById("time-readout");
  const sectorBadge = document.getElementById("sector-badge");
  const telSpeed = document.getElementById("tel-speed");
  const telSlip = document.getElementById("tel-slip");
  const telSteer = document.getElementById("tel-steer");
  const telSmoke = document.getElementById("tel-smoke");
  const btnLights = document.getElementById("btn-lights");
  const videoModal = document.getElementById("video-modal");
  const previewVideo = document.getElementById("preview-video");

  const camButtons = Array.from(document.querySelectorAll(".cam-pill"));
  const carTabButtons = Array.from(document.querySelectorAll(".car-tab"));
  const speedButtons = Array.from(document.querySelectorAll(".speed-btn"));

  function setCameraMode(mode) {
    state.camMode = mode;
    camButtons.forEach((b) => b.classList.toggle("active", b.dataset.cam === mode));

    const isOrbit = mode === "orbit";
    orbitControls.enabled = isOrbit;
    if (isOrbit) {
      const sample = getInterpolatedFrame(trackData.frames, state.tNorm);
      const anchor = getFocusAnchor(sample);
      orbitControls.target.copy(anchor);
      state.lastOrbitAnchor.copy(anchor);
      // Offset camera slightly cleanly when entering free orbit if very close
      if (camera.position.distanceTo(anchor) < 3.0) {
        camera.position.copy(anchor).add(new THREE.Vector3(7, 3.2, -7));
      }
    }
  }

  function getFocusAnchor(sample) {
    const pLead = new THREE.Vector3(...sample.lead.pos).add(new THREE.Vector3(0, 0.7, 0));
    const pChase = new THREE.Vector3(...sample.chase.pos).add(new THREE.Vector3(0, 0.7, 0));
    if (state.focusTarget === "lead") return pLead;
    if (state.focusTarget === "chase") return pChase;
    return pLead.lerp(pChase, 0.5);
  }

  camButtons.forEach((btn) => btn.addEventListener("click", () => setCameraMode(btn.dataset.cam)));

  carTabButtons.forEach((btn) =>
    btn.addEventListener("click", () => {
      state.focusTarget = btn.dataset.focus;
      carTabButtons.forEach((b) => b.classList.toggle("active", b === btn));
      if (state.camMode !== "orbit") {
        setCameraMode("orbit");
        const sample = getInterpolatedFrame(trackData.frames, state.tNorm);
        const anchor = getFocusAnchor(sample);
        orbitControls.target.copy(anchor);
        state.lastOrbitAnchor.copy(anchor);
        camera.position.copy(anchor).add(new THREE.Vector3(5.8, 2.2, 5.2));
      }
    })
  );

  speedButtons.forEach((btn) =>
    btn.addEventListener("click", () => {
      state.speed = parseFloat(btn.dataset.speed);
      speedButtons.forEach((b) => b.classList.toggle("active", b === btn));
    })
  );

  function togglePlay() {
    state.playing = !state.playing;
    btnPlay.textContent = state.playing ? "Pause" : "Play";
  }
  btnPlay.addEventListener("click", togglePlay);

  timelineEl.addEventListener("input", () => {
    state.tNorm = parseFloat(timelineEl.value);
    smokeSystem.clear();
  });

  document.getElementById("btn-mood-golden").addEventListener("click", (e) => {
    state.twilight = false;
    e.target.classList.add("active");
    document.getElementById("btn-mood-twilight").classList.remove("active");
    refreshAtmosphere(false);
    smokeSystem.setMood(false);
  });

  document.getElementById("btn-mood-twilight").addEventListener("click", (e) => {
    state.twilight = true;
    e.target.classList.add("active");
    document.getElementById("btn-mood-golden").classList.remove("active");
    refreshAtmosphere(true);
    smokeSystem.setMood(true);
  });

  btnLights.addEventListener("click", () => {
    state.lightsOn = !state.lightsOn;
    leadRig.setLightsEnabled(state.lightsOn);
    chaseRig.setLightsEnabled(state.lightsOn);
    btnLights.classList.toggle("active", state.lightsOn);
    btnLights.querySelector("span").textContent = state.lightsOn ? "ON" : "OFF";
  });

  function setHudHidden(hidden) {
    hudEl.classList.toggle("hidden", hidden);
    btnShowUi.classList.toggle("hidden", !hidden);
  }
  btnHideUi.addEventListener("click", () => setHudHidden(true));
  btnShowUi.addEventListener("click", () => setHudHidden(false));

  document.getElementById("btn-video").addEventListener("click", () => {
    videoModal.classList.remove("hidden");
    previewVideo.play().catch(() => {});
  });
  document.getElementById("btn-close-video").addEventListener("click", () => {
    previewVideo.pause();
    videoModal.classList.add("hidden");
  });

  window.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT") return;
    if (e.code === "Space") {
      e.preventDefault();
      togglePlay();
    } else if (e.key === "1") setCameraMode("drone");
    else if (e.key === "2") setCameraMode("chase");
    else if (e.key === "3") setCameraMode("apex");
    else if (e.key === "4") setCameraMode("exit");
    else if (e.key === "5") setCameraMode("orbit");
    else if (e.key.toLowerCase() === "a") setCameraMode("auto");
    else if (e.key.toLowerCase() === "h") setHudHidden(!hudEl.classList.contains("hidden"));
  });

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  });

  // ---------------------------------------------------------------------------
  // Render Loop
  // ---------------------------------------------------------------------------

  const clock = new THREE.Clock();
  const focusCenter = new THREE.Vector3();
  const deltaVec = new THREE.Vector3();

  function pickAutoCam(frameFloat) {
    for (const cut of trackData.cuts) {
      if (frameFloat >= cut.startFrame && frameFloat <= cut.endFrame) {
        return cut.id;
      }
    }
    return "drone";
  }

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);

    if (state.playing) {
      const prevT = state.tNorm;
      state.tNorm = (state.tNorm + (dt * state.speed) / trackData.durationSec) % 1.0;
      if (state.tNorm < prevT) {
        smokeSystem.clear();
      }
      timelineEl.value = state.tNorm.toFixed(4);
    }

    const sample = getInterpolatedFrame(trackData.frames, state.tNorm);
    leadRig.applyTelemetry(sample.lead);
    chaseRig.applyTelemetry(sample.chase);

    // Move directional shadow frustum with cars so shadows stay crisp across whole mountain pass
    focusCenter.set(sample.lead.pos[0], sample.lead.pos[1], sample.lead.pos[2]);
    sunLight.target.position.copy(focusCenter);
    sunLight.position.copy(focusCenter).addScaledVector(sunDir, 72);
    skyDome.position.copy(camera.position);

    // Update Camera
    if (state.camMode === "orbit") {
      const anchor = getFocusAnchor(sample);
      deltaVec.copy(anchor).sub(state.lastOrbitAnchor);
      camera.position.add(deltaVec);
      orbitControls.target.add(deltaVec);
      state.lastOrbitAnchor.copy(anchor);
      orbitControls.update();
    } else {
      const activeCamId = state.camMode === "auto" ? pickAutoCam(sample.frameFloat) : state.camMode;
      const camData = sample.cams[activeCamId];
      camera.position.set(camData.pos[0], camData.pos[1], camData.pos[2]);
      camera.lookAt(camData.tgt[0], camData.tgt[1], camData.tgt[2]);
      if (Math.abs(camera.fov - camData.fov) > 0.05) {
        camera.fov = camData.fov;
        camera.updateProjectionMatrix();
      }
    }

    // Update smoke particles (emit only while playing)
    smokeSystem.update(
      state.playing ? dt * state.speed : 0,
      state.playing
        ? [
            [leadRig, sample.lead.smoke],
            [chaseRig, sample.chase.smoke],
          ]
        : []
    );

    // Update HUD Telemetry
    const activeCar = state.focusTarget === "chase" ? sample.chase : sample.lead;
    const speedKmh = Math.round(62 + 24 * (1 - 0.35 * Math.sin(state.tNorm * Math.PI)) + 16 * Math.pow(state.tNorm, 2));
    telSpeed.textContent = String(speedKmh);
    telSlip.textContent = Math.abs(activeCar.yawDeg).toFixed(1);
    telSteer.textContent = Math.abs((activeCar.steerRad * 180) / Math.PI).toFixed(1);
    telSmoke.textContent = String(Math.round(activeCar.smoke * 100));
    timeReadout.textContent = `${(state.tNorm * trackData.durationSec).toFixed(1)}s / ${trackData.durationSec.toFixed(1)}s`;

    if (state.tNorm < 0.22) sectorBadge.textContent = "S-ENTRY";
    else if (state.tNorm < 0.78) sectorBadge.textContent = "HAIRPIN APEX";
    else sectorBadge.textContent = "VALLEY EXIT";

    composer.render();
  }

  animate();
}

init().catch((err) => {
  console.error("Failed to initialize 3D drift showcase:", err);
  const status = document.getElementById("loader-status");
  if (status) status.textContent = `Error: ${err.message}`;
});
