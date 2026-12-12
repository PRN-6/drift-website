import * as THREE from "three";
import type { ObstacleOBB } from "../types/arena.ts";
import { FOOTBALL_PITCH as pitch } from "./coastalLayout.ts";
import { pushable } from "./coastalPush.ts";
import { makeDeterministicRng } from "./folioCanopy.ts";

// Both canvases draw in world units around the centre spot, with north at the top.
export function drawPitchLines(ctx: CanvasRenderingContext2D) {
  const w = pitch.width, l = pitch.length;
  ctx.strokeRect(-w / 2, -l / 2, w, l);
  ctx.beginPath();
  ctx.moveTo(-w / 2, 0);
  ctx.lineTo(w / 2, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 4, 0, Math.PI * 2);
  ctx.stroke();
  for (const end of [-1, 1]) {
    const z = end * l / 2;
    ctx.strokeRect(-7, z, 14, -end * 6);
    ctx.strokeRect(-4, z, 8, -end * 2.4);
    ctx.beginPath();
    ctx.arc(0, z - end * 4.7, 0.19, 0, Math.PI * 2);
    ctx.fill();
  }
}

function fieldPaint() {
  const canvas = document.createElement("canvas");
  const scale = 24, w = pitch.width + 2, l = pitch.length + 2;
  canvas.width = w * scale;
  canvas.height = l * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(scale, scale);
  const rng = makeDeterministicRng(1908);
  // Shallow pools have a dark rim and broken sky reflections.
  for (let i = 0; i < 38; i++) {
    ctx.save();
    ctx.translate((rng() - 0.5) * pitch.width, (rng() - 0.5) * pitch.length);
    ctx.rotate((rng() - 0.5) * 1.1);
    ctx.scale(0.4 + rng() * 1.5, 0.14 + rng() * 0.35);
    ctx.beginPath();
    ctx.moveTo(-1, 0);
    ctx.bezierCurveTo(-0.7, -0.9, -0.25, -0.3, 0.15, -0.7);
    ctx.bezierCurveTo(0.8, -1.2, 1.4, 0.3, 0.7, 0.5);
    ctx.bezierCurveTo(0.2, 0.4, -0.8, 1.3, -1, 0);
    ctx.fillStyle = "rgba(77,72,61,0.72)";
    ctx.fill();
    ctx.fillStyle = "rgba(173,167,138,0.55)";
    ctx.fillRect(-0.52, -0.29, 0.57, 0.13);
    ctx.restore();
  }
  ctx.lineWidth = 0.17;
  ctx.strokeStyle = ctx.fillStyle = "#e5d6b9";
  drawPitchLines(ctx);
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = "rgba(0,0,0,0.56)";
  for (let i = 0; i < 7500; i++) {
    ctx.fillRect((rng() - 0.5) * w, (rng() - 0.5) * l, 0.08 + rng() * 0.21, 0.08);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function footballGeometry(radius: number) {
  // Truncating the corners of each icosahedron face gives the familiar twelve
  // black pentagons and twenty leather hexagons, projected onto a round ball.
  const shell = new THREE.IcosahedronGeometry(radius, 23);
  const base = new THREE.IcosahedronGeometry(1);
  const corners = base.getAttribute("position"), points = shell.getAttribute("position");
  const colors = new Float32Array(points.count * 3);
  const face = new THREE.Triangle(), normal = new THREE.Vector3();
  const p = new THREE.Vector3(), bary = new THREE.Vector3(), color = new THREE.Color();
  const leather = new THREE.Color("#e8dbbf"), black = new THREE.Color("#282724"), clay = new THREE.Color("#70472e");
  const perFace = points.count / 20;
  for (let f = 0; f < 20; f++) {
    face.a.fromBufferAttribute(corners, f * 3);
    face.b.fromBufferAttribute(corners, f * 3 + 1);
    face.c.fromBufferAttribute(corners, f * 3 + 2);
    face.getNormal(normal);
    for (let i = f * perFace; i < (f + 1) * perFace; i++) {
      p.fromBufferAttribute(points, i).normalize();
      const stain = Math.sin(p.x * 16 + p.y * 9) * Math.cos(p.z * 14 - p.x * 7)
        + 0.35 * Math.sin(p.y * 42 + p.z * 37) - p.y * 0.8;
      face.getBarycoord(p.multiplyScalar(normal.dot(face.a) / normal.dot(p)), bary);
      const max = Math.max(bary.x, bary.y, bary.z);
      color.copy(max >= 2 / 3 - 0.001 ? black : leather);
      if (max < 2 / 3 && Math.min(bary.x, bary.y, bary.z) < 0.001) color.multiplyScalar(0.67);
      color.lerp(clay, THREE.MathUtils.smoothstep(stain, 0.14, 0.95) * 0.95).toArray(colors, i * 3);
    }
  }
  base.dispose();
  shell.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return shell;
}

export function addFootballPitch(scene: THREE.Scene, obstacles: ObstacleOBB[]) {
  const field = new THREE.Group();
  field.name = "Muddy football pitch";
  field.position.set(pitch.x, pitch.elevation, pitch.z);
  scene.add(field);
  const texture = fieldPaint();
  const paint = new THREE.Mesh(new THREE.PlaneGeometry(pitch.width + 2, pitch.length + 2),
    new THREE.MeshLambertMaterial({ map: texture, transparent: true, depthWrite: false }));
  paint.rotation.x = -Math.PI / 2;
  paint.position.y = 0.009;
  paint.receiveShadow = true;
  field.add(paint);

  const posts = new THREE.MeshLambertMaterial({ color: "#e8dfcb" });
  const bar = new THREE.BoxGeometry();
  const meshFrame = (x: number, y: number, z: number, w: number, h: number, d: number) => {
    const part = new THREE.Mesh(bar, posts);
    part.position.set(x, y, z);
    part.scale.set(w, h, d);
    part.castShadow = true;
    field.add(part);
  };
  const strands: number[] = [];
  for (const end of [-1, 1]) {
    const front = end * pitch.length / 2, back = front + end * 1.4;
    for (const x of [-3, 3]) {
      meshFrame(x, 1.1, front, 0.13, 2.2, 0.13);
      meshFrame(x, 0.8, back, 0.09, 1.6, 0.09);
      obstacles.push({ x: pitch.x + x, z: pitch.z + (front + back) / 2, hx: 0.07, hz: 0.76, heading: 0 });
      for (let row = 0; row <= 6; row++) strands.push(x, 2.2 * row / 6, front, x, 1.6 * row / 6, back);
    }
    meshFrame(0, 2.2, front, 6.13, 0.13, 0.13);
    meshFrame(0, 1.6, back, 6.09, 0.09, 0.09);
    for (let x = -3; x <= 3; x += 0.375) strands.push(x, 2.2, front, x, 1.6, back, x, 1.6, back, x, 0, back);
    for (let row = 0; row < 6; row++) strands.push(-3, row * 1.6 / 6, back, 3, row * 1.6 / 6, back);
  }
  const net = new THREE.LineSegments(new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: "#d8c9ae", transparent: true, opacity: 0.68 }));
  net.geometry.setAttribute("position", new THREE.Float32BufferAttribute(strands, 3));
  field.add(net);

  const radius = 0.62;
  const ball = new THREE.Mesh(footballGeometry(radius), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }));
  ball.name = "Muddy football";
  ball.position.y = radius;
  ball.castShadow = ball.receiveShadow = true;
  field.add(ball);
  const spin = new THREE.Quaternion(), axis = new THREE.Vector3();
  obstacles.push(pushable({ x: pitch.x, z: pitch.z, hx: radius, hz: radius, heading: 0 }, radius * 2, 1,
    (x, y, z) => {
      const dx = x - ball.position.x, dz = z - ball.position.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 0) ball.quaternion.premultiply(spin.setFromAxisAngle(axis.set(dz / distance, 0, -dx / distance), distance / radius));
      ball.position.set(x, radius + y, z);
    }));
  return () => { texture.dispose(); net.geometry.dispose(); net.material.dispose(); };
}
