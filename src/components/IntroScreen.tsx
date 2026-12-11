import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createIntroTruckStage, type IntroTruckStageController } from "../engine/introTruckStage.ts";
import { CUBE_PROJECTS, PRODUCTS } from "../portfolioData.ts";

interface IntroScreenProps {
  ready: boolean;
  phase: "idle" | "diving" | "fading";
  pendingPlay: boolean;
  onPlay: () => void;
}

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

export function IntroScreen({ ready, phase, pendingPlay, onPlay }: IntroScreenProps) {
  const truckCanvas = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<IntroTruckStageController | null>(null);
  const [rightTab, setRightTab] = useState<"projects" | "work">("projects");

  useEffect(() => {
    const el = truckCanvas.current;
    if (!el) return;
    const stage = createIntroTruckStage(el);
    stageRef.current = stage;
    return () => {
      stage.dispose();
      stageRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (phase === "diving" || phase === "fading") {
      stageRef.current?.launchDive();
    }
  }, [phase]);

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    stageRef.current?.setPointerTilt(nx, ny);
  }

  return (
    <section
      className={`intro-screen intro-phase-${phase}`}
      aria-label="PRN Island Portfolio Introduction"
      onPointerMove={handlePointerMove}
      onPointerLeave={() => stageRef.current?.setPointerTilt(0, 0)}
    >
      <header className="intro-topbar">
        <div className="intro-brand">
          <span className="intro-logo">PRN</span>
        </div>
        <div className="intro-status-pill">
          <span className={`intro-ready-dot ${ready ? "is-ready" : ""}`} aria-hidden="true" />
          <span>{ready ? "WORLD READY" : "LOADING STAGE"}</span>
        </div>
      </header>

      <div className="intro-grid">
        <aside className="intro-col intro-col-left">
          <div className="intro-hero-stat">
            <h1 className="intro-name-title">
              PRINSON ROYAL
              <br />
              NAZARETH
            </h1>
            <div className="intro-big-cap">DEVELOPER &amp; CREATIVE BUILDER</div>
          </div>

          <blockquote className="intro-quote-block">
            <p>&ldquo;If I don&apos;t have to do it, I won&apos;t. If I have to do it, I&apos;ll make it quick.&rdquo;</p>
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
            disabled={phase !== "idle" || pendingPlay}
            onClick={onPlay}
            aria-label="Play the PRN Game"
          >
            <span className="intro-play-badge" aria-hidden="true">▶</span>
            <span className="intro-play-text">
              {pendingPlay ? "PREPARING WORLD..." : phase !== "idle" ? "DROPPING IN..." : "PLAY THE PRN GAME"}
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
                onClick={() => setRightTab("projects")}
              >
                PROJECTS
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === "work"}
                className={`intro-tab ${rightTab === "work" ? "is-active" : ""}`}
                onClick={() => setRightTab("work")}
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
