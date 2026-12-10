import * as THREE from "three";
import { FontLoader, type FontData } from "three/examples/jsm/loaders/FontLoader.js";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";
import boldFontData from "../assets/architecturalBoldFont.js";
import type { ArchitecturalFontData } from "../assets/architecturalBoldFont.d.ts";
import type { DynamicLetterBody } from "../types/arena.ts";
import { stepDynamicLetters, type PlayerDriftPhysics } from "./carPhysics.ts";
import { groundHeight } from "./coastalLayout.ts";

// Centered on the open sandy clearing ahead-north of the start truck, standing upright in Bruno Simon style
const WORD = "PRINSON";
const ORIGIN = { x: 0.35, z: -11.1 };
const HEADING = 0.14;

const LETTER_SIZE = 1.48;
const LETTER_DEPTH = 0.62;
const TRACKING_FACTOR = 0.1;

export interface CoastalNameLettersController {
  group: THREE.Group;
  bodies: DynamicLetterBody[];
  step: (dt: number, car: PlayerDriftPhysics) => { impact: number; dirtyShadows: boolean };
  reset: () => void;
  dispose: () => void;
}

/**
 * Places chunky upright beveled/architectural 3D block letters spelling "PRINSON"
 * on the coastal sand trail at the starting intersection, wired into car & letter collision physics.
 */
export function createCoastalNameLetters(scene: THREE.Scene): CoastalNameLettersController {
  const fontData = boldFontData as ArchitecturalFontData;
  const font = new FontLoader().parse(fontData as unknown as FontData);
  const group = new THREE.Group();
  group.name = "Coastal name letters";
  scene.add(group);

  // Warm matte off-white matching the coastal sunlit + lavender-shadow palette
  const material = new THREE.MeshLambertMaterial({
    color: new THREE.Color(0xf4eee8),
  });

  const glyphScale = LETTER_SIZE / fontData.resolution;
  const tracking = LETTER_SIZE * TRACKING_FACTOR;
  const geometries: THREE.BufferGeometry[] = [];
  const cache = new Map<
    string,
    { geo: THREE.BufferGeometry; width: number; depth: number; centerX: number; centerZ: number }
  >();

  let cursorX = 0;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const laid: Array<{
    ch: string;
    geo: THREE.BufferGeometry;
    width: number;
    depth: number;
    localX: number;
    localZ: number;
  }> = [];

  for (const ch of WORD) {
    const adv = (fontData.glyphs[ch]?.ha || 420) * glyphScale;
    let entry = cache.get(ch);
    if (!entry) {
      const geo = new TextGeometry(ch, {
        font,
        size: LETTER_SIZE,
        depth: LETTER_DEPTH,
        curveSegments: 6,
        bevelEnabled: false,
      });
      geo.computeBoundingBox();
      const box = geo.boundingBox!;
      const width = box.max.x - box.min.x;
      const depth = box.max.z - box.min.z;
      const centerX = (box.min.x + box.max.x) * 0.5;
      const centerZ = (box.min.z + box.max.z) * 0.5;
      geo.translate(-centerX, -box.min.y, -centerZ);
      geo.computeBoundingBox();
      entry = { geo, width, depth, centerX, centerZ };
      cache.set(ch, entry);
      geometries.push(geo);
    }
    laid.push({
      ch,
      geo: entry.geo,
      width: entry.width,
      depth: entry.depth,
      localX: cursorX + entry.centerX,
      localZ: 0,
    });
    minZ = Math.min(minZ, -entry.depth * 0.5);
    maxZ = Math.max(maxZ, entry.depth * 0.5);
    cursorX += adv + tracking;
  }

  const centerOffsetX =
    laid.length > 0
      ? (laid[0].localX - laid[0].width * 0.5 + laid[laid.length - 1].localX + laid[laid.length - 1].width * 0.5) * 0.5
      : 0;
  const centerOffsetZ = laid.length > 0 ? (minZ + maxZ) * 0.5 : 0;
  const cosH = Math.cos(HEADING);
  const sinH = Math.sin(HEADING);

  const bodies: DynamicLetterBody[] = laid.map((item, idx) => {
    const lx = item.localX - centerOffsetX;
    const lz = item.localZ - centerOffsetZ;
    const wx = ORIGIN.x + lx * cosH + lz * sinH;
    const wz = ORIGIN.z - lx * sinH + lz * cosH;
    const wy = groundHeight(wx, wz) - 0.015;

    const mesh = new THREE.Mesh(item.geo, material);
    mesh.name = `NameLetter_${idx}_${item.ch}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.rotation.order = "YXZ";
    mesh.position.set(wx, wy, wz);
    mesh.rotation.set(0, HEADING, 0);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);

    const area = item.width * item.depth;
    return {
      char: item.ch,
      mesh,
      homePos: { x: wx, z: wz },
      homeHeading: HEADING,
      pos: new THREE.Vector3(wx, wy, wz),
      vel: new THREE.Vector3(0, 0, 0),
      heading: HEADING,
      yawRate: 0,
      hx: Math.max(0.16, item.width * 0.45),
      hz: Math.max(0.2, item.depth * 0.45),
      mass: Math.max(55, Math.min(185, area * 95)),
      tiltX: 0,
      tiltZ: 0,
      tiltVelX: 0,
      tiltVelZ: 0,
    };
  });

  const carsRef: [PlayerDriftPhysics] = [null as unknown as PlayerDriftPhysics];

  return {
    group,
    bodies,
    step(dt: number, car: PlayerDriftPhysics) {
      carsRef[0] = car;
      const res = stepDynamicLetters(dt, bodies, carsRef, groundHeight, 0.88, 2.34);
      return { impact: res.playerImpact, dirtyShadows: res.moved };
    },
    reset() {
      for (const b of bodies) {
        b.pos.set(b.homePos.x, groundHeight(b.homePos.x, b.homePos.z) - 0.015, b.homePos.z);
        b.vel.set(0, 0, 0);
        b.heading = b.homeHeading;
        b.yawRate = 0;
        b.tiltX = 0;
        b.tiltZ = 0;
        b.tiltVelX = 0;
        b.tiltVelZ = 0;
        b.mesh.position.copy(b.pos);
        b.mesh.rotation.set(0, b.heading, 0);
        b.mesh.updateMatrix();
      }
    },
    dispose() {
      scene.remove(group);
      material.dispose();
      for (const g of geometries) g.dispose();
    },
  };
}
