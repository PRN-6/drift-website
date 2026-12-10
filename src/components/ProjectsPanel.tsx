import { useArenaStore } from "../store/useArenaStore.ts";

const FLAGSHIPS = [
  {
    code: "01 // AST VISUALIZER & ARCHITECTURE RADAR",
    title: "WEB66",
    desc: "Turns raw codebases into living, explorable 3D celestial orbit graphs.",
    accent: true,
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
  {
    code: "02 // EDGE-NATIVE AI VOICE ASSISTANT",
    title: "PRIVACY68",
    desc: "100% local, zero-telemetry desktop speech automation on device silicon.",
    accent: false,
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
  {
    code: "03 // AUTONOMOUS AI CODING AGENT",
    title: "CODE68",
    desc: "Cloud reasoning meets sandboxed local AST execution and terminal tooling.",
    accent: false,
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
] as const;

export function ProjectsPanel() {
  const inProjectsZone = useArenaStore((s) => s.inProjectsZone);
  const projectsDismissed = useArenaStore((s) => s.projectsDismissed);
  const dismissProjects = useArenaStore((s) => s.dismissProjects);

  const visible = inProjectsZone && !projectsDismissed;

  return (
    <aside
      id="projects-panel"
      aria-hidden={!visible}
      className={`pill-surface fixed top-[106px] left-3 z-[15] max-h-[calc(100dvh-260px)] overflow-y-auto w-[min(404px,calc(100vw-24px))] rounded-[13px] px-[18px] pt-[15px] pb-[14px] text-[#1f242c] transition-all duration-200 sm:top-[76px] sm:left-5 sm:max-h-[calc(100dvh-160px)] sm:w-[min(404px,calc(100vw-40px))] ${
        visible
          ? "visible pointer-events-auto translate-y-0 scale-100 opacity-100"
          : "pointer-events-none -translate-y-2 scale-[0.985] opacity-0"
      }`}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2.5">
        <span className="font-mono text-[10px] font-semibold tracking-[0.14em] text-[#5b6472]">
          05 // SHIPPED FLAGSHIPS
        </span>
        <button
          id="projects-close"
          type="button"
          title="Close Flagships Card"
          onClick={dismissProjects}
          className="cursor-pointer rounded-md px-1.5 py-0.5 text-lg leading-none text-slate-500 transition-colors hover:bg-slate-900/10 hover:text-slate-900"
        >
          &times;
        </button>
      </div>

      <div className="divide-y divide-slate-900/10">
        {FLAGSHIPS.map((item, idx) => (
          <div key={item.title} className={idx === 0 ? "pb-3" : "py-3 last:pb-0.5"}>
            <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[9.5px] tracking-[0.08em]">
              <span className="text-[#5b6472]">{item.code}</span>
              <span className="flex shrink-0 items-center gap-2.5">
                <a
                  href={item.repoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#1f242c] transition-colors hover:text-[#2c74b3]"
                >
                  REPO &#8599;
                </a>
                <a
                  href={item.repoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#2c74b3] underline underline-offset-[3px] transition-colors hover:text-slate-900"
                >
                  LIVE &#8599;
                </a>
              </span>
            </div>

            <h3
              className={`mb-1 text-[23px] font-normal leading-none tracking-[0.01em] ${
                item.accent ? "text-[#2c74b3]" : "text-[#1f242c]"
              }`}
              style={{ fontFamily: "var(--font-display)" }}
            >
              {item.title}
            </h3>

            <p className="font-mono text-[10.5px] leading-[1.45] text-[#3b424d]">
              {item.desc}
            </p>
          </div>
        ))}
      </div>
    </aside>
  );
}
