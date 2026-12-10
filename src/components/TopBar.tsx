import { MiniMap } from "./MiniMap.tsx";
import { PrnLogo } from "./PrnLogo.tsx";

export function TopBar() {
  return (
    <header className="flex items-start justify-between gap-2">
      <div
        aria-label="PRN Logo"
        className="pill-surface pointer-events-auto flex items-center rounded-xl px-3 py-2 sm:px-3.5 sm:py-2"
      >
        <PrnLogo className="h-5 w-auto sm:h-[22px]" />
      </div>

      <MiniMap />
    </header>
  );
}
