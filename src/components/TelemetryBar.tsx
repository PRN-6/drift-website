import { useEffect, useRef } from "react";
import { useIsMobileControls } from "../hooks/useIsMobileControls.ts";
import { subscribeLiveTelemetry, useArenaStore } from "../store/useArenaStore.ts";
import type { CameraMode } from "../types/arena.ts";

const CAM_ORDER: CameraMode[] = ["topdown", "chase", "tandem", "driver", "orbit"];

const CAM_LABEL: Record<CameraMode, string> = {
  topdown: "Top-Down",
  chase: "Chase",
  tandem: "Tandem",
  driver: "Driver",
  orbit: "Orbit",
};

function KeyChip({
  active,
  className = "",
  children,
}: {
  active: boolean;
  className?: string;
  children: string;
}) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-[7px] border px-2 py-1 font-mono text-[11px] font-semibold transition-all duration-100 ${
        active
          ? "active -translate-y-px border-slate-900 bg-slate-900 text-white"
          : "border-slate-900/12 bg-slate-900/5 text-slate-900"
      } ${className}`}
    >
      {children}
    </span>
  );
}

export function TelemetryBar() {
  const speedRef = useRef<HTMLElement>(null);
  const slipRef = useRef<HTMLElement>(null);
  const isMobile = useIsMobileControls();

  const driftBadge = useArenaStore((s) => s.driftBadge);
  const isDrifting = useArenaStore((s) => s.isDrifting);
  const zoneCode = useArenaStore((s) => s.zoneCode);
  const zoneTitle = useArenaStore((s) => s.zoneTitle);
  const zoneDistLabel = useArenaStore((s) => s.zoneDistLabel);
  const atZone = useArenaStore((s) => s.atZone);
  const activeKeys = useArenaStore((s) => s.activeKeys);
  const camMode = useArenaStore((s) => s.camMode);
  const setCameraMode = useArenaStore((s) => s.actions.setCameraMode);
  const soundMuted = useArenaStore((s) => s.soundMuted);
  const toggleSoundMuted = useArenaStore((s) => s.toggleSoundMuted);
  const qualityPreset = useArenaStore((s) => s.qualityPreset);
  const cycleQualityPreset = useArenaStore((s) => s.cycleQualityPreset);

  const cycleCamera = () => {
    const nextIdx = (CAM_ORDER.indexOf(camMode) + 1) % CAM_ORDER.length;
    setCameraMode(CAM_ORDER[nextIdx]);
  };

  useEffect(() => {
    return subscribeLiveTelemetry((speedStr, slipStr) => {
      if (speedRef.current) speedRef.current.textContent = speedStr;
      if (slipRef.current) slipRef.current.textContent = slipStr;
    });
  }, []);

  return (
    <footer className="flex flex-wrap items-center justify-between gap-2 sm:items-end sm:gap-3">
      <div className="pill-surface pointer-events-auto flex items-center gap-3 rounded-[13px] px-3 py-1.5 sm:gap-[18px] sm:px-4 sm:py-2.5">
        <div className="flex flex-col gap-0.5">
          <span className="font-mono text-[9px] font-medium tracking-[0.12em] text-slate-500 sm:text-[10px]">
            SPEED
          </span>
          <span className="font-mono text-[11px] font-medium text-slate-900 sm:text-[13px]">
            <strong
              ref={speedRef}
              id="tel-speed"
              className="text-[16px] font-semibold tracking-tight sm:text-[20px]"
            >
              0
            </strong>{" "}
            km/h
          </span>
        </div>

        <div className="flex flex-col gap-0.5">
          <span className="font-mono text-[9px] font-medium tracking-[0.12em] text-slate-500 sm:text-[10px]">
            DRIFT
          </span>
          <span className="font-mono text-[11px] font-medium text-slate-900 sm:text-[13px]">
            <strong
              ref={slipRef}
              id="tel-slip"
              className="text-[16px] font-semibold tracking-tight sm:text-[20px]"
            >
              0.0
            </strong>
            &deg;
          </span>
        </div>

        <span
          id="drift-badge"
          className={`rounded-lg px-2 py-1 font-mono text-[10px] font-semibold tracking-[0.08em] transition-colors sm:px-2.5 sm:py-1.5 sm:text-[11px] ${
            isDrifting ? "drifting bg-red-600 text-white" : "bg-slate-900/5 text-slate-500"
          }`}
        >
          {driftBadge}
        </span>

        {isMobile && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              id="btn-cam-driver-mobile"
              onClick={() => setCameraMode(camMode === "driver" ? "topdown" : "driver")}
              className={`rounded-lg border px-2 py-1 font-mono text-[10px] font-semibold tracking-[0.04em] ${
                camMode === "driver"
                  ? "border-red-600 bg-red-600 text-white"
                  : "border-slate-900/15 bg-slate-900/6 text-slate-900"
              }`}
            >
              Driver
            </button>
            <button
              type="button"
              id="btn-cam-cycle-mobile"
              onClick={cycleCamera}
              className="rounded-lg border border-slate-900/15 bg-slate-900/6 px-2 py-1 font-mono text-[10px] font-semibold tracking-[0.04em] text-slate-900"
            >
              Cam: {CAM_LABEL[camMode]}
            </button>
            <button
              type="button"
              id="btn-sound-mobile"
              onClick={toggleSoundMuted}
              className="rounded-lg border border-slate-900/15 bg-slate-900/6 px-2 py-1 font-mono text-[10px] font-semibold tracking-[0.04em] text-slate-900"
            >
              {soundMuted ? "SFX Off" : "SFX On"}
            </button>
          </div>
        )}
      </div>

      <div
        id="zone-pill"
        className={`pill-surface pointer-events-auto flex max-w-full items-center gap-2 rounded-[13px] px-2.5 py-2 font-mono transition-all duration-200 sm:gap-2.5 sm:px-3.5 sm:py-2.5 ${
          atZone ? "at-zone border-slate-900/90 bg-slate-900/95 text-slate-50" : ""
        }`}
      >
        <span
          id="zone-code"
          className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9.5px] font-semibold tracking-[0.1em] sm:px-2 sm:text-[10px] ${
            atZone ? "bg-red-600 text-white" : "bg-slate-900 text-white"
          }`}
        >
          {zoneCode}
        </span>
        <span
          id="zone-name"
          className={`truncate font-sans text-[11px] font-bold tracking-[0.02em] sm:text-xs ${
            atZone ? "text-slate-50" : "text-slate-900"
          }`}
        >
          {zoneTitle}
        </span>
        <span
          id="zone-dist"
          className={`shrink-0 text-[10px] font-medium sm:text-[11px] ${
            atZone ? "text-slate-300" : "text-slate-500"
          }`}
        >
          {zoneDistLabel}
        </span>
      </div>

      {!isMobile && (
        <div
          aria-label="Driving Controls"
          className="pill-surface pointer-events-auto flex items-center gap-3.5 rounded-[13px] px-3.5 py-2.5"
        >
          <div className="grid grid-cols-3 gap-1">
            <KeyChip active={activeKeys.forward} className="col-start-2">
              W / &uarr;
            </KeyChip>
            <KeyChip active={activeKeys.left} className="col-start-1 row-start-2">
              A / &larr;
            </KeyChip>
            <KeyChip active={activeKeys.backward} className="col-start-2 row-start-2">
              S / &darr;
            </KeyChip>
            <KeyChip active={activeKeys.right} className="col-start-3 row-start-2">
              D / &rarr;
            </KeyChip>
          </div>

          <div className="flex flex-col gap-1.5">
            <KeyChip active={activeKeys.handbrake} className="px-2.5 py-1.5">
              SPACE &middot; Handbrake Drift
            </KeyChip>
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-slate-600">
              <button
                type="button"
                id="btn-cam-cycle"
                onClick={cycleCamera}
                title="Cycle camera angle (C or keys 1-5)"
                className="cursor-pointer rounded-md border border-slate-900/15 bg-slate-900/6 px-2 py-0.5 font-semibold text-slate-900 transition-colors hover:border-slate-900/35 hover:bg-slate-900/12"
              >
                C: {CAM_LABEL[camMode]}
              </button>
              <button
                type="button"
                id="btn-cam-driver"
                onClick={() => setCameraMode(camMode === "driver" ? "topdown" : "driver")}
                title="Inside-the-car Driver View (Key 4)"
                className={`cursor-pointer rounded-md border px-2 py-0.5 font-semibold transition-colors ${
                  camMode === "driver"
                    ? "border-red-600 bg-red-600 text-white"
                    : "border-slate-900/15 bg-slate-900/6 text-slate-900 hover:border-slate-900/35 hover:bg-slate-900/12"
                }`}
              >
                4: Driver
              </button>
              <button
                type="button"
                id="btn-sound-toggle"
                onClick={toggleSoundMuted}
                title="Toggle procedural car audio (Key N)"
                className="cursor-pointer rounded-md border border-slate-900/15 bg-slate-900/6 px-1.5 py-0.5 font-semibold text-slate-900 transition-colors hover:border-slate-900/35 hover:bg-slate-900/12"
              >
                {soundMuted ? "N: Muted" : "N: Sound"}
              </button>
              <button
                type="button"
                id="btn-quality-toggle"
                onClick={cycleQualityPreset}
                title="Cycle render quality preset"
                className="cursor-pointer rounded-md border border-slate-900/15 bg-slate-900/6 px-1.5 py-0.5 font-semibold uppercase text-slate-700 transition-colors hover:border-slate-900/35 hover:bg-slate-900/12"
              >
                {qualityPreset}
              </button>
              <span className="text-slate-400">&middot;</span>
              <span>R: Reset</span>
            </div>
          </div>
        </div>
      )}
    </footer>
  );
}
