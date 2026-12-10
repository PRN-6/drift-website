import { AboutPanel } from "./AboutPanel.tsx";
import { GaragePanel } from "./GaragePanel.tsx";
import { MobileControls } from "./MobileControls.tsx";
import { TelemetryBar } from "./TelemetryBar.tsx";
import { TopBar } from "./TopBar.tsx";

export function HudOverlay() {
  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
      <TopBar />
      <AboutPanel />
      <GaragePanel />
      <div className="flex flex-col gap-2.5">
        <TelemetryBar />
        <MobileControls />
      </div>
    </div>
  );
}
