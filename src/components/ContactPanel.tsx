import { useState, type FormEvent } from "react";
import { useArenaStore } from "../store/useArenaStore.ts";
import type { ContactChannelId } from "../types/arena.ts";

interface ChannelInfo {
  id: ContactChannelId;
  num: string;
  label: string;
  handle: string;
  href: string;
  colorClass: string;
  description: string;
}

const CHANNELS: ChannelInfo[] = [
  {
    id: "email",
    num: "01",
    label: "EMAIL",
    handle: "prinsonroyal1@gmail.com",
    href: "mailto:prinsonroyal1@gmail.com",
    colorClass: "text-sky-600",
    description: "Direct inbox for project inquiries, roles, or quick engineering chats.",
  },
  {
    id: "github",
    num: "02",
    label: "GITHUB",
    handle: "github.com/PRN-6",
    href: "https://github.com/PRN-6",
    colorClass: "text-emerald-600",
    description: "Explore shipped source code, open repositories, and commit history.",
  },
  {
    id: "linkedin",
    num: "03",
    label: "LINKEDIN",
    handle: "in/prinson-nazareth",
    href: "https://www.linkedin.com/in/prinson-nazareth/",
    colorClass: "text-blue-600",
    description: "Connect for full-time opportunities, architecture roles, or collaborations.",
  },
  {
    id: "x",
    num: "04",
    label: "X / TWITTER",
    handle: "@leozodiac66",
    href: "https://x.com/leozodiac66",
    colorClass: "text-red-600",
    description: "Short build logs, UI experiments, and shipping updates.",
  },
];

export function ContactPanel() {
  const inContactZone = useArenaStore((s) => s.inContactZone);
  const contactDismissed = useArenaStore((s) => s.contactDismissed);
  const selectedChannel = useArenaStore((s) => s.selectedContactChannel);
  const pingCount = useArenaStore((s) => s.contactPingCount);
  const selectChannel = useArenaStore((s) => s.selectContactChannel);
  const dismissContact = useArenaStore((s) => s.dismissContact);
  const triggerPing = useArenaStore((s) => s.triggerContactPing);

  const [senderName, setSenderName] = useState("");
  const [messageText, setMessageText] = useState("");
  const [copied, setCopied] = useState(false);

  const visible = inContactZone && !contactDismissed;
  const active = CHANNELS.find((c) => c.id === selectedChannel) ?? CHANNELS[0];

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText("prinsonroyal1@gmail.com");
      setCopied(true);
      triggerPing();
      setTimeout(() => setCopied(false), 1800);
    } catch {
      triggerPing();
    }
  };

  const handleTransmit = (e: FormEvent) => {
    e.preventDefault();
    triggerPing();
    if (senderName.trim() || messageText.trim()) {
      const subject = encodeURIComponent(`Portfolio Signal from ${senderName.trim() || "Visitor"}`);
      const body = encodeURIComponent(messageText.trim() || "Hi Prinson, saw your 3D Drift Portfolio!");
      window.open(`mailto:prinsonroyal1@gmail.com?subject=${subject}&body=${body}`, "_self");
    }
  };

  return (
    <aside
      id="contact-panel"
      aria-hidden={!visible}
      className={`pill-surface fixed top-[106px] left-3 z-[15] max-h-[calc(100dvh-260px)] overflow-y-auto w-[min(400px,calc(100vw-24px))] rounded-[13px] px-[18px] pt-[15px] pb-[14px] text-[#1f242c] transition-all duration-200 sm:top-[76px] sm:left-5 sm:max-h-[calc(100dvh-160px)] sm:w-[min(400px,calc(100vw-40px))] ${
        visible
          ? "visible pointer-events-auto translate-y-0 scale-100 opacity-100"
          : "pointer-events-none -translate-y-2 scale-[0.985] opacity-0"
      }`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.14em] text-sky-600">
          <span className="h-2 w-2 animate-pulse rounded-full bg-sky-500" />
          09 // CONTACT &middot; SIGNAL BEACON
        </span>
        <button
          id="contact-close"
          type="button"
          title="Close Contact Hub"
          onClick={dismissContact}
          className="cursor-pointer rounded-md px-1.5 py-0.5 text-lg leading-none text-slate-500 transition-colors hover:bg-slate-900/10 hover:text-slate-900"
        >
          &times;
        </button>
      </div>

      <div className="mb-2.5 grid grid-cols-4 gap-1">
        {CHANNELS.map((c) => {
          const isSel = c.id === active.id;
          return (
            <button
              key={c.id}
              type="button"
              data-contact-tab={c.id}
              onClick={() => {
                selectChannel(c.id);
                triggerPing();
              }}
              className={`cursor-pointer rounded-lg border px-1.5 py-1.5 font-mono text-[9.5px] font-bold transition-all ${
                isSel
                  ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                  : "border-slate-900/10 bg-white/75 text-slate-600 hover:border-slate-900/25 hover:text-slate-900"
              }`}
            >
              {c.num} &middot; {c.label.split(" ")[0]}
            </button>
          );
        })}
      </div>

      <div className="mb-2.5 rounded-xl border border-slate-900/10 bg-white/70 p-2.5">
        <div className="mb-0.5 flex items-center justify-between gap-2 font-mono text-[9.5px] text-slate-500">
          <span>ACTIVE FREQUENCY &middot; DRIVE ONTO PADS TO TUNE</span>
          <span id="contact-ping-badge" className="font-semibold text-sky-600">
            PING #{pingCount}
          </span>
        </div>
        <div className={`font-sans text-sm font-bold ${active.colorClass}`}>{active.handle}</div>
        <p className="mt-0.5 font-mono text-[10px] leading-[1.45] text-slate-600">{active.description}</p>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <a
            href={active.href}
            target={active.id === "email" ? undefined : "_blank"}
            rel={active.id === "email" ? undefined : "noopener noreferrer"}
            onClick={triggerPing}
            className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-[10px] font-semibold text-white transition-colors hover:bg-sky-600"
          >
            OPEN {active.label} &#8599;
          </a>
          <button
            id="btn-copy-email"
            type="button"
            onClick={handleCopyEmail}
            className="cursor-pointer rounded-lg border border-slate-900/15 bg-white px-2.5 py-1 font-mono text-[10px] font-semibold text-slate-800 transition-colors hover:border-slate-900/35"
          >
            {copied ? "COPIED EMAIL ✓" : "COPY EMAIL"}
          </button>
        </div>
      </div>

      <form onSubmit={handleTransmit} className="space-y-1.5 border-t border-slate-900/10 pt-2.5">
        <div className="font-mono text-[9.5px] font-semibold tracking-[0.08em] text-slate-500">
          QUICK SIGNAL TRANSMITTER
        </div>
        <input
          id="contact-name"
          type="text"
          value={senderName}
          onChange={(e) => setSenderName(e.target.value)}
          placeholder="Your name or handle..."
          className="w-full rounded-lg border border-slate-900/15 bg-white/85 px-2.5 py-1.5 font-mono text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
        />
        <textarea
          id="contact-message"
          rows={2}
          value={messageText}
          onChange={(e) => setMessageText(e.target.value)}
          placeholder="Say hi, pitch an idea, or send a quick note..."
          className="w-full resize-none rounded-lg border border-slate-900/15 bg-white/85 px-2.5 py-1.5 font-mono text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
        />
        <button
          id="btn-transmit-signal"
          type="submit"
          className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 font-mono text-[10.5px] font-bold tracking-[0.08em] text-white transition-colors hover:bg-red-700"
        >
          TRANSMIT SIGNAL &#8599;
        </button>
      </form>
    </aside>
  );
}
