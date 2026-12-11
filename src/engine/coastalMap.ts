import { bankDistance, coast, portfolioSites, SOCIAL_PLAZA, trailDistance } from "./coastalLayout.ts";
import { mapTrees } from "./coastalGroves.ts";
import { spawn } from "./coastalDriver.ts";
import { rallyAt, rallyLine } from "./coastalRally.ts";

export const destinations = [
  { id: "start", label: "Start", ...spawn },
  ...portfolioSites.map(site => ({ ...site, z: site.z + 3.85, heading: 2.46 })),
  { id: "socials", label: "Socials", x: SOCIAL_PLAZA.x, z: SOCIAL_PLAZA.z + 3, heading: Math.PI },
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
      if (stage.edge < 0 && bank < 0) layer = 9;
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
  atlas = canvas;
  return canvas;
}
