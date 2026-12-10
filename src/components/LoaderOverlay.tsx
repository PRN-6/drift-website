import { useArenaStore } from "../store/useArenaStore.ts";

export function LoaderOverlay() {
  const loaderProgress = useArenaStore((s) => s.loaderProgress);
  const loaderStatus = useArenaStore((s) => s.loaderStatus);
  const loaderDone = useArenaStore((s) => s.loaderDone);

  return (
    <div
      id="loader"
      className={`fixed inset-0 z-20 flex items-center justify-center bg-white/95 backdrop-blur-md transition-opacity duration-400 ${
        loaderDone ? "done pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      <div className="w-[min(420px,90vw)] rounded-2xl border border-slate-900/10 bg-white p-7 text-center shadow-[0_24px_60px_rgba(15,23,42,0.1)]">
        <div className="mb-2.5 font-mono text-[11px] font-semibold tracking-[0.16em] text-red-600">
          3D DRIFT PORTFOLIO
        </div>
        <h1 className="mb-2 text-[22px] font-bold tracking-tight text-slate-900">
          PRINSON ROYAL NAZARETH
        </h1>
        <p id="loader-status" className="mb-4 text-[13px] text-slate-500">
          {loaderStatus}
        </p>
        <div className="h-[5px] overflow-hidden rounded-full bg-slate-900/10">
          <div
            id="loader-bar"
            className="h-full rounded-full bg-gradient-to-r from-red-600 to-orange-500 transition-[width] duration-200"
            style={{ width: `${loaderProgress}%` }}
          />
        </div>
      </div>
    </div>
  );
}
