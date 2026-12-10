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

export const SOCIAL_PLAZA = { x: 45.0, z: -27.5, radius: 17.0 } as const;
export const HERO_GARDEN = { x: 20.5, z: -25.8, radius: 4.8 } as const;

function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const vx = bx - ax, vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq)) : 0;
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

function socialPlazaDistance(x: number, z: number) {
  const circle = Math.hypot(x - SOCIAL_PLAZA.x, z - SOCIAL_PLAZA.z) - SOCIAL_PLAZA.radius;
  const entryA = segDist(x, z, 44.5, -5.3, 45.0, -14.5) - 2.8;
  const entryB = segDist(x, z, 45.0, -14.5, SOCIAL_PLAZA.x, SOCIAL_PLAZA.z + 3.5) - 3.2;
  return Math.min(circle, entryA, entryB);
}

export function trailDistance(x: number, z: number) {
  const bend = coastalBend(x);
  const shore = Math.abs(z + 6.6 - 2.6 * Math.sin(x * 0.19 + 0.5) - bend) - 1.55;
  const spur = Math.abs(x - 1.3 - 2.7 * Math.sin(z * 0.24)) - 1.85;
  const south = Math.abs(z - 43 - 5 * Math.sin(x * 0.058) - 2.5 * Math.cos(x * 0.13)) - 2.8;
  const headlands = Math.abs(Math.abs(x) - 103 - 5 * Math.sin(z * 0.09)) - 3;
  const loop = roundedBox(x + 3 * Math.sin(z * 0.059), z + 4 * Math.sin(x * 0.047), 137, 86, 29);
  const plaza = socialPlazaDistance(x, z);
  return Math.min(Math.abs(loop) - 3.4, Math.max(loop, Math.min(shore, spur, south, headlands, plaza)));
}

export interface MudBogSpec {
  x: number;
  z: number;
  halfLen: number;
  halfWidth: number;
  angle: number;
  rimY: number;
  waterY: number;
}

export interface MudBogSample {
  mudMask: number;
  wetZone: number;
  puddleDepth: number;
  rimY: number;
  waterY: number;
}

function rawGroundHeight(x: number, z: number, bank = bankDistance(x, z), grass = meadow(x, z, bank)) {
  const rise = MathUtils.clamp(bank * 0.21, -1.5, 0.52);
  const plazaFlat = 1 - smooth(socialPlazaDistance(x, z), -0.5, 6.0);
  const hills = smooth(Math.max(Math.abs(z) - 29, Math.abs(x) - 39), 0, 30) * smooth(bank, 3, 19) * (1 - plazaFlat)
    * (1.8 + 1.2 * Math.sin(x * 0.042 + z * 0.036) + 0.65 * Math.cos(z * 0.088));
  return rise + hills + grass * (0.26 + 0.22 * Math.sin(x * 0.28 + z * 0.17) + 0.18 * Math.cos(z * 0.35));
}

const MUD_BOG_DEFS: Array<Omit<MudBogSpec, "rimY" | "waterY">> = [
  // East coastal rally road straight ahead from start
  { x: 27.5, z: -7.9, halfLen: 5.8, halfWidth: 2.4, angle: 0.40 },
  // Northern spur trail past the 3D PRINSON letters
  { x: 3.3, z: -22.2, halfLen: 5.8, halfWidth: 2.4, angle: -1.18 },
  // West coastal rally road
  { x: -20.5, z: -6.0, halfLen: 5.6, halfWidth: 2.4, angle: -0.45 },
  // Southern hill loop road
  { x: 0.0, z: 45.5, halfLen: 7.0, halfWidth: 2.6, angle: 0.28 },
];

export const COASTAL_MUD_BOGS: MudBogSpec[] = MUD_BOG_DEFS.map((b) => {
  const cosA = Math.cos(b.angle), sinA = Math.sin(b.angle);
  const rimSamples = [
    rawGroundHeight(b.x, b.z, bankDistance(b.x, b.z), 0),
    rawGroundHeight(b.x + cosA * b.halfLen, b.z + sinA * b.halfLen, bankDistance(b.x + cosA * b.halfLen, b.z + sinA * b.halfLen), 0),
    rawGroundHeight(b.x - cosA * b.halfLen, b.z - sinA * b.halfLen, bankDistance(b.x - cosA * b.halfLen, b.z - sinA * b.halfLen), 0),
    rawGroundHeight(b.x - sinA * b.halfWidth, b.z + cosA * b.halfWidth, bankDistance(b.x - sinA * b.halfWidth, b.z + cosA * b.halfWidth), 0),
    rawGroundHeight(b.x + sinA * b.halfWidth, b.z - cosA * b.halfWidth, bankDistance(b.x + sinA * b.halfWidth, b.z - cosA * b.halfWidth), 0),
  ];
  const rimY = Math.min(...rimSamples);
  return { ...b, rimY, waterY: rimY - 0.08 };
});

export function mudBogAt(x: number, z: number): MudBogSample {
  let mudMask = 0;
  let wetZone = 0;
  let puddleDepth = 0;
  let rimY = 0;
  let waterY = 0;

  for (let i = 0; i < COASTAL_MUD_BOGS.length; i++) {
    const b = COASTAL_MUD_BOGS[i];
    const dx = x - b.x;
    const dz = z - b.z;
    const maxR = b.halfLen + 2.5;
    if (dx * dx + dz * dz > maxR * maxR) continue;
    const cosA = Math.cos(b.angle), sinA = Math.sin(b.angle);
    const lx = dx * cosA + dz * sinA;
    const lz = -dx * sinA + dz * cosA;
    const wobble = 0.11 * Math.sin(x * 0.9 + z * 0.7) + 0.07 * Math.cos(x * 1.6 - z * 1.3);
    const r = Math.hypot(lx / b.halfLen, lz / b.halfWidth) + wobble;
    if (r >= 1.12) continue;

    const m = 1 - smooth(r, 0.58, 1.08);
    const w = 1 - smooth(r, 0.54, 0.78);
    const d = (1 - smooth(r, 0.16, 0.78)) * 0.33;
    if (m > mudMask) {
      mudMask = m;
      rimY = b.rimY;
      waterY = b.waterY;
    }
    wetZone = Math.max(wetZone, w);
    puddleDepth = Math.max(puddleDepth, d);
  }

  return { mudMask, wetZone, puddleDepth, rimY, waterY };
}

export function meadow(x: number, z: number, bank = bankDistance(x, z), trail = trailDistance(x, z)) {
  const edge = 0.45 * Math.sin(x * 1.2 + z * 0.8) + 0.27 * Math.cos(z * 1.8 - x);
  const mud = mudBogAt(x, z);
  return smooth(bank + edge, 0.9, 2.9) * smooth(trail + edge, 0.25, 2.1) * (1 - mud.mudMask);
}

export function groundHeight(x: number, z: number, bank = bankDistance(x, z), grass = meadow(x, z, bank)) {
  const baseH = rawGroundHeight(x, z, bank, grass);
  const mud = mudBogAt(x, z);
  if (mud.mudMask <= 0) return baseH;
  const rimLevel = baseH + (mud.rimY - baseH) * mud.mudMask * 0.85;
  return rimLevel - mud.puddleDepth;
}
