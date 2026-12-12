import * as THREE from "three";
import type { ObstacleOBB } from "../types/arena.ts";
import { FOOTBALL_PITCH as pitch } from "./coastalLayout.ts";
import { pushable, type PushFixture } from "./coastalPush.ts";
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

export interface PitchScore { blue: number; red: number }

export function addFootballPitch(scene: THREE.Scene, obstacles: ObstacleOBB[], onScore?: (score: PitchScore) => void) {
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

  const bluePosts = new THREE.MeshLambertMaterial({ color: "#307bf2" });
  const redPosts = new THREE.MeshLambertMaterial({ color: "#df4940" });
  const bar = new THREE.BoxGeometry();
  const meshFrame = (x: number, y: number, z: number, w: number, h: number, d: number) => {
    const part = new THREE.Mesh(bar, z > 0 ? bluePosts : redPosts);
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
  const ballFixture = pushable({ x: pitch.x, z: pitch.z, hx: radius, hz: radius, heading: 0 }, radius * 2, 1,
    (x, y, z) => {
      const dx = x - ball.position.x, dz = z - ball.position.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 0) ball.quaternion.premultiply(spin.setFromAxisAngle(axis.set(dz / distance, 0, -dx / distance), distance / radius));
      ball.position.set(x, radius + y, z);
    });
  obstacles.push(ballFixture);

  // Touchline reset board so players can click/Enter to return the ball to the center circle
  const signGroup = new THREE.Group();
  const bx = pitch.width / 2 + 2.2;
  const bz = -3.5;
  signGroup.position.set(bx, 0, bz);
  signGroup.rotation.y = -0.34;
  field.add(signGroup);
  obstacles.push({ x: pitch.x + bx, z: pitch.z + bz, hx: 1.92, hz: 0.25, heading: -0.34 });
  const wood = new THREE.MeshLambertMaterial({ color: 0x5c3e2c });
  const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.5, 8);
  for (const px of [-1.05, 1.05]) {
    const p = new THREE.Mesh(postGeo, wood);
    p.position.set(px, 0.72, 0);
    p.castShadow = p.receiveShadow = true;
    signGroup.add(p);
  }
  const boardCanvas = document.createElement("canvas");
  boardCanvas.width = 512;
  boardCanvas.height = 192;
  const bctx = boardCanvas.getContext("2d")!;
  const boardTex = new THREE.CanvasTexture(boardCanvas);
  boardTex.colorSpace = THREE.SRGBColorSpace;
  const score: PitchScore = { blue: 0, red: 0 };
  function drawScore() {
    bctx.fillStyle = "#192026";
    bctx.fillRect(0, 0, 512, 192);
    bctx.textAlign = "center";
    for (const [x, label, value, color] of [
      [0, "BLUE", score.blue, "#3268b5"], [256, "RED", score.red, "#b13a35"],
    ] as const) {
      bctx.fillStyle = color;
      bctx.fillRect(x + 5, 5, 246, 142);
      bctx.fillStyle = "#fff9ea";
      bctx.font = "bold 28px sans-serif";
      bctx.fillText(label, x + 128, 40);
      bctx.font = "bold 96px monospace";
      bctx.fillText(String(value), x + 128, 129, 225);
    }
    bctx.fillStyle = "#ede4cf";
    bctx.font = "bold 23px sans-serif";
    bctx.fillText("RESET BALL", 256, 178);
    boardTex.needsUpdate = true;
  }
  drawScore();
  const backing = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.43, 0.14), new THREE.MeshLambertMaterial({ color: 0x292f31 }));
  backing.position.set(0, 1.83, 0);
  backing.rotation.x = -0.22;
  backing.castShadow = backing.receiveShadow = true;
  signGroup.add(backing);
  const boardFace = new THREE.Mesh(new THREE.PlaneGeometry(3.76, 1.40), new THREE.MeshBasicMaterial({ map: boardTex }));
  boardFace.position.set(0, 0, 0.075);
  backing.add(boardFace);

  const previous = ball.position.clone();
  let enteringEnd = 0;
  function resetBall(resetBody: (box: PushFixture) => void) {
    ball.quaternion.identity();
    resetBody(ballFixture);
    previous.copy(ball.position);
    enteringEnd = 0;
  }
  return {
    checkGoal(resetBody: (box: PushFixture) => void) {
      const current = ball.position;
      if (previous.equals(current)) return;
      const end = Math.sign(current.z);
      const line = pitch.length / 2;
      const before = end * previous.z, after = end * current.z;
      if (before < line && after >= line) {
        const t = (line - before) / (after - before);
        const x = THREE.MathUtils.lerp(previous.x, current.x, t);
        const y = THREE.MathUtils.lerp(previous.y, current.y, t);
        enteringEnd = Math.abs(x) + radius <= 3 - 0.065 && y + radius <= 2.2 - 0.065 ? end : 0;
      }
      if (after < line) enteringEnd = 0;
      if (enteringEnd === end && end !== 0 && after >= line + radius) {
        score[end < 0 ? "blue" : "red"]++;
        drawScore();
        onScore?.({ ...score });
        resetBall(resetBody);
        return;
      }
      previous.copy(current);
    },
    anchor: new THREE.Vector3(pitch.x + bx, pitch.elevation + 4.25, pitch.z + bz),
    inRange(x: number, z: number) {
      return (
        (Math.abs(x - pitch.x) <= pitch.width / 2 + 3 && Math.abs(z - pitch.z) <= pitch.length / 2 + 4) ||
        Math.hypot(x - (pitch.x + bx), z - (pitch.z + bz)) <= 10
      );
    },
    hit(ray: THREE.Raycaster) {
      return ray.intersectObjects([ball, signGroup], true).length > 0;
    },
    resetBall,
    dispose() { texture.dispose(); boardTex.dispose(); net.geometry.dispose(); net.material.dispose(); },
  };
}
