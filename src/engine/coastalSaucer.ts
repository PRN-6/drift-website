import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const skin = 0x94ac81, skinLight = 0xbac6a4, suit = 0x917054;
const steel = 0x8a9499, petrol = 0x394247, rubber = 0x24292d;
const brass = 0xa47a50, lens = 0x1a2933;
const tau = Math.PI * 2;

// Bake colored pieces sharing a rigid transform into one indexed draw.
class Parts {
  private pieces: THREE.BufferGeometry[] = [];

  add(geometry: THREE.BufferGeometry, hex: number) {
    const color = new THREE.Color(hex);
    const colors = new Float32Array(geometry.getAttribute("position").count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.pieces.push(geometry);
  }

  oval(x: number, y: number, z: number, w: number, h: number, d: number, hex: number, roll = 0, yaw = 0) {
    this.add(new THREE.SphereGeometry(1, 18, 12).scale(w, h, d).rotateZ(roll).rotateY(yaw).translate(x, y, z), hex);
  }

  shell(profile: number[][], hex: number, segments = 64, start = 0, arc = tau) {
    this.add(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments, start, arc), hex);
  }

  mesh(material: THREE.Material, parent: THREE.Object3D, name: string) {
    const mesh = new THREE.Mesh(mergeGeometries(this.pieces), material);
    for (const geometry of this.pieces) geometry.dispose();
    this.pieces.length = 0;
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}

// Hull and detached skin use the same planar coordinates, so the wear follows the metal.
function projectSheetTexture(mesh: THREE.Mesh) {
  const points = mesh.geometry.getAttribute("position");
  const uv = mesh.geometry.getAttribute("uv");
  for (let i = 0; i < points.count; i++) {
    uv.setXY(i, 0.5 + points.getX(i) / 7.4, 0.5 - points.getZ(i) / 7.4);
  }
}

type HullStation = [radius: number, height: number];
const deck: HullStation[] = [
  [3.54, 0.055], [3.51, 0.105], [3.40, 0.16], [3.23, 0.23], [3.01, 0.31],
  [2.73, 0.405], [2.46, 0.49], [2.19, 0.58], [1.93, 0.68], [1.69, 0.79], [1.49, 0.87],
];

// Each ring stops at a different place along the tear, leaving a jagged opening.
function tornDeck() {
  const tornLeft = [4.57, 4.54, 4.61, 4.53, 4.50, 4.66, 4.53, 4.39, 4.48, 4.36, 4.19];
  const tornRight = [3.78, 3.77, 3.84, 3.88, 3.75, 3.88, 3.82, 3.94, 3.92, 4.03, 4.13];
  const segments = 112;
  const points: number[] = [], indices: number[] = [];
  deck.forEach(([r, h], row) => {
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const a = THREE.MathUtils.lerp(tornLeft[row], tornRight[row] + tau, t);
      const crease = Math.exp(-i * 0.62) * (0.08 + 0.09 * Math.sin(row * 2.1));
      const fold = Math.exp((i - segments) * 0.88) * (0.07 + 0.085 * Math.cos(row * 1.7));
      points.push(Math.sin(a) * (r - crease), h + crease - fold, Math.cos(a) * (r - crease));
      if (row === 0 || i === 0) continue;
      const ix = row * (segments + 1) + i;
      indices.push(ix - segments - 2, ix - segments - 1, ix - 1, ix - segments - 1, ix, ix - 1);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(points.length / 3 * 2), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createSaucerModel(mount: THREE.Group, alloy: THREE.MeshStandardMaterial, reflections: THREE.Texture) {
  const finish = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.14 });
  const trim = new THREE.MeshStandardMaterial({
    vertexColors: true, envMap: reflections, envMapIntensity: 0.68, roughness: 0.34, metalness: 0.74,
  });
  const hull = new Parts();
  hull.add(tornDeck(), 0xf4f5f5);
  hull.shell([[0, -0.62], [1.32, -0.62], [1.82, -0.56], [2.52, -0.37], [3.21, -0.22], [3.47, -0.11]], 0x9ca5a8, 96);
  // The raised pressure cabin and hatch coaming are spun from a separate sheet.
  hull.shell([[1.54, 0.85], [1.43, 0.94], [1.38, 1.02], [1.10, 1.30],
    [0.99, 1.385], [0.86, 1.44], [0.72, 1.455], [0.59, 1.445]], 0xe7e9e9, 80);
  projectSheetTexture(hull.mesh(alloy, mount, "Torn alloy flight deck"));

  const frame = new Parts();
  frame.shell([[3.43, -0.13], [3.52, -0.095], [3.54, -0.055], [3.49, -0.025],
    [3.46, 0.025], [3.53, 0.045], [3.55, 0.065]], petrol, 96, 4.57, tau - 0.83);
  // Exposed lower liner, spar webs and severed fuel lines lie below the raised, ripped sheet.
  frame.shell([[3.46, -0.12], [3.40, -0.07], [2.75, 0.02], [2.20, 0.23], [1.48, 0.73]], 0x474341, 20, 3.66, 1.03);
  for (const a of [3.88, 4.10, 4.35, 4.56]) {
    frame.shell([[3.42, -0.085], [3.25, 0.06], [2.5, 0.25], [1.60, 0.73]], steel, 3, a, 0.046);
  }
  for (let i = 0; i < 3; i++) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.24, 0.77, -1.01 + i * 0.11),
      new THREE.Vector3(-1.66, 0.49 + i * 0.07, -1.32 + i * 0.12),
      new THREE.Vector3(-2.03, 0.48, -1.54 + i * 0.13),
      new THREE.Vector3(-2.54, 0.15 + i * 0.11, -1.32 + i * 0.17),
    ]);
    frame.add(new THREE.TubeGeometry(curve, 12, 0.043, 6, false), i === 1 ? rubber : brass);
  }
  frame.shell([[0.65, 1.452], [0.62, 1.485], [0.55, 1.49], [0.53, 1.44], [0.53, 0.89], [0, 0.88]], petrol);
  frame.shell([[1.48, 0.88], [1.49, 0.906], [1.45, 0.93]], steel);
  frame.mesh(trim, mount, "Exposed airframe and hatch rim");

  const glass = new Parts();
  for (let i = 0; i < 6; i++) {
    glass.shell([[1.433, 0.949], [1.397, 1.028], [1.27, 1.18], [1.111, 1.307]],
      i === 4 ? 0x3e484a : 0x38515b, 16, i * tau / 6 + 0.024, tau / 6 - 0.048);
  }
  glass.mesh(new THREE.MeshStandardMaterial({
    vertexColors: true, metalness: 0.62, roughness: 0.14, envMap: reflections, envMapIntensity: 0.68,
  }), mount, "Smoked observation windows");

  const pilotScale = 0.54;
  const cockpitY = 1.45;
  const hatch = new THREE.Group();
  hatch.position.set(0, cockpitY, -1.07 * pilotScale);
  hatch.scale.setScalar(pilotScale);
  hatch.rotation.x = -1.19;
  mount.add(hatch);
  const lid = new Parts();
  lid.oval(0, 0.06, 0.88, 1.08, 0.30, 0.98, steel);
  lid.oval(0, -0.02, 0.88, 0.98, 0.12, 0.88, petrol);
  lid.oval(0, -0.105, 0.88, 0.70, 0.07, 0.63, 0x487278);
  lid.add(new THREE.CylinderGeometry(0.13, 0.13, 1.1, 12).rotateZ(Math.PI / 2), brass);
  lid.mesh(trim, hatch, "Bent cockpit lid");

  const pilot = new THREE.Group();
  pilot.scale.setScalar(pilotScale);
  pilot.position.y = cockpitY;
  pilot.rotation.y = 0.70;
  mount.add(pilot);
  const body = new Parts();
  body.oval(0, 0.10, 0, 0.48, 0.67, 0.36, suit);
  body.oval(0, 0.02, 0.26, 0.32, 0.38, 0.13, 0xeee0ad);
  body.oval(0, 0.10, 0.379, 0.18, 0.072, 0.028, petrol);
  body.oval(-0.09, 0.105, 0.403, 0.037, 0.031, 0.014, 0x9af1c5);
  body.oval(0, 0.54, 0, 0.23, 0.27, 0.22, skin);
  body.add(new THREE.TorusGeometry(0.255, 0.065, 8, 24).rotateX(Math.PI / 2).translate(0, 0.47, 0), rubber);
  const torso = body.mesh(finish, pilot, "Pilot flight suit");

  const face = new Parts();
  const skull = new THREE.SphereGeometry(1, 32, 22);
  const pos = skull.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const taper = 0.87 + 0.25 * y;
    pos.setXYZ(i, pos.getX(i) * 0.83 * taper, y * 0.74, pos.getZ(i) * 0.66 * taper);
  }
  skull.computeVertexNormals();
  face.add(skull, skin);
  for (const side of [-1, 1]) {
    const roll = side * 0.43, yaw = side * 0.48;
    face.oval(side * 0.36, 0.08, 0.47, 0.34, 0.216, 0.13, 0x729a54, roll, yaw);
    face.oval(side * 0.36, 0.10, 0.51, 0.312, 0.188, 0.14, lens, roll, yaw);
    face.oval(side * 0.34 - 0.035, 0.17, 0.64, 0.068, 0.042, 0.024, 0xe7f5dd, roll, yaw);
    face.oval(side * 0.085, -0.19, 0.516, 0.027, 0.020, 0.017, petrol);
    face.oval(side * 0.24, 0.49, 0.44, 0.045, 0.037, 0.020, skinLight);
  }
  face.oval(0, -0.36, 0.436, 0.09, 0.048, 0.026, petrol);
  const head = face.mesh(finish, torso, "Pilot face");

  // Hands stay planted while the shoulders and elbows shift under load.
  const arm = new Parts();
  const arms = [-1, 1].map(side => {
    arm.oval(0, 0.48, 0, 0.17, 0.56, 0.17, suit);
    arm.oval(0, 0.91, 0, 0.145, 0.12, 0.145, rubber);
    const upper = arm.mesh(finish, pilot, "Suit sleeve");
    arm.oval(0, 0.48, 0, 0.115, 0.59, 0.115, skin);
    const lower = arm.mesh(finish, pilot, "Pilot forearm");
    const grip = new THREE.Vector3(side * 0.82, 0.085, side === 1 ? 0.65 : 0.60);
    arm.oval(grip.x, grip.y, grip.z, 0.17, 0.10, 0.17, skin);
    for (let i = -1; i <= 1; i++) {
      arm.oval(grip.x + i * 0.096, grip.y - 0.028, grip.z + 0.126 - Math.abs(i) * 0.025, 0.048, 0.067, 0.115, skinLight);
    }
    arm.mesh(finish, pilot, "Hand gripping cockpit rim");
    return { side, upper, lower, grip };
  });
  const shoulder = new THREE.Vector3(), elbow = new THREE.Vector3(), dir = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  function aim(segment: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3) {
    dir.subVectors(to, from);
    segment.position.copy(from);
    segment.scale.y = dir.length();
    segment.quaternion.setFromUnitVectors(up, dir.normalize());
  }

  function pose(time: number) {
    const t = time % 4.8;
    const ease = THREE.MathUtils.smoothstep;
    const pull = ease(t, 0.55, 2.05) * (1 - ease(t, 2.68, 2.97));
    const dip = ease(t, 0.04, 0.39) * (1 - ease(t, 0.46, 0.97));
    const strain = pull * Math.sin(time * 25) * 0.025;
    const lift = -0.14 - 0.12 * dip + 0.46 * pull + strain;
    torso.position.set(0.086 * pull, lift, 0.13 + 0.10 * pull);
    head.position.set(0, 1.08, 0.04);
    head.rotation.set(-0.31 - 0.16 * pull, 0.16 * Math.sin(time * tau / 4.8), -0.12 + 0.19 * pull + strain);
    hatch.rotation.x = -1.19 - pull * 0.075 - strain;
    for (const {side, upper, lower, grip} of arms) {
      shoulder.set(torso.position.x + side * 0.36, lift + 0.32, torso.position.z + 0.02);
      elbow.set(side * (0.83 + 0.10 * (1 - pull)), lift + 0.32 - 0.16 * pull, 0.34);
      aim(upper, shoulder, elbow);
      aim(lower, elbow, grip);
    }
  }
  pose(0);
  return pose;
}

export function createDetachedParts(pod: THREE.Group, wing: THREE.Group, material: THREE.Material, alloy: THREE.MeshStandardMaterial) {
  const engine = new Parts();
  engine.shell([[0, -0.83], [0.47, -0.8], [0.61, -0.56], [0.61, 0.35], [0.73, 0.64], [0.72, 0.75], [0.52, 0.75], [0.36, 0.16], [0, 0.15]], petrol, 28);
  for (const y of [-0.52, -0.27, -0.02]) {
    engine.add(new THREE.TorusGeometry(0.61, 0.064, 6, 28).rotateX(Math.PI / 2).translate(0, y, 0), steel);
  }
  engine.shell([[0.68, 0.48], [0.735, 0.63], [0.735, 0.69]], brass, 28);
  engine.oval(0, 0.30, 0, 0.36, 0.24, 0.36, 0x79c9ac);
  engine.mesh(material, pod, "Sheared thruster");

  const plate = new Parts();
  const angle = 3.82, arc = 0.50;
  plate.shell(deck.slice(0, 7), 0xd1d3d1, 10, angle, arc);
  plate.shell([[3.46, -0.06], [3.55, 0.04], [3.54, 0.055]], steel, 10, angle, arc);
  const mesh = plate.mesh(alloy, wing, "Sheared flight deck skin");
  projectSheetTexture(mesh);
  mesh.position.set(-Math.sin(angle + arc / 2) * 2.98, -0.16, -Math.cos(angle + arc / 2) * 2.98);
}
