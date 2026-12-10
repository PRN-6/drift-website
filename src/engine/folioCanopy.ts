import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export function makeDeterministicRng(seedInit: number): () => number {
  let s = seedInit % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Creates a spherical leaf-cluster puff geometry (~80 randomly spun foliage cards)
 * matching Bruno Simon's `Foliage.js` geometry layout.
 */
export function buildFoliageSpherePuffGeometry(): THREE.BufferGeometry {
  const rng = makeDeterministicRng(5150);
  const planes: THREE.BufferGeometry[] = [];
  const count = 96;
  const isoLookDir = new THREE.Vector3(0.55, 0.72, 0.50).normalize();
  const originZero = new THREE.Vector3(0, 0, 0);
  const rotMtx = new THREE.Matrix4();

  for (let i = 0; i < count; i++) {
    const plane = new THREE.PlaneGeometry(0.96, 0.96);
    const spherical = new THREE.Spherical(
      1.05 - Math.pow(rng(), 3) * 0.92,
      Math.PI * rng(),
      Math.PI * 2 * rng()
    );
    const pos = new THREE.Vector3().setFromSpherical(spherical);
    // Mix quads oriented toward dominant sky/camera angle + cross-tilted planes so dense in both TopDown & Chase
    if (i % 3 !== 0) {
      rotMtx.lookAt(isoLookDir, originZero, new THREE.Vector3(Math.sin(rng() * 6.28), Math.cos(rng() * 6.28), 0));
      plane.applyMatrix4(rotMtx);
    } else {
      plane.rotateY((rng() - 0.5) * 1.4);
      plane.rotateX((rng() - 0.5) * 0.9);
    }
    plane.rotateZ(rng() * Math.PI * 2);
    plane.translate(pos.x, pos.y, pos.z);

    // Outward spherical normals so the whole puff lights cleanly from sun side to shadow side
    const norm = pos.clone().normalize();
    const posArr = plane.attributes.position.array as Float32Array;
    const normArr = new Float32Array(12);
    const tmp = new THREE.Vector3();
    for (let v = 0; v < 4; v++) {
      tmp.set(posArr[v * 3], posArr[v * 3 + 1], posArr[v * 3 + 2]).lerp(norm, 0.85).normalize();
      normArr[v * 3] = tmp.x;
      normArr[v * 3 + 1] = tmp.y;
      normArr[v * 3 + 2] = tmp.z;
    }
    plane.setAttribute("normal", new THREE.BufferAttribute(normArr, 3));
    planes.push(plane);
  }

  const merged = mergeGeometries(planes, false)!;
  for (const p of planes) p.dispose();
  return merged;
}

/**
 * WebGL MeshLambertMaterial port of `Foliage.js`: rotates `foliageSDF.png` UV gently with wind,
 * cuts alpha at 0.30, and blends two palette colors using world-normal sun alignment.
 */
export function createFoliageCanopyMaterial(
  foliageSDFTex: THREE.Texture,
  colorShadowHex: string,
  colorSunHex: string,
  timeUniform: { value: number }
): {
  mat: THREE.MeshLambertMaterial;
  depthMat: THREE.MeshDepthMaterial;
} {
  const uColorShadow = new THREE.Color(colorShadowHex);
  const uColorSun = new THREE.Color(colorSunHex);
  const sunDir = new THREE.Vector3(22, 36, 18).normalize();

  const mat = new THREE.MeshLambertMaterial({
    map: foliageSDFTex,
    alphaTest: 0.30,
    side: THREE.DoubleSide,
  });
  mat.customProgramCacheKey = () => `folio-canopy-${colorShadowHex}-${colorSunHex}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.uniforms.uColorShadow = { value: uColorShadow };
    shader.uniforms.uColorSun = { value: uColorSun };
    shader.uniforms.uSunDir = { value: sunDir };

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vLeafWorldNormal;
        varying vec2 vLeafWorldXZ;`
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
        #ifdef USE_INSTANCING
          vLeafWorldNormal = normalize(mat3(modelMatrix) * (mat3(instanceMatrix) * objectNormal));
          vLeafWorldXZ = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xz;
        #else
          vLeafWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
          vLeafWorldXZ = (modelMatrix * vec4(transformed, 1.0)).xz;
        #endif`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;
        uniform vec3 uColorShadow;
        uniform vec3 uColorSun;
        uniform vec3 uSunDir;
        varying vec3 vLeafWorldNormal;
        varying vec2 vLeafWorldXZ;`
      )
      .replace(
        "#include <map_fragment>",
        `#ifdef USE_MAP
          float swayAng = sin(uTime * 1.85 + vLeafWorldXZ.x * 0.45 + vLeafWorldXZ.y * 0.35) * 0.16;
          float sc = cos(swayAng);
          float ss = sin(swayAng);
          vec2 cenUv = vMapUv - 0.5;
          vec2 rotUv = vec2(cenUv.x * sc - cenUv.y * ss, cenUv.x * ss + cenUv.y * sc) + 0.5;
          float sdfVal = texture2D(map, rotUv).r;
          diffuseColor.a *= sdfVal;
        #endif`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float sunMix = smoothstep(-0.32, 0.72, dot(normalize(vLeafWorldNormal), uSunDir));
        diffuseColor.rgb = mix(uColorShadow, uColorSun, sunMix);`
      );
  };

  const depthMat = new THREE.MeshDepthMaterial({
    alphaMap: foliageSDFTex,
    alphaTest: 0.36,
    depthPacking: THREE.RGBADepthPacking,
  });

  return { mat, depthMat };
}
