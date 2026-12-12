import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { coastalAudio } from "../engine/coastalAudio.ts";
import { destinations, islandAtlas, mapPosition, type Destination } from "../engine/coastalMap.ts";
import { portfolioSites, type PortfolioId } from "../engine/coastalLayout.ts";
import { ABOUT_PROFILE, CODING_PROFILES, STACK_TOOLS } from "../portfolioData.ts";

export type IslandView = PortfolioId | "map";
interface IslandPanelProps {
  view: Exclude<IslandView, "projects" | "work">;
  player: { x: number; z: number; heading: number };
  close: () => void;
  travel: (destination: Destination) => void;
}

function IslandMap({ player, travel }: Pick<IslandPanelProps, "player" | "travel">) {
  const image = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const source = islandAtlas();
    const target = image.current!;
    target.width = source.width;
    target.height = source.height;
    target.getContext("2d")!.drawImage(source, 0, 0);
  }, []);
  return <>
    <div className="island-chart">
      <canvas ref={image} aria-label="Island coastline, rally trails, forest and northwest football pitch" />
      {destinations.map(site => (
        <button type="button" className="island-pin" key={site.id} data-site={site.id} style={mapPosition(site.x, site.z)}
          aria-label={`Travel to ${site.label}`} onClick={() => { coastalAudio.playEnter("travel"); travel(site); }}>
          <span>{site.label}</span>
        </button>
      ))}
      <img className="map-truck" src="/folio-env/player.webp" alt="Your truck"
        style={{ ...mapPosition(player.x, player.z), transform: `translate(-50%, -50%) rotate(${Math.PI / 2 - player.heading}rad)` }} />
    </div>
    <p className="map-help">Select a destination to travel there.</p>
  </>;
}

type ControlsTab = "keyboard" | "touch" | "world";

interface ControlBindingRow {
  groups: readonly (readonly string[])[];
  codes?: readonly string[];
  label: string;
}

const KEYBOARD_ROWS: readonly ControlBindingRow[] = [
  { groups: [["W"], ["↑"]], codes: ["KeyW", "ArrowUp"], label: "Accelerate forward" },
  { groups: [["S"], ["↓"]], codes: ["KeyS", "ArrowDown"], label: "Brake & reverse" },
  { groups: [["A", "D"], ["←", "→"]], codes: ["KeyA", "KeyD", "ArrowLeft", "ArrowRight"], label: "Steer left & right" },
  { groups: [["SPACE"]], codes: ["Space"], label: "Handbrake rally drift" },
  { groups: [["ENTER"], ["E"]], codes: ["Enter", "KeyE"], label: "Interact / open nearby stop" },
  { groups: [["M"]], codes: ["KeyM"], label: "Island map & fast travel" },
  { groups: [["N"]], codes: ["KeyN"], label: "Mute / unmute world sound" },
  { groups: [["R"]], codes: ["KeyR"], label: "Respawn truck & reset props" },
  { groups: [["SCROLL"]], label: "Zoom camera in & out" },
  { groups: [["CLICK 3D"]], label: "Open signs, statue & socials" },
];

const TOUCH_ROWS: readonly ControlBindingRow[] = [
  { groups: [["◀", "▶"]], label: "Steer left / right (left thumb)" },
  { groups: [["GAS"]], label: "Throttle forward (right thumb)" },
  { groups: [["REV"]], label: "Brake & reverse" },
  { groups: [["DRIFT"]], label: "Handbrake slide & rally drift" },
  { groups: [["PINCH"]], label: "Zoom camera view in & out" },
  { groups: [["TAP"]], label: "Tap floating prompt or 3D landmark" },
];

const WORLD_GUIDE_ROWS: readonly ControlBindingRow[] = [
  { groups: [["5 STOPS"]], label: "Work, Projects, About, Contact & Controls" },
  { groups: [["SOCIALS"]], label: "Park on white diamond pads + Enter" },
  { groups: [["LANTERN"]], label: "Release glowing fireflies by the cove" },
  { groups: [["AIRFIELD"]], label: "Launch paper planes at the south cape" },
  { groups: [["XYLOPHONE"]], label: "Drive across reef bars or Enter for melody" },
  { groups: [["PITCH"]], label: "Push the muddy ball; sideline board resets" },
  { groups: [["RALLY LOOP"]], label: "Sand trails, mud bogs & end stunt ramp" },
];

function ControlsSheet({ title, close }: { title: string; close: () => void }) {
  const [tab, setTab] = useState<ControlsTab>(() =>
    typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches ? "touch" : "keyboard"
  );
  const [heldCodes, setHeldCodes] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const onKey = (down: boolean) => (event: KeyboardEvent) => {
      const code = event.code;
      setHeldCodes(prev => {
        if (Boolean(prev[code]) === down) return prev;
        return { ...prev, [code]: down };
      });
    };
    const handleDown = onKey(true);
    const handleUp = onKey(false);
    const clear = () => setHeldCodes({});
    window.addEventListener("keydown", handleDown);
    window.addEventListener("keyup", handleUp);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", handleDown);
      window.removeEventListener("keyup", handleUp);
      window.removeEventListener("blur", clear);
    };
  }, []);

  const rows = tab === "keyboard" ? KEYBOARD_ROWS : tab === "touch" ? TOUCH_ROWS : WORLD_GUIDE_ROWS;

  return (
    <div className="controls-stage-layout">
      <div className="controls-showcase-pane" onClick={close}>
        <div className="controls-showcase-frame" aria-hidden="true">
          <span className="controls-corner tl" />
          <span className="controls-corner tr" />
          <span className="controls-corner bl" />
          <span className="controls-corner br" />
          <div className="controls-live-badge">
            <span className="controls-live-dot" />
            <span>SHRINE CAM // LIVE</span>
          </div>
          <div className="controls-frame-caption">
            <strong>Controls Sanctuary</strong>
            <span>Click view or press Esc to drive</span>
          </div>
        </div>
      </div>

      <section className="controls-card">
        <header className="controls-card-header">
          <div className="controls-title-wrap">
            <span className="controls-eyebrow">#06 PRN RALLY // GUIDE</span>
            <h2 id="island-title">{title}</h2>
          </div>
          <button type="button" className="controls-close-btn" aria-label="Close" onClick={close}>
            &times;
          </button>
        </header>

        <div className="controls-tabs" role="tablist" aria-label="Control categories">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "keyboard"}
            className={tab === "keyboard" ? "is-active" : undefined}
            onClick={() => { coastalAudio.playClick(); setTab("keyboard"); }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="2" y="6" width="20" height="12" rx="2.5" />
              <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
            </svg>
            <span>Keyboard</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "touch"}
            className={tab === "touch" ? "is-active" : undefined}
            onClick={() => { coastalAudio.playClick(); setTab("touch"); }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
              <path d="M11 18h2" />
            </svg>
            <span>Touch</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "world"}
            className={tab === "world" ? "is-active" : undefined}
            onClick={() => { coastalAudio.playClick(); setTab("world"); }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <polygon points="15.8 8.2 13.7 13.7 8.2 15.8 10.3 10.3 15.8 8.2" />
            </svg>
            <span>World</span>
          </button>
        </div>

        <div className="controls-body" role="tabpanel">
          {tab === "touch" && (
            <div className="controls-touch-strip" aria-hidden="true">
              <div>
                <small>LEFT THUMB</small>
                <span>◀ &nbsp; ▶ Steer</span>
              </div>
              <div>
                <small>RIGHT THUMB</small>
                <span>DRIFT · REV · GAS</span>
              </div>
            </div>
          )}

          <ul className="controls-list controls-matrix">
            {rows.map(row => {
              const lit = Boolean(row.codes?.some(c => heldCodes[c]));
              return (
                <li key={row.label} className={lit ? "is-lit" : undefined}>
                  <span className="controls-keycaps">
                    {row.groups.map((keys, gi) => (
                      <span className="controls-key-group" key={gi}>
                        {gi > 0 && <em className="controls-or">or</em>}
                        {keys.map(k => (
                          <kbd key={k}>{k}</kbd>
                        ))}
                      </span>
                    ))}
                  </span>
                  <span className="controls-action">{row.label}</span>
                </li>
              );
            })}
          </ul>
        </div>

        <footer className="controls-card-footer">
          <span>{tab === "keyboard" ? "Try pressing W A S D or Space to test keys live" : tab === "touch" ? "On-screen paddles appear automatically on touch devices" : "Drive up to any landmark and press Enter or click it"}</span>
        </footer>
      </section>
    </div>
  );
}

interface ContactFormState {
  name: string;
  email: string;
  subject: string;
  message: string;
}

type ContactErrors = Partial<Record<keyof ContactFormState, string>>;

function validateContactForm(form: ContactFormState): ContactErrors {
  const next: ContactErrors = {};
  if (!form.name.trim()) next.name = "Enter your name";
  const mail = form.email.trim();
  if (!mail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
    next.email = "Enter a valid email address";
  }
  if (!form.message.trim()) next.message = "Write a short message";
  return next;
}

function buildMailtoHref(form: ContactFormState): string {
  const sender = form.name.trim() || "Visitor";
  const subject = encodeURIComponent(form.subject.trim() || `Message from ${sender} (PRN Island)`);
  const bodyLines = [
    form.message.trim() || "Hi Prinson,",
    "",
    `From: ${sender}${form.email.trim() ? ` <${form.email.trim()}>` : ""}`,
  ];
  return `mailto:${ABOUT_PROFILE.email}?subject=${subject}&body=${encodeURIComponent(bodyLines.join("\n"))}`;
}

function ContactSheet() {
  const [form, setForm] = useState<ContactFormState>({ name: "", email: "", subject: "", message: "" });
  const [errors, setErrors] = useState<ContactErrors>({});
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "fallback">("idle");
  const [statusNote, setStatusNote] = useState("");
  const [copiedEmail, setCopiedEmail] = useState(false);

  const updateField = (field: keyof ContactFormState, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (status === "sent" || status === "fallback") {
      setStatus("idle");
      setStatusNote("");
    }
  };

  const copyEmail = () => {
    coastalAudio.playClick();
    navigator.clipboard?.writeText(ABOUT_PROFILE.email).catch(() => {});
    setCopiedEmail(true);
    window.setTimeout(() => setCopiedEmail(false), 1800);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    coastalAudio.playClick();
    const validation = validateContactForm(form);
    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      return;
    }

    setErrors({});
    setStatus("sending");
    setStatusNote("");

    try {
      const response = await fetch(ABOUT_PROFILE.contactEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          _replyto: form.email.trim(),
          _subject: form.subject.trim() || `Message from ${form.name.trim()} — PRN Island`,
          message: form.message.trim(),
          _template: "table",
        }),
      });
      const payload = (await response.json().catch(() => null)) as { success?: boolean | string; message?: string } | null;
      const accepted = response.ok && payload?.success !== false && payload?.success !== "false";
      if (!accepted) {
        setStatus("fallback");
        setStatusNote(payload?.message || "Direct relay unavailable right now — use Mail App below to send immediately.");
        return;
      }

      setStatus("sent");
      setStatusNote(`Delivered to ${ABOUT_PROFILE.email}. I'll reply soon!`);
      setForm({ name: "", email: "", subject: "", message: "" });
    } catch {
      setStatus("fallback");
      setStatusNote("Network request blocked or offline — click Open in Mail App to send directly.");
    }
  };

  const mailtoHref = buildMailtoHref(form);

  return (
    <div className="contact-sheet">
      <div className="contact-inbox-bar">
        <div>
          <small>DIRECT INBOX</small>
          <strong>{ABOUT_PROFILE.email}</strong>
        </div>
        <button type="button" className="contact-copy-btn" onClick={copyEmail}>
          {copiedEmail ? "COPIED" : "COPY"}
        </button>
      </div>

      <form className="contact-form" noValidate onSubmit={handleSubmit}>
        <div className="contact-field-row">
          <label className="contact-field">
            <span>YOUR NAME *</span>
            <input
              type="text"
              name="name"
              autoComplete="name"
              placeholder="Prinson / Alex"
              value={form.name}
              aria-invalid={Boolean(errors.name)}
              onChange={e => updateField("name", e.target.value)}
            />
            {errors.name && <em className="contact-field-err" role="alert">{errors.name}</em>}
          </label>

          <label className="contact-field">
            <span>YOUR EMAIL *</span>
            <input
              type="email"
              name="email"
              autoComplete="email"
              placeholder="you@domain.com"
              value={form.email}
              aria-invalid={Boolean(errors.email)}
              onChange={e => updateField("email", e.target.value)}
            />
            {errors.email && <em className="contact-field-err" role="alert">{errors.email}</em>}
          </label>
        </div>

        <label className="contact-field">
          <span>SUBJECT</span>
          <input
            type="text"
            name="subject"
            placeholder="Project inquiry, role, or quick hello"
            value={form.subject}
            onChange={e => updateField("subject", e.target.value)}
          />
        </label>

        <label className="contact-field">
          <span>MESSAGE *</span>
          <textarea
            name="message"
            rows={3}
            placeholder="Write your message for Prinson..."
            value={form.message}
            aria-invalid={Boolean(errors.message)}
            onChange={e => updateField("message", e.target.value)}
          />
          {errors.message && <em className="contact-field-err" role="alert">{errors.message}</em>}
        </label>

        {status === "sent" && (
          <div className="contact-status is-sent" role="status">
            <strong>Message sent!</strong> {statusNote}
          </div>
        )}
        {status === "fallback" && (
          <div className="contact-status is-warn" role="status">
            <strong>Could not auto-relay:</strong> {statusNote}
          </div>
        )}

        <div className="contact-actions">
          <button type="submit" className="island-action-btn is-primary" disabled={status === "sending"}>
            {status === "sending" ? "SENDING..." : "SEND MESSAGE ↗"}
          </button>
          <a
            className="island-action-btn"
            href={mailtoHref}
            onClick={() => coastalAudio.playClick()}
          >
            OPEN IN MAIL APP ↗
          </a>
        </div>
      </form>

      <div className="contact-channels-head">
        <small>OTHER CHANNELS</small>
      </div>
      <div className="island-links contact-links-grid">
        {CODING_PROFILES.map(item => (
          <a className="island-link" key={item.id} href={item.href} target={item.id === "email" ? "_self" : "_blank"} rel="noopener noreferrer">
            <span><small>{item.label}</small>{item.handle}</span><span aria-hidden="true">↗</span>
          </a>
        ))}
        <a className="island-link" href={ABOUT_PROFILE.chaiUrl} target="_blank" rel="noopener noreferrer">
          <span><small>SUPPORT</small>Buy Me a Chai</span><span aria-hidden="true">↗</span>
        </a>
        <a className="island-link" href={ABOUT_PROFILE.resumeUrl} download={ABOUT_PROFILE.resumeFilename} target="_blank" rel="noopener noreferrer">
          <span><small>CV / DOCUMENT</small>Download Resume (PDF)</span><span aria-hidden="true">↓</span>
        </a>
      </div>
    </div>
  );
}

export function IslandPanel({ view, player, close, travel }: IslandPanelProps) {
  const modal = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const title = view === "map" ? "Island map" : portfolioSites.find(site => site.id === view)?.label;
  const handleClose = () => {
    coastalAudio.playClick();
    close();
  };
  return (
    <dialog className={`island-dialog island-${view}`} ref={modal} aria-labelledby="island-title"
      onCancel={event => { event.preventDefault(); handleClose(); }}
      onClick={event => { if (event.target === event.currentTarget) handleClose(); }}>
      {view === "controls" ? (
        <ControlsSheet title={title ?? "Controls"} close={handleClose} />
      ) : (
        <section>
          <header>
            <h2 id="island-title">{title}</h2>
            <button type="button" aria-label="Close" onClick={handleClose}>&times;</button>
          </header>
          {view === "map" && <IslandMap player={player} travel={travel} />}
          {view === "about" && <article className="work-summary">
            <h3>{ABOUT_PROFILE.name} — {ABOUT_PROFILE.role}</h3>
            <p className="about-headline">{ABOUT_PROFILE.headline}</p>
            <p>{ABOUT_PROFILE.bio}</p>
            <blockquote className="about-quote">
              “{ABOUT_PROFILE.quote}” <cite>— {ABOUT_PROFILE.quoteAuthor}</cite>
            </blockquote>
            <div className="about-stack-section">
              <small>CORE STACK ({STACK_TOOLS.length})</small>
              <div className="about-stack-grid">
                {STACK_TOOLS.map(tool => (
                  <span className="about-stack-pill" key={tool.title} title={tool.role}>
                    <strong>{tool.title}</strong>
                    <em>{tool.role}</em>
                  </span>
                ))}
              </div>
            </div>
            <div className="about-actions">
              <a className="island-action-btn is-primary" href={ABOUT_PROFILE.resumeUrl} download={ABOUT_PROFILE.resumeFilename} target="_blank" rel="noopener noreferrer">
                RESUME.PDF ↓
              </a>
              <a className="island-action-btn" href={ABOUT_PROFILE.chaiUrl} target="_blank" rel="noopener noreferrer">
                BUY ME A CHAI ↗
              </a>
              <a className="island-action-btn" href="https://github.com/PRN-6" target="_blank" rel="noopener noreferrer">
                GITHUB ↗
              </a>
            </div>
          </article>}
          {view === "contact" && <ContactSheet />}
        </section>
      )}
    </dialog>
  );
}
