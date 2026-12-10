import { useArenaStore } from "../store/useArenaStore.ts";
import type { WorkProductId } from "../types/arena.ts";

interface ProductDetail {
  id: WorkProductId;
  code: string;
  name: string;
  tagline: string;
  accentBadge: string;
  summary: string;
  highlights: string[];
  repoUrl: string;
}

const PRODUCTS: ProductDetail[] = [
  {
    id: "web66",
    code: "CENTER BOARD",
    name: "WEB66",
    tagline: "AST VISUALIZER & ARCHITECTURE RADAR",
    accentBadge: "LIVE AST ORBIT",
    summary: "Turns raw codebases into living, explorable 3D celestial orbit graphs.",
    highlights: ["48-module interactive dependency radar", "Real-time symbol call edges", "Zero circular-dependency analyzer"],
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
  {
    id: "privacy68",
    code: "LEFT BOARD",
    name: "PRIVACY68",
    tagline: "EDGE-NATIVE AI VOICE ASSISTANT",
    accentBadge: "42ms LOCAL SILICON",
    summary: "100% local, zero-telemetry desktop speech automation on device silicon.",
    highlights: ["On-device Whisper NPU speech capture", "Private local LLM intent routing", "Instant offline desktop command execution"],
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
  {
    id: "code68",
    code: "RIGHT BOARD",
    name: "CODE68",
    tagline: "AUTONOMOUS AI CODING AGENT",
    accentBadge: "SANDBOXED AST",
    summary: "Cloud reasoning meets sandboxed local AST execution and terminal tooling.",
    highlights: ["Deterministic multi-file AST edits", "Automated typecheck & runtime checks", "Isolated local shell tool runner"],
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
];

export function WorkShowcasePanel() {
  const inWorkZone = useArenaStore((s) => s.inWorkZone);
  const workDismissed = useArenaStore((s) => s.workDismissed);
  const selectedProduct = useArenaStore((s) => s.selectedProduct);
  const selectProduct = useArenaStore((s) => s.selectProduct);
  const dismissWork = useArenaStore((s) => s.dismissWork);

  const visible = inWorkZone && !workDismissed;
  const active = PRODUCTS.find((p) => p.id === selectedProduct) ?? PRODUCTS[0];

  return (
    <aside
      id="work-panel"
      aria-hidden={!visible}
      className={`pill-surface fixed top-[106px] left-3 z-[15] max-h-[calc(100dvh-260px)] overflow-y-auto w-[min(392px,calc(100vw-24px))] rounded-[13px] px-[18px] pt-[15px] pb-[14px] text-[#1f242c] transition-all duration-200 sm:top-[76px] sm:left-5 sm:max-h-[calc(100dvh-160px)] sm:w-[min(392px,calc(100vw-40px))] ${
        visible
          ? "visible pointer-events-auto translate-y-0 scale-100 opacity-100"
          : "pointer-events-none -translate-y-2 scale-[0.985] opacity-0"
      }`}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold tracking-[0.14em] text-[#2c74b3]">
          07 // WORK AREA &middot; PRODUCT BOARDS
        </span>
        <button
          id="work-close"
          type="button"
          title="Close Work Showcase"
          onClick={dismissWork}
          className="cursor-pointer rounded-md px-1.5 py-0.5 text-lg leading-none text-slate-500 transition-colors hover:bg-slate-900/10 hover:text-slate-900"
        >
          &times;
        </button>
      </div>

      <div className="mb-3 grid grid-cols-3 gap-1.5">
        {PRODUCTS.map((p) => {
          const isSel = p.id === active.id;
          return (
            <button
              key={p.id}
              type="button"
              data-product-tab={p.id}
              onClick={() => selectProduct(p.id)}
              className={`cursor-pointer rounded-lg border px-2 py-1.5 font-mono text-[10.5px] font-bold tracking-[0.04em] transition-all ${
                isSel
                  ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                  : "border-slate-900/10 bg-white/75 text-slate-600 hover:border-slate-900/25 hover:text-slate-900"
              }`}
            >
              {p.name}
            </button>
          );
        })}
      </div>

      <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[9.5px] tracking-[0.08em] text-[#5b6472]">
        <span>{active.code} &middot; {active.tagline}</span>
        <span className="rounded bg-slate-900/5 px-1.5 py-0.5 font-semibold text-slate-700">
          {active.accentBadge}
        </span>
      </div>

      <h3
        className="mb-1.5 text-[28px] font-normal leading-none tracking-[0.01em] text-[#1f242c]"
        style={{ fontFamily: "var(--font-display)" }}
      >
        {active.name}
      </h3>

      <p className="mb-2.5 font-mono text-[11px] leading-[1.45] text-[#3b424d]">
        {active.summary}
      </p>

      <ul className="mb-3 space-y-1 border-t border-slate-900/10 pt-2 font-mono text-[10px] text-slate-600">
        {active.highlights.map((h) => (
          <li key={h} className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#2c74b3]" />
            <span>{h}</span>
          </li>
        ))}
      </ul>

      <div className="flex items-center justify-between border-t border-slate-900/10 pt-2.5 font-mono text-[10.5px]">
        <span className="text-slate-500">Click any 3D board to switch</span>
        <span className="flex items-center gap-3 font-semibold">
          <a
            href={active.repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-slate-900 transition-colors hover:text-[#2c74b3]"
          >
            REPO &#8599;
          </a>
          <a
            href={active.repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#2c74b3] underline underline-offset-[3px] transition-colors hover:text-slate-900"
          >
            LIVE &#8599;
          </a>
        </span>
      </div>
    </aside>
  );
}
