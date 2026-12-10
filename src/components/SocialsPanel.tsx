import { useState } from "react";
import { useArenaStore } from "../store/useArenaStore.ts";
import type { SocialId } from "../types/arena.ts";

interface SocialEntry {
  id: SocialId;
  num: string;
  platform: string;
  handle: string;
  category: string;
  summary: string;
  href: string;
  badgeColor: string;
}

const SOCIAL_ITEMS: SocialEntry[] = [
  {
    id: "github",
    num: "01",
    platform: "GITHUB",
    handle: "@PRN-6",
    category: "OPEN SOURCE & REPOS",
    summary: "Shipped flagships, AST visualizers, 3D WebGL tooling, and full-stack builds.",
    href: "https://github.com/PRN-6",
    badgeColor: "text-emerald-600",
  },
  {
    id: "linkedin",
    num: "02",
    platform: "LINKEDIN",
    handle: "prinson-nazareth",
    category: "PROFESSIONAL NETWORK",
    summary: "Career timeline, system engineering experience, and direct connection.",
    href: "https://www.linkedin.com/in/prinson-nazareth/",
    badgeColor: "text-sky-600",
  },
  {
    id: "leetcode",
    num: "03",
    platform: "LEETCODE",
    handle: "yfopwwimmb",
    category: "ALGORITHMS & DSA",
    summary: "Algorithmic problem-solving track across graphs, DP, trees, and strings.",
    href: "https://leetcode.com/u/yfopwwimmb/",
    badgeColor: "text-amber-600",
  },
  {
    id: "hackerrank",
    num: "04",
    platform: "HACKERRANK",
    handle: "prinsonroyal2",
    category: "CODING CHALLENGES",
    summary: "Core Python, SQL, and foundational problem-solving certifications.",
    href: "https://www.hackerrank.com/profile/prinsonroyal2",
    badgeColor: "text-emerald-700",
  },
  {
    id: "x",
    num: "05",
    platform: "X / TWITTER",
    handle: "@leozodiac66",
    category: "BUILD LOGS",
    summary: "Dev updates, UI experiments, clean typography notes, and tech thoughts.",
    href: "https://x.com/leozodiac66",
    badgeColor: "text-sky-500",
  },
  {
    id: "email",
    num: "06",
    platform: "EMAIL",
    handle: "prinsonroyal1@gmail.com",
    category: "DIRECT CONTACT",
    summary: "Fastest direct line for collaborations, engineering roles, or feedback.",
    href: "mailto:prinsonroyal1@gmail.com",
    badgeColor: "text-red-600",
  },
];

export function SocialsPanel() {
  const inSocialsZone = useArenaStore((s) => s.inSocialsZone);
  const socialsDismissed = useArenaStore((s) => s.socialsDismissed);
  const selectedSocialId = useArenaStore((s) => s.selectedSocialId);
  const selectSocial = useArenaStore((s) => s.selectSocial);
  const dismissSocials = useArenaStore((s) => s.dismissSocials);

  const [copiedId, setCopiedId] = useState<SocialId | null>(null);

  const visible = inSocialsZone && !socialsDismissed;
  const active = SOCIAL_ITEMS.find((s) => s.id === selectedSocialId) ?? SOCIAL_ITEMS[0];

  const handleCopyHandle = async (item: SocialEntry) => {
    try {
      await navigator.clipboard.writeText(item.handle);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((curr) => (curr === item.id ? null : curr)), 1600);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  };

  return (
    <aside
      id="socials-panel"
      aria-hidden={!visible}
      className={`pill-surface fixed top-[106px] left-3 z-[15] max-h-[calc(100dvh-260px)] overflow-y-auto w-[min(410px,calc(100vw-24px))] rounded-[13px] px-[18px] pt-[15px] pb-[14px] text-[#1f242c] transition-all duration-200 sm:top-[76px] sm:left-5 sm:max-h-[calc(100dvh-160px)] sm:w-[min(410px,calc(100vw-40px))] ${
        visible
          ? "visible pointer-events-auto translate-y-0 scale-100 opacity-100"
          : "pointer-events-none -translate-y-2 scale-[0.985] opacity-0"
      }`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold tracking-[0.14em] text-emerald-600">
          10 // SOCIALS &middot; CREATOR HUB
        </span>
        <button
          id="socials-close"
          type="button"
          title="Close Socials Hub"
          onClick={dismissSocials}
          className="cursor-pointer rounded-md px-1.5 py-0.5 text-lg leading-none text-slate-500 transition-colors hover:bg-slate-900/10 hover:text-slate-900"
        >
          &times;
        </button>
      </div>

      <div className="mb-3 grid grid-cols-3 gap-1">
        {SOCIAL_ITEMS.map((item) => {
          const isSel = item.id === active.id;
          return (
            <button
              key={item.id}
              type="button"
              data-social-tab={item.id}
              onClick={() => selectSocial(item.id)}
              className={`cursor-pointer rounded-lg border px-2 py-1.5 text-left font-mono text-[9.5px] font-bold transition-all ${
                isSel
                  ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                  : "border-slate-900/10 bg-white/75 text-slate-600 hover:border-slate-900/25 hover:text-slate-900"
              }`}
            >
              {item.num} &middot; {item.platform.split(" ")[0]}
            </button>
          );
        })}
      </div>

      <div className="mb-2.5 rounded-xl border border-slate-900/10 bg-white/75 p-3">
        <div className={`mb-0.5 font-mono text-[9.5px] font-bold tracking-[0.08em] ${active.badgeColor}`}>
          NODE {active.num} &middot; {active.category}
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <h3
            className="text-[26px] font-normal leading-none text-slate-900"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {active.platform}
          </h3>
          <span className="font-mono text-[11px] font-semibold text-slate-600">{active.handle}</span>
        </div>
        <p className="mt-1.5 font-mono text-[10.5px] leading-[1.45] text-slate-600">{active.summary}</p>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <a
            href={active.href}
            target={active.id === "email" ? undefined : "_blank"}
            rel={active.id === "email" ? undefined : "noopener noreferrer"}
            className="rounded-lg bg-slate-900 px-3 py-1.5 font-mono text-[10px] font-semibold text-white transition-colors hover:bg-emerald-600"
          >
            VISIT {active.platform.split(" ")[0]} &#8599;
          </a>
          <button
            id="btn-copy-social"
            type="button"
            onClick={() => handleCopyHandle(active)}
            className="cursor-pointer rounded-lg border border-slate-900/15 bg-white px-2.5 py-1.5 font-mono text-[10px] font-semibold text-slate-800 transition-colors hover:border-slate-900/35"
          >
            {copiedId === active.id ? "COPIED ✓" : "COPY HANDLE"}
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-slate-900/10 pt-2 font-mono text-[10px] text-slate-500">
        <span>Drive near any 3D pylon or click to focus</span>
        <span className="font-semibold text-slate-800">6 NODES</span>
      </div>
    </aside>
  );
}
