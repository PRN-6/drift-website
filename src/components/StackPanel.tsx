import { useArenaStore } from "../store/useArenaStore.ts";

const STACK_ROWS: string[][] = [
  ["PYTHON", "FASTAPI", "TYPESCRIPT", "JAVASCRIPT"],
  ["REACT", "THREE.JS", "NODE.JS", "RUST", "MONGODB"],
  ["TAILWIND CSS", "DOCKER"],
];

const PUBLIC_PROFILES = [
  { label: "GITHUB (@PRN-6)", href: "https://github.com/PRN-6" },
  { label: "LINKEDIN (PRINSON-NAZARETH)", href: "https://www.linkedin.com/in/prinson-nazareth/" },
  { label: "LEETCODE (YFOPWWIMMB)", href: "https://leetcode.com/u/yfopwwimmb/" },
  { label: "HACKERRANK (PRINSONROYAL2)", href: "https://www.hackerrank.com/profile/prinsonroyal2" },
  { label: "X / TWITTER (@LEOZODIAC66)", href: "https://x.com/leozodiac66" },
  { label: "EMAIL (PRINSONROYAL1@GMAIL.COM)", href: "mailto:prinsonroyal1@gmail.com" },
] as const;

export function StackPanel() {
  const inStackZone = useArenaStore((s) => s.inStackZone);
  const stackDismissed = useArenaStore((s) => s.stackDismissed);
  const dismissStack = useArenaStore((s) => s.dismissStack);

  const visible = inStackZone && !stackDismissed;

  return (
    <aside
      id="stack-panel"
      aria-hidden={!visible}
      className={`fixed top-[106px] left-3 z-[15] max-h-[calc(100dvh-260px)] overflow-y-auto w-[min(416px,calc(100vw-24px))] rounded-[13px] border border-sky-400/20 bg-slate-950/92 px-[18px] pt-[15px] pb-[14px] text-slate-100 shadow-[0_14px_34px_rgba(15,23,42,0.3)] transition-all duration-200 sm:top-[76px] sm:left-5 sm:max-h-[calc(100dvh-160px)] sm:w-[min(416px,calc(100vw-40px))] ${
        visible
          ? "visible pointer-events-auto translate-y-0 scale-100 opacity-100"
          : "pointer-events-none -translate-y-2 scale-[0.985] opacity-0"
      }`}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2.5">
        <span className="font-mono text-[10px] font-semibold tracking-[0.14em] text-slate-400">
          06 // STACK &amp; PUBLIC PROFILES
        </span>
        <button
          id="stack-close"
          type="button"
          title="Close Stack Card"
          onClick={dismissStack}
          className="cursor-pointer rounded-md px-1.5 py-0.5 text-lg leading-none text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
        >
          &times;
        </button>
      </div>

      <div className="mb-3 flex flex-col gap-1">
        {STACK_ROWS.map((row, rIdx) => (
          <div
            key={rIdx}
            className="flex flex-wrap items-center gap-x-1.5 text-[18px] leading-[1.08] tracking-[0.01em] text-white sm:text-[20px]"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {row.map((tech, idx) => (
              <span key={tech} className="inline-flex items-center gap-1.5">
                <span>{tech}</span>
                {idx < row.length - 1 && <span className="text-sky-400">&middot;</span>}
              </span>
            ))}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-1.5 border-t border-white/12 pt-2.5 font-mono text-[10px] tracking-[0.06em] text-slate-300">
        {PUBLIC_PROFILES.map((item) => (
          <a
            key={item.label}
            href={item.href}
            target={item.href.startsWith("mailto:") ? undefined : "_blank"}
            rel={item.href.startsWith("mailto:") ? undefined : "noopener noreferrer"}
            className="transition-colors hover:text-sky-400"
          >
            {item.label} &#8599;
          </a>
        ))}
      </div>
    </aside>
  );
}
