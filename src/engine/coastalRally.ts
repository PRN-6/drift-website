import { CatmullRomCurve3, MathUtils, Vector3 } from "three";

// Clockwise from the start, with the wet stretches defined along the road so
// the surface follows the bends. Each knot is [x, z, mud coverage].
const knots = [
  [0, -4.6, 0], [6, -4.6, 0.59], [14, -6.6, 0.96], [23, -9, 1],
  [32, -6.2, 0.85], [43, -5.4, 0], [54, -8.3, 0.12], [66, -10.4, 1],
  [80, -8, 0.95], [92, -12, 0.15], [104, -5, 0], [109, 7, 0],
  [102, 20, 0.88], [110, 31, 1], [110, 43, 0.7], [98, 49, 0],
  [78, 41, 0], [61, 47, 0.2], [48, 62, 1], [32, 64, 1],
  [12, 49, 0.6], [0, 45.5, 0.9], [-20, 40, 0.1], [-42, 48, 1],
  [-57, 52, 0.7], [-74, 47, 0], [-96, 51, 0], [-113, 43, 0.28],
  [-115, 30, 1], [-103, 19, 0.9], [-100, 8, 0], [-110, -5, 0],
  [-106, -16, 0], [-94, -18, 0.8], [-80, -8, 1], [-64, -5, 0.18],
  [-50, -7, 0], [-36, -9, 0.4], [-23, -6, 1], [-16, -8.3, 0.88],
  [-8, -8.6, 0],
];
const curve = new CatmullRomCurve3(knots.map(([x, z]) => new Vector3(x, 0, z)), true);
const smooth = MathUtils.smoothstep;
export const rallyHalfWidth = 3.05;

// Only test nearby segments during terrain generation and physics substeps.
const cellSize = 8;
const key = (x: number, z: number) => Math.floor(z / cellSize) * 128 + Math.floor(x / cellSize);
type Segment = { x: number; z: number; dx: number; dz: number; lengthSq: number; mud: number; endMud: number };
const cells = new Map<number, Segment[]>();
const samples = knots.flatMap(([, , mud], i) => {
  const endMud = knots[(i + 1) % knots.length][2];
  return Array.from({ length: 12 }, (_, j) => {
    const t = j / 12;
    const { x, z } = curve.getPoint((i + t) / knots.length);
    return { x, z, mud: MathUtils.lerp(mud, endMud, smooth(t, 0, 1)) };
  });
});
samples.forEach(({ x, z, mud }, i) => {
  const end = samples[(i + 1) % samples.length];
  const dx = end.x - x, dz = end.z - z;
  const segment = { x, z, dx, dz, lengthSq: dx * dx + dz * dz, mud, endMud: end.mud };
  const margin = rallyHalfWidth + 7;
  const minX = Math.floor((Math.min(x, end.x) - margin) / cellSize);
  const minZ = Math.floor((Math.min(z, end.z) - margin) / cellSize);
  for (let col = minX; col * cellSize <= Math.max(x, end.x) + margin; col++) {
    for (let row = minZ; row * cellSize <= Math.max(z, end.z) + margin; row++) {
      const id = row * 128 + col;
      if (!cells.has(id)) cells.set(id, []);
      cells.get(id)!.push(segment);
    }
  }
});

export function rallyAt(x: number, z: number) {
  const nearby = cells.get(key(x, z));
  let best = 100, side = 1, mud = 0;
  if (nearby) for (const s of nearby) {
    const px = x - s.x, pz = z - s.z;
    const t = MathUtils.clamp((px * s.dx + pz * s.dz) / s.lengthSq, 0, 1);
    const d = (px - s.dx * t) ** 2 + (pz - s.dz * t) ** 2;
    if (d >= best) continue;
    best = d;
    side = s.dx * pz < s.dz * px ? -1 : 1;
    mud = MathUtils.lerp(s.mud, s.endMud, t);
  }
  const distance = Math.sqrt(best);
  const edge = distance - rallyHalfWidth;
  const roughness = 0.27 * Math.sin(x * 1.26 + z) + 0.21 * Math.sin(z * 2.4 - x * 0.74);
  return { edge, offset: distance * side, mud: mud * (1 - smooth(edge + roughness, -0.85, 0.65)) };
}

export const rallyLine = curve.getSpacedPoints(Math.round(curve.getLength()));

export interface RallyRamp {
  x: number;
  z: number;
  tx: number;
  tz: number;
  entryLen: number;
  crestLen: number;
  dropLen: number;
  halfWidth: number;
  height: number;
}

export interface RallyPitHole {
  x: number;
  z: number;
  radius: number;
  depth: number;
}

export interface RallyBumpSection {
  x: number;
  z: number;
  tx: number;
  tz: number;
  count: number;
  wavelength: number;
  halfWidth: number;
  amp: number;
}

function stationFrame(index: number, lateralOffset = 0) {
  const n = rallyLine.length;
  const p = rallyLine[((index % n) + n) % n];
  const prev = rallyLine[((index - 1) % n + n) % n];
  const next = rallyLine[(index + 1) % n];
  const dx = next.x - prev.x;
  const dz = next.z - prev.z;
  const len = Math.hypot(dx, dz) || 1;
  const tx = dx / len;
  const tz = dz / len;
  // Perpendicular right vector matching positive track offset
  const rx = -tz;
  const rz = tx;
  return {
    x: p.x + rx * lateralOffset,
    z: p.z + rz * lateralOffset,
    tx,
    tz,
  };
}

export const rallyRamps: RallyRamp[] = [
  { ...stationFrame(15), entryLen: 4.8, crestLen: 0.7, dropLen: 1.5, halfWidth: 2.25, height: 1.18 },
  { ...stationFrame(154), entryLen: 5.2, crestLen: 0.75, dropLen: 1.7, halfWidth: 2.35, height: 1.32 },
  { ...stationFrame(382), entryLen: 5.2, crestLen: 0.75, dropLen: 1.7, halfWidth: 2.35, height: 1.30 },
  { ...stationFrame(490), entryLen: 5.0, crestLen: 0.7, dropLen: 1.6, halfWidth: 2.25, height: 1.24 },
];

export const rallyPits: RallyPitHole[] = [
  { ...stationFrame(56, -1.12), radius: 1.95, depth: 0.44 },
  { ...stationFrame(61, 1.05), radius: 2.05, depth: 0.48 },
  { ...stationFrame(186, -1.0), radius: 2.05, depth: 0.48 },
  { ...stationFrame(192, 1.02), radius: 2.1, depth: 0.46 },
  { ...stationFrame(356, 1.05), radius: 2.1, depth: 0.50 },
  { ...stationFrame(363, -1.02), radius: 1.95, depth: 0.45 },
  { ...stationFrame(556, 1.05), radius: 2.05, depth: 0.48 },
  { ...stationFrame(562, -1.02), radius: 1.95, depth: 0.44 },
];

export const rallyBumps: RallyBumpSection[] = [
  { ...stationFrame(88), count: 4, wavelength: 3.6, halfWidth: 2.45, amp: 0.31 },
  { ...stationFrame(312), count: 5, wavelength: 3.6, halfWidth: 2.55, amp: 0.34 },
  { ...stationFrame(432), count: 4, wavelength: 3.5, halfWidth: 2.45, amp: 0.30 },
];

export interface RallyFeatureSample {
  height: number;
  mud: number;
  puddle: number;
}

export function rallyFeatureAt(x: number, z: number): RallyFeatureSample {
  let height = 0;
  let mud = 0;
  let puddle = 0;

  for (let i = 0; i < rallyRamps.length; i++) {
    const r = rallyRamps[i];
    const dx = x - r.x;
    const dz = z - r.z;
    if (dx * dx + dz * dz > 64) continue;
    const along = dx * r.tx + dz * r.tz;
    const endX = r.crestLen + r.dropLen;
    if (along < -r.entryLen - 0.8 || along > endX + 1.4) continue;
    const across = Math.abs(-dx * r.tz + dz * r.tx);
    if (across > r.halfWidth + 0.7) continue;

    const shoulder = 1 - smooth(across, r.halfWidth - 0.45, r.halfWidth + 0.65);
    let profile = 0;
    if (along >= -r.entryLen && along < 0) {
      const u = (along + r.entryLen) / r.entryLen;
      profile = r.height * (0.28 * u + 0.72 * u * u);
    } else if (along >= 0 && along <= r.crestLen) {
      profile = r.height;
    } else if (along > r.crestLen && along <= endX) {
      profile = r.height * (1 - smooth(along - r.crestLen, 0, r.dropLen));
    }
    height += profile * shoulder;

    const mudFadeIn = smooth(along, -r.entryLen - 0.8, -r.entryLen + 0.8);
    const mudFadeOut = 1 - smooth(along, endX, endX + 1.4);
    const rampMud = shoulder * mudFadeIn * mudFadeOut;
    if (rampMud > mud) mud = rampMud;
  }

  for (let i = 0; i < rallyPits.length; i++) {
    const p = rallyPits[i];
    const dx = x - p.x;
    const dz = z - p.z;
    const maxR = p.radius * 1.25;
    if (dx * dx + dz * dz > maxR * maxR) continue;
    const wobble = 0.08 * Math.sin(x * 1.4 + z * 1.1) + 0.05 * Math.cos(z * 2.1 - x * 1.2);
    const normR = Math.hypot(dx, dz) / p.radius + wobble;
    if (normR >= 1.18) continue;

    const bowl = -p.depth * (1 - smooth(normR, 0.22, 0.86));
    const rim = 0.08 * (1 - smooth(Math.abs(normR - 0.90), 0, 0.22));
    height += bowl + rim;

    const craterMud = 1 - smooth(normR, 0.68, 1.15);
    if (craterMud > mud) mud = craterMud;
    const centerWet = 1 - smooth(normR, 0.35, 0.74);
    if (centerWet > puddle) puddle = centerWet;
  }

  for (let i = 0; i < rallyBumps.length; i++) {
    const b = rallyBumps[i];
    const dx = x - b.x;
    const dz = z - b.z;
    const halfLen = b.count * b.wavelength * 0.5;
    const reach = halfLen + 2.5;
    if (dx * dx + dz * dz > reach * reach) continue;
    const along = dx * b.tx + dz * b.tz;
    if (Math.abs(along) > halfLen + 1.1) continue;
    const across = Math.abs(-dx * b.tz + dz * b.tx);
    if (across > b.halfWidth + 0.6) continue;

    const env =
      (1 - smooth(Math.abs(along), halfLen - 1.5, halfLen + 1.0)) *
      (1 - smooth(across, b.halfWidth - 0.55, b.halfWidth + 0.55));
    const wave = Math.sin((along / b.wavelength) * Math.PI * 2 + Math.PI * 0.5);
    height += b.amp * (wave > 0 ? wave : wave * 0.35) * env;
  }

  return { height, mud, puddle };
}
