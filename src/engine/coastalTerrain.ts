import * as THREE from "three";
import { makeDeterministicRng } from "./folioCanopy.ts";

import { nearCoastalProp } from "./coastalPropSites.ts";
import { rallyAt, rallyFeatureAt } from "./coastalRally.ts";

import { bankDistance, coast, COASTAL_MUD_BOGS, controlsBedDepth, groundHeight, meadow, mudBogAt, pitchMud, trailDistance, ufoCrashSample } from "./coastalLayout.ts";

const smooth = THREE.MathUtils.smoothstep;
export function addCoastalTerrain(scene: THREE.Scene, time: { value: number }) {
  const landMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  landMat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>",
      "#include <common>\nattribute float paving; attribute vec3 stage; varying vec3 road; varying float path; varying vec2 groundXZ;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\npath = paving; road = stage; groundXZ = position.xz;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>",
      `#include <common>
      varying float path;
      varying vec3 road;
      varying vec2 groundXZ;
      float sandHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        // Loose golden rally racing sand: wind ripples, mineral grain, compacted road crown & loose edge berms
        float grain = sandHash(floor(groundXZ * 16.0)) * 0.55 + sandHash(floor(groundXZ * 42.0)) * 0.45;
        float ripple = sin(groundXZ.x * 2.4 + sin(groundXZ.y * 1.15) * 1.3 + groundXZ.y * 0.85) * 0.5 + 0.5;
        float coarseDune = sin(groundXZ.x * 0.35 - groundXZ.y * 0.28) * 0.5 + 0.5;
        float sandVar = mix(0.89, 1.07, grain * 0.55 + ripple * 0.28 + coarseDune * 0.17);
        // Slightly darker compacted center sand + brighter kicked berm along grass edges
        float centerPack = smoothstep(0.45, 0.96, path) * 0.08;
        float bermGlow = smoothstep(0.08, 0.42, path) * (1.0 - smoothstep(0.55, 0.92, path)) * 0.06;
        float sandFactor = (sandVar - centerPack + bermGlow);
        diffuseColor.rgb *= mix(1.0, sandFactor, smoothstep(0.02, 0.35, path));
        // Two worn wheel paths wander slightly across the crown. Wet clay
        // collects in the ruts and fades out in broken patches at the verge.
        float wander = 0.11 * sin(groundXZ.x * 0.59 + groundXZ.y * 0.37);
        float tyre = abs(abs(road.x + wander) - 0.86);
        float grit = grain - 0.5;
        float rut = 1.0 - smoothstep(0.12, 0.39, tyre + grit * 0.16);
        float tread = 1.0 - smoothstep(0.015, 0.055, abs(tyre - 0.14));
        float churn = sin(groundXZ.x * 3.7 + sin(groundXZ.y * 4.3)) * cos(groundXZ.y * 2.8 + ripple * 1.8);
        float wet = smoothstep(0.04, 1.0, road.z + road.z * (0.28 * churn + 0.42 * grit));
        vec3 earth = mix(vec3(0.41, 0.177, 0.072), vec3(0.18, 0.064, 0.029), road.z);
        earth *= 1.0 + 0.45 * grit + 0.14 * churn + 0.15 * ripple;
        diffuseColor.rgb = mix(diffuseColor.rgb, earth, wet * 0.96);
        diffuseColor.rgb *= 1.0 - road.y * ((0.19 + 0.24 * wet) * rut + 0.075 * tread + 0.07 * coarseDune);
        float sheen = smoothstep(0.55, 0.94, churn + grit * 0.36 + ripple * 0.25) * rut * wet;
        diffuseColor.rgb += vec3(0.13, 0.135, 0.13) * sheen;`);
  };
  const sea = new THREE.MeshLambertMaterial();
  sea.onBeforeCompile = shader => {
    shader.uniforms.tide = time;
    shader.vertexShader = shader.vertexShader.replace("#include <common>",
      "#include <common>\nattribute float bank; attribute float ford; varying float crossing; varying float shore; varying vec2 seaXZ;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nshore = -bank; crossing = ford; seaXZ = position.xz;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>",
      "#include <common>\nuniform float tide; varying float crossing; varying float shore; varying vec2 seaXZ;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        float ripple = sin(seaXZ.x * 2.1 + seaXZ.y * 0.66 + tide * 0.7);
        float d = shore + 0.055 * ripple;
        vec3 shallows = vec3(0.26, 0.59, 0.48);
        vec3 channel = vec3(0.038, 0.165, 0.24);
        diffuseColor.rgb = mix(shallows, channel, smoothstep(-0.2, 3.8, d));
        float riffle = sin(seaXZ.y * 8.5 + sin(seaXZ.x * 4.0) - tide * 3.2);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.49, 0.43), crossing * 0.83);
        diffuseColor.rgb += crossing * vec3(0.28, 0.31, 0.27) * smoothstep(0.89, 1.0, riffle)
          * smoothstep(0.35, 0.8, sin(seaXZ.x * 2.8 + seaXZ.y * 1.6));
        diffuseColor.rgb = mix(vec3(0.81, 0.55, 0.30), diffuseColor.rgb, smoothstep(-0.05, 0.45, d));
        float glint = sin(seaXZ.y * 9.0 + sin(seaXZ.x * 1.2) + tide * 0.7);
        float glintMask = sin(seaXZ.x * 2.7 + seaXZ.y * 0.8) * cos(seaXZ.y * 3.1 - tide * 0.4);
        diffuseColor.rgb += vec3(0.28, 0.32, 0.29) * smoothstep(0.98, 1.0, glint) * smoothstep(0.84, 0.96, glintMask) * smoothstep(0.6, 1.6, d);
        diffuseColor.rgb *= 1.0 + 0.045 * sin(seaXZ.y * 2.0 + seaXZ.x * 0.6 + tide * 0.34);
        float line = abs(d - 0.29 - 0.13 * sin(seaXZ.x * 0.72 + tide));
        float foam = (1.0 - smoothstep(0.02, 0.075, line)) * smoothstep(-0.65, 0.18, sin(seaXZ.x * 0.94 - tide * 0.55));
        float second = abs(d - 0.9 - 0.18 * ripple);
        foam += (1.0 - smoothstep(0.01, 0.047, second)) * smoothstep(0.65, 0.97, sin(seaXZ.x * 0.81 + tide * 0.62));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 0.94, 0.75), clamp(foam, 0., 1.));`);
  };
  const tile = coast.tileSize, divisions = 40;
  const width = 2 * (coast.halfWidth + coast.oceanMargin);
  const depth = 2 * (coast.halfDepth + coast.oceanMargin);
  const columns = width / tile, rows = depth / tile;
  const texWidth = columns * divisions + 1, texHeight = rows * divisions + 1;
  const pixels = new Uint8Array(texWidth * texHeight * 4);
  const field = new THREE.DataTexture(pixels, texWidth, texHeight);
  field.minFilter = field.magFilter = THREE.LinearFilter;
  const grass = createGrassTile(tile, field, width, depth, time);
  const clay = new THREE.Color("#eb9a5c"), beach = new THREE.Color("#ffd089"), rallySand = new THREE.Color("#f5bf70");
  const mud = new THREE.Color("#4e331f"), deepMud = new THREE.Color("#26170c");
  const moss = new THREE.Color("#ad9d49"), color = new THREE.Color();
  const gardenGreen = new THREE.Color("#567e5b");
  const ufoSoot = new THREE.Color("#312622"), ufoChar = new THREE.Color("#734f36");

  // World-space vertices share exact samples along tile seams. Each tile can be culled independently.
  for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
    const cx = (col + 0.5) * tile - width / 2, cz = (row + 0.5) * tile - depth / 2;
    const ground = new THREE.PlaneGeometry(tile, tile, divisions, divisions);
    ground.rotateX(-Math.PI / 2).translate(cx, 0, cz);
    const points = ground.getAttribute("position");
    const colors = new Float32Array(points.count * 3);
    const paving = new Float32Array(points.count), banks = new Float32Array(points.count);
    const stages = new Float32Array(points.count * 3), fords = new Float32Array(points.count);
    let wet = false, dry = false, grassy = false;
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i), z = points.getZ(i);
      const stage = rallyAt(x, z);
      const feat = rallyFeatureAt(x, z);
      const bank = bankDistance(x, z), trail = trailDistance(x, z, stage);
      const bog = mudBogAt(x, z);
      const ufo = ufoCrashSample(x, z);
      const vegetation = meadow(x, z, bank, trail);
      const y = groundHeight(x, z, bank, vegetation, stage, feat, trail);
      const dryLand = smooth(bank, 0.05, 1.75);
      fords[i] = 1 - smooth(trail, -0.4, 0.9);
      stages[i * 3] = stage.offset;
      stages[i * 3 + 1] = fords[i] * dryLand;
      const fieldMud = pitchMud(x, z);
      stages[i * 3 + 2] = Math.max(stage.mud, feat.mud, fieldMud) * dryLand * (1 - bog.wetZone);
      points.setY(i, y);
      banks[i] = bank;
      const roadSand = (1 - smooth(trail, -0.2, 1.35)) * smooth(bank, 0.9, 3.8);
      paving[i] = Math.max(roadSand, 1 - vegetation) * (1 - Math.max(bog.mudMask, feat.mud) * 0.85);
      color.copy(beach).lerp(clay, smooth(bank, -0.3, 3.3)).lerp(rallySand, roadSand * 0.85).lerp(moss, vegetation * 0.88);
      const bed = controlsBedDepth(x, z);
      if (bed > -0.35) color.lerp(gardenGreen, smooth(bed, -0.35, 0.55));
      if (fieldMud > 0) color.lerp(mud, fieldMud);
      if (ufo.scorch > 0) {
        color.lerp(ufoChar, Math.min(1, ufo.scorch * 1.15)).lerp(ufoSoot, Math.max(0, ufo.scorch - 0.32) * 1.35);
      }
      const rutRipple = 0.86 + 0.14 * Math.sin(x * 3.1 + z * 2.4);
      if (bog.mudMask > 0) {
        color.lerp(mud, bog.mudMask * 0.93 * rutRipple).lerp(deepMud, bog.wetZone * 0.62);
      }
      if (feat.mud > 0) {
        color.lerp(mud, feat.mud * 0.86 * rutRipple).lerp(deepMud, feat.puddle * 0.66);
      }
      color.multiplyScalar(0.98 + 0.035 * Math.sin(x * 0.65) * Math.cos(z * 0.83)).toArray(colors, i * 3);
      const texX = col * divisions + i % (divisions + 1);
      const texZ = row * divisions + Math.floor(i / (divisions + 1));
      const index = 4 * (texZ * texWidth + texX);
      pixels[index] = Math.round((y + 2) * 255 / 8);
      pixels[index + 1] = nearCoastalProp(x, z) ? 0 : Math.round(vegetation * 255);
      wet ||= bank <= 0.2;
      dry ||= bank >= -0.2;
      grassy ||= vegetation > 0;
    }
    if (dry) {
      ground.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      ground.setAttribute("paving", new THREE.BufferAttribute(paving, 1));
      ground.setAttribute("stage", new THREE.BufferAttribute(stages, 3));
      ground.computeVertexNormals();
      const land = new THREE.Mesh(ground, landMat);
      land.receiveShadow = true;
      scene.add(land);
    } else ground.dispose();
    if (wet) {
      const water = new THREE.PlaneGeometry(tile, tile, divisions, divisions);
      water.rotateX(-Math.PI / 2).translate(cx, 0, cz);
      water.setAttribute("bank", new THREE.BufferAttribute(banks, 1));
      water.setAttribute("ford", new THREE.BufferAttribute(fords, 1));
      const surface = new THREE.Mesh(water, sea);
      surface.receiveShadow = true;
      scene.add(surface);
    }
    if (grassy) {
      const blades = new THREE.Mesh(grass.geometry, grass.material);
      blades.position.set(cx, 0, cz);
      blades.rotation.y = ((col * 3 + row) % 4) * Math.PI / 2;
      blades.receiveShadow = true;
      scene.add(blades);
    }
  }
  field.needsUpdate = true;
  addMudPuddlePools(scene, time);
  return field;
}

function addMudPuddlePools(scene: THREE.Scene, time: { value: number }) {
  const poolSpecs = COASTAL_MUD_BOGS.map((b) => ({
    x: b.x,
    z: b.z,
    y: b.waterY + 0.005,
    rx: b.halfLen,
    rz: b.halfWidth,
    angle: b.angle,
  }));
  for (const bog of poolSpecs) {
    const span = (Math.max(bog.rx, bog.rz) + 1.8) * 2;
    const geo = new THREE.PlaneGeometry(span, span, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: time,
        uCenter: { value: new THREE.Vector2(bog.x, bog.z) },
        uRadius: { value: new THREE.Vector2(bog.rx, bog.rz) },
        uAngle: { value: bog.angle },
      },
      vertexShader: /* glsl */ `
        varying vec2 vWorldXZ;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldXZ = wp.xz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec2 uCenter;
        uniform vec2 uRadius;
        uniform float uAngle;
        varying vec2 vWorldXZ;

        void main() {
          vec2 dXZ = vWorldXZ - uCenter;
          float c = cos(uAngle), s = sin(uAngle);
          vec2 local = vec2(dXZ.x * c + dXZ.y * s, -dXZ.x * s + dXZ.y * c);
          float wobble = 0.11 * sin(vWorldXZ.x * 0.9 + vWorldXZ.y * 0.7) + 0.07 * cos(vWorldXZ.x * 1.6 - vWorldXZ.y * 1.3);
          float r = length(local / uRadius) + wobble;
          if (r > 0.78) discard;

          float depth = 1.0 - smoothstep(0.16, 0.76, r);
          float tide = uTime;
          float ripple = sin(vWorldXZ.x * 2.1 + vWorldXZ.y * 0.66 + tide * 0.7);
          float band = sin(vWorldXZ.y * 9.0 + sin(vWorldXZ.x * 1.4) + tide * 0.85);
          float bandMask = sin(vWorldXZ.x * 2.3 + vWorldXZ.y * 0.9) * cos(vWorldXZ.y * 2.7 - tide * 0.45);
          float glint = smoothstep(0.92, 1.0, band) * smoothstep(0.42, 0.88, bandMask);
          float edgeLine = abs(r - 0.64 - 0.025 * sin(vWorldXZ.x * 1.4 + tide * 1.1));
          float waterRim = (1.0 - smoothstep(0.008, 0.032, edgeLine)) * smoothstep(-0.35, 0.4, sin(vWorldXZ.x * 1.2 - tide * 0.7));

          vec3 shallowMud = vec3(0.42, 0.29, 0.17);
          vec3 deepMud = vec3(0.18, 0.14, 0.10);
          vec3 skySheen = vec3(0.44, 0.56, 0.58);
          vec3 col = mix(shallowMud, deepMud, smoothstep(0.08, 0.72, depth));
          col = mix(col, skySheen, 0.22 * smoothstep(0.15, 0.75, depth) + 0.08 * (0.5 + 0.5 * ripple));
          col = mix(col, vec3(0.78, 0.74, 0.60), waterRim * 0.55);
          col += vec3(0.32, 0.36, 0.34) * glint * smoothstep(0.12, 0.45, depth);

          float alpha = smoothstep(0.76, 0.56, r) * mix(0.44, 0.84, smoothstep(0.0, 0.62, depth));
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const pool = new THREE.Mesh(geo, mat);
    pool.position.set(bog.x, bog.y, bog.z);
    pool.name = "MudPuddlePool";
    scene.add(pool);
  }
}

function createGrassTile(tile: number, field: THREE.DataTexture, width: number, depth: number, time: { value: number }) {
  const rng = makeDeterministicRng(65177);
  const verts: number[] = [], shades: number[] = [], offsets: number[] = [], seeds: number[] = [];
  const root = new THREE.Color("#897635"), tip = new THREE.Color("#ddcd58");
  const color = new THREE.Color();
  for (let i = 0; i < tile * tile * 22; i++) {
    const x = (rng() - 0.5) * tile, z = (rng() - 0.5) * tile;
    const h = 0.26 + rng() * 0.57, w = 0.082 + rng() * 0.091;
    const angle = (rng() - 0.5) * 1.75;
    const dx = Math.cos(angle) * w, dz = Math.sin(angle) * w;
    const hue = rng(), seed = rng();
    offsets.push(-dx, 0, -dz, dx, 0, dz, h * 0.23, h, 0);
    for (let j = 0; j < 3; j++) {
      verts.push(x, 0, z);
      seeds.push(seed);
      color.copy(j === 2 ? tip : root).multiplyScalar(0.74 + 0.4 * hue);
      shades.push(color.r, color.g, color.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(shades, 3));
  const normals = new Float32Array(verts.length);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("blade", new THREE.Float32BufferAttribute(offsets, 3));
  geo.setAttribute("seed", new THREE.Float32BufferAttribute(seeds, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, 0), tile * 0.73 + 5);
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true });
  mat.onBeforeCompile = shader => {
    shader.uniforms.tide = time;
    shader.uniforms.terrainField = { value: field };
    shader.uniforms.worldSize = { value: new THREE.Vector2(width, depth) };
    shader.vertexShader = shader.vertexShader.replace("#include <common>",
      "#include <common>\nuniform float tide; uniform sampler2D terrainField; uniform vec2 worldSize; attribute vec3 blade; attribute float seed;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vec2 xz = (modelMatrix * vec4(position, 1.0)).xz;
        vec2 size = vec2(textureSize(terrainField, 0));
        vec2 uv = ((xz / worldSize + 0.5) * (size - 1.) + 0.5) / size;
        vec2 terrain = texture2D(terrainField, uv).rg;
        transformed.y = terrain.r * 8. - 2.025;
        transformed += blade * terrain.g * step(seed, terrain.g);
        transformed.x += blade.y * terrain.g * step(seed, terrain.g) * 0.15 * sin(xz.x * 0.61 + xz.y * 0.5 - tide * 1.5);`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>",
      "#include <normal_fragment_begin>\nif (!gl_FrontFacing) normal = -normal;");
  };
  return { geometry: geo, material: mat };
}
