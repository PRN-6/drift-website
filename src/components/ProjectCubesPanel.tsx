import { useArenaStore } from "../store/useArenaStore.ts";
import type { ProjectCubeId } from "../types/arena.ts";

interface CubeDetail {
  id: ProjectCubeId;
  num: string;
  title: string;
  category: string;
  summary: string;
  stack: string[];
  metrics: Array<[string, string]>;
  highlights: string[];
  repoUrl: string;
}

const CUBE_PROJECTS: CubeDetail[] = [
  {
    id: "web66",
    num: "01",
    title: "WEB66",
    category: "AST VISUALIZER & RADAR",
    summary: "Turns raw codebases into living, explorable 3D celestial orbit dependency graphs.",
    stack: ["TypeScript", "Three.js", "AST"],
    metrics: [
      ["MODULES", "48 FILES"],
      ["CYCLES", "0 FOUND"],
    ],
    highlights: ["3D orbit dependency graph", "Real-time symbol call edges", "Interactive complexity audit"],
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
  {
    id: "privacy68",
    num: "02",
    title: "PRIVACY68",
    category: "EDGE AI VOICE ASSISTANT",
    summary: "100% local, zero-telemetry desktop voice automation on device silicon.",
    stack: ["Rust", "Whisper", "Local LLM"],
    metrics: [
      ["LATENCY", "42ms LOCAL"],
      ["CLOUD I/O", "0 BYTES"],
    ],
    highlights: ["On-device Whisper NPU", "Private local intent router", "Offline OS command tools"],
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
  {
    id: "code68",
    num: "03",
    title: "CODE68",
    category: "AUTONOMOUS CODING AGENT",
    summary: "Cloud reasoning meets sandboxed local AST execution and terminal tooling.",
    stack: ["Python", "FastAPI", "Sandbox"],
    metrics: [
      ["ENGINE", "MULTI-AST"],
      ["CHECKS", "TYPE + E2E"],
    ],
    highlights: ["Deterministic AST diffs", "Sandboxed shell runner", "Automated build checks"],
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
  {
    id: "driftfolio",
    num: "04",
    title: "DRIFT 3D",
    category: "INTERACTIVE GT-R ARENA",
    summary: "Custom WebGL showcase with 60Hz Pacejka drift physics and 6 drivable cars.",
    stack: ["React 19", "Three.js", "Tailwind"],
    metrics: [
      ["PHYSICS", "60Hz SAT"],
      ["VEHICLES", "6 DRIVABLE"],
    ],
    highlights: ["Parabolic 3D stunt ramp", "Smashable 3D typography", "Live AI tandem chaser"],
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
];

export function ProjectCubesPanel() {
  const inCubesZone = useArenaStore((s) => s.inCubesZone);
  const cubesDismissed = useArenaStore((s) => s.cubesDismissed);
  const selectedCubeId = useArenaStore((s) => s.selectedCubeId);
  const selectCube = useArenaStore((s) => s.selectCube);
  const dismissCubes = useArenaStore((s) => s.dismissCubes);

  const visible = inCubesZone && !cubesDismissed;
  const active = CUBE_PROJECTS.find((c) => c.id === selectedCubeId) ?? CUBE_PROJECTS[0];

  return (
    <aside
      id="cubes-panel"
      aria-hidden={!visible}
      className={`pill-surface fixed top-[106px] left-3 z-[15] max-h-[calc(100dvh-260px)] overflow-y-auto w-[min(400px,calc(100vw-24px))] rounded-[13px] px-[18px] pt-[15px] pb-[14px] text-[#1f242c] transition-all duration-200 sm:top-[76px] sm:left-5 sm:max-h-[calc(100dvh-160px)] sm:w-[min(400px,calc(100vw-40px))] ${
        visible
          ? "visible pointer-events-auto translate-y-0 scale-100 opacity-100"
          : "pointer-events-none -translate-y-2 scale-[0.985] opacity-0"
      }`}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold tracking-[0.14em] text-red-600">
          08 // PROJECTS &middot; 3D MONOLITH CUBES
        </span>
        <button
          id="cubes-close"
          type="button"
          title="Close Project Cubes Card"
          onClick={dismissCubes}
          className="cursor-pointer rounded-md px-1.5 py-0.5 text-lg leading-none text-slate-500 transition-colors hover:bg-slate-900/10 hover:text-slate-900"
        >
          &times;
        </button>
      </div>

      <div className="mb-3 grid grid-cols-4 gap-1">
        {CUBE_PROJECTS.map((c) => {
          const isSel = c.id === active.id;
          return (
            <button
              key={c.id}
              type="button"
              data-cube-tab={c.id}
              onClick={() => selectCube(c.id)}
              className={`cursor-pointer rounded-lg border px-1.5 py-1.5 font-mono text-[9.5px] font-bold transition-all ${
                isSel
                  ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                  : "border-slate-900/10 bg-white/75 text-slate-600 hover:border-slate-900/25 hover:text-slate-900"
              }`}
            >
              {c.num} &middot; {c.title.split(" ")[0]}
            </button>
          );
        })}
      </div>

      <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[9.5px] tracking-[0.08em] text-[#5b6472]">
        <span>CUBE {active.num} &middot; {active.category}</span>
        <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 font-semibold text-emerald-700">
          SHIPPED
        </span>
      </div>

      <h3
        className="mb-1.5 text-[28px] font-normal leading-none tracking-[0.01em] text-[#1f242c]"
        style={{ fontFamily: "var(--font-display)" }}
      >
        {active.title}
      </h3>

      <p className="mb-2.5 font-mono text-[11px] leading-[1.45] text-[#3b424d]">
        {active.summary}
      </p>

      <div className="mb-2.5 flex flex-wrap gap-1.5">
        {active.stack.map((tag) => (
          <span
            key={tag}
            className="rounded-md border border-slate-900/12 bg-slate-900/5 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-slate-800"
          >
            {tag}
          </span>
        ))}
      </div>

      <div className="mb-2.5 grid grid-cols-2 gap-2">
        {active.metrics.map(([k, v]) => (
          <div key={k} className="rounded-lg border border-slate-900/10 bg-white/70 px-2.5 py-1.5">
            <div className="font-mono text-[8.5px] tracking-[0.1em] text-slate-500">{k}</div>
            <div className="font-sans text-xs font-bold text-slate-900">{v}</div>
          </div>
        ))}
      </div>

      <ul className="mb-3 space-y-1 border-t border-slate-900/10 pt-2 font-mono text-[10px] text-slate-600">
        {active.highlights.map((h) => (
          <li key={h} className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-600" />
            <span>{h}</span>
          </li>
        ))}
      </ul>

      <div className="flex items-center justify-between border-t border-slate-900/10 pt-2.5 font-mono text-[10.5px]">
        <span className="text-slate-500">Click any 3D cube to inspect</span>
        <a
          href={active.repoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-slate-900 underline underline-offset-[3px] transition-colors hover:text-red-600"
        >
          VIEW REPOS &#8599;
        </a>
      </div>
    </aside>
  );
}
