import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ObstacleOBB } from "../types/arena.ts";

export interface RoadPathDef {
  points: ReadonlyArray<readonly [number, number]>;
  width: number;
  closed?: boolean;
  segments?: number;
}

export interface ZoneClearanceArea {
  x: number;
  z: number;
  clearRadius: number;
}

export interface PuddleDef {
  x: number;
  z: number;
  rx: number;
  rz: number;
  rot: number;
  seed: number;
}

/** World half-extent (in meters) covered by the terrain mask DataTexture: [-136, +136]. */
export const TERRAIN_MASK_HALF = 136;
export const TERRAIN_MASK_SIZE = TERRAIN_MASK_HALF * 2;

/**
 * Curated shallow rally puddles nestled along grass-road curves (non-blocking for bays/lanes).
 */
export const RALLY_PUDDLES: ReadonlyArray<PuddleDef> = [
  { x: -19.5, z: 25.0, rx: 6.4, rz: 4.5, rot: 0.42, seed: 1.7 },
  { x: 31.5, z: -34.0, rx: 6.0, rz: 4.4, rot: -0.55, seed: 3.9 },
];

/**
 * Connected rally sand-and-cobblestone road network linking Origin, Car Parking, Name Monument,
 * Stunt Ramp, About, Work, Socials, Shipped Flagships, Contact, Stack, and Project Cubes.
 */
export const RALLY_ROAD_PATHS: ReadonlyArray<RoadPathDef> = [
  // Continuous Outer Rally Stage Loop connecting all perimeter districts
  {
    points: [
      [-45.1, 16.9], // Zone 02 Car Parking Front Crosswalk
      [-66, 24],     // West Parking Exit Sweep
      [-94, -2],     // Zone 08 Project Cubes Courtyard
      [-65, -36],    // West Pines Hairpin
      [-38, -88],    // Zone 09 Contact Beacon North Curve
      [10, -70],     // North Fast Backstretch
      [50, -68],     // Zone 10 Socials Creator Hub
      [74, -18],     // East Meadow Sweeper
      [56, 30],      // Zone 07 Work Boards Plaza
      [28, 46],      // South Monument Curve
      [-10, 44],     // Zone 04 Stunt Ramp Mouth
      [-4, 24],      // South-Center Junction
      [-22, 6],      // Parking Boulevard Junction
    ],
    width: 9.8,
    closed: true,
    segments: 180,
  },
  // Origin Central Hub -> Parking Boulevard (sweeping flush across entire crosswalk apron)
  {
    points: [
      [0, 0],
      [-18, 4],
      [-37, 10],
      [-45.1, 16.9],
      [-55, 25],
      [-66, 24],
    ],
    width: 9.2,
    closed: false,
    segments: 42,
  },
  // Origin -> Zone 01 PRINSON ROYAL NAZARETH Monument
  {
    points: [
      [0, 0],
      [5, 16],
      [10.5, 30.5],
    ],
    width: 8.2,
    closed: false,
    segments: 18,
  },
  // Ramp Mouth Approach Spur
  {
    points: [
      [-10, 44],
      [-12, 51],
      [-14, 58],
    ],
    width: 8.0,
    closed: false,
    segments: 12,
  },
  // Origin -> Zone 03 About -> East Outer Loop
  {
    points: [
      [0, 0],
      [20, -2],
      [39, -13],
      [58, -17],
      [74, -18],
    ],
    width: 8.6,
    closed: false,
    segments: 34,
  },
  // Origin/About Split -> Zone 07 Work Boards
  {
    points: [
      [20, -2],
      [38, 12],
      [56, 30],
    ],
    width: 8.2,
    closed: false,
    segments: 20,
  },
  // Origin -> Zone 05 Shipped Flagships -> North Outer Loop
  {
    points: [
      [0, 0],
      [4, -18],
      [6, -33],
      [8, -54],
      [10, -70],
    ],
    width: 8.6,
    closed: false,
    segments: 34,
  },
  // Origin -> Zone 06 Stack -> West Outer Loop
  {
    points: [
      [0, 0],
      [-18, -9],
      [-36, -16],
      [-52, -25],
      [-65, -36],
    ],
    width: 8.6,
    closed: false,
    segments: 34,
  },
];

export interface SampledRoadCurve {
  pts: THREE.Vector3[];
  halfWidth: number;
}

/** Samples every road curve into dense polyline points for clearance & terrain mask generation. */
export function sampleAllRoadCurves(): SampledRoadCurve[] {
  return RALLY_ROAD_PATHS.map((def) => {
    const vecs = def.points.map(([x, z]) => new THREE.Vector3(x, 0, z));
    const curve = new THREE.CatmullRomCurve3(vecs, Boolean(def.closed), "catmullrom", 0.42);
    return {
      pts: curve.getSpacedPoints(def.segments ?? 48),
      halfWidth: def.width * 0.5,
    };
  });
}

function pointToSegmentDistSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq <= 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  const dx = px - (ax + abx * t);
  const dz = pz - (az + abz * t);
  return dx * dx + dz * dz;
}

function evaluatePuddleDepth(wx: number, wz: number, p: PuddleDef): number {
  const dx = wx - p.x;
  const dz = wz - p.z;
  const c = Math.cos(p.rot);
  const s = Math.sin(p.rot);
  const lx = (dx * c + dz * s) / p.rx;
  const lz = (-dx * s + dz * c) / p.rz;
  const ang = Math.atan2(lz, lx);
  // Organic wavy puddle coastline matching Bruno's stylized ponds
  const wobble = 1.0 + 0.14 * Math.sin(ang * 3 + p.seed) + 0.08 * Math.cos(ang * 5 - p.seed * 1.4);
  const r = Math.hypot(lx, lz) / wobble;
  if (r >= 1.0) return 0;
  const d = 1.0 - r;
  return d * d * (3 - 2 * d);
}

/**
 * Generates a 512x512 RGBA DataTexture covering [-136, +136] world XZ:
 * - R: cobblestone sand road / sandy verge weight (0..255)
 * - G: grass blade growth & density (255 in open meadow, 0 on roads/zones/paddock/puddles)
 * - B: puddle depth bathymetry (0..255 inside stylized water puddles)
 */
export function buildWorldTerrainMaskTexture(
  zoneCenters: ReadonlyArray<ZoneClearanceArea>,
  sampledRoads: ReadonlyArray<SampledRoadCurve>
): { texture: THREE.DataTexture; res: number; data: Uint8Array } {
  const res = 512;
  const data = new Uint8Array(res * res * 4);

  // Coarse grid acceleration per cell to keep 512x512 baking well under ~20ms
  const segs: Array<{ ax: number; az: number; bx: number; bz: number; hw: number; minX: number; maxX: number; minZ: number; maxZ: number }> = [];
  for (const road of sampledRoads) {
    const pad = road.halfWidth + 2.4;
    for (let i = 0; i < road.pts.length - 1; i++) {
      const a = road.pts[i];
      const b = road.pts[i + 1];
      segs.push({
        ax: a.x,
        az: a.z,
        bx: b.x,
        bz: b.z,
        hw: road.halfWidth,
        minX: Math.min(a.x, b.x) - pad,
        maxX: Math.max(a.x, b.x) + pad,
        minZ: Math.min(a.z, b.z) - pad,
        maxZ: Math.max(a.z, b.z) + pad,
      });
    }
  }

  for (let py = 0; py < res; py++) {
    const vz = py / (res - 1);
    const wz = vz * TERRAIN_MASK_SIZE - TERRAIN_MASK_HALF;
    for (let px = 0; px < res; px++) {
      const ux = px / (res - 1);
      const wx = ux * TERRAIN_MASK_SIZE - TERRAIN_MASK_HALF;

      let roadClearFactor = 0; // 1 = directly on road surface, 0 = far in grass
      let puddleDepth = 0;

      // 1. Puddles
      for (const p of RALLY_PUDDLES) {
        const d = evaluatePuddleDepth(wx, wz, p);
        if (d > puddleDepth) puddleDepth = d;
      }

      // 2. Central Hub Disc (origin)
      const hubDist = Math.hypot(wx, wz);
      if (hubDist < 12.2) {
        const f = Math.min(1, Math.max(0, (12.2 - hubDist) / 2.2));
        roadClearFactor = Math.max(roadClearFactor, f * f * (3 - 2 * f));
      }

      // 3. Connected Road Ribbons
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (wx < s.minX || wx > s.maxX || wz < s.minZ || wz > s.maxZ) continue;
        const distSq = pointToSegmentDistSq(wx, wz, s.ax, s.az, s.bx, s.bz);
        const outer = s.hw + 1.45;
        if (distSq < outer * outer) {
          const dist = Math.sqrt(distSq);
          const f = Math.min(1, Math.max(0, (outer - dist) / 1.95));
          roadClearFactor = Math.max(roadClearFactor, f * f * (3 - 2 * f));
        }
      }

      // 4. All Portfolio Zone Plazas & Paddock / Ramp Aprons
      let zoneClear = 0;
      for (const z of zoneCenters) {
        const d = Math.hypot(wx - z.x, wz - z.z);
        if (d < z.clearRadius) {
          const f = Math.min(1, (z.clearRadius - d) / 1.6);
          zoneClear = Math.max(zoneClear, f * f * (3 - 2 * f));
        }
      }

      // Zone 02 Rectangular Car Parking Pad + Planters clearance (center ~[-45.1, 23.0])
      const pdx = Math.abs(wx - -45.1);
      const pdz = Math.abs(wz - 22.8);
      if (pdx < 14.5 && pdz < 12.0) {
        const fx = Math.min(1, (14.5 - pdx) / 1.4);
        const fz = Math.min(1, (12.0 - pdz) / 1.4);
        zoneClear = Math.max(zoneClear, Math.min(fx, fz));
      }

      // Zone 04 Stunt Ramp approach + landing runway clearance
      if (wx > -34 && wx < -6 && wz > 46 && wz < 120) {
        const edgeX = Math.min(wx - -34, -6 - wx) / 1.5;
        const edgeZ = Math.min(wz - 46, 120 - wz) / 2.0;
        zoneClear = Math.max(zoneClear, Math.min(1, Math.min(edgeX, edgeZ)));
      }

      // Soft grass mask: clear on roads, plazas, parking bay, and deep puddle centers
      const puddleClear = puddleDepth > 0.02 ? Math.min(1, puddleDepth * 2.8) : 0;
      const blocked = Math.max(roadClearFactor, zoneClear, puddleClear);
      const grassVal = Math.max(0, Math.min(1, 1 - blocked));

      const idx = (py * res + px) * 4;
      data[idx + 0] = Math.round(roadClearFactor * 255);
      data[idx + 1] = Math.round(grassVal * 255);
      data[idx + 2] = Math.round(puddleDepth * 255);
      data[idx + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(data, res, res, THREE.RGBAFormat);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.flipY = false;
  texture.needsUpdate = true;
  return { texture, res, data };
}

/** Checks if a candidate world (x, z) point sits strictly inside open meadow away from roads/zones/puddles. */
export function isClearOfRoadsAndZones(
  wx: number,
  wz: number,
  zoneCenters: ReadonlyArray<ZoneClearanceArea>,
  sampledRoads: ReadonlyArray<SampledRoadCurve>,
  roadPad = 8.4
): boolean {
  for (const z of zoneCenters) {
    if (Math.hypot(wx - z.x, wz - z.z) < z.clearRadius) return false;
  }
  for (const road of sampledRoads) {
    for (let i = 0; i < road.pts.length; i += 2) {
      if (Math.hypot(wx - road.pts[i].x, wz - road.pts[i].z) < roadPad) return false;
    }
  }
  for (const p of RALLY_PUDDLES) {
    if (Math.hypot(wx - p.x, wz - p.z) < Math.max(p.rx, p.rz) + 2.4) return false;
  }
  // Keep Zone 02 Car Parking lot perimeter clear inside asphalt footprint
  if (Math.abs(wx - -45.1) < 16.5 && Math.abs(wz - 22.8) < 13.5) return false;
  // Keep launch corridor beyond Stunt Ramp clear
  if (wx > -34 && wx < -6 && wz > 60 && wz < 122) return false;
  return true;
}

/**
 * Golden-olive folio-2025 styled meadow ground texture forming the base under 3D grass blades.
 */
export function createMeadowGrassGroundTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  // Richer golden-olive base matching folio-2025 shadowed grass roots under bright blades
  ctx.fillStyle = "#7e9326";
  ctx.fillRect(0, 0, size, size);

  let seed = 7717;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 42; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 36 + rand() * 76;
    const shade = rand();
    const color =
      shade > 0.62
        ? "rgba(202, 202, 62, 0.16)"
        : shade > 0.24
        ? "rgba(128, 146, 40, 0.16)"
        : "rgba(182, 134, 72, 0.09)"; // subtle warm golden earth undertone
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, r);
        g.addColorStop(0, color);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  }

  for (let i = 0; i < 9000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const t = rand();
    ctx.fillStyle =
      t > 0.65
        ? "rgba(216, 208, 72, 0.24)"
        : t > 0.30
        ? "rgba(114, 132, 34, 0.22)"
        : "rgba(86, 98, 28, 0.18)";
    ctx.fillRect(x, y, 2, 2 + rand() * 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(135, 135);
  tex.anisotropy = Math.min(maxAnisotropy, 4);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Fallback warm golden sandy-terracotta texture with wheel ruts (enhanced in shader with folio-2025 slabs.png).
 */
function createRallySandRoadTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  const imgData = ctx.createImageData(w, h);
  const data = imgData.data;

  let seed = 2026;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const edgeDist = Math.min(u, 1 - u);
      const edgeFade = Math.min(1, Math.max(0, edgeDist / 0.11));
      const smoothEdge = edgeFade * edgeFade * (3 - 2 * edgeFade);

      const rutL = Math.exp(-Math.pow((u - 0.34) / 0.11, 2));
      const rutR = Math.exp(-Math.pow((u - 0.66) / 0.11, 2));
      const rutMix = Math.min(1, rutL + rutR);
      const crownHighlight = Math.exp(-Math.pow((u - 0.5) / 0.12, 2)) * 0.25;

      const ripple = Math.sin(v * Math.PI * 14 + Math.sin(u * Math.PI * 5) * 1.4) * 0.5 + 0.5;
      const speck = (rand() - 0.5) * 18;

      // Warm folio-2025 golden sand base (#ffa94e -> #e6a858)
      let r = 242 - rutMix * 24 + crownHighlight * 8 + (ripple - 0.5) * 6 + speck;
      let g = 180 - rutMix * 26 + crownHighlight * 7 + (ripple - 0.5) * 5 + speck * 0.85;
      let b = 104 - rutMix * 24 + crownHighlight * 5 + (ripple - 0.5) * 4 + speck * 0.7;

      const berm = Math.exp(-Math.pow((edgeDist - 0.13) / 0.05, 2)) * 0.2;
      r -= berm * 20;
      g -= berm * 18;
      b -= berm * 12;

      const idx = (y * w + x) * 4;
      data[idx + 0] = Math.max(0, Math.min(255, Math.round(r)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[idx + 3] = Math.round(smoothEdge * 255);
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createSandHubDiscTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  let seed = 31415;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const ny = (y / (size - 1)) * 2 - 1;
      const rNorm = Math.hypot(nx, ny);
      const fade = Math.min(1, Math.max(0, (1.0 - rNorm) / 0.18));
      const alpha = fade * fade * (3 - 2 * fade);
      const ring = Math.exp(-Math.pow((rNorm - 0.56) / 0.16, 2));
      const speck = (rand() - 0.5) * 16;

      const idx = (y * size + x) * 4;
      d[idx + 0] = Math.max(0, Math.min(255, Math.round(240 - ring * 18 + speck)));
      d[idx + 1] = Math.max(0, Math.min(255, Math.round(178 - ring * 18 + speck * 0.85)));
      d[idx + 2] = Math.max(0, Math.min(255, Math.round(102 - ring * 16 + speck * 0.7)));
      d[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Patches a MeshLambertMaterial so it overlays Bruno Simon's `slabs.png` cobblestone flagstone grid
 * in world XZ space (#ffcf8b high / #a87762 crevice), preserving scene shadows, lights, and fog.
 */
function createFolioSlabRoadMaterial(
  baseMap: THREE.Texture,
  slabsUniform: { value: THREE.Texture | null },
  hasSlabsUniform: { value: number }
): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    map: baseMap,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  mat.customProgramCacheKey = () => "folio-slab-road-v1";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSlabsTex = slabsUniform;
    shader.uniforms.uHasSlabs = hasSlabsUniform;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vRoadWorldXZ;`
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
        vRoadWorldXZ = (modelMatrix * vec4(transformed, 1.0)).xz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D uSlabsTex;
        uniform float uHasSlabs;
        varying vec2 vRoadWorldXZ;`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        if (uHasSlabs > 0.5) {
          float slabVal = texture2D(uSlabsTex, vRoadWorldXZ * 0.175).r;
          // Organic low-frequency stone scatter mask just like folio-2025 Floor.js
          float patchNoise = clamp(0.55 + 0.30 * sin(vRoadWorldXZ.x * 0.095 + cos(vRoadWorldXZ.y * 0.082) * 1.6)
                                        + 0.18 * cos(vRoadWorldXZ.y * 0.14 - vRoadWorldXZ.x * 0.06), 0.32, 0.92);
          // Linear sRGB approximations of slabLowColor #a87762 and slabHighColor #ffcf8b
          vec3 slabLow = vec3(0.36, 0.165, 0.105);
          vec3 slabHigh = vec3(1.0, 0.645, 0.255);
          vec3 slabTint = mix(slabLow, slabHigh, slabVal);
          diffuseColor.rgb = mix(diffuseColor.rgb, slabTint, patchNoise * 0.72);
        }`
      );
  };
  return mat;
}

function buildSweptRoadGeometry(
  def: RoadPathDef,
  outSampledCenterlines: Array<THREE.Vector3[]>
): THREE.BufferGeometry {
  const vecs = def.points.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(vecs, Boolean(def.closed), "catmullrom", 0.42);
  const segs = def.segments ?? 48;
  const pts = curve.getSpacedPoints(segs);
  outSampledCenterlines.push(pts);

  const halfW = def.width * 0.5;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let cumDist = 0;
  const tan = new THREE.Vector3();
  const prevTan = new THREE.Vector3();
  const side = new THREE.Vector3();

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i > 0) {
      cumDist += p.distanceTo(pts[i - 1]);
    }
    const t = i / (pts.length - 1);
    curve.getTangentAt(t, tan).setY(0).normalize();
    if (i > 0 && tan.lengthSq() < 0.01) tan.copy(prevTan);
    prevTan.copy(tan);

    side.set(-tan.z, 0, tan.x).normalize();

    positions.push(p.x - side.x * halfW, 0.004, p.z - side.z * halfW);
    positions.push(p.x + side.x * halfW, 0.004, p.z + side.z * halfW);
    normals.push(0, 1, 0, 0, 1, 0);

    const vCoord = cumDist / def.width;
    uvs.push(0, vCoord, 1, vCoord);

    if (i < pts.length - 1) {
      const b = i * 2;
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo.toNonIndexed();
}

function createRallyChevronSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#d95032";
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = "#fff5e4";
  ctx.lineWidth = 24;
  ctx.lineCap = "square";
  ctx.lineJoin = "miter";

  for (const cx of [70, 148]) {
    ctx.beginPath();
    ctx.moveTo(cx - 26, 20);
    ctx.lineTo(cx + 22, 64);
    ctx.lineTo(cx - 26, 108);
    ctx.stroke();
  }

  ctx.strokeStyle = "#4d3627";
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 120);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function addNonIndexedCylinder(
  bucket: THREE.BufferGeometry[],
  rt: number,
  rb: number,
  h: number,
  segs: number,
  x: number,
  y: number,
  z: number
): void {
  const g = new THREE.CylinderGeometry(rt, rb, h, segs).toNonIndexed();
  g.translate(x, y, z);
  bucket.push(g);
}

function finalizeStaticBatch(
  geoms: THREE.BufferGeometry[],
  mat: THREE.Material,
  parent: THREE.Group,
  castShadow: boolean,
  receiveShadow: boolean
): void {
  if (geoms.length === 0) return;
  const merged = geoms.length === 1 ? geoms[0] : mergeGeometries(geoms, false);
  for (const g of geoms) {
    if (g !== merged) g.dispose();
  }
  if (!merged) return;
  const mesh = new THREE.Mesh(merged, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  parent.add(mesh);
}

export interface TownRallyRoadBuildResult {
  group: THREE.Group;
  sampledRoads: SampledRoadCurve[];
}

/**
 * Builds the interconnected folio-2025 cobblestone sand road network, flat stepping stones,
 * central junction plaza, and wooden corner turn chevron signs.
 */
export function buildTownRallyRoadsAndScenery(
  zoneCenters: ReadonlyArray<ZoneClearanceArea>,
  obstacles: ObstacleOBB[],
  parent: THREE.Group
): TownRallyRoadBuildResult {
  const rallyGroup = new THREE.Group();
  rallyGroup.name = "TownRallyRoadsAndScenery";
  rallyGroup.matrixAutoUpdate = false;
  rallyGroup.updateMatrix();
  parent.add(rallyGroup);

  const slabsUniform = { value: null as THREE.Texture | null };
  const hasSlabsUniform = { value: 0 };

  const texLoader = new THREE.TextureLoader();
  texLoader.load("/folio-env/floor/slabs.png", (slabsTex) => {
    slabsTex.wrapS = THREE.RepeatWrapping;
    slabsTex.wrapT = THREE.RepeatWrapping;
    slabsTex.colorSpace = THREE.NoColorSpace;
    slabsTex.anisotropy = 4;
    slabsTex.needsUpdate = true;
    slabsUniform.value = slabsTex;
    hasSlabsUniform.value = 1;
  });

  // 1. Central Cobblestone Sand Hub Crossroads Disc at Origin (0, 0)
  const hubGeo = new THREE.PlaneGeometry(24.0, 24.0);
  hubGeo.rotateX(-Math.PI / 2);
  const hubMat = createFolioSlabRoadMaterial(createSandHubDiscTexture(), slabsUniform, hasSlabsUniform);
  const hubMesh = new THREE.Mesh(hubGeo, hubMat);
  hubMesh.position.set(0, 0.005, 0);
  hubMesh.receiveShadow = true;
  hubMesh.matrixAutoUpdate = false;
  hubMesh.updateMatrix();
  hubMesh.renderOrder = 0;
  rallyGroup.add(hubMesh);

  // 2. All Connected Cobblestone Sand Road Ribbons (merged into 1 draw call)
  const sampledCenterlines: Array<THREE.Vector3[]> = [];
  const roadGeos = RALLY_ROAD_PATHS.map((def) => buildSweptRoadGeometry(def, sampledCenterlines));
  const mergedRoadsGeo = mergeGeometries(roadGeos, false);
  for (const g of roadGeos) g.dispose();

  const sandRoadMat = createFolioSlabRoadMaterial(createRallySandRoadTexture(4), slabsUniform, hasSlabsUniform);
  if (mergedRoadsGeo) {
    const roadMesh = new THREE.Mesh(mergedRoadsGeo, sandRoadMat);
    roadMesh.receiveShadow = true;
    roadMesh.matrixAutoUpdate = false;
    roadMesh.updateMatrix();
    roadMesh.renderOrder = 0;
    rallyGroup.add(roadMesh);
  }

  const sampledRoads: SampledRoadCurve[] = RALLY_ROAD_PATHS.map((def, idx) => ({
    pts: sampledCenterlines[idx],
    halfWidth: def.width * 0.5,
  }));

  // 3. Flat Weathered Stepping Stones along Key Junctions (folio-2025 style!)
  const stoneBucket: THREE.BufferGeometry[] = [];
  const steppingStoneGroups: Array<{ x: number; z: number; dx: number; dz: number; count: number }> = [
    { x: -13.0, z: 3.0, dx: -1.65, dz: 0.45, count: 5 },   // Hub -> Parking Blvd stepping trail
    { x: -11.5, z: 21.5, dx: -1.35, dz: 0.85, count: 4 },  // Puddle overlook stepping stones
    { x: 14.5, z: -1.2, dx: 1.55, dz: -0.45, count: 4 },   // Hub -> About stepping trail
    { x: 32.0, z: 8.0, dx: 1.45, dz: 1.05, count: 5 },     // Work Boards apron stones
    { x: 4.2, z: -12.5, dx: 0.25, dz: -1.55, count: 4 },   // North Flagships stones
  ];
  let stoneIdx = 0;
  for (const grp of steppingStoneGroups) {
    for (let k = 0; k < grp.count; k++) {
      stoneIdx++;
      const jitterX = Math.sin(stoneIdx * 2.13) * 0.35;
      const jitterZ = Math.cos(stoneIdx * 1.79) * 0.35;
      const w = 0.85 + ((stoneIdx * 37) % 10) * 0.045;
      const d = 0.68 + ((stoneIdx * 53) % 10) * 0.04;
      const g = new THREE.BoxGeometry(w, 0.036, d).toNonIndexed();
      g.rotateY(Math.sin(stoneIdx * 1.41) * 0.38);
      g.translate(grp.x + grp.dx * k + jitterX, 0.018, grp.z + grp.dz * k + jitterZ);
      stoneBucket.push(g);
    }
  }
  const stoneMat = new THREE.MeshLambertMaterial({ color: 0xf4dec8 });
  finalizeStaticBatch(stoneBucket, stoneMat, rallyGroup, false, true);

  // 4. Timber Rally Turn Chevron Signs on Outer Corners of the Perimeter Loop
  const postBucket: THREE.BufferGeometry[] = [];
  const signTex = createRallyChevronSignTexture();
  const signMat = new THREE.MeshLambertMaterial({ map: signTex });
  const signGeo = new THREE.BoxGeometry(1.65, 0.82, 0.08);
  const outerPts = sampledCenterlines[0];
  const signTransforms: Array<{ x: number; z: number; yaw: number }> = [];

  if (outerPts && outerPts.length > 20) {
    const signIndices = [16, 30, 48, 66, 86, 102, 118, 134, 152, 166];
    for (const rawIdx of signIndices) {
      const idx = rawIdx % (outerPts.length - 1);
      const p = outerPts[idx];
      const next = outerPts[(idx + 1) % outerPts.length];
      const prev = outerPts[(idx - 1 + outerPts.length) % outerPts.length];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      const nx = tz / len;
      const nz = -tx / len;

      const sx = p.x + nx * 6.4;
      const sz = p.z + nz * 6.4;
      if (!isClearOfRoadsAndZones(sx, sz, zoneCenters, sampledRoads, 5.4)) continue;

      const faceAngle = Math.atan2(-tx, -tz);
      addNonIndexedCylinder(postBucket, 0.05, 0.06, 1.45, 6, sx, 0.725, sz);
      signTransforms.push({ x: sx, z: sz, yaw: faceAngle });

      obstacles.push({
        x: sx,
        z: sz,
        heading: faceAngle,
        hx: 0.45,
        hz: 0.45,
        active: true,
      });
    }
  }

  if (signTransforms.length > 0) {
    const signInst = new THREE.InstancedMesh(signGeo, signMat, signTransforms.length);
    const dummy = new THREE.Object3D();
    signTransforms.forEach((tr, idx) => {
      dummy.position.set(tr.x, 1.38, tr.z);
      dummy.rotation.set(0, tr.yaw, 0);
      dummy.updateMatrix();
      signInst.setMatrixAt(idx, dummy.matrix);
    });
    signInst.instanceMatrix.needsUpdate = true;
    signInst.castShadow = true;
    signInst.matrixAutoUpdate = false;
    signInst.updateMatrix();
    rallyGroup.add(signInst);
  } else {
    signGeo.dispose();
  }

  const timberPostMat = new THREE.MeshLambertMaterial({ color: 0x6b4b38 });
  finalizeStaticBatch(postBucket, timberPostMat, rallyGroup, true, false);

  return { group: rallyGroup, sampledRoads };
}
