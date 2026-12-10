import { useArenaStore } from "../store/useArenaStore.ts";

export function AboutPanel() {
  const inAboutZone = useArenaStore((s) => s.inAboutZone);
  const aboutDismissed = useArenaStore((s) => s.aboutDismissed);
  const aboutSaidHi = useArenaStore((s) => s.aboutSaidHi);
  const dismissAbout = useArenaStore((s) => s.dismissAbout);
  const markSaidHi = useArenaStore((s) => s.markSaidHi);

  const visible = inAboutZone && !aboutDismissed;

  return (
    <aside
      id="about-panel"
      aria-hidden={!visible}
      className={`pill-surface fixed top-[106px] left-3 z-[15] max-h-[calc(100dvh-260px)] overflow-y-auto w-[min(388px,calc(100vw-24px))] rounded-[13px] px-[18px] pt-[15px] pb-[14px] text-[#1f242c] transition-all duration-200 sm:top-[76px] sm:left-5 sm:max-h-[calc(100dvh-160px)] sm:w-[min(388px,calc(100vw-40px))] ${
        visible
          ? "visible pointer-events-auto translate-y-0 scale-100 opacity-100"
          : "pointer-events-none -translate-y-2 scale-[0.985] opacity-0"
      }`}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2.5">
        <span className="font-mono text-[10px] font-medium tracking-[0.14em] text-[#5b6472]">
          PRINSON ROYAL NAZARETH &middot; DEVELOPER &amp; BUILDER
        </span>
        <button
          id="about-close"
          type="button"
          title="Close About Card"
          onClick={dismissAbout}
          className="cursor-pointer rounded-md px-1.5 py-0.5 text-lg leading-none text-slate-500 transition-colors hover:bg-slate-900/10 hover:text-slate-900"
        >
          &times;
        </button>
      </div>

      <h2
        className="mb-2.5 text-[clamp(19px,1.85vw,23.5px)] font-normal leading-[1.03] tracking-[0.005em] text-[#1f242c]"
        style={{ fontFamily: "var(--font-display)" }}
      >
        I LOVE CLEAN CODE, ELEGANT TYPOGRAPHY, MODERN DEVELOPER TOOLING, AND SELF-HOSTED SOFTWARE WHERE YOU OWN YOUR DATA.
      </h2>

      <p className="mb-2 font-mono text-[11px] leading-[1.55] text-[#3b424d]">
        I&apos;m a developer with a deep passion for building clean, performant, and user-focused digital experiences.
      </p>

      <blockquote className="mb-3 font-mono text-[10.5px] italic leading-[1.5] text-[#647080]">
        &ldquo;If I don&apos;t have to do it, I won&apos;t. If I have to do it, I&apos;ll make it quick.&rdquo; &mdash; Houtarou Oreki
      </blockquote>

      <div className="flex flex-col gap-1.5 border-t border-slate-900/12 pt-2.5 font-mono text-[10.5px] tracking-[0.08em] text-[#5b6472]">
        <div className="flex flex-wrap items-center gap-[7px]">
          <span>03 FLAGSHIPS</span>
          <span>&middot;</span>
          <span>09+ REPOS</span>
          <span>&middot;</span>
          <span>11 STACK</span>
          <span>&middot;</span>
          <span>SOUND OFF</span>
          <span>&middot;</span>
          <span className="font-semibold text-[#1f242c] underline underline-offset-[3px]">
            RESUME.PDF &darr;
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-[7px]">
          <button
            id="btn-say-hi"
            type="button"
            onClick={markSaidHi}
            className={`cursor-pointer border-0 bg-transparent p-0 font-mono text-[11px] font-semibold tracking-[0.06em] transition-colors ${
              aboutSaidHi ? "said text-blue-600" : "text-[#1f242c] hover:text-blue-600"
            }`}
          >
            {aboutSaidHi ? "[SAID HI]" : "[SAY HI]"}
          </button>
          <span className="inline-flex items-center gap-1 font-semibold text-[#2c74b3]">
            &#10022; <strong id="sayhi-count" className="text-[#1f242c]">{aboutSaidHi ? "119" : "118"}</strong>
          </span>
          <span className="ml-1 text-[#5b6472]">CHAI &#8599;</span>
        </div>
      </div>
    </aside>
  );
}
