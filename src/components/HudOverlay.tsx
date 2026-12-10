import { AboutPanel } from "./AboutPanel.tsx";
import { ContactPanel } from "./ContactPanel.tsx";
import { GaragePanel } from "./GaragePanel.tsx";
import { MobileControls } from "./MobileControls.tsx";
import { NotificationToasts } from "./NotificationToasts.tsx";
import { ProjectCubesPanel } from "./ProjectCubesPanel.tsx";
import { ProjectsPanel } from "./ProjectsPanel.tsx";
import { SocialsPanel } from "./SocialsPanel.tsx";
import { StackPanel } from "./StackPanel.tsx";
import { TelemetryBar } from "./TelemetryBar.tsx";
import { TopBar } from "./TopBar.tsx";
import { WorkShowcasePanel } from "./WorkShowcasePanel.tsx";

export function HudOverlay() {
  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
      <TopBar />
      <NotificationToasts />
      <AboutPanel />
      <ProjectsPanel />
      <StackPanel />
      <WorkShowcasePanel />
      <ProjectCubesPanel />
      <ContactPanel />
      <SocialsPanel />
      <GaragePanel />
      <div className="flex flex-col gap-2.5">
        <TelemetryBar />
        <MobileControls />
      </div>
    </div>
  );
}
