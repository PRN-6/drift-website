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
