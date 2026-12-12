import { FIREFLY_LANTERN, mapStand, UFO_CRASH } from "./coastalLayout.ts";

export type CoastalProp = { x: number; z: number; yaw: number };

// Bench fronts point along local +Z. The waterside seats face the inlet.
export const benches: CoastalProp[] = [
  { x: -9.3, z: -1.2, yaw: -0.09 },
  { x: -21.8, z: 1.75, yaw: 0.2 },
  { x: 18, z: -1, yaw: -0.14 },
  { x: 31, z: 2, yaw: 0.17 },
  { x: -15.5, z: -17.5, yaw: 0.55 },
  { x: 8, z: 21, yaw: 3.29 },
];

export const lanterns: CoastalProp[] = [
  { x: 9, z: 1.38, yaw: 0.17 },
  { x: -13.8, z: -1.7, yaw: -0.19 },
  { x: -19.2, z: 1.3, yaw: 0.21 },
  { x: 15.5, z: -1.05, yaw: -0.23 },
  { x: 33.7, z: 2.3, yaw: 0.25 },
  { x: -13, z: -18.1, yaw: -0.24 },
  { x: 9, z: -14, yaw: 0.33 },
  { x: -30, z: -12.5, yaw: -0.37 },
  { x: -7.5, z: 16.5, yaw: 0.12 },
  { x: 10.6, z: 21.5, yaw: -0.15 },
];

// Pullouts on the headlands, the southern road and the outer hill loop.
for (const [x, z, yaw] of [
  [-64, -16, 0.12], [-91, 8, 1.55], [116, 2, -1.5], [-81, 57, 3.2],
  [61, 56, 3.4], [120, 69, -2.4], [-53, -73, 0.35], [42, -72, -0.3],
]) {
  benches.push({ x, z, yaw });
  lanterns.push({ x: x + 3.1 * Math.cos(yaw), z: z - 3.1 * Math.sin(yaw), yaw: yaw + 0.2 });
}

const clearings = [
  { ...mapStand, radius: 1.85 },
  FIREFLY_LANTERN,
  { ...UFO_CRASH, radius: 9.5 },
  ...benches.map(site => ({ ...site, radius: 1.48 })),
  ...lanterns.map(site => ({ ...site, radius: 1.08 })),
];

export function nearCoastalProp(x: number, z: number, margin = 0) {
  return clearings.some(site => (site.x - x) ** 2 + (site.z - z) ** 2 < (site.radius + margin) ** 2);
}
