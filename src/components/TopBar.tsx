import { useArenaStore } from "../store/useArenaStore.ts";
import type { CameraMode } from "../types/arena.ts";
import { PrnLogo } from "./PrnLogo.tsx";

const CAM_MODES: Array<{ mode: CameraMode; label: string; shortLabel: string }> = [
  { mode: "topdown", label: "1 Top-Down", shortLabel: "1 Top" },
  { mode: "chase", label: "2 Chase", shortLabel: "2 Chase" },
  { mode: "tandem", label: "3 Tandem", shortLabel: "3 Wide" },
  { mode: "orbit", label: "4 Orbit", shortLabel: "4 Orbit" },
];

export function TopBar() {
  const camMode = useArenaStore((s) => s.camMode);
  const actions = useArenaStore((s) => s.actions);

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
      <div
        aria-label="PRN Logo"
        className="pill-surface pointer-events-auto flex items-center rounded-xl px-3 py-2 sm:px-3.5 sm:py-2"
      >
        <PrnLogo className="h-5 w-auto sm:h-[22px]" />
      </div>

      <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
        <div className="pill-surface flex gap-0.5 rounded-xl p-1 sm:gap-1">
          {CAM_MODES.map(({ mode, label, shortLabel }) => {
            const active = camMode === mode;
            return (
              <button
                key={mode}
                type="button"
                data-cam={mode}
                onClick={() => actions.setCameraMode(mode)}
                className={`cam-pill cursor-pointer rounded-lg px-2 py-1 text-[11px] font-semibold transition-all duration-150 sm:px-2.5 sm:py-1.5 sm:text-xs ${
                  active
                    ? "active bg-slate-900 text-white shadow-[0_3px_10px_rgba(15,23,42,0.22)]"
                    : "text-slate-500 hover:bg-slate-900/5 hover:text-slate-900"
                }`}
              >
                <span className="sm:hidden">{shortLabel}</span>
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </div>

        <button
          id="btn-clear"
          type="button"
          title="Clear Skid Marks"
          onClick={() => actions.clearMarks()}
          className="pill-surface cursor-pointer rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-slate-900 transition-colors hover:bg-white sm:px-3.5 sm:py-2 sm:text-xs"
        >
          <span className="sm:hidden">Clear</span>
          <span className="hidden sm:inline">Clear Marks</span>
        </button>
        <button
          id="btn-reset"
          type="button"
          title="Reset Cars (R)"
          onClick={() => actions.resetArena()}
          className="pill-surface cursor-pointer rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-slate-900 transition-colors hover:bg-white sm:px-3.5 sm:py-2 sm:text-xs"
        >
          <span className="sm:hidden">Reset</span>
          <span className="hidden sm:inline">Reset (R)</span>
        </button>
      </div>
    </header>
  );
}
