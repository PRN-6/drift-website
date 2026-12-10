import { useArenaStore } from "../store/useArenaStore.ts";
import { FLEET_META } from "../types/arena.ts";

export function GaragePanel() {
  const inOpenBay = useArenaStore((s) => s.inOpenBay);
  const garageDismissed = useArenaStore((s) => s.garageDismissed);
  const activeCarId = useArenaStore((s) => s.activeCarId);
  const openBayNum = useArenaStore((s) => s.openBayNum);
  const parkedCars = useArenaStore((s) => s.parkedCars);
  const dismissGarage = useArenaStore((s) => s.dismissGarage);
  const swapToSlotIndex = useArenaStore((s) => s.actions.swapToSlotIndex);

  const visible = inOpenBay && !garageDismissed;
  const activeShortTag = FLEET_META[activeCarId]?.shortTag ?? "LB-WORKS R35";

  return (
    <aside
      id="garage-panel"
      aria-hidden={!visible}
      className={`pill-surface fixed top-[106px] left-3 z-[15] max-h-[calc(100dvh-260px)] overflow-y-auto w-[min(344px,calc(100vw-24px))] rounded-[13px] px-4 pt-3.5 pb-3.5 text-[#1f242c] transition-all duration-200 sm:top-[76px] sm:left-5 sm:max-h-[calc(100dvh-160px)] sm:w-[min(344px,calc(100vw-40px))] ${
        visible
          ? "visible pointer-events-auto translate-y-0 scale-100 opacity-100"
          : "pointer-events-none -translate-y-2 scale-[0.985] opacity-0"
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold tracking-[0.14em] text-emerald-600">
          02 // RACE PADDOCK &middot; CAR SWAP
        </span>
        <button
          id="garage-close"
          type="button"
          title="Close Swap Menu"
          onClick={dismissGarage}
          className="cursor-pointer rounded-md px-1.5 py-0.5 text-lg leading-none text-slate-500 transition-colors hover:bg-slate-900/10 hover:text-slate-900"
        >
          &times;
        </button>
      </div>

      <div id="garage-parked-note" className="mb-2.5 font-mono text-[10.5px] leading-[1.45] text-slate-600">
        Keeping {activeShortTag} in Bay {openBayNum} &middot; Pick any parked car below or click on its bay
      </div>

      <div id="garage-list" className="flex flex-col gap-1.5">
        {parkedCars.map((slot) => {
          const meta = FLEET_META[slot.carId];
          if (!meta) return null;
          return (
            <button
              key={slot.carId}
              type="button"
              data-slot-index={slot.slotIndex}
              data-car-id={slot.carId}
              onClick={() => swapToSlotIndex(slot.slotIndex)}
              className="garage-card group flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-[9px] border border-slate-900/10 bg-white/75 px-2.5 py-2 text-left text-slate-900 transition-all duration-150 hover:translate-x-0.5 hover:border-blue-600 hover:bg-white"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="shrink-0 rounded-[5px] bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-50">
                  BAY {slot.bayNum}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-sans text-[12.5px] font-bold tracking-[0.01em] text-slate-900">
                    {meta.name}
                  </span>
                  <span className="font-mono text-[9.5px] tracking-[0.06em] text-slate-500">
                    {meta.badge}
                  </span>
                </span>
              </span>
              <span className="shrink-0 font-mono text-[10px] font-semibold text-blue-600">
                DRIVE &rarr;
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
