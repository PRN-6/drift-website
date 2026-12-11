import type * as THREE from "three";

export type CameraMode = "topdown" | "chase" | "tandem" | "driver" | "orbit";

export type FleetCarId =
  | "lbworks_gtr"
  | "audi_r8c"
  | "mclaren_650s"
  | "porsche_992"
  | "bmw_m4"
  | "redbull_rb22";

export type WheelCorner = "FL" | "FR" | "RL" | "RR";

export interface RigSetupOptions {
  unitScale: number;
  materialMode: "lbworks" | "gt1" | "showroom";
  rigMode: "lbworks" | "gt1" | "t100" | "auto";
  yPad: number;
}

export interface FleetCarMeta {
  id: FleetCarId;
  name: string;
  shortTag: string;
  badge: string;
  rigOpts: RigSetupOptions;
  /** Eye anchor [x, y, z] inside bodyPivot local space (+Z forward). */
  cockpitOffset: [number, number, number];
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
  aiKeepOut?: boolean;
  isRampAvoid?: boolean;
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

export interface PaddockSlot {
  slotIndex: number;
  bayNum: string;
  carId: FleetCarId | null;
  url: string | null;
  tag: string;
  lx: number;
  lz: number;
  worldX: number;
  worldZ: number;
  exitX: number;
  exitZ: number;
  heading: number;
  obstacle: ObstacleOBB;
}

export type WorkProductId = "web66" | "privacy68" | "code68";
export type ProjectCubeId = "web66" | "privacy68" | "code68" | "driftfolio";
export type ContactChannelId = "email" | "github" | "linkedin" | "x";
export type SocialId = "github" | "linkedin" | "leetcode" | "hackerrank" | "x" | "email";

export interface ZoneDef {
  id:
    | "identity"
    | "paddock"
    | "about"
    | "ramp"
    | "projects"
    | "stack"
    | "work"
    | "cubes"
    | "contact"
    | "socials"
    | "circuit";
  code: string;
  title: string;
  subtitle: string;
  x: number;
  z: number;
  triggerRadius: number;
}

export type CircuitPhase = "idle" | "countdown" | "running" | "finished";

export interface CircuitGateDef {
  index: number;
  x: number;
  z: number;
  heading: number;
  halfWidth: number;
}

export interface DriftToastItem {
  id: string;
  badge: string;
  title: string;
  detail: string;
}

export type QualityPreset = "auto" | "high" | "perf";

export interface RampDef {
  id: string;
  x: number;
  z: number;
  heading: number;
  halfWidth: number;
  halfLength: number;
  height: number;
}

export interface ParkedSlotSummary {
  slotIndex: number;
  bayNum: string;
  carId: FleetCarId;
}

export const FLEET_META: Record<FleetCarId, FleetCarMeta> = {
  lbworks_gtr: {
    id: "lbworks_gtr",
    name: "LB-WORKS GT-R R35",
    shortTag: "LB-WORKS R35",
    badge: "WIDEBODY DRIFT",
    rigOpts: { unitScale: 100, materialMode: "lbworks", rigMode: "lbworks", yPad: 0.012 },
    cockpitOffset: [0.34, 1.06, 0.14],
  },
  audi_r8c: {
    id: "audi_r8c",
    name: "AUDI R8C",
    shortTag: "AUDI R8C",
    badge: "LE MANS PROTOTYPE",
    rigOpts: { unitScale: 1, materialMode: "showroom", rigMode: "auto", yPad: 0 },
    cockpitOffset: [0.21, 0.79, 0.42],
  },
  mclaren_650s: {
    id: "mclaren_650s",
    name: "McLAREN 650S GT3",
    shortTag: "650S GT3",
    badge: "GT3 RACE SPEC",
    rigOpts: { unitScale: 1, materialMode: "showroom", rigMode: "auto", yPad: 0 },
    cockpitOffset: [0.32, 0.96, 0.22],
  },
  porsche_992: {
    id: "porsche_992",
    name: "PORSCHE 992 GT3 R",
    shortTag: "992 GT3 R",
    badge: "MANTHEY #91 GT3",
    rigOpts: { unitScale: 1, materialMode: "showroom", rigMode: "auto", yPad: 0 },
    cockpitOffset: [0.32, 0.94, 0.24],
  },
  bmw_m4: {
    id: "bmw_m4",
    name: "BMW M4 GT3 EVO",
    shortTag: "M4 GT3 EVO",
    badge: "MOTORSPORT GT3",
    rigOpts: { unitScale: 1, materialMode: "showroom", rigMode: "auto", yPad: 0 },
    cockpitOffset: [0.31, 0.98, -0.06],
  },
  redbull_rb22: {
    id: "redbull_rb22",
    name: "RED BULL RB22",
    shortTag: "REDBULL RB22",
    badge: "2026 F1 CAR",
    rigOpts: { unitScale: 1, materialMode: "showroom", rigMode: "auto", yPad: 0 },
    cockpitOffset: [0.0, 0.97, 0.08],
  },
};
