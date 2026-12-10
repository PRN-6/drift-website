import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { makeDeterministicRng, buildFoliageSpherePuffGeometry, createFoliageCanopyMaterial } from "./folioCanopy.ts";
import type { ObstacleOBB } from "../types/arena.ts";
import {
  TERRAIN_MASK_HALF,
  TERRAIN_MASK_SIZE,
  RALLY_PUDDLES,
  buildWorldTerrainMaskTexture,
  isClearOfRoadsAndZones,
  type SampledRoadCurve,
  type ZoneClearanceArea,
} from "./townRoadsBuilder.ts";

export interface FolioEnvironmentController {
  group: THREE.Group;
  loadAssets: () => Promise<void>;
  update: (timeSec: number, playerPos: THREE.Vector3) => void;
  dispose: () => void;
}

/**
 * Builds the 3D wind-swaying triangular grass blade field centered around the camera/player
 * using WebGL MeshLambertMaterial + onBeforeCompile (exact port of folio-2025 Grass.js).
 */
function createFolioGrassField(
  terrainMaskTex: THREE.DataTexture,
  parent: THREE.Group
): {
  mesh: THREE.Mesh;
  uniforms: {
    uTime: { value: number };
    uCenter: { value: THREE.Vector2 };
  };
  dispose: () => void;
} {
  const subdivisions = 228;
  const size = 66;
  const count = subdivisions * subdivisions;
  const fragmentSize = size / subdivisions;
  const rng = makeDeterministicRng(90210);

  const positions = new Float32Array(count * 3 * 3);
  const corners = new Float32Array(count * 3 * 2);
  const randAttr = new Float32Array(count * 3);

  const cornerCoords = [
    [0, 1],  // Blade tip
    [1, 0],  // Left base
    [-1, 0], // Right base
  ];

  for (let iX = 0; iX < subdivisions; iX++) {
    const fx = (iX / subdivisions - 0.5) * size + fragmentSize * 0.5;
    for (let iZ = 0; iZ < subdivisions; iZ++) {
      const fz = (iZ / subdivisions - 0.5) * size + fragmentSize * 0.5;
      const bladeIdx = iX * subdivisions + iZ;
      const px = fx + (rng() - 0.5) * fragmentSize * 0.92;
      const pz = fz + (rng() - 0.5) * fragmentSize * 0.92;
      const bladeRand = rng();

      for (let v = 0; v < 3; v++) {
        const vi = bladeIdx * 3 + v;
        positions[vi * 3 + 0] = px;
        positions[vi * 3 + 1] = 0;
        positions[vi * 3 + 2] = pz;

        corners[vi * 2 + 0] = cornerCoords[v][0];
        corners[vi * 2 + 1] = cornerCoords[v][1];

        randAttr[vi] = bladeRand;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aCorner", new THREE.BufferAttribute(corners, 2));
  geo.setAttribute("aRand", new THREE.BufferAttribute(randAttr, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1000);

  const uniforms = {
    uTime: { value: 0 },
    uCenter: { value: new THREE.Vector2(0, 0) },
    uSize: { value: size },
    uBladeWidth: { value: 0.165 },
    uBladeHeight: { value: 0.78 },
    uBladeHeightRandom: { value: 0.52 },
    uTerrainMask: { value: terrainMaskTex },
    uMaskHalf: { value: TERRAIN_MASK_HALF },
    uMaskSpan: { value: TERRAIN_MASK_SIZE },
    uRootColor: { value: new THREE.Color("#52611b") },
    uTipColor: { value: new THREE.Color("#dcd63e") },
  };

  const mat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
  });
  mat.customProgramCacheKey = () => "folio-3d-grass-v1";
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec2 aCorner;
        attribute float aRand;
        uniform float uTime;
        uniform vec2 uCenter;
        uniform float uSize;
        uniform float uBladeWidth;
        uniform float uBladeHeight;
        uniform float uBladeHeightRandom;
        uniform sampler2D uTerrainMask;
        uniform float uMaskHalf;
        uniform float uMaskSpan;
        varying float vTipness;
        varying float vBladeShade;`
      )
      .replace(
        "#include <beginnormal_vertex>",
        `vec3 objectNormal = vec3(0.0, 1.0, 0.0);`
      )
      .replace(
        "#include <begin_vertex>",
        `float halfSz = uSize * 0.5;
        vec2 loopXZ = mod(position.xz - uCenter + halfSz, uSize) - halfSz;
        vec2 baseXZ = loopXZ + uCenter;
        vec2 worldXZ = (modelMatrix * vec4(baseXZ.x, 0.0, baseXZ.y, 1.0)).xz;

        vec2 maskUv = clamp((worldXZ + uMaskHalf) / uMaskSpan, 0.0, 1.0);
        float grassMask = texture2D(uTerrainMask, maskUv).g;
        float edgeFade = smoothstep(halfSz, halfSz - 7.5, max(abs(loopXZ.x), abs(loopXZ.y)));
        grassMask *= edgeFade;

        float hWave = 0.72 + 0.28 * sin(worldXZ.x * 0.17 + cos(worldXZ.y * 0.15) * 1.5)
                           + 0.18 * cos(worldXZ.y * 0.22 - worldXZ.x * 0.11);
        float h = uBladeHeight * (1.0 - uBladeHeightRandom + uBladeHeightRandom * aRand) * hWave * grassMask;
        float w = uBladeWidth * mix(0.45, 1.0, grassMask);

        vec2 toCam = cameraPosition.xz - worldXZ;
        float toCamLen = max(0.001, length(toCam));
        vec2 perp = vec2(-toCam.y, toCam.x) / toCamLen;

        float tip = aCorner.y;
        float windWave = sin(worldXZ.x * 0.16 + worldXZ.y * 0.12 - uTime * 2.1) * 0.18
                       + cos(worldXZ.x * 0.07 - worldXZ.y * 0.19 - uTime * 1.15) * 0.12;
        vec2 windPush = vec2(0.84, 0.54) * windWave * tip * h * 1.45;

        vec3 transformed = vec3(
          baseXZ.x + perp.x * aCorner.x * w + windPush.x,
          tip * h - (grassMask < 0.08 ? 8.0 : 0.0),
          baseXZ.y + perp.y * aCorner.x * w + windPush.y
        );

        vTipness = tip;
        vBladeShade = clamp(0.45 + 0.55 * sin(worldXZ.x * 0.11 - worldXZ.y * 0.09), 0.0, 1.0);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform vec3 uRootColor;
        uniform vec3 uTipColor;
        varying float vTipness;
        varying float vBladeShade;`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec3 grassCol = mix(uRootColor, uTipColor, smoothstep(0.0, 1.0, vTipness));
        grassCol *= mix(0.90, 1.08, vBladeShade);
        diffuseColor.rgb = grassCol;`
      );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "Folio3DGrassField";
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  parent.add(mesh);

  return {
    mesh,
    uniforms,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * Stylized folio-2025 water puddles with serene cobalt-sky gradient, bright white shore outline,
 * animated shoreline ripple rings, and floating autumn blossom squares.
 */
function createFolioPuddlesSystem(
  terrainMaskTex: THREE.DataTexture,
  parent: THREE.Group
): {
  update: (timeSec: number) => void;
  dispose: () => void;
} {
  const timeUniform = { value: 0 };
  const puddlesGroup = new THREE.Group();
  puddlesGroup.name = "FolioStylizedPuddles";
  puddlesGroup.matrixAutoUpdate = false;
  puddlesGroup.updateMatrix();
  parent.add(puddlesGroup);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    uniforms: {
      uTime: timeUniform,
      uTerrainMask: { value: terrainMaskTex },
      uMaskHalf: { value: TERRAIN_MASK_HALF },
      uMaskSpan: { value: TERRAIN_MASK_SIZE },
      uShallowCol: { value: new THREE.Color("#69b8f5") },
      uDeepCol: { value: new THREE.Color("#3168be") },
      uSunsetSpec: { value: new THREE.Color("#ffbf8c") },
    },
    vertexShader: `
      varying vec2 vWorldXZ;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldXZ = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform sampler2D uTerrainMask;
      uniform float uMaskHalf;
      uniform float uMaskSpan;
      uniform vec3 uShallowCol;
      uniform vec3 uDeepCol;
      uniform vec3 uSunsetSpec;
      varying vec2 vWorldXZ;

      void main() {
        vec2 mUv = clamp((vWorldXZ + uMaskHalf) / uMaskSpan, 0.0, 1.0);
        float depth = texture2D(uTerrainMask, mUv).b;
        if (depth < 0.02) discard;

        // Water base gradient (lighter cyan shore -> deeper cobalt middle + warm sky reflection sheen)
        vec3 waterCol = mix(uShallowCol, uDeepCol, smoothstep(0.08, 0.78, depth));
        float skySheen = 0.5 + 0.5 * sin(vWorldXZ.x * 0.28 + vWorldXZ.y * 0.22);
        waterCol = mix(waterCol, uSunsetSpec, skySheen * 0.14);

        // Cartoon crisp white shore border
        float shoreLine = smoothstep(0.02, 0.06, depth) * (1.0 - smoothstep(0.11, 0.18, depth));

        // Animated inward/outward shoreline ripple rings broken softly by world noise
        float ringPhase = fract(depth * 7.5 - uTime * 0.34);
        float breakNoise = sin(vWorldXZ.x * 1.1 + cos(vWorldXZ.y * 0.95) * 1.8) * 0.5 + 0.5;
        float ringBand = smoothstep(0.84, 0.92, ringPhase) * smoothstep(0.42, 0.78, breakNoise)
                       * smoothstep(0.12, 0.35, depth) * (1.0 - smoothstep(0.65, 0.95, depth));

        float whiteFoam = clamp(shoreLine * 0.92 + ringBand * 0.85, 0.0, 1.0);
        vec3 finalCol = mix(waterCol, vec3(0.98, 0.99, 1.0), whiteFoam);
        float alpha = smoothstep(0.02, 0.14, depth) * 0.92;
        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
  });

  const geos: THREE.BufferGeometry[] = [];
  const leafPositions: Array<{ x: number; z: number; seed: number }> = [];
  const rng = makeDeterministicRng(4411);

  for (const p of RALLY_PUDDLES) {
    const plane = new THREE.PlaneGeometry(p.rx * 2.5, p.rz * 2.5, 16, 16);
    plane.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(plane, mat);
    mesh.position.set(p.x, 0.011, p.z);
    mesh.rotation.y = 0;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.renderOrder = 1;
    puddlesGroup.add(mesh);
    geos.push(plane);

    for (let i = 0; i < 11; i++) {
      const a = rng() * Math.PI * 2;
      const r = 0.25 + rng() * 0.45;
      const lx = Math.cos(a) * p.rx * r;
      const lz = Math.sin(a) * p.rz * r;
      const c = Math.cos(p.rot);
      const s = Math.sin(p.rot);
      leafPositions.push({
        x: p.x + lx * c - lz * s,
        z: p.z + lx * s + lz * c,
        seed: rng() * 10,
      });
    }
  }

  // Tiny floating autumn leaves on puddles (folio-2025 pond detail)
  const leafGeo = new THREE.PlaneGeometry(0.16, 0.12);
  leafGeo.rotateX(-Math.PI / 2);
  const leafMat = new THREE.MeshBasicMaterial({ color: 0xe86438, side: THREE.DoubleSide });
  const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, leafPositions.length);
  const dummy = new THREE.Object3D();
  leafPositions.forEach((lp, i) => {
    dummy.position.set(lp.x, 0.018, lp.z);
    dummy.rotation.set(0, lp.seed, 0);
    dummy.scale.setScalar(0.8 + (i % 3) * 0.2);
    dummy.updateMatrix();
    leafInst.setMatrixAt(i, dummy.matrix);
  });
  leafInst.instanceMatrix.needsUpdate = true;
  leafInst.renderOrder = 2;
  puddlesGroup.add(leafInst);

  return {
    update: (timeSec) => {
      timeUniform.value = timeSec;
      for (let i = 0; i < leafPositions.length; i++) {
        const lp = leafPositions[i];
        dummy.position.set(
          lp.x + Math.sin(timeSec * 0.55 + lp.seed) * 0.14,
          0.018,
          lp.z + Math.cos(timeSec * 0.48 + lp.seed) * 0.12
        );
        dummy.rotation.set(0, lp.seed + Math.sin(timeSec * 0.4 + lp.seed) * 0.25, 0);
        dummy.scale.setScalar(0.8 + (i % 3) * 0.2);
        dummy.updateMatrix();
        leafInst.setMatrixAt(i, dummy.matrix);
      }
      leafInst.instanceMatrix.needsUpdate = true;
    },
    dispose: () => {
      for (const g of geos) g.dispose();
      mat.dispose();
      leafGeo.dispose();
      leafMat.dispose();
    },
  };
}

/** Normalizes a basalt rock mesh geometry so its horizontal center sits at (0,0) and bottom sits at y=0. */
function prepareCenteredRockGeometry(rawGeo: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = rawGeo.clone();
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const cx = (bb.min.x + bb.max.x) * 0.5;
  const cz = (bb.min.z + bb.max.z) * 0.5;
  geo.translate(-cx, -bb.min.y, -cz);
  return geo;
}

/**
 * Instanced 8-petal wildflowers scattered cleanly in the 3D meadow grass (folio-2025 Flowers.js).
 */
function createWildflowersSystem(
  zoneCenters: ReadonlyArray<ZoneClearanceArea>,
  sampledRoads: ReadonlyArray<SampledRoadCurve>,
  parent: THREE.Group
): {
  update: (timeSec: number) => void;
  dispose: () => void;
} {
  const rng = makeDeterministicRng(8844);
  const petals: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const p = new THREE.PlaneGeometry(0.11, 0.11);
    const a = (i / 6) * Math.PI * 2 + rng() * 0.4;
    const rad = 0.25 + rng() * 0.32;
    p.rotateX(-Math.PI * 0.36);
    p.rotateY(a);
    p.translate(Math.cos(a) * rad, 0.28 + rng() * 0.08, Math.sin(a) * rad);
    petals.push(p);
  }
  const flowerGeo = mergeGeometries(petals, false)!;
  for (const p of petals) p.dispose();

  const uTime = { value: 0 };
  const mat = new THREE.MeshLambertMaterial({ color: 0xfff6ea, side: THREE.DoubleSide });
  mat.customProgramCacheKey = () => "folio-flowers-v1";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 instPos = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #else
          vec3 instPos = vec3(0.0);
        #endif
        float sway = sin(uTime * 2.1 + instPos.x * 0.22 + instPos.z * 0.19) * 0.06;
        transformed.x += sway * clamp(position.y, 0.0, 1.0);`
      );
  };

  const placements: Array<{ x: number; z: number; s: number; rot: number; color: number }> = [];
  const colors = [0xfff8eb, 0xffe485, 0xffd0c4, 0xffffff];
  for (let attempt = 0; attempt < 460 && placements.length < 130; attempt++) {
    const fx = (rng() - 0.5) * 184;
    const fz = (rng() - 0.5) * 184;
    if (!isClearOfRoadsAndZones(fx, fz, zoneCenters, sampledRoads, 7.2)) continue;
    placements.push({
      x: fx,
      z: fz,
      s: 0.72 + rng() * 0.55,
      rot: rng() * Math.PI * 2,
      color: colors[attempt % colors.length],
    });
  }

  const inst = new THREE.InstancedMesh(flowerGeo, mat, placements.length);
  inst.name = "FolioWildflowers";
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();
  placements.forEach((fp, i) => {
    dummy.position.set(fp.x, 0, fp.z);
    dummy.rotation.set(0, fp.rot, 0);
    dummy.scale.setScalar(fp.s);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    c.setHex(fp.color);
    inst.setColorAt(i, c);
  });
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.receiveShadow = true;
  inst.matrixAutoUpdate = false;
  inst.updateMatrix();
  parent.add(inst);

  return {
    update: (t) => {
      uTime.value = t;
    },
    dispose: () => {
      flowerGeo.dispose();
      mat.dispose();
    },
  };
}

/**
 * Complete `folio-2025` nature & prop environment builder:
 * - 3D GLSL triangular wind-swaying grass field clipped cleanly by `WorldTerrainMask`
 * - Stylized animated water puddles + floating leaves
 * - Imported Draco GLB Oak / Birch / Cherry trees with SDF foliage-card spherical canopies
 * - Imported GLB Basalt rocks, wooden benches, fences, and warm glowing lanterns
 * - Instanced wildflowers
 */
export function createFolioEnvironmentSystem(
  scene: THREE.Scene,
  zoneCenters: ReadonlyArray<ZoneClearanceArea>,
  sampledRoads: ReadonlyArray<SampledRoadCurve>,
  obstacles: ObstacleOBB[]
): FolioEnvironmentController {
  const group = new THREE.Group();
  group.name = "Folio2025Environment";
  scene.add(group);

  const { texture: terrainMaskTex } = buildWorldTerrainMaskTexture(zoneCenters, sampledRoads);
  const grassField = createFolioGrassField(terrainMaskTex, group);
  const puddlesSystem = createFolioPuddlesSystem(terrainMaskTex, group);
  const wildflowersSystem = createWildflowersSystem(zoneCenters, sampledRoads, group);

  const sharedTimeUniform = { value: 0 };
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTexs: THREE.Texture[] = [terrainMaskTex];

  let assetsLoaded = false;

  const loadAssets = async () => {
    if (assetsLoaded) return;
    assetsLoaded = true;

    const draco = new DRACOLoader();
    draco.setDecoderPath("/folio-env/draco/");
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    const texLoader = new THREE.TextureLoader();

    const loadTex = (url: string, srgb: boolean): Promise<THREE.Texture> =>
      new Promise((resolve, reject) =>
        texLoader.load(
          url,
          (tex) => {
            tex.flipY = false;
            tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            tex.minFilter = THREE.LinearFilter;
            tex.magFilter = THREE.LinearFilter;
            tex.needsUpdate = true;
            disposableTexs.push(tex);
            resolve(tex);
          },
          undefined,
          reject
        )
      );

    const loadGlb = (url: string): Promise<GLTF> =>
      new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));

    try {
      const [
        paletteTex,
        foliageSDFTex,
        oakGltf,
        birchGltf,
        cherryGltf,
        benchesGltf,
        lanternsGltf,
        fencesGltf,
        sceneryGltf,
      ] = await Promise.all([
        loadTex("/folio-env/palette.png", true),
        loadTex("/folio-env/foliage/foliageSDF.png", false),
        loadGlb("/folio-env/models/oakTreesVisual.glb"),
        loadGlb("/folio-env/models/birchTreesVisual.glb"),
        loadGlb("/folio-env/models/cherryTreesVisual.glb"),
        loadGlb("/folio-env/models/benches.glb"),
        loadGlb("/folio-env/models/lanterns.glb"),
        loadGlb("/folio-env/models/fences.glb"),
        loadGlb("/folio-env/models/scenery.glb"),
      ]);

      const paletteMat = new THREE.MeshLambertMaterial({ map: paletteTex });
      const lanternGlowMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(2.2, 1.05, 0.25),
      });
      const foliagePuffGeo = buildFoliageSpherePuffGeometry();
      disposableMats.push(paletteMat, lanternGlowMat);
      disposableGeos.push(foliagePuffGeo);

      const treeRng = makeDeterministicRng(7077);
      const dummy = new THREE.Object3D();

      const extractTreeParts = (gltf: GLTF) => {
        let bodyGeo: THREE.BufferGeometry | null = null;
        const leafAnchors: Array<{ pos: THREE.Vector3; scale: number }> = [];
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const m = child as THREE.Mesh;
            if (m.name.startsWith("treeBody")) bodyGeo = m.geometry;
            else if (m.name.startsWith("treeLeaves")) {
              leafAnchors.push({ pos: m.position.clone(), scale: m.scale.x || 1 });
            }
          }
        });
        return {
          bodyGeo: bodyGeo as THREE.BufferGeometry | null,
          leafAnchors,
        };
      };

      const findMeshGeometry = (
        root: THREE.Object3D,
        predicate: (mesh: THREE.Mesh) => boolean
      ): THREE.BufferGeometry | null => {
        let found: THREE.BufferGeometry | null = null;
        root.traverse((child) => {
          if (!found && (child as THREE.Mesh).isMesh) {
            const m = child as THREE.Mesh;
            if (predicate(m)) found = m.geometry;
          }
        });
        return found;
      };

      const spawnTreeSpecies = (
        label: string,
        gltf: GLTF,
        spots: Array<[number, number, number]>,
        shadowHex: string,
        sunHex: string
      ) => {
        const { bodyGeo, leafAnchors } = extractTreeParts(gltf);
        const validSpots = spots.filter(([x, z]) =>
          isClearOfRoadsAndZones(x, z, zoneCenters, sampledRoads, 6.8)
        );
        if (!bodyGeo || validSpots.length === 0) return;

        const trunkInst = new THREE.InstancedMesh(bodyGeo, paletteMat, validSpots.length);
        trunkInst.name = `Folio_${label}_Trunks`;
        trunkInst.castShadow = true;
        trunkInst.receiveShadow = true;

        const canopyMatrices: THREE.Matrix4[] = [];
        const baseObj = new THREE.Object3D();

        validSpots.forEach(([x, z, s], i) => {
          const rotY = treeRng() * Math.PI * 2;
          baseObj.position.set(x, 0, z);
          baseObj.rotation.set(0, rotY, 0);
          baseObj.scale.setScalar(s);
          baseObj.updateMatrix();
          trunkInst.setMatrixAt(i, baseObj.matrix);

          obstacles.push({ x, z, heading: rotY, hx: 0.45 * s, hz: 0.45 * s, active: true });

          for (const anc of leafAnchors) {
            const worldLeafPos = anc.pos.clone().applyMatrix4(baseObj.matrix);
            dummy.position.copy(worldLeafPos);
            dummy.rotation.set(0, treeRng() * Math.PI * 0.45 - 0.22, 0);
            dummy.scale.setScalar((anc.scale || 1) * s * 1.18);
            dummy.updateMatrix();
            canopyMatrices.push(dummy.matrix.clone());
          }
        });

        trunkInst.instanceMatrix.needsUpdate = true;
        trunkInst.matrixAutoUpdate = false;
        trunkInst.updateMatrix();
        group.add(trunkInst);

        if (canopyMatrices.length > 0) {
          const { mat, depthMat } = createFoliageCanopyMaterial(
            foliageSDFTex,
            shadowHex,
            sunHex,
            sharedTimeUniform
          );
          disposableMats.push(mat, depthMat);
          const canopyInst = new THREE.InstancedMesh(foliagePuffGeo, mat, canopyMatrices.length);
          canopyInst.name = `Folio_${label}_Canopy`;
          canopyInst.castShadow = true;
          canopyInst.receiveShadow = true;
          canopyInst.customDepthMaterial = depthMat;
          canopyMatrices.forEach((mtx, idx) => canopyInst.setMatrixAt(idx, mtx));
          canopyInst.instanceMatrix.needsUpdate = true;
          canopyInst.matrixAutoUpdate = false;
          canopyInst.updateMatrix();
          group.add(canopyInst);
        }
      };

      // 1. Spawn Birch Trees (#ff4f2b / #ff903f fiery autumn orange) framing Hub, Paddock, Puddles & Work
      spawnTreeSpecies(
        "Birch",
        birchGltf,
        [
          [-10.8, 12.2, 0.90],   // Hub SW road shoulder
          [-26.5, 29.0, 0.94],   // Paddock Pond shoreline
          [-30.0, 39.5, 0.98],   // Paddock rear oak/birch grove
          [20.5, 13.5, 0.90],    // Work junction curve
          [14.5, -21.5, 0.92],   // Hub NE vista
          [-24.5, -35.0, 0.94],
          [-59.5, -6.5, 0.88],
          [32.5, -86.0, 0.95],
          [82.5, -48.0, 0.92],
          [75.5, 56.0, 0.90],
          [5.0, 56.5, 0.88],
          [-45.5, 57.0, 0.92],
          [-84.5, 36.5, 0.96],
          [-68.0, -64.0, 0.95],
        ],
        "#e04224",
        "#ff923c"
      );

      // 2. Spawn Oak Trees (#b4b536 / #d8cf3b golden olive) framing roads & Zone 02 Parking perimeter
      spawnTreeSpecies(
        "Oak",
        oakGltf,
        [
          [11.5, -13.5, 0.90],   // Hub NE grass shoulder
          [-14.5, -13.5, 0.88],  // Hub NW grass shoulder
          [-16.5, 34.5, 0.94],   // Puddle south oak
          [-56.0, 37.5, 0.95],   // Zone 02 Parking outer grove
          [28.5, 20.5, 0.90],
          [19.5, 11.5, 0.86],
          [-16.5, -24.0, 0.88],
          [-75.5, -18.5, 0.94],
          [-12.0, -86.5, 0.90],
          [88.5, 9.0, 0.95],
          [47.5, 62.5, 0.92],
          [-107.0, 14.0, 0.94],
          [-95.0, -32.0, 0.92],
        ],
        "#8ba12e",
        "#dfd63c"
      );

      // 3. Spawn Cherry Blossom Trees (#ff6d6d / #ff9990 sakura pink)
      spawnTreeSpecies(
        "Cherry",
        cherryGltf,
        [
          [-12.8, 17.5, 0.92],   // Hub-Puddle scenic pink cherry
          [17.5, -6.5, 0.88],    // About approach sakura
          [39.5, -28.0, 0.94],   // Pond 2 shore sakura
          [43.0, -42.5, 0.90],
          [-54.5, 11.0, 0.92],   // Parking west corner sakura
          [66.0, 3.0, 0.90],
          [-50.5, -52.5, 0.94],
          [19.0, -46.0, 0.88],
          [58.0, -82.0, 0.92],
        ],
        "#e64f6c",
        "#ffa6a4"
      );

      // 4. Lush Meadow Bushes (#b4b536 / #d8cf3b from folio-2025 Bushes.js)
      const bushSpots: Array<[number, number, number]> = [
        [-10.2, 9.5, 0.85],
        [-13.5, 14.2, 0.78],
        [10.8, 11.5, 0.82],
        [-21.5, 32.0, 0.96],
        [-29.5, 27.0, 0.88],
        [21.5, 16.5, 0.86],
        [26.5, 23.0, 0.82],
        [15.0, -21.5, 0.90],
        [-22.0, -32.5, 0.92],
        [-57.5, -9.0, 0.82],
        [36.0, -40.5, 0.92],
        [40.5, -25.0, 0.82],
        [35.5, -83.5, 0.95],
        [80.5, -51.0, 0.88],
        [72.5, 53.0, 0.85],
        [8.5, 54.0, 0.82],
        [-42.5, 54.5, 0.90],
        [-81.5, 34.0, 0.95],
        [-72.0, -16.0, 0.85],
        [-14.5, -83.5, 0.82],
        [85.5, 12.5, 0.92],
        [50.5, 59.5, 0.86],
        [-12.0, 17.0, 0.82],
      ];
      const validBushes = bushSpots.filter(([x, z]) =>
        isClearOfRoadsAndZones(x, z, zoneCenters, sampledRoads, 6.4)
      );
      if (validBushes.length > 0) {
        const { mat, depthMat } = createFoliageCanopyMaterial(
          foliageSDFTex,
          "#94a82e",
          "#ded63e",
          sharedTimeUniform
        );
        disposableMats.push(mat, depthMat);
        const bushInst = new THREE.InstancedMesh(foliagePuffGeo, mat, validBushes.length);
        bushInst.name = "Folio_MeadowBushes";
        bushInst.castShadow = true;
        bushInst.receiveShadow = true;
        bushInst.customDepthMaterial = depthMat;
        validBushes.forEach(([x, z, s], i) => {
          dummy.position.set(x, 0.55 * s, z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1.22 * s, 0.86 * s, 1.12 * s);
          dummy.updateMatrix();
          bushInst.setMatrixAt(i, dummy.matrix);
        });
        bushInst.instanceMatrix.needsUpdate = true;
        bushInst.matrixAutoUpdate = false;
        bushInst.updateMatrix();
        group.add(bushInst);
      }

      // 5. Basalt Rocks (from scenery.glb clean origin-centered basalt clusters)
      const rockGeos: THREE.BufferGeometry[] = [];
      sceneryGltf.scene.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          if (
            m.name.startsWith("hull001") ||
            m.name.startsWith("hull002") ||
            m.name.startsWith("hull.001") ||
            m.name.startsWith("hull.002") ||
            (m.parent?.name.startsWith("basaltRocks") && (m.name === "hull001" || m.name === "hull002"))
          ) {
            const g = prepareCenteredRockGeometry(m.geometry);
            rockGeos.push(g);
            disposableGeos.push(g);
          }
        }
      });
      if (rockGeos.length > 0) {
        const rockGeo = rockGeos[0];
        const rockSpots: Array<[number, number, number]> = [
          [-9.5, 11.2, 0.65],    // Hub scenic rock pair
          [-24.0, 32.0, 0.78],   // Puddle edge basalt outcrop
          [-26.2, 24.5, 0.62],
          [29.0, 17.5, 0.68],
          [38.0, -37.0, 0.78],   // Pond 2 shore rocks
          [-26.5, -38.5, 0.80],
          [85.0, -45.0, 0.82],
          [84.0, 14.0, 0.78],
          [-78.0, 32.0, 0.85],
          [-64.0, -61.0, 0.80],
          [11.0, 58.0, 0.68],
          [-48.0, 54.0, 0.76],
          [-99.0, -28.0, 0.84],
          [-56.0, -10.5, 0.68],
        ];
        const validRocks = rockSpots.filter(([x, z]) =>
          isClearOfRoadsAndZones(x, z, zoneCenters, sampledRoads, 6.6)
        );
        if (validRocks.length > 0) {
          const rockInst = new THREE.InstancedMesh(rockGeo, paletteMat, validRocks.length);
          rockInst.name = "Folio_BasaltRocks";
          rockInst.castShadow = true;
          rockInst.receiveShadow = true;
          validRocks.forEach(([x, z, s], i) => {
            const rotY = i * 1.17;
            dummy.position.set(x, -0.15 * s, z);
            dummy.rotation.set(0, rotY, 0);
            dummy.scale.set(s, s * 0.88, s);
            dummy.updateMatrix();
            rockInst.setMatrixAt(i, dummy.matrix);
            obstacles.push({ x, z, heading: rotY, hx: 1.5 * s, hz: 1.5 * s, active: true });
          });
          rockInst.instanceMatrix.needsUpdate = true;
          rockInst.matrixAutoUpdate = false;
          rockInst.updateMatrix();
          group.add(rockInst);
        }
      }

      // 6. Park Benches (from benches.glb) facing scenic crossroads & puddles
      const benchGeo = findMeshGeometry(benchesGltf.scene, () => true);
      if (benchGeo) {
        const benchSpots: Array<[number, number, number]> = [
          [-11.8, 22.8, Math.PI * 0.65],  // Puddle overlook bench
          [-32.5, 16.5, Math.PI * 0.12],  // Parking boulevard waiting bench
          [13.5, 9.2, -Math.PI * 0.72],   // Hub scenic rest bench
          [40.0, 19.5, -Math.PI * 0.42],  // Work plaza approach bench
          [24.5, -31.5, Math.PI * 0.35],  // North-East pond bench
        ];
        const validBenches = benchSpots.filter(([x, z]) =>
          isClearOfRoadsAndZones(x, z, zoneCenters, sampledRoads, 6.2)
        );
        if (validBenches.length > 0) {
          const benchInst = new THREE.InstancedMesh(benchGeo, paletteMat, validBenches.length);
          benchInst.name = "Folio_Benches";
          benchInst.castShadow = true;
          benchInst.receiveShadow = true;
          validBenches.forEach(([x, z, rot], i) => {
            dummy.position.set(x, 0.72, z);
            dummy.rotation.set(0, rot, 0);
            dummy.scale.setScalar(1.06);
            dummy.updateMatrix();
            benchInst.setMatrixAt(i, dummy.matrix);
            obstacles.push({ x, z, heading: rot, hx: 1.15, hz: 0.65, active: true });
          });
          benchInst.instanceMatrix.needsUpdate = true;
          benchInst.matrixAutoUpdate = false;
          benchInst.updateMatrix();
          group.add(benchInst);
        }
      }

      // 7. Warm Glowing Lanterns (from lanterns.glb) along crossroads & trails
      const lanternBaseGeo = findMeshGeometry(lanternsGltf.scene, (m) => m.name.startsWith("base"));
      const lanternLightGeo = findMeshGeometry(lanternsGltf.scene, (m) => m.name.startsWith("light"));
      if (lanternBaseGeo && lanternLightGeo) {
        const lanternSpots: Array<[number, number]> = [
          [-11.0, -8.5],
          [11.5, 8.2],
          [-26.5, 11.5],
          [-14.5, 31.0],
          [22.5, -9.5],
          [43.5, 24.5],
          [14.5, -29.0],
          [-28.5, -18.5],
          [-68.0, 12.0],
          [64.0, -25.0],
          [32.5, 39.5],
        ];
        const validLanterns = lanternSpots.filter(([x, z]) =>
          isClearOfRoadsAndZones(x, z, zoneCenters, sampledRoads, 6.2)
        );
        if (validLanterns.length > 0) {
          const baseInst = new THREE.InstancedMesh(lanternBaseGeo, paletteMat, validLanterns.length);
          const lightInst = new THREE.InstancedMesh(lanternLightGeo, lanternGlowMat, validLanterns.length);
          baseInst.name = "Folio_LanternBases";
          lightInst.name = "Folio_LanternGlows";
          baseInst.castShadow = true;
          baseInst.receiveShadow = true;

          validLanterns.forEach(([x, z], i) => {
            dummy.position.set(x, 0.50, z);
            dummy.rotation.set(0, i * 0.7, 0);
            dummy.scale.setScalar(1.0);
            dummy.updateMatrix();
            baseInst.setMatrixAt(i, dummy.matrix);
            lightInst.setMatrixAt(i, dummy.matrix);
            obstacles.push({ x, z, heading: 0, hx: 0.55, hz: 0.55, active: true });
          });

          baseInst.instanceMatrix.needsUpdate = true;
          lightInst.instanceMatrix.needsUpdate = true;
          baseInst.matrixAutoUpdate = false;
          lightInst.matrixAutoUpdate = false;
          baseInst.updateMatrix();
          lightInst.updateMatrix();
          group.add(baseInst, lightInst);
        }
      }

      // 8. Timber Split-Rail Fences (from fences.glb) lining rally corners
      const fenceGeo = findMeshGeometry(fencesGltf.scene, (m) => m.name.startsWith("fence"));
      if (fenceGeo) {
        const fenceSpots: Array<[number, number, number]> = [
          [-25.0, 12.8, -0.26],
          [-27.4, 13.5, -0.26],
          [36.5, 42.0, -0.52],
          [38.8, 40.6, -0.52],
          [69.0, 14.0, 1.32],
          [69.6, 11.4, 1.32],
          [-71.0, -24.0, 0.85],
          [-72.8, -26.0, 0.85],
          [-16.0, -78.0, 0.35],
          [-13.5, -77.1, 0.35],
        ];
        const validFences = fenceSpots.filter(([x, z]) =>
          isClearOfRoadsAndZones(x, z, zoneCenters, sampledRoads, 6.2)
        );
        if (validFences.length > 0) {
          const fenceInst = new THREE.InstancedMesh(fenceGeo, paletteMat, validFences.length);
          fenceInst.name = "Folio_WoodenFences";
          fenceInst.castShadow = true;
          fenceInst.receiveShadow = true;
          validFences.forEach(([x, z, rot], i) => {
            dummy.position.set(x, 1.02, z);
            dummy.rotation.set(0, rot, 0);
            dummy.scale.setScalar(1.0);
            dummy.updateMatrix();
            fenceInst.setMatrixAt(i, dummy.matrix);
            obstacles.push({ x, z, heading: rot, hx: 1.05, hz: 0.25, active: true });
          });
          fenceInst.instanceMatrix.needsUpdate = true;
          fenceInst.matrixAutoUpdate = false;
          fenceInst.updateMatrix();
          group.add(fenceInst);
        }
      }
    } catch (err) {
      console.warn("[FolioEnv] Optional nature GLB load failed:", err);
    } finally {
      draco.dispose();
    }
  };

  return {
    group,
    loadAssets,
    update: (timeSec, playerPos) => {
      sharedTimeUniform.value = timeSec;
      grassField.uniforms.uTime.value = timeSec;
      grassField.uniforms.uCenter.value.set(playerPos.x, playerPos.z);
      puddlesSystem.update(timeSec);
      wildflowersSystem.update(timeSec);
    },
    dispose: () => {
      grassField.dispose();
      puddlesSystem.dispose();
      wildflowersSystem.dispose();
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
      for (const t of disposableTexs) t.dispose();
    },
  };
}
