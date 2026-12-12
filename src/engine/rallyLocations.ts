import * as THREE from "three";
import { glass, gold, ink, ivory, red, silver, teal, tyre, type RallyStop } from "./rallyScenery.ts";

const front = Math.PI / 2;

export function buildRadioTrailer(stop: RallyStop) {
  const { box, cylinder, label, rod, part, collider, checks } = stop;
  box(0.25, 0.79, -4.08, 9.45, 0.32, 3.82, ink, 0.12);
  box(0.25, 2.36, -4.08, 9.4, 3.14, 3.8, ivory, 0.29);
  box(0.25, 1.24, -4.08, 9.44, 0.84, 3.86, teal, 0.14);
  box(0.25, 1.84, -4.08, 9.45, 0.16, 3.86, gold, 0.06);
  box(0.25, 3.97, -4.08, 9.54, 0.25, 3.98, teal, 0.12);
  for (const x of [-2.96, -1.67, 3.81]) {
    cylinder(x, 0.61, -2.22, 0.61, 0.43, tyre, 0.61, front);
    cylinder(x, 0.61, -1.99, 0.36, 0.06, silver, 0.36, front);
    cylinder(x, 0.61, -1.95, 0.18, 0.06, ink, 0.18, front);
  }
  for (let i = 0; i < 3; i++) {
    const x = -2.99 + i * 2.08;
    box(x, 2.67, -2.14, 2.02, 1.37, 0.14, ink, 0.07);
    box(x, 2.67, -2.05, 1.85, 1.18, 0.07, glass, 0.04);
    box(x, 3.13, -2, 1.8, 0.075, 0.03, 0x76bcc6);
  }
  box(3.38, 2.22, -2.08, 1.65, 2.69, 0.19, ink, 0.09);
  box(3.38, 2.2, -1.96, 1.46, 2.51, 0.08, teal, 0.05);
  box(3.38, 2.8, -1.9, 1.07, 0.9, 0.08, glass, 0.08);
  box(3.86, 1.99, -1.87, 0.26, 0.09, 0.08, ivory);
  for (let i = 0; i < 3; i++) box(3.38, 0.13 + 0.25 * i, -0.81 - 0.43 * i, 1.83, 0.26, 0.45, 0x666373);
  // Striped retractable canvas over the radio desk.
  for (let i = 0; i < 11; i++) {
    const x = -4.07 + i * 0.62;
    const color = i % 2 ? ivory : teal;
    box(x, 3.49, -1.31, 0.62, 0.095, 1.97, color, 0, 0.21);
    box(x, 3.13, -0.35, 0.62, 0.35, 0.1, color, 0.045);
  }
  box(-0.92, 4.23, -2.1, 6.83, 1.17, 0.23, ink, 0.08);
  label("CONTACT", -0.92, 4.24, -1.971, 5.96, 1.02, "#222539");
  box(-0.95, 1.33, -1.07, 6.39, 0.18, 1.1, 0xb36341, 0.05);
  for (const x of [-3.89, 1.98]) {
    box(x, 0.67, -1.07, 0.19, 1.31, 0.89, ink);
    rod([x, 1.34, -0.6], [x, 3.19, -0.38], 0.047, silver);
  }
  for (const x of [-2.77, -0.92, 0.93]) {
    box(x, 1.79, -1.2, 1.32, 0.73, 0.48, ink, 0.07);
    for (let i = 0; i < 5; i++) box(x - 0.43 + 0.12 * i, 1.87, -0.949, 0.072, 0.23, 0.035, i < 3 ? teal : gold);
    cylinder(x + 0.36, 1.83, -0.92, 0.14, 0.09, silver, 0.14, front);
  }
  // Parabolic dish, feed supports and an independent lattice repeater mast.
  const dish = new THREE.LatheGeometry(Array.from({ length: 10 }, (_, i) => new THREE.Vector2(i * 0.155, i * i * 0.006)), 32);
  cylinder(2.92, 4.48, -4.33, 0.19, 0.93, ink);
  part(dish.rotateX(0.79), ivory, 2.92, 4.79, -4.33);
  for (const x of [-1, 1]) rod([2.92 + x * 1.1, 5.05, -4.1], [2.92, 5.94, -3.15], 0.044, silver);
  rod([2.92, 5.85, -3.24], [2.92, 6.09, -3], 0.16, gold);
  for (const side of [-1, 1]) {
    rod([-5.8 + side * 0.73, 0, -3.52], [-5.8 + side * 0.15, 6.4, -3.52], 0.09, red);
    for (let i = 0; i < 6; i++) {
      rod([-5.8 + side * (0.72 - 0.09 * i), i, -3.52], [-5.8 - side * (0.63 - 0.09 * i), i + 1, -3.52], 0.05, ivory);
    }
  }
  cylinder(-5.8, 6.67, -3.52, 0.075, 1.27, ink);
  for (let i = 0; i < 3; i++) box(-5.8, 6.1 + i * 0.43, -3.52, 1.81 - i * 0.42, 0.075, 0.08, silver);
  part(new THREE.SphereGeometry(0.2, 12, 8), red, -5.8, 7.37, -3.52);
  box(-5.8, 0.53, -3.52, 1.75, 1.1, 1.33, ink, 0.08);
  checks(-5.8, 0.54, -2.83, 0.23, 7);
  collider(0.25, -4.08, 9.44, 3.88);
  collider(-0.54, -1.32, 9.82, 1.62);
  collider(-5.8, -3.52, 1.72, 1.34);
}

export function buildDriverPodium(stop: RallyStop) {
  const { box, part, cylinder, label, collider, checks, rod } = stop;
  box(0, 0.16, -3.72, 12.3, 0.43, 5.74, ink, 0.18);
  box(0, 0.42, -3.72, 12.17, 0.14, 5.62, 0x575565, 0.065);
  for (const side of [-1, 1]) {
    const x = side * 5.47;
    cylinder(x, 3.29, -4.21, 0.074, 5.96, silver);
    cylinder(x, 0.7, -4.21, 0.32, 0.4, ink);
    part(new THREE.SphereGeometry(0.15, 12, 8), gold, x, 6.32, -4.21);
    // Fabric curves around each flagpole, with a red hem.
    for (let col = 0; col < 7; col++) {
      const fx = x - side * (0.17 + col * 0.34);
      const fz = -4.21 + 0.18 * Math.sin(col);
      for (let row = 0; row < 5; row++) {
        const cloth = new THREE.BoxGeometry(0.39, 0.35, 0.046).rotateY(side * 0.46 * Math.cos(col));
        part(cloth, (row + col) % 2 ? ivory : ink, fx, 5.95 - row * 0.34 - col * 0.032, fz);
      }
      box(fx, 4.35 - col * 0.032, fz, 0.37, 0.13, 0.07, red);
    }
    const h = side === -1 ? 1.21 : 0.84;
    const tx = side * 3.53;
    box(tx, 0.49 + h / 2, -3.42, 2.86, h, 3.77, 0x36334a, 0.09);
    box(tx, h + 0.5, -3.42, 2.88, 0.1, 3.79, red);
    label(side === -1 ? "2" : "3", tx, 0.45 + h / 2, -1.52, 0.83, h * 0.85, "#353349");
    const base = h + 0.56;
    cylinder(tx, base + 0.14, -3.13, 0.55, 0.26, ink, 0.64);
    cylinder(tx, base + 0.4, -3.13, 0.12, 0.27, gold, 0.39);
    cylinder(tx, base + 0.68, -3.13, 0.16, 0.41, gold);
    cylinder(tx, base + 1.26, -3.13, 0.65, 0.89, gold, 0.19);
    cylinder(tx, base + 1.72, -3.13, 0.68, 0.09, 0xffdd75);
    cylinder(tx, base + 1.77, -3.13, 0.59, 0.012, 0xc17525);
    for (const s of [-1, 1]) part(new THREE.TorusGeometry(0.31, 0.075, 8, 20), gold, tx + s * 0.57, base + 1.35, -3.13);
  }
  box(0, 1.36, -3.4, 4.15, 1.84, 4.45, ink, 0.11);
  box(0, 2.29, -3.4, 4.2, 0.14, 4.47, gold, 0.05);
  label("ABOUT", 0, 1.68, -1.155, 3.91, 0.96, "#222338");
  label("PRINSON ROYAL NAZARETH", 0, 0.92, -1.15, 3.89, 0.51, "#ffb723", "#282436");
  checks(0, 0.21, -0.83, 0.17, 70);

  // Oversized full-face helmet with a curved visor, side pivots and chin vents.
  cylinder(0, 2.49, -3.45, 1.47, 0.23, tyre);
  const shell = new THREE.SphereGeometry(1, 40, 24).scale(1.78, 1.81, 1.91);
  part(shell, ivory, 0, 4.07, -3.47);
  const band = (width: number, start: number, length: number, color: number, scale: number) => {
    const sphere = new THREE.SphereGeometry(1, 36, 12, Math.PI / 2 - width / 2, width, start, length);
    part(sphere.scale(1.78 * scale, 1.81 * scale, 1.91 * scale), color, 0, 4.07, -3.47);
  };
  band(0.56, 0, 1.3, red, 1.01);
  band(0.19, 0, 1.3, gold, 1.015);
  band(Math.PI * 2, 1.07, 0.16, red, 1.02);
  band(2.92, 1.19, 0.77, ink, 1.046);
  band(2.67, 1.26, 0.61, glass, 1.055);
  band(2.44, 1.31, 0.066, 0x7bc5d1, 1.059);
  box(0, 3.09, -2.52, 2.88, 0.99, 1.92, ivory, 0.39);
  box(0, 2.87, -2.49, 2.89, 0.24, 1.96, red, 0.11);
  box(0, 3.26, -1.531, 1.02, 0.34, 0.13, ink, 0.065);
  for (let i = -2; i <= 2; i++) box(i * 0.17, 3.26, -1.45, 0.052, 0.26, 0.04, silver);
  for (const side of [-1, 1]) {
    rod([side * 1.66, 4.1, -3.1], [side * 1.89, 4.1, -3.1], 0.32, red);
    rod([side * 1.88, 4.1, -3.1], [side * 1.92, 4.1, -3.1], 0.15, ink);
  }
  collider(0, -3.72, 12.3, 5.74);
}

export function buildControlsShrine(stop: RallyStop) {
  const { box, label, collider } = stop;

  // Sculpted 3D mechanical keycap clusters on flanking forecourt pedestals (clear of Himmel's flower bed)
  const keys = (cx: number, cz: number, mode: "wasd" | "action") => {
    box(cx, 0.48, cz, 2.1, 0.96, 1.72, ink, 0.12);
    box(cx, 0.99, cz, 2.18, 0.1, 1.8, gold, 0.04);
    if (mode === "wasd") {
      const cap = (ox: number, oz: number, txt: string, bg: string, fg = "#242232") => {
        box(cx + ox, 1.24, cz + oz, 0.52, 0.38, 0.52, ivory, 0.07);
        label(txt, cx + ox, 1.44, cz + oz, 0.44, 0.44, bg, fg, -Math.PI / 2);
      };
      cap(0, -0.32, "W", "#ffcf5c");
      cap(-0.6, 0.3, "A", "#fff2d6");
      cap(0, 0.3, "S", "#fff2d6");
      cap(0.6, 0.3, "D", "#fff2d6");
      label("DRIVE", cx, 0.52, cz + 0.875, 1.78, 0.56, "#23253a", "#ffcf5c");
    } else {
      box(cx, 1.24, cz + 0.3, 1.65, 0.36, 0.5, red, 0.07);
      label("SPACE · DRIFT", cx, 1.43, cz + 0.3, 1.54, 0.42, "#fa412b", "#fff5dc", -Math.PI / 2);
      box(cx - 0.42, 1.24, cz - 0.32, 0.72, 0.36, 0.5, teal, 0.07);
      label("M", cx - 0.42, 1.43, cz - 0.32, 0.62, 0.42, "#0ea7a0", "#fff5dc", -Math.PI / 2);
      box(cx + 0.42, 1.24, cz - 0.32, 0.72, 0.36, 0.5, gold, 0.07);
      label("R", cx + 0.42, 1.43, cz - 0.32, 0.62, 0.42, "#ffb624", "#242232", -Math.PI / 2);
      label("ACTIONS", cx, 0.52, cz + 0.875, 1.78, 0.56, "#23253a", "#7be0d8");
    }
    collider(cx, cz, 2.15, 1.78);
  };
  keys(-4.95, -4.1, "wasd");
  keys(4.95, -4.1, "action");
}
