import type * as THREE from "three";

export type WheelCorner = "FL" | "FR" | "RL" | "RR";

export interface RigSetupOptions {
  unitScale: number;
  materialMode: "lbworks" | "gt1" | "showroom";
  rigMode: "lbworks" | "gt1" | "t100" | "auto";
  yPad: number;
}

export interface WheelCornerRig {
  steerPivot: THREE.Group;
  spinPivot: THREE.Group;
  steerable: boolean;
  radius: number;
  spinSign: 1 | -1;
  localCenter: THREE.Vector3;
}

export interface CarTelemetry {
  pos: [number, number, number];
  vel: [number, number, number];
  heading: number;
  speedKmh: number;
  quat: [number, number, number, number];
  yawDeg: number;
  steerRad: number;
  spinDist: number;
  rollRad: number;
  pitchRad: number;
  smoke: number;
  braking: boolean;
  airborne: boolean;
  groundClearance?: number;
  wheelOffsets?: Partial<Record<WheelCorner, number>>;
}

export interface CarRig {
  name: string;
  size: THREE.Vector3;
  root: THREE.Group;
  body: THREE.Group;
  wheels: Partial<Record<WheelCorner, WheelCornerRig>>;
  lights: THREE.Object3D[];
  tailGlow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  setLightsEnabled(enabled: boolean): void;
  /** Toggle real-time mesh shadow casting (active driving cars cast shadows; parked cars use contact AO). */
  setCastShadow(enabled: boolean): void;
  /** Soften windshield/glass tint and banners so inside-the-car driver view sees out cleanly. */
  setCockpitView(enabled: boolean): void;
  /** Accumulate real-time sand/mud buildup across wheels (0..1) and chassis panels (0..1). */
  setDirt?(tireDirt: number, bodyDirt: number): void;
  applyTelemetry(frameData: CarTelemetry, dt?: number): void;
}

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
}

export interface ObstacleOBB {
  x: number;
  z: number;
  heading: number;
  hx: number;
  hz: number;
  active?: boolean;
}

export interface DynamicLetterBody {
  char: string;
  mesh: THREE.Mesh;
  homePos: { x: number; z: number };
  homeHeading: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  heading: number;
  yawRate: number;
  hx: number;
  hz: number;
  mass: number;
  tiltX: number;
  tiltZ: number;
  tiltVelX: number;
  tiltVelZ: number;
}

export type WorkProductId = "web66" | "privacy68" | "code68";
export type ProjectCubeId = "web66" | "privacy68" | "code68" | "driftfolio";
export type ContactChannelId = "email" | "github" | "linkedin" | "x";
export type SocialId = "github" | "linkedin" | "leetcode" | "hackerrank" | "x" | "email";

export interface RampDef {
  id: string;
  x: number;
  z: number;
  heading: number;
  halfWidth: number;
  halfLength: number;
  height: number;
}
