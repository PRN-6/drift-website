import { useEffect, useRef } from "react";
import { subscribeLiveCircuit, useArenaStore } from "../store/useArenaStore.ts";

function formatClock(ms: number): string {
  const secs = Math.floor(ms / 1000);
  const mins = Math.floor(secs / 60);
  const remS = secs % 60;
  const remCs = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, "0")}:${String(remS).padStart(2, "0")}.${String(remCs).padStart(2, "0")}`;
}

export function NotificationToasts() {
  const toasts = useArenaStore((s) => s.toasts);
  const circuitPhase = useArenaStore((s) => s.circuitPhase);
  const circuitNearStart = useArenaStore((s) => s.circuitNearStart);
  const circuitGate = useArenaStore((s) => s.circuitGate);
  const circuitTotalGates = useArenaStore((s) => s.circuitTotalGates);
  const circuitCountdownStep = useArenaStore((s) => s.circuitCountdownStep);
  const circuitBestLapMs = useArenaStore((s) => s.circuitBestLapMs);
  const startCircuit = useArenaStore((s) => s.actions.startCircuit);
  const unlockedCount = useArenaStore((s) => s.unlockedAchievements.length);

  const timeRef = useRef<HTMLSpanElement>(null);
  const ptsRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    return subscribeLiveCircuit(({ elapsedMs, driftPoints }) => {
      if (timeRef.current) timeRef.current.textContent = formatClock(elapsedMs);
      if (ptsRef.current) ptsRef.current.textContent = String(driftPoints);
    });
  }, []);

  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-20 flex flex-col items-center gap-2 px-3 sm:top-4">
      {/* Live Gymkhana Drift Circuit HUD pill when near start or active */}
      {(circuitPhase !== "idle" || circuitNearStart) && (
        <div
          id="circuit-hud-pill"
          className="pill-surface pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-slate-900/12 px-3.5 py-2 font-mono text-[11px] shadow-md"
        >
          {circuitPhase === "countdown" && (
            <span className="rounded-lg bg-red-600 px-2 py-0.5 text-[10px] font-bold tracking-[0.08em] text-white">
              READY · {circuitCountdownStep}
            </span>
          )}
          {circuitPhase === "running" && (
            <>
              <span className="rounded-lg bg-sky-600 px-2 py-0.5 text-[10px] font-bold tracking-[0.08em] text-white">
                GATE {circuitGate}/{circuitTotalGates}
              </span>
              <span ref={timeRef} id="circuit-time" className="text-[13px] font-bold text-slate-900">
                00:00.00
              </span>
              <span className="text-slate-400">&middot;</span>
              <span className="text-slate-600">
                DRIFT <strong ref={ptsRef} className="text-slate-900">0</strong> PTS
              </span>
            </>
          )}
          {circuitPhase === "finished" && (
            <>
              <span className="rounded-lg bg-emerald-600 px-2 py-0.5 text-[10px] font-bold tracking-[0.08em] text-white">
                LAP DONE
              </span>
              <span ref={timeRef} id="circuit-time" className="text-[13px] font-bold text-slate-900">
                00:00.00
              </span>
              <span className="text-slate-600">
                DRIFT <strong ref={ptsRef} className="text-slate-900">0</strong>
              </span>
            </>
          )}
          {circuitNearStart && circuitPhase !== "running" && circuitPhase !== "countdown" && (
            <button
              type="button"
              id="btn-start-circuit"
              onClick={startCircuit}
              className="cursor-pointer rounded-lg bg-slate-900 px-2.5 py-1 text-[10px] font-bold tracking-[0.06em] text-white transition-colors hover:bg-red-600"
            >
              F / ENTER · START DRIFT CIRCUIT
            </button>
          )}
          {circuitBestLapMs !== null && (
            <span className="text-[10px] text-slate-500">PB {formatClock(circuitBestLapMs)}</span>
          )}
        </div>
      )}

      {/* Transient Drift Milestone Toast Stack */}
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pill-surface flex max-w-md items-center gap-2.5 rounded-xl border border-slate-900/12 px-3 py-1.5 shadow-sm"
        >
          <span className="shrink-0 rounded-md bg-slate-900 px-1.5 py-0.5 font-mono text-[9.5px] font-bold tracking-[0.08em] text-white">
            {t.badge}
          </span>
          <div className="min-w-0 leading-tight">
            <div className="truncate font-sans text-[11px] font-bold text-slate-900">{t.title}</div>
            <div className="truncate font-mono text-[9.5px] text-slate-500">
              {t.detail} &middot; {unlockedCount}/7
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
