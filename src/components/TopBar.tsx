import { MiniMap } from "./MiniMap.tsx";
import { PrnLogo } from "./PrnLogo.tsx";

export function TopBar() {
  return (
    <header className="flex items-start justify-between gap-2">
      <div aria-label="prinson Logo" className="pointer-events-auto flex items-center py-1 pl-0.5 select-none">
        <PrnLogo className="h-[22px] w-auto drop-shadow-[0_0_5px_rgba(244,246,249,0.98)] sm:h-6" />
      </div>

      <MiniMap />
    </header>
  );
}
