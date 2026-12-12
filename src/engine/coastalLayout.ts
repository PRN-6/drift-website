import { MathUtils } from "three";
import { rallyAt, rallyFeatureAt, type RallyFeatureSample } from "./coastalRally.ts";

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

// Two rivers enter the lagoon from the north and two outlets wind down to the sea.
function riverBank(x: number, z: number) {
  if (Math.abs(x) < 6 || Math.abs(x) > 112) return Infinity;
  const east = x > 0;
  const northX = east
    ? 72 + 5 * Math.sin(z * 0.086) + 2.2 * Math.sin(z * 0.19) - 9 * smooth(-z, 35, 59)
    : -79 + 5.5 * Math.sin(z * 0.10) + 2.3 * Math.sin(z * 0.17);
  const southX = east
    ? 43 + 7 * Math.sin(z * 0.084) + 3 * Math.cos(z * 0.17)
    : -42 + 6 * Math.sin(z * 0.098) - 3.5 * Math.cos(z * 0.16);
  const width = 4.25 + 0.9 * Math.cos(z * 0.21 + (east ? 0 : 2)) + 0.45 * Math.sin(z * 0.52);
  const north = Math.hypot(x - northX, Math.max(0, z - (east ? 3 : 9))) - width;
  const south = Math.hypot(x - southX, Math.max(0, 7 - z)) - width * 1.1;
  return Math.min(north, south);
}

export function bankDistance(x: number, z: number) {
  const bend = coastalBend(x);
  const north = 1.3 + 2.2 * Math.sin(x * 0.21 + 0.4) + 1.4 * Math.sin(x * 0.47 - 0.6) + bend;
  const south = 13.4 + 2.9 * Math.sin(x * 0.16 - 0.5) - 1.6 * Math.cos(x * 0.34) + bend;
  const half = (south - north) * 0.5, middle = (south + north) * 0.5;
  const inlet = Math.hypot(Math.max(0, Math.abs(x) - 81), z - middle) - half;
  const ocean = -roundedBox(x, z, coast.halfWidth - 4, coast.halfDepth - 4, 31)
    + 1.6 * Math.sin(x * 0.16 + z * 0.07) + 1.1 * Math.cos(z * 0.19);
  return Math.min(inlet, ocean, riverBank(x, z));
}

export const SOCIAL_PLAZA = { x: 45.0, z: -27.5, radius: 17.0 } as const;
export const HERO_GARDEN = { x: 85.27, z: 25.02, yaw: 0.18 } as const;
export const FOOTBALL_PITCH = { x: -118, z: -55, width: 28, length: 44, elevation: 2.15 } as const;
export const FIREFLY_LANTERN = { x: -23, z: 30, radius: 5, reach: 8 } as const;
export const REEF_KEYS = { x: -96, z: 76, halfWidth: 11.5, halfDepth: 5 } as const;
export const PAPER_AIRFIELD = { x: 80, z: 77, radius: 6 } as const;
export const UFO_CRASH = { x: 131, z: 91, radius: 7.6 } as const;

export interface UfoCrashSample {
  heightDelta: number;
  scorch: number;
  clearMask: number;
}

const outsideCrash: Readonly<UfoCrashSample> = { heightDelta: 0, scorch: 0, clearMask: 0 };

export function ufoCrashSample(x: number, z: number): UfoCrashSample {
  if (Math.abs(x - 127) > 15 || Math.abs(z - 88) > 14) {
    return outsideCrash;
  }
  const r = Math.hypot(x - UFO_CRASH.x, z - UFO_CRASH.z);
  const craterBowl = 1 - smooth(r, 1.8, 4.8);
  const rimTerm = (r - 5.2) / 1.45;
  const craterRim = Math.exp(-(rimTerm * rimTerm));
  // Smooth, broad entry skid feeding into the scorched impact bowl (wide enough to avoid triangle stair-stepping)
  const skidDist = segDist(x, z, 124.2, 85.8, 130.6, 90.6);
  const skidTrench = 1 - smooth(skidDist, 1.4, 3.6);
  const bermTerm = (skidDist - 3.6) / 1.35;
  const skidBerm = Math.exp(-(bermTerm * bermTerm)) * (1 - smooth(r, 4.6, 6.4));
  const heightDelta = -0.56 * craterBowl + 0.22 * craterRim - 0.11 * skidTrench * (1 - craterBowl * 0.7) + 0.05 * skidBerm;
  const scorch = Math.max(1 - smooth(r, 2.2, 6.2), (1 - smooth(skidDist, 1.8, 4.8)) * 0.42);
  const clearMask = Math.max(1 - smooth(r, 5.2, 8.6), 1 - smooth(skidDist, 1.8, 3.4));
  return { heightDelta, scorch, clearMask };
}

export function playAreaEdge(x: number, z: number) {
  const keys = Math.max(Math.abs(x - REEF_KEYS.x) - REEF_KEYS.halfWidth, Math.abs(z - REEF_KEYS.z) - REEF_KEYS.halfDepth);
  const airfield = Math.hypot(x - PAPER_AIRFIELD.x, z - PAPER_AIRFIELD.z) - PAPER_AIRFIELD.radius;
  return Math.min(keys, airfield);
}

// Distance from the touchlines, negative on the playing surface.
export function pitchEdge(x: number, z: number) {
  return Math.max(Math.abs(x - FOOTBALL_PITCH.x) - FOOTBALL_PITCH.width / 2,
    Math.abs(z - FOOTBALL_PITCH.z) - FOOTBALL_PITCH.length / 2);
}

export function pitchMud(x: number, z: number) {
  return 1 - smooth(pitchEdge(x, z), 0.8, 3.2);
}

function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const vx = bx - ax, vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq)) : 0;
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

export const portfolioSites = [
  { id: "projects", label: "Projects", x: -53, z: -28, entryX: -53, entryZ: -5 },
  { id: "work", label: "Work", x: -72, z: 29, entryX: -72, entryZ: 47 },
  { id: "contact", label: "Contact", x: 87, z: -62, entryX: 107, entryZ: -62 },
  { id: "about", label: "About", x: 17, z: -58, entryX: -1, entryZ: -54 },
  { id: "controls", label: "Controls", x: 86, z: 29, entryX: 84, entryZ: 43 },
] as const;
export type PortfolioId = typeof portfolioSites[number]["id"];
export const mapStand = { x: 7.8, z: -10.3 };

const controlsSite = portfolioSites.find(site => site.id === "controls")!;
const gardenCos = Math.cos(HERO_GARDEN.yaw), gardenSin = Math.sin(HERO_GARDEN.yaw);

// Positive inside the planted beds. Both the ground cover and blossoms use this outline.
export function controlsBedDepth(x: number, z: number) {
  const dx = x - controlsSite.x, dz = z - controlsSite.z;
  if (Math.abs(dx) > 12 || Math.abs(dz) > 12) return -1;
  const u = dx * gardenCos - dz * gardenSin, v = dx * gardenSin + dz * gardenCos;
  const edge = 10.1 - Math.hypot(u, (v + 0.3) * 1.03) + 0.24 * Math.sin(u * 1.1 + v * 0.65);
  const driveway = Math.max(Math.abs(u + Math.sin(v * 0.38)) - 1.65, -1.65 - v);
  const keys = Math.max(Math.abs(Math.abs(u) - 4.95) - 1.3, Math.abs(v + 4.1) - 1.1);
  return Math.min(edge, driveway, keys, Math.hypot(u, v + 4.05) - 1.0);
}

function portfolioDistance(x: number, z: number) {
  let distance = Infinity;
  for (const site of portfolioSites) {
    if (Math.abs(x - site.x) > 30 || Math.abs(z - site.z) > 33) continue;
    const plaza = Math.hypot(x - site.x, z - site.z) - 9.8;
    const lane = segDist(x, z, site.x, site.z, site.entryX, site.entryZ) - 2.9;
    distance = Math.min(distance, plaza, lane);
  }
  return distance;
}

function socialPlazaDistance(x: number, z: number) {
  const circle = Math.hypot(x - SOCIAL_PLAZA.x, z - SOCIAL_PLAZA.z) - SOCIAL_PLAZA.radius;
  const entryA = segDist(x, z, 44.5, -5.3, 45.0, -14.5) - 2.8;
  const entryB = segDist(x, z, 45.0, -14.5, SOCIAL_PLAZA.x, SOCIAL_PLAZA.z + 3.5) - 3.2;
  return Math.min(circle, entryA, entryB);
}

export function trailDistance(x: number, z: number, stage = rallyAt(x, z)) {
  const spurSlope = 2.7 * 0.24 * Math.cos(z * 0.24);
  const spur = Math.abs(x - 1.3 - 2.7 * Math.sin(z * 0.24)) / Math.hypot(1, spurSlope) - 2.15;
  // Detour the northwest headland trail east past the football stadium & scoreboard without cutting its touchline
  const pitchBypass = x < 0 && z < -15 ? -12 * (1 - smooth(Math.abs(z + 55), 14, 28)) : 0;
  const headlands = Math.max(Math.abs(Math.abs(x) - (103 + pitchBypass + 5 * Math.sin(z * 0.09))) - 2.45,
    Math.min(z + (x > 0 ? 5 : 15), 48 - z));
  const loop = roundedBox(x + 3 * Math.sin(z * 0.059), z + 4 * Math.sin(x * 0.047), 137, 86, 29);
  const lanternClearing = Math.hypot(x - FIREFLY_LANTERN.x, z - FIREFLY_LANTERN.z) - FIREFLY_LANTERN.radius;
  const fireflyLane = segDist(x, z, FIREFLY_LANTERN.x, FIREFLY_LANTERN.z + 3.0, -20.5, 40.5) - 2.35;
  const airfieldLane = segDist(x, z, 77.5, PAPER_AIRFIELD.z + 4.5, 77.5, 89.0) - 2.35;
  const pitchLane = segDist(x, z, -104.5, -40.5, -95.0, -40.5) - 2.35;
  const ufoLane = segDist(x, z, 121.5, 86.8, 125.8, 87.6) - 2.15;
  const plaza = Math.min(
    socialPlazaDistance(x, z),
    portfolioDistance(x, z),
    lanternClearing,
    fireflyLane,
    airfieldLane,
    pitchLane,
    ufoLane,
    playAreaEdge(x, z),
  );
  return Math.min(stage.edge, Math.abs(loop) - 3.4, Math.max(loop, Math.min(spur, headlands, plaza)));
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
  let plateau = 0;
  for (const site of portfolioSites) {
    if (Math.abs(x - site.x) > 17 || Math.abs(z - site.z) > 17) continue;
    plateau = 1 - smooth(Math.hypot(x - site.x, z - site.z), 10, 17);
  }
  return rise + hills * (1 - plateau) + grass * (0.26 + 0.22 * Math.sin(x * 0.28 + z * 0.17) + 0.18 * Math.cos(z * 0.35));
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
  const feat = rallyFeatureAt(x, z);
  const ufo = ufoCrashSample(x, z);
  return smooth(bank + edge, 0.9, 2.9) * smooth(trail + edge, 0.25, 2.1) * (1 - Math.max(mud.mudMask, feat.mud, pitchMud(x, z), ufo.clearMask));
}

export function groundHeight(
  x: number,
  z: number,
  bank = bankDistance(x, z),
  grass = meadow(x, z, bank),
  stage = rallyAt(x, z),
  feat: RallyFeatureSample = rallyFeatureAt(x, z),
  trail = trailDistance(x, z, stage)
) {
  let baseH = rawGroundHeight(x, z, bank, grass);
  const playEdge = playAreaEdge(x, z);
  if (playEdge < 4.5) baseH = MathUtils.lerp(x < 0 ? 1.65 : 2.55, baseH, smooth(playEdge, 0.6, 4.5));
  baseH = MathUtils.lerp(FOOTBALL_PITCH.elevation, baseH, smooth(pitchEdge(x, z), 2.4, 6.5));
  const ufo = ufoCrashSample(x, z);
  baseH += ufo.heightDelta;
  // Gravel fords lift just the road bed across rivers & inlet, leaving deeper channels on either side.
  if (bank < 0) return MathUtils.lerp(baseH, Math.max(baseH, -0.24), 1 - smooth(trail, 0, 3));
  const rut = 1 - smooth(Math.abs(Math.abs(stage.offset) - 0.86), 0.1, 0.54);
  const trackMud = Math.max(stage.mud, feat.mud);
  baseH -= trackMud * smooth(bank, 0, 1.5) * (0.035 + rut * 0.065);
  baseH += feat.height * smooth(bank, 0.4, 2.0);
  const mud = mudBogAt(x, z);
  if (mud.mudMask <= 0) return baseH;
  const rimLevel = baseH + (mud.rimY - baseH) * mud.mudMask * 0.85;
  return rimLevel - mud.puddleDepth;
}
