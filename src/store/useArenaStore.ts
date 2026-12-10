import { create } from "zustand";
import type {
  CameraMode,
  CircuitPhase,
  ContactChannelId,
  DriftToastItem,
  FleetCarId,
  InputState,
  ParkedSlotSummary,
  ProjectCubeId,
  QualityPreset,
  RampDef,
  SocialId,
  WorkProductId,
  ZoneDef,
} from "../types/arena.ts";

export interface EngineActions {
  setCameraMode: (mode: CameraMode) => void;
  clearMarks: () => void;
  resetArena: () => void;
  swapToSlotIndex: (slotIndex: number) => void;
  sayHi: () => void;
  pulseContactSignal: () => void;
  setTouchInput: (key: keyof InputState, pressed: boolean) => void;
  startCircuit: () => void;
  setSoundMuted: (muted: boolean) => void;
  setQualityPreset: (preset: QualityPreset) => void;
}

const noopActions: EngineActions = {
  setCameraMode: () => {},
  clearMarks: () => {},
  resetArena: () => {},
  swapToSlotIndex: () => {},
  sayHi: () => {},
  pulseContactSignal: () => {},
  setTouchInput: () => {},
  startCircuit: () => {},
  setSoundMuted: () => {},
  setQualityPreset: () => {},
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

  inProjectsZone: boolean;
  projectsDismissed: boolean;

  inStackZone: boolean;
  stackDismissed: boolean;

  inWorkZone: boolean;
  workDismissed: boolean;
  selectedProduct: WorkProductId;

  inCubesZone: boolean;
  cubesDismissed: boolean;
  selectedCubeId: ProjectCubeId;

  inContactZone: boolean;
  contactDismissed: boolean;
  selectedContactChannel: ContactChannelId;
  contactPingCount: number;

  inSocialsZone: boolean;
  socialsDismissed: boolean;
  selectedSocialId: SocialId;

  inOpenBay: boolean;
  garageDismissed: boolean;
  openBayNum: string;
  parkedCars: ParkedSlotSummary[];

  activeKeys: InputState;
  actions: EngineActions;

  minimapOpen: boolean;
  minimapZones: ZoneDef[];
  minimapRamps: RampDef[];

  soundMuted: boolean;
  qualityPreset: QualityPreset;

  circuitPhase: CircuitPhase;
  circuitNearStart: boolean;
  circuitGate: number;
  circuitTotalGates: number;
  circuitBestLapMs: number | null;
  circuitBestDriftPts: number;
  circuitCountdownStep: number;

  toasts: DriftToastItem[];
  unlockedAchievements: string[];

  setActions: (actions: EngineActions) => void;
  setLoader: (progress: number, status: string, done?: boolean) => void;
  dismissAbout: () => void;
  dismissProjects: () => void;
  dismissStack: () => void;
  dismissWork: () => void;
  selectProduct: (id: WorkProductId) => void;
  dismissCubes: () => void;
  selectCube: (id: ProjectCubeId) => void;
  dismissContact: () => void;
  selectContactChannel: (id: ContactChannelId) => void;
  triggerContactPing: () => void;
  dismissSocials: () => void;
  selectSocial: (id: SocialId) => void;
  dismissGarage: () => void;
  markSaidHi: () => void;
  toggleMinimap: () => void;
  setMinimapOpen: (open: boolean) => void;
  setMinimapWorldData: (minimapZones: ZoneDef[], minimapRamps: RampDef[]) => void;
  toggleSoundMuted: () => void;
  cycleQualityPreset: () => void;
  unlockAchievement: (id: string, badge: string, title: string, detail: string) => void;
  pushToast: (toast: DriftToastItem) => void;
  dismissToast: (id: string) => void;
}

export interface LiveCircuitSnapshot {
  elapsedMs: number;
  driftPoints: number;
}
const circuitSnapshot: LiveCircuitSnapshot = { elapsedMs: 0, driftPoints: 0 };
type CircuitListener = (snapshot: LiveCircuitSnapshot) => void;
const circuitListeners = new Set<CircuitListener>();

export function subscribeLiveCircuit(listener: CircuitListener): () => void {
  circuitListeners.add(listener);
  listener(circuitSnapshot);
  return () => {
    circuitListeners.delete(listener);
  };
}

export function publishLiveCircuit(elapsedMs: number, driftPoints: number): void {
  if (elapsedMs === circuitSnapshot.elapsedMs && driftPoints === circuitSnapshot.driftPoints) return;
  circuitSnapshot.elapsedMs = elapsedMs;
  circuitSnapshot.driftPoints = driftPoints;
  for (const listener of circuitListeners) {
    listener(circuitSnapshot);
  }
}

const ACH_STORAGE_KEY = "prinson_drift_achievements_v1";
function loadUnlockedAchievements(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(ACH_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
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

  inProjectsZone: false,
  projectsDismissed: false,

  inStackZone: false,
  stackDismissed: false,

  inWorkZone: false,
  workDismissed: false,
  selectedProduct: "web66",

  inCubesZone: false,
  cubesDismissed: false,
  selectedCubeId: "web66",

  inContactZone: false,
  contactDismissed: false,
  selectedContactChannel: "email",
  contactPingCount: 0,

  inSocialsZone: false,
  socialsDismissed: false,
  selectedSocialId: "github",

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

  soundMuted: false,
  qualityPreset: "auto",

  circuitPhase: "idle",
  circuitNearStart: false,
  circuitGate: 0,
  circuitTotalGates: 7,
  circuitBestLapMs: null,
  circuitBestDriftPts: 0,
  circuitCountdownStep: 3,

  toasts: [],
  unlockedAchievements: loadUnlockedAchievements(),

  setActions: (actions) => set({ actions }),
  setLoader: (loaderProgress, loaderStatus, loaderDone = false) =>
    set({ loaderProgress, loaderStatus, loaderDone }),
  dismissAbout: () => set({ aboutDismissed: true }),
  dismissProjects: () => set({ projectsDismissed: true }),
  dismissStack: () => set({ stackDismissed: true }),
  dismissWork: () => set({ workDismissed: true }),
  selectProduct: (selectedProduct) => set({ selectedProduct, workDismissed: false }),
  dismissCubes: () => set({ cubesDismissed: true }),
  selectCube: (selectedCubeId) => set({ selectedCubeId, cubesDismissed: false }),
  dismissContact: () => set({ contactDismissed: true }),
  selectContactChannel: (selectedContactChannel) => set({ selectedContactChannel, contactDismissed: false }),
  triggerContactPing: () => {
    set((s) => ({ contactPingCount: s.contactPingCount + 1 }));
    get().actions.pulseContactSignal();
  },
  dismissSocials: () => set({ socialsDismissed: true }),
  selectSocial: (selectedSocialId) => set({ selectedSocialId, socialsDismissed: false }),
  dismissGarage: () => set({ garageDismissed: true }),
  markSaidHi: () => {
    if (get().aboutSaidHi) return;
    set({ aboutSaidHi: true });
    get().actions.sayHi();
  },
  toggleMinimap: () => set((s) => ({ minimapOpen: !s.minimapOpen })),
  setMinimapOpen: (minimapOpen) => set({ minimapOpen }),
  setMinimapWorldData: (minimapZones, minimapRamps) => set({ minimapZones, minimapRamps }),
  toggleSoundMuted: () => {
    const next = !get().soundMuted;
    set({ soundMuted: next });
    get().actions.setSoundMuted(next);
  },
  cycleQualityPreset: () => {
    const order: QualityPreset[] = ["auto", "high", "perf"];
    const next = order[(order.indexOf(get().qualityPreset) + 1) % order.length];
    set({ qualityPreset: next });
    get().actions.setQualityPreset(next);
  },
  pushToast: (toast) => {
    set((s) => ({ toasts: [...s.toasts.filter((t) => t.id !== toast.id), toast].slice(-3) }));
    setTimeout(() => {
      get().dismissToast(toast.id);
    }, 3400);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  unlockAchievement: (id, badge, title, detail) => {
    const prev = get().unlockedAchievements;
    if (prev.includes(id)) return;
    const next = [...prev, id];
    set({ unlockedAchievements: next });
    try {
      localStorage.setItem(ACH_STORAGE_KEY, JSON.stringify(next));
    } catch {}
    get().pushToast({ id: `ach_${id}`, badge, title, detail });
  },
}));
