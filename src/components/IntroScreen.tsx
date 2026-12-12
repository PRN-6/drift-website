import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import gsap from "gsap";
import { coastalAudio } from "../engine/coastalAudio.ts";
import { createIntroBurst } from "../engine/introBurst.ts";
import { createIntroTruckStage, type IntroTruckStageController } from "../engine/introTruckStage.ts";
import { CUBE_PROJECTS, PRODUCTS } from "../portfolioData.ts";

interface IntroScreenProps {
  status: "loading" | "ready" | "loadError" | "graphicsError";
  progress: number;
  onReveal: () => void;
  phase: "idle" | "diving" | "fading";
  onPlay: () => void;
}

const QUOTE_WORDS =
  "\"If I don't have to do it, I won't. If I have to do it, I'll make it quick.\"".split(" ");

const SOCIAL_BOXES = [
  {
    platform: "GITHUB",
    handle: "@PRN-6",
    href: "https://github.com/PRN-6",
    ticketClass: "ticket-cream",
  },
  {
    platform: "LINKEDIN",
    handle: "in/prinson-nazareth",
    href: "https://www.linkedin.com/in/prinson-nazareth/",
    ticketClass: "ticket-purple",
  },
  {
    platform: "X / TWITTER",
    handle: "@leozodiac66",
    href: "https://x.com/leozodiac66",
    ticketClass: "ticket-mint",
  },
  {
    platform: "LEETCODE",
    handle: "yfopwwimmb",
    href: "https://leetcode.com/u/yfopwwimmb/",
    ticketClass: "ticket-lilac",
  },
  {
    platform: "HACKERRANK",
    handle: "prinsonroyal2",
    href: "https://www.hackerrank.com/profile/prinsonroyal2",
    ticketClass: "ticket-coral",
  },
  {
    platform: "EMAIL",
    handle: "prinsonroyal1@gmail.com",
    href: "mailto:prinsonroyal1@gmail.com",
    ticketClass: "ticket-sky",
  },
] as const;

const PROJECT_ACCENTS = [
  { bg: "#b696ff", ink: "#19122e" },
  { bg: "#ccb6ff", ink: "#19122e" },
  { bg: "#f26b4a", ink: "#240d07" },
  { bg: "#f6e6aa", ink: "#2a220c" },
] as const;

export function IntroScreen({ status, progress, phase, onReveal, onPlay }: IntroScreenProps) {
  const screenRef = useRef<HTMLElement>(null);
  const burstCanvas = useRef<HTMLCanvasElement>(null);
  const truckCanvas = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<IntroTruckStageController | null>(null);
  const [truck, setTruck] = useState<"loading" | "ready" | "error">("loading");
  const [revealed, setRevealed] = useState(false);
  const ready = status === "ready" && truck === "ready";
  const failed = status.endsWith("Error") || truck === "error";
  const percent = ready ? 100 : progress;
  const hasAnimatedTabs = useRef(false);
  const [rightTab, setRightTab] = useState<"projects" | "work">("projects");
  const [muted, setMuted] = useState(() => coastalAudio.isMuted());
  useEffect(() => coastalAudio.subscribe(() => setMuted(coastalAudio.isMuted())), []);

  useEffect(() => {
    const el = truckCanvas.current;
    if (!el) return;
    let stage: IntroTruckStageController;
    try {
      stage = createIntroTruckStage(el);
    } catch {
      setTruck("error");
      return;
    }
    stageRef.current = stage;
    void stage.ready.then(
      () => { if (stageRef.current === stage) setTruck("ready"); },
      () => { if (stageRef.current === stage) setTruck("error"); },
    );
    return () => {
      stage.dispose();
      stageRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (phase === "diving" || phase === "fading") {
      if (screenRef.current) {
        gsap.killTweensOf(screenRef.current.querySelectorAll("*"));
      }
      stageRef.current?.launchDive();
    }
  }, [phase]);

  const percentage = useRef(percent);
  useLayoutEffect(() => { percentage.current = percent; }, [percent]);

  useLayoutEffect(() => {
    const root = screenRef.current;
    const canvas = burstCanvas.current;
    if (!root || !canvas || failed || phase !== "idle") return;
    const draw = createIntroBurst(canvas);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rotation = () => reduced ? 0 : performance.now() * 0.0016;
    const paint = () => draw(percentage.current, rotation(), 0);
    paint();
    if (!ready) {
      gsap.ticker.add(paint);
      return () => gsap.ticker.remove(paint);
    }
    const reveal = () => {
      setRevealed(true);
      onReveal();
    };
    if (reduced) {
      reveal();
      return;
    }
    const ctx = gsap.context(() => {
      const clock = { burst: 0 };
      const opening = gsap.timeline();
      opening.to(clock, {
        burst: 1, duration: 0.87, ease: "power2.inOut",
        onUpdate: () => draw(100, rotation(), clock.burst),
      }, 0)
        .call(reveal)
        .from(".intro-hero-stage", {
          scale: 0.36, rotation: -12, opacity: 0, duration: 0.95,
          ease: "power3.out", clearProps: "transform,opacity",
        }, 0.36)
        .from(".intro-play-btn", {
          y: 22, scale: 0.4, opacity: 0, duration: 0.5,
          ease: "back.out(1.6)", clearProps: "transform,opacity",
        }, 0.8);

      const tl = gsap.timeline({ defaults: { clearProps: "transform,opacity" } });
      tl.from(".intro-topbar > *", {
        y: -14, opacity: 0, duration: 0.42, stagger: 0.06, ease: "power3.out",
      }, 0)
        .from(".intro-name-word", {
          yPercent: 118,
          rotateZ: 1.5,
          opacity: 0,
          duration: 0.58,
          stagger: 0.065,
          ease: "power4.out",
        }, 0.06)
        .from(".intro-col-left .intro-big-cap", {
          y: 10,
          opacity: 0,
          duration: 0.36,
          ease: "power3.out",
        }, 0.16)
        .from(".intro-quote-block", {
          borderLeftColor: "rgba(159, 128, 239, 0)",
          duration: 0.38,
          ease: "power2.out",
          clearProps: "borderLeftColor",
        }, 0.18)
        .from(".intro-quote-word", {
          y: 12,
          opacity: 0,
          duration: 0.34,
          stagger: 0.015,
          ease: "power3.out",
        }, 0.18)
        .from(".intro-quote-block cite", {
          x: -8,
          opacity: 0,
          duration: 0.32,
          ease: "power2.out",
        }, 0.34)
        .from(".intro-socials-wrap .intro-block-title", {
          y: 8,
          opacity: 0,
          duration: 0.28,
          ease: "power2.out",
        }, 0.22)
        .from(".intro-ticket", {
          y: 22,
          scale: 0.92,
          opacity: 0,
          duration: 0.44,
          stagger: 0.045,
          ease: "back.out(1.45)",
        }, 0.25)
        .from(".intro-milestones", {
          y: 10,
          opacity: 0,
          duration: 0.34,
          ease: "power2.out",
        }, 0.46)
        .from(".intro-right-header > *", {
          y: 16,
          opacity: 0,
          duration: 0.4,
          stagger: 0.06,
          ease: "power3.out",
        }, 0.08)
        .from(".intro-detail-card", {
          x: 24,
          opacity: 0,
          duration: 0.44,
          stagger: 0.055,
          ease: "power3.out",
        }, 0.22);
      opening.add(tl, 0.9);
    }, root);

    return () => ctx.revert();
  }, [failed, ready, phase, onReveal]);

  // Cascade right-column details cleanly when toggling between PROJECTS and WORK tabs
  useLayoutEffect(() => {
    if (!hasAnimatedTabs.current) {
      hasAnimatedTabs.current = true;
      return;
    }
    const root = screenRef.current;
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = gsap.context(() => {
      gsap.from(".intro-right-stat > *", {
        y: 12,
        opacity: 0,
        duration: 0.28,
        stagger: 0.03,
        ease: "power3.out",
        clearProps: "transform,opacity",
      });
      gsap.from(".intro-tab-panel .intro-detail-card", {
        y: 16,
        opacity: 0,
        duration: 0.32,
        stagger: 0.045,
        ease: "power3.out",
        clearProps: "transform,opacity",
      });
    }, root);

    return () => ctx.revert();
  }, [rightTab]);

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    stageRef.current?.setPointerTilt(nx, ny);
  }

  return (
    <section
      ref={screenRef}
      className={`intro-screen intro-phase-${phase}`}
      aria-label="PRN Island Portfolio Introduction"
      onPointerMove={handlePointerMove}
      onPointerLeave={() => stageRef.current?.setPointerTilt(0, 0)}
    >
      {failed ? (
        <div className="intro-error" role="alert">
          <p>{status === "graphicsError" ? "Enable WebGL 2 to start the drive." : "The island couldn’t load. Check your connection and try again."}</p>
          <button type="button" onClick={() => location.reload()}>Retry</button>
        </div>
      ) : !revealed && (
        <canvas ref={burstCanvas} className="intro-burst" role="progressbar"
          aria-label="Loading island" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} />
      )}
      <header className="intro-topbar">
        <div className="intro-brand">
          <span className="intro-logo">PRN</span>
        </div>
        <div className="intro-topbar-actions">
          <button
            type="button"
            className={`intro-sound-btn ${muted ? "is-muted" : ""}`}
            onClick={() => coastalAudio.toggleMuted()}
            aria-label={muted ? "Unmute sound" : "Mute sound"}
            aria-pressed={!muted}
            title={muted ? "Unmute sound (N)" : "Mute sound (N)"}
          >
            {muted ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M11 5 6 9H2v6h4l5 4V5Z" />
                <path d="m22 9-6 6M16 9l6 6" />
              </svg>
            ) : (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M11 5 6 9H2v6h4l5 4V5Z" />
                <path d="M15.5 8.5a5 5 0 0 1 0 7" />
              </svg>
            )}
            <span>{muted ? "MUTED" : "SOUND"}</span>
          </button>
          <div className="intro-status-pill">
            <span className={`intro-ready-dot ${ready && revealed ? "is-ready" : ""}`} aria-hidden="true" />
            <span>{ready && revealed ? "WORLD READY" : "LOADING STAGE"}</span>
          </div>
        </div>
      </header>

      <div className="intro-grid" inert={!revealed}>
        <aside className="intro-col intro-col-left">
          <div className="intro-hero-stat">
            <h1 className="intro-name-title" aria-label="PRINSON ROYAL NAZARETH">
              <span className="intro-word-clip">
                <span className="intro-name-word">PRINSON</span>
              </span>{" "}
              <span className="intro-word-clip">
                <span className="intro-name-word">ROYAL</span>
              </span>
              <br />
              <span className="intro-word-clip">
                <span className="intro-name-word">NAZARETH</span>
              </span>
            </h1>
            <div className="intro-big-cap">DEVELOPER &amp; CREATIVE BUILDER</div>
          </div>

          <blockquote className="intro-quote-block">
            <p>
              {QUOTE_WORDS.map((word, idx) => (
                <span key={idx}>
                  <span className="intro-word-clip">
                    <span className="intro-quote-word">{word}</span>
                  </span>
                  {idx < QUOTE_WORDS.length - 1 ? " " : ""}
                </span>
              ))}
            </p>
            <cite>&mdash; Houtarou Oreki</cite>
          </blockquote>

          <div className="intro-socials-wrap">
            <div className="intro-block-title">CONNECT &amp; SOCIALS</div>
            <div className="intro-tickets">
              {SOCIAL_BOXES.map((item) => (
                <a
                  key={item.platform}
                  href={item.href}
                  target={item.href.startsWith("mailto:") ? "_self" : "_blank"}
                  rel="noopener noreferrer"
                  className={`intro-ticket ${item.ticketClass}`}
                >
                  <div className="intro-ticket-top">
                    <strong>{item.platform}</strong>
                    <span className="intro-ticket-arrow" aria-hidden="true">↗</span>
                  </div>
                  <span>{item.handle}</span>
                </a>
              ))}
            </div>
          </div>

          <div className="intro-milestones">
            <span>LOCATION</span>
            <div>
              <b className="chip-mint">PRN-6</b>
              <small>DEVELOPER IN</small>
              <b className="chip-coral">INDIA</b>
            </div>
          </div>
        </aside>

        <div className="intro-center">
          <div className="intro-hero-stage">
            <div className="intro-aura" aria-hidden="true" />
            <canvas ref={truckCanvas} className="intro-truck-canvas" aria-label="#28 Toyota T100 Rally Truck" />
          </div>

          <button
            type="button"
            className="intro-play-btn"
            disabled={phase !== "idle" || !revealed}
            onClick={onPlay}
            aria-label="Play the Game"
          >
            <span className="intro-play-badge" aria-hidden="true">▶</span>
            <span className="intro-play-text">
              {phase !== "idle" ? "DROPPING IN..." : "PLAY THE GAME"}
            </span>
          </button>
        </div>

        <aside className="intro-col intro-col-right">
          <div className="intro-right-header">
            <div className="intro-tabs" role="tablist" aria-label="Projects and Work">
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === "projects"}
                className={`intro-tab ${rightTab === "projects" ? "is-active" : ""}`}
                onClick={() => { coastalAudio.playClick(); setRightTab("projects"); }}
              >
                PROJECTS
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === "work"}
                className={`intro-tab ${rightTab === "work" ? "is-active" : ""}`}
                onClick={() => { coastalAudio.playClick(); setRightTab("work"); }}
              >
                WORK
              </button>
            </div>

            <div className="intro-right-stat">
              <div className="intro-big-num">{rightTab === "projects" ? "04" : "03"}</div>
              <div className="intro-big-cap">
                {rightTab === "projects" ? "SHIPPED PROJECTS" : "WORK & FLAGSHIPS"}
              </div>
            </div>
          </div>

          {rightTab === "projects" ? (
            <div className="intro-tab-panel" role="tabpanel" aria-label="Projects">
              {CUBE_PROJECTS.map((project, idx) => {
                const accent = PROJECT_ACCENTS[idx % PROJECT_ACCENTS.length];
                return (
                  <a
                    key={project.id}
                    href={project.repoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="intro-detail-card"
                  >
                    <div className="intro-card-head">
                      <span className="intro-card-pill" style={{ background: accent.bg, color: accent.ink }}>
                        {project.num} · {project.title}
                      </span>
                      <span className="intro-card-metric">{project.metrics[0]?.[1]}</span>
                    </div>
                    <p className="intro-card-summary">{project.summary}</p>
                    <div className="intro-card-meta">
                      <span>{project.stack.join(" · ")}</span>
                      <span aria-hidden="true">↗</span>
                    </div>
                  </a>
                );
              })}
            </div>
          ) : (
            <div className="intro-tab-panel" role="tabpanel" aria-label="Work Details">
              {PRODUCTS.map((work, idx) => {
                const accent = PROJECT_ACCENTS[idx % PROJECT_ACCENTS.length];
                return (
                  <a
                    key={work.id}
                    href={work.repoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="intro-detail-card is-work"
                  >
                    <div className="intro-card-head">
                      <span className="intro-card-pill" style={{ background: accent.bg, color: accent.ink }}>
                        {work.name}
                      </span>
                      <span className="intro-card-metric">{work.accentBadge}</span>
                    </div>
                    <div className="intro-work-tagline">{work.tagline}</div>
                    <p className="intro-card-summary">{work.summary}</p>
                    <ul className="intro-work-points">
                      {work.highlights.slice(0, 2).map((point) => (
                        <li key={point}>{point}</li>
                      ))}
                    </ul>
                  </a>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
