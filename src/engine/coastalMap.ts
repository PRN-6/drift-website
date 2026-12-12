import { bankDistance, coast, FIREFLY_LANTERN, FOOTBALL_PITCH, PAPER_AIRFIELD, portfolioSites, REEF_KEYS, SOCIAL_PLAZA, trailDistance, UFO_CRASH } from "./coastalLayout.ts";
import { drawPitchLines } from "./coastalFootball.ts";
import { mapTrees } from "./coastalGroves.ts";
import { spawn } from "./coastalDriver.ts";
import { rallyAt, rallyLine } from "./coastalRally.ts";

export const destinations = [
  { id: "start", label: "Start", ...spawn },
  ...portfolioSites.map(site => ({ ...site, z: site.z + 3.85, heading: 2.46 })),
  { id: "socials", label: "Socials", x: SOCIAL_PLAZA.x, z: SOCIAL_PLAZA.z + 0.5, heading: Math.PI },
  { id: "football", label: "Football pitch", x: FOOTBALL_PITCH.x + 5, z: FOOTBALL_PITCH.z - 6, heading: Math.atan2(-5, 6) },
  { id: "fireflies", label: "Firefly Lantern", x: FIREFLY_LANTERN.x - 3.4, z: FIREFLY_LANTERN.z + 3.8, heading: Math.atan2(3.4, -3.8) },
  { id: "reefkeys", label: "Reef Xylophone", x: REEF_KEYS.x - 10.1, z: REEF_KEYS.z, heading: Math.PI / 2 },
  { id: "airfield", label: "Paper Airfield", x: PAPER_AIRFIELD.x - 3, z: PAPER_AIRFIELD.z + 3.9, heading: Math.atan2(3, -3.9) },
  { id: "ufo", label: "UFO Crash", x: UFO_CRASH.x - 4.4, z: UFO_CRASH.z - 5.2, heading: Math.atan2(4.4, 5.2) },
];
export type Destination = typeof destinations[number];

const mapWidth = (coast.halfWidth + 12) * 2;
const mapDepth = (coast.halfDepth + 12) * 2;
export function mapPosition(x: number, z: number) {
  return { left: (x / mapWidth + 0.5) * 100 + "%", top: (z / mapDepth + 0.5) * 100 + "%" };
}

// The roadside atlas and the navigation screen share a north-up survey of the playable island.
let atlas: HTMLCanvasElement | undefined;
export function islandAtlas() {
  if (atlas) return atlas;
  const canvas = document.createElement("canvas");
  const scale = 2;
  canvas.width = mapWidth * scale;
  canvas.height = mapDepth * scale;
  const ctx = canvas.getContext("2d")!;
  const pixels = ctx.createImageData(canvas.width, canvas.height);
  const colors = [
    [49, 105, 118], [68, 137, 144], [124, 175, 162], [250, 224, 167],
    [229, 171, 105], [156, 162, 91], [186, 181, 102], [252, 215, 149],
    [156, 92, 59], [96, 170, 168],
  ];
  for (let row = 0; row < canvas.height; row++) {
    for (let col = 0; col < canvas.width; col++) {
      const x = col / scale - mapWidth / 2, z = row / scale - mapDepth / 2;
      const stage = rallyAt(x, z);
      const bank = bankDistance(x, z), trail = trailDistance(x, z, stage);
      const hills = Math.sin(x * 0.13 + Math.sin(z * 0.1)) + Math.sin(z * 0.19);
      let layer = hills > 0.15 ? 5 : 6;
      if (trail < 1.1) layer = 4;
      if (trail < 0) layer = 7;
      if (bank < 3) layer = 4;
      if (bank < 0.8) layer = 3;
      if (bank < 0) layer = 2;
      if (bank < -2.2) layer = 1;
      if (bank < -6.5) layer = 0;
      if (stage.mud > 0.38 && bank > 0.6) layer = 8;
      if (trail < 0 && bank < 0) layer = 9;
      const index = (row * canvas.width + col) * 4;
      const color = colors[layer];
      pixels.data[index] = color[0];
      pixels.data[index + 1] = color[1];
      pixels.data[index + 2] = color[2];
      pixels.data[index + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(scale, scale);
  ctx.beginPath();
  for (const point of rallyLine) ctx.lineTo(point.x, point.z);
  ctx.strokeStyle = "#fff6d9";
  ctx.lineWidth = 0.95;
  ctx.setLineDash([2.5, 1.8]);
  ctx.stroke();
  const pitch = FOOTBALL_PITCH;
  ctx.save();
  ctx.translate(pitch.x, pitch.z);
  ctx.setLineDash([]);
  ctx.fillStyle = "#946344";
  ctx.fillRect(-pitch.width / 2 - 1, -pitch.length / 2 - 1, pitch.width + 2, pitch.length + 2);
  ctx.strokeStyle = ctx.fillStyle = "#f4dfb8";
  ctx.lineWidth = 0.65;
  drawPitchLines(ctx);
  ctx.beginPath();
  ctx.arc(0, 0, 1.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ctx.fillStyle = "#503a2a";
  ctx.lineWidth = 0.35;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 0.58, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  for (const tree of mapTrees) {
    const radius = tree.scale * 1.85;
    ctx.fillStyle = "#88654288";
    ctx.beginPath();
    ctx.arc(tree.x - 0.6, tree.z + 0.65, radius + 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = tree.color;
    ctx.beginPath();
    ctx.arc(tree.x, tree.z, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  // Mark the SE UFO crash crater and tilted saucer on the island map
  ctx.save();
  ctx.translate(UFO_CRASH.x, UFO_CRASH.z);
  ctx.fillStyle = "#5c4232";
  ctx.beginPath();
  ctx.arc(0, 0, 5.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#8a98ab";
  ctx.beginPath();
  ctx.arc(0.4, 0.3, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#5af5c0";
  ctx.beginPath();
  ctx.arc(0.4, 0.3, 1.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  atlas = canvas;
  return canvas;
}
