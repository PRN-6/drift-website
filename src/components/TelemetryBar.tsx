import { useEffect, useRef } from "react";
import { useIsMobileControls } from "../hooks/useIsMobileControls.ts";
import { subscribeLiveTelemetry, useArenaStore } from "../store/useArenaStore.ts";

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
            <span className="font-mono text-[10px] text-slate-500">
              C: Camera &middot; R: Reset
            </span>
          </div>
        </div>
      )}
    </footer>
  );
}
