import { MathUtils } from "three";

// Driving bounds, surrounded by enough ocean for the widest follow-camera view.
export const coast = { halfWidth: 160, halfDepth: 112, tileSize: 32, oceanMargin: 64 } as const;
const smooth = MathUtils.smoothstep;

function roundedBox(x: number, z: number, width: number, depth: number, radius: number) {
  const dx = Math.abs(x) - width + radius, dz = Math.abs(z) - depth + radius;
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - radius;
}

function coastalBend(x: number) {
  return smooth(Math.abs(x), 38, 68) * (4.5 * Math.sin(x * 0.055) + 2.6 * Math.sin(x * 0.094));
}

// The inlet closes into dry headlands at both ends. Beyond the outer loop the island slopes into the sea.
export function bankDistance(x: number, z: number) {
  const bend = coastalBend(x);
  const north = 1.3 + 2.2 * Math.sin(x * 0.21 + 0.4) + 1.4 * Math.sin(x * 0.47 - 0.6) + bend;
  const south = 13.4 + 2.9 * Math.sin(x * 0.16 - 0.5) - 1.6 * Math.cos(x * 0.34) + bend;
  const half = (south - north) * 0.5, middle = (south + north) * 0.5;
  const inlet = Math.hypot(Math.max(0, Math.abs(x) - 81), z - middle) - half;
  const ocean = -roundedBox(x, z, coast.halfWidth - 4, coast.halfDepth - 4, 31)
    + 1.6 * Math.sin(x * 0.16 + z * 0.07) + 1.1 * Math.cos(z * 0.19);
  return Math.min(inlet, ocean);
}

export function trailDistance(x: number, z: number) {
  const bend = coastalBend(x);
  const shore = Math.abs(z + 6.6 - 2.6 * Math.sin(x * 0.19 + 0.5) - bend) - 1.55;
  const spur = Math.abs(x - 1.3 - 2.7 * Math.sin(z * 0.24)) - 1.85;
  const south = Math.abs(z - 43 - 5 * Math.sin(x * 0.058) - 2.5 * Math.cos(x * 0.13)) - 2.8;
  const headlands = Math.abs(Math.abs(x) - 103 - 5 * Math.sin(z * 0.09)) - 3;
  const loop = roundedBox(x + 3 * Math.sin(z * 0.059), z + 4 * Math.sin(x * 0.047), 137, 86, 29);
  return Math.min(Math.abs(loop) - 3.4, Math.max(loop, Math.min(shore, spur, south, headlands)));
}

export function meadow(x: number, z: number, bank = bankDistance(x, z), trail = trailDistance(x, z)) {
  const edge = 0.45 * Math.sin(x * 1.2 + z * 0.8) + 0.27 * Math.cos(z * 1.8 - x);
  return smooth(bank + edge, 0.9, 2.9) * smooth(trail + edge, 0.25, 2.1);
}

export function groundHeight(x: number, z: number, bank = bankDistance(x, z), grass = meadow(x, z, bank)) {
  const rise = MathUtils.clamp(bank * 0.21, -1.5, 0.52);
  const hills = smooth(Math.max(Math.abs(z) - 29, Math.abs(x) - 39), 0, 30) * smooth(bank, 3, 19)
    * (1.8 + 1.2 * Math.sin(x * 0.042 + z * 0.036) + 0.65 * Math.cos(z * 0.088));
  return rise + hills + grass * (0.26 + 0.22 * Math.sin(x * 0.28 + z * 0.17) + 0.18 * Math.cos(z * 0.35));
}
