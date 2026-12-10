import { create } from "zustand";
import type { CameraMode, FleetCarId, InputState, ParkedSlotSummary, RampDef, ZoneDef } from "../types/arena.ts";

export interface EngineActions {
  setCameraMode: (mode: CameraMode) => void;
  clearMarks: () => void;
  resetArena: () => void;
  swapToSlotIndex: (slotIndex: number) => void;
  sayHi: () => void;
  setTouchInput: (key: keyof InputState, pressed: boolean) => void;
}

const noopActions: EngineActions = {
  setCameraMode: () => {},
  clearMarks: () => {},
  resetArena: () => {},
  swapToSlotIndex: () => {},
  sayHi: () => {},
  setTouchInput: () => {},
};

export interface ArenaStoreState {
  loaderProgress: number;
  loaderStatus: string;
  loaderDone: boolean;

  activeCarId: FleetCarId;
  camMode: CameraMode;

  driftBadge: string;
  isDrifting: boolean;

  zoneCode: string;
  zoneTitle: string;
  zoneDistLabel: string;
  atZone: boolean;

  inAboutZone: boolean;
  aboutDismissed: boolean;
  aboutSaidHi: boolean;

  inOpenBay: boolean;
  garageDismissed: boolean;
  openBayNum: string;
  parkedCars: ParkedSlotSummary[];

  activeKeys: InputState;
  actions: EngineActions;

  minimapOpen: boolean;
  minimapZones: ZoneDef[];
  minimapRamps: RampDef[];

  setActions: (actions: EngineActions) => void;
  setLoader: (progress: number, status: string, done?: boolean) => void;
  dismissAbout: () => void;
  dismissGarage: () => void;
  markSaidHi: () => void;
  toggleMinimap: () => void;
  setMinimapOpen: (open: boolean) => void;
  setMinimapWorldData: (minimapZones: ZoneDef[], minimapRamps: RampDef[]) => void;
}

export interface LiveMinimapSnapshot {
  px: number;
  pz: number;
  ph: number;
  cx: number;
  cz: number;
  ch: number;
  airborne: boolean;
}

const minimapSnapshot: LiveMinimapSnapshot = {
  px: 0,
  pz: 0,
  ph: 0,
  cx: 0,
  cz: 0,
  ch: 0,
  airborne: false,
};
type MinimapListener = (snapshot: LiveMinimapSnapshot) => void;
const minimapListeners = new Set<MinimapListener>();

export function subscribeLiveMinimap(listener: MinimapListener): () => void {
  minimapListeners.add(listener);
  listener(minimapSnapshot);
  return () => {
    minimapListeners.delete(listener);
  };
}

export function publishLiveMinimap(
  px: number,
  pz: number,
  ph: number,
  cx: number,
  cz: number,
  ch: number,
  airborne: boolean
): void {
  const moved =
    Math.abs(px - minimapSnapshot.px) > 0.04 ||
    Math.abs(pz - minimapSnapshot.pz) > 0.04 ||
    Math.abs(ph - minimapSnapshot.ph) > 0.015 ||
    Math.abs(cx - minimapSnapshot.cx) > 0.04 ||
    Math.abs(cz - minimapSnapshot.cz) > 0.04 ||
    Math.abs(ch - minimapSnapshot.ch) > 0.015 ||
    airborne !== minimapSnapshot.airborne;
  if (!moved) return;
  minimapSnapshot.px = px;
  minimapSnapshot.pz = pz;
  minimapSnapshot.ph = ph;
  minimapSnapshot.cx = cx;
  minimapSnapshot.cz = cz;
  minimapSnapshot.ch = ch;
  minimapSnapshot.airborne = airborne;
  for (const listener of minimapListeners) {
    listener(minimapSnapshot);
  }
}

type TelemetryListener = (speedStr: string, slipStr: string) => void;
const telemetryListeners = new Set<TelemetryListener>();
let lastSpeedStr = "0";
let lastSlipStr = "0.0";

export function subscribeLiveTelemetry(listener: TelemetryListener): () => void {
  telemetryListeners.add(listener);
  listener(lastSpeedStr, lastSlipStr);
  return () => {
    telemetryListeners.delete(listener);
  };
}

export function publishLiveTelemetry(speedStr: string, slipStr: string): void {
  if (speedStr === lastSpeedStr && slipStr === lastSlipStr) return;
  lastSpeedStr = speedStr;
  lastSlipStr = slipStr;
  for (const listener of telemetryListeners) {
    listener(speedStr, slipStr);
  }
}

export const useArenaStore = create<ArenaStoreState>((set, get) => ({
  loaderProgress: 8,
  loaderStatus: "Loading 3D portfolio arena & car rigs...",
  loaderDone: false,

  activeCarId: "lbworks_gtr",
  camMode: "topdown",

  driftBadge: "READY",
  isDrifting: false,

  zoneCode: "ZONE 01",
  zoneTitle: "PRINSON ROYAL NAZARETH",
  zoneDistLabel: "24 m ahead",
  atZone: false,

  inAboutZone: false,
  aboutDismissed: false,
  aboutSaidHi: false,

  inOpenBay: false,
  garageDismissed: false,
  openBayNum: "01",
  parkedCars: [],

  activeKeys: {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
  },

  actions: noopActions,

  minimapOpen: typeof window !== "undefined" ? window.innerWidth >= 640 : true,
  minimapZones: [],
  minimapRamps: [],

  setActions: (actions) => set({ actions }),
  setLoader: (loaderProgress, loaderStatus, loaderDone = false) =>
    set({ loaderProgress, loaderStatus, loaderDone }),
  dismissAbout: () => set({ aboutDismissed: true }),
  dismissGarage: () => set({ garageDismissed: true }),
  markSaidHi: () => {
    if (get().aboutSaidHi) return;
    set({ aboutSaidHi: true });
    get().actions.sayHi();
  },
  toggleMinimap: () => set((s) => ({ minimapOpen: !s.minimapOpen })),
  setMinimapOpen: (minimapOpen) => set({ minimapOpen }),
  setMinimapWorldData: (minimapZones, minimapRamps) => set({ minimapZones, minimapRamps }),
}));
