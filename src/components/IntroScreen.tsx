import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import gsap from "gsap";
import { coastalAudio } from "../engine/coastalAudio.ts";
import { createIntroBurst } from "../engine/introBurst.ts";
import { createIntroTruckStage, type IntroTruckStageController } from "../engine/introTruckStage.ts";
import { ABOUT_PROFILE, CODING_PROFILES, PRODUCTS, SHOWCASE_PROJECTS } from "../portfolioData.ts";

interface IntroScreenProps {
  status: "loading" | "ready" | "loadError" | "graphicsError";
  progress: number;
  onReveal: () => void;
  phase: "idle" | "diving" | "fading";
  onPlay: () => void;
}

const QUOTE_WORDS =
  `"${ABOUT_PROFILE.quote}"`.split(" ");

const TICKET_CLASSES: Record<string, string> = {
  github: "ticket-cream",
  linkedin: "ticket-purple",
  x: "ticket-mint",
  leetcode: "ticket-lilac",
  hackerrank: "ticket-coral",
  email: "ticket-sky",
};

const SOCIAL_BOXES = CODING_PROFILES.map((p) => ({
  platform: p.label,
  handle: p.handle,
  href: p.href,
  ticketClass: TICKET_CLASSES[p.id] ?? "ticket-sky",
}));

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
  const [settled, setSettled] = useState(false);
  const ready = status === "ready" && truck === "ready";
  const failed = status.endsWith("Error") || truck === "error";
  const percent = ready ? 100 : progress;
  const hasAnimatedTabs = useRef(false);
  const swipeTrackRef = useRef<HTMLDivElement>(null);
  const targetSlideRef = useRef<0 | 1 | 2 | null>(null);
  const scrollLockTimerRef = useRef<number | null>(null);
  const dragStateRef = useRef<{ active: boolean; startX: number; moved: boolean; startScroll: number }>({
    active: false,
    startX: 0,
    moved: false,
    startScroll: 0,
  });
  const [rightTab, setRightTab] = useState<"projects" | "work">("projects");
  const [mobileSlide, setMobileSlide] = useState<0 | 1 | 2>(0);
  const mobileSlideRef = useRef<0 | 1 | 2>(0);
  mobileSlideRef.current = mobileSlide;
  const [isMobileOnePage, setIsMobileOnePage] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 960px)").matches : false
  );
  const [muted, setMuted] = useState(() => coastalAudio.isMuted());
  useEffect(() => coastalAudio.subscribe(() => setMuted(coastalAudio.isMuted())), []);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 960px)");
    const sync = () => setIsMobileOnePage(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (!isMobileOnePage) return;
    const alignSlide = () => {
      const el = swipeTrackRef.current;
      if (!el || !el.clientWidth) return;
      targetSlideRef.current = null;
      el.scrollTo({ left: mobileSlideRef.current * el.clientWidth, behavior: "auto" });
    };
    window.addEventListener("resize", alignSlide);
    return () => {
      window.removeEventListener("resize", alignSlide);
      if (scrollLockTimerRef.current !== null) {
        window.clearTimeout(scrollLockTimerRef.current);
      }
    };
  }, [isMobileOnePage]);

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
      setSettled(true);
      return;
    }
    setSettled(false);
    const ctx = gsap.context(() => {
      const clock = { burst: 0 };
      const opening = gsap.timeline({
        onComplete: () => setSettled(true),
      });
      opening.to(clock, {
        burst: 1, duration: 0.87, ease: "power2.inOut",
        onUpdate: () => draw(100, rotation(), clock.burst),
      }, 0)
        .call(reveal)
        .from(".intro-hero-stage", {
          scale: 0.36, rotation: -12, opacity: 0, duration: 0.78,
          ease: "power3.out", clearProps: "transform,opacity",
        }, 0.36)
        .from(".intro-play-btn", {
          y: 16, scale: 0.55, opacity: 0, duration: 0.42,
          ease: "back.out(1.45)", clearProps: "transform,opacity",
        }, 0.74);

      const tl = gsap.timeline({ defaults: { clearProps: "transform,opacity" } });
      const addFrom = (selector: string, vars: gsap.TweenVars, at: number) => {
        if (root.querySelector(selector)) tl.from(selector, vars, at);
      };
      addFrom(".intro-topbar > *", {
        y: -12, opacity: 0, duration: 0.36, stagger: 0.05, ease: "power3.out",
      }, 0);
      addFrom(".intro-name-word", {
        yPercent: 112,
        rotateZ: 1.2,
        opacity: 0,
        duration: 0.46,
        stagger: 0.05,
        ease: "power4.out",
      }, 0.04);
      addFrom(".intro-col-left .intro-big-cap", {
        y: 8,
        opacity: 0,
        duration: 0.3,
        ease: "power3.out",
      }, 0.12);
      addFrom(".intro-quote-block", {
        borderLeftColor: "rgba(159, 128, 239, 0)",
        duration: 0.32,
        ease: "power2.out",
        clearProps: "borderLeftColor",
      }, 0.14);
      addFrom(".intro-quote-word", {
        y: 10,
        opacity: 0,
        duration: 0.28,
        stagger: 0.012,
        ease: "power3.out",
      }, 0.14);
      addFrom(".intro-quote-block cite", {
        x: -8,
        opacity: 0,
        duration: 0.26,
        ease: "power2.out",
      }, 0.26);
      addFrom(".intro-socials-wrap .intro-block-title", {
        y: 6,
        opacity: 0,
        duration: 0.24,
        ease: "power2.out",
      }, 0.16);
      addFrom(".intro-ticket", {
        y: 8,
        scale: 0.96,
        opacity: 0,
        duration: 0.32,
        stagger: 0.03,
        ease: "power3.out",
      }, 0.18);
      addFrom(".intro-milestones", {
        y: 8,
        opacity: 0,
        duration: 0.28,
        ease: "power2.out",
      }, 0.34);
      addFrom(".intro-right-header > *", {
        y: 12,
        opacity: 0,
        duration: 0.34,
        stagger: 0.05,
        ease: "power3.out",
      }, 0.06);
      addFrom(".intro-mobile-pager-bar", {
        y: 10,
        opacity: 0,
        duration: 0.3,
        ease: "power3.out",
      }, 0.14);
      addFrom(".intro-detail-card", {
        x: 18,
        opacity: 0,
        duration: 0.34,
        stagger: 0.04,
        ease: "power3.out",
      }, 0.16);
      opening.add(tl, 0.56);
    }, root);

    return () => ctx.revert();
  }, [failed, isMobileOnePage, phase, onReveal, ready]);

  // Cascade right-column details cleanly when toggling between PROJECTS and WORK tabs
  useLayoutEffect(() => {
    if (!hasAnimatedTabs.current) {
      hasAnimatedTabs.current = true;
      return;
    }
    const root = screenRef.current;
    if (!root || isMobileOnePage || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = gsap.context(() => {
      if (root.querySelector(".intro-right-stat > *")) {
        gsap.from(".intro-right-stat > *", {
          y: 12,
          opacity: 0,
          duration: 0.28,
          stagger: 0.03,
          ease: "power3.out",
          clearProps: "transform,opacity",
        });
      }
      if (root.querySelector(".intro-tab-panel .intro-detail-card")) {
        gsap.from(".intro-tab-panel .intro-detail-card", {
          y: 16,
          opacity: 0,
          duration: 0.32,
          stagger: 0.045,
          ease: "power3.out",
          clearProps: "transform,opacity",
        });
      }
    }, root);

    return () => ctx.revert();
  }, [isMobileOnePage, rightTab]);

  function selectMobileSlide(idx: 0 | 1 | 2) {
    targetSlideRef.current = idx;
    if (scrollLockTimerRef.current !== null) {
      window.clearTimeout(scrollLockTimerRef.current);
    }
    scrollLockTimerRef.current = window.setTimeout(() => {
      targetSlideRef.current = null;
      scrollLockTimerRef.current = null;
    }, 550);
    setMobileSlide(idx);
    const el = swipeTrackRef.current;
    if (!el) return;
    el.scrollTo({ left: idx * el.clientWidth, behavior: "smooth" });
  }

  function handleSwipeScroll() {
    const el = swipeTrackRef.current;
    if (!el || !el.clientWidth) return;
    const target = targetSlideRef.current;
    if (target !== null) {
      if (Math.abs(el.scrollLeft - target * el.clientWidth) <= 3) {
        targetSlideRef.current = null;
        if (scrollLockTimerRef.current !== null) {
          window.clearTimeout(scrollLockTimerRef.current);
          scrollLockTimerRef.current = null;
        }
      }
      return;
    }
    const next = Math.max(0, Math.min(2, Math.round(el.scrollLeft / el.clientWidth))) as 0 | 1 | 2;
    setMobileSlide(prev => (prev === next ? prev : next));
  }

  function handleSwipePointerDown(e: PointerEvent<HTMLDivElement>) {
    targetSlideRef.current = null;
    if (e.pointerType !== "mouse") return;
    const el = swipeTrackRef.current;
    if (!el) return;
    dragStateRef.current = { active: true, startX: e.clientX, moved: false, startScroll: el.scrollLeft };
  }

  function handleSwipePointerMove(e: PointerEvent<HTMLDivElement>) {
    const st = dragStateRef.current;
    const el = swipeTrackRef.current;
    if (!st.active || !el) return;
    const dx = e.clientX - st.startX;
    if (Math.abs(dx) > 8) st.moved = true;
    if (st.moved) el.scrollLeft = st.startScroll - dx;
  }

  function handleSwipePointerEnd(e: PointerEvent<HTMLDivElement>) {
    const st = dragStateRef.current;
    const el = swipeTrackRef.current;
    if (!st.active) return;
    st.active = false;
    if (!el || !st.moved) return;
    const dx = e.clientX - st.startX;
    let next = mobileSlide;
    if (dx < -40) next = Math.min(2, mobileSlide + 1) as 0 | 1 | 2;
    else if (dx > 40) next = Math.max(0, mobileSlide - 1) as 0 | 1 | 2;
    selectMobileSlide(next);
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    stageRef.current?.setPointerTilt(nx, ny);
  }

  const bioAndSocials = (
    <>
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
        <cite>&mdash; {ABOUT_PROFILE.quoteAuthor}</cite>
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
        <a
          href={ABOUT_PROFILE.resumeUrl}
          download={ABOUT_PROFILE.resumeFilename}
          target="_blank"
          rel="noopener noreferrer"
          className="intro-resume-link"
        >
          RESUME.PDF ↓
        </a>
        <div>
          <b className="chip-mint">PRN-6</b>
          <small>DEVELOPER IN</small>
          <b className="chip-coral">INDIA</b>
        </div>
      </div>
    </>
  );

  const projectsList = (
    <div className="intro-tab-panel is-scrollable" role="tabpanel" aria-label="Projects">
      {SHOWCASE_PROJECTS.map((project, idx) => {
        const accent = PROJECT_ACCENTS[idx % PROJECT_ACCENTS.length];
        const href = project.demo || project.github || ABOUT_PROFILE.siteUrl;
        return (
          <a
            key={project.id}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="intro-detail-card"
          >
            <div className="intro-card-head">
              <span className="intro-card-pill" style={{ background: accent.bg, color: accent.ink }}>
                {project.num} · {project.title}
              </span>
              <span className="intro-card-metric">{project.demo ? "LIVE SITE" : "SOURCE"}</span>
            </div>
            <p className="intro-card-summary">{project.tagline}</p>
            <div className="intro-card-meta">
              <span>{project.tags.slice(0, 3).join(" · ")}</span>
              <span aria-hidden="true">↗</span>
            </div>
          </a>
        );
      })}
    </div>
  );

  const workList = (
    <div className="intro-tab-panel" role="tabpanel" aria-label="Work Details">
      {PRODUCTS.map((work, idx) => {
        const accent = PROJECT_ACCENTS[idx % PROJECT_ACCENTS.length];
        return (
          <a
            key={work.id}
            href={work.demo || work.github}
            target="_blank"
            rel="noopener noreferrer"
            className="intro-detail-card is-work"
          >
            <div className="intro-card-head">
              <span className="intro-card-pill" style={{ background: accent.bg, color: accent.ink }}>
                {work.number} · {work.name}
              </span>
              <span className="intro-card-metric">{work.accentBadge}</span>
            </div>
            <div className="intro-work-tagline">{work.category.toUpperCase()}</div>
            <p className="intro-card-summary">{work.summary}</p>
            <div className="intro-card-meta">
              <span>$ {work.command}</span>
              <span aria-hidden="true">↗</span>
            </div>
          </a>
        );
      })}
    </div>
  );

  return (
    <section
      ref={screenRef}
      className={`intro-screen intro-phase-${phase}${isMobileOnePage ? " is-mobile-onepage" : ""}${settled ? " is-settled" : ""}`}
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

      {isMobileOnePage ? (
        <div className="intro-mobile-onepage" inert={!revealed}>
          <div className="intro-hero-stage">
            <div className="intro-aura" aria-hidden="true" />
            <canvas ref={truckCanvas} className="intro-truck-canvas" aria-label="#06 PRN Custom T100 Rally Truck" />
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
              {phase !== "idle" ? "DROPPING IN..." : "PLAY THE 3D GAME"}
            </span>
          </button>

          <div className="intro-mobile-pager-bar">
            <div className="intro-mobile-tabs" role="tablist" aria-label="Intro sections">
              {([
                [0, "PROFILE"],
                [1, `PROJECTS (${String(SHOWCASE_PROJECTS.length).padStart(2, "0")})`],
                [2, `WORK (${String(PRODUCTS.length).padStart(2, "0")})`],
              ] as const).map(([idx, label]) => (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={mobileSlide === idx}
                  className={`intro-mobile-tab ${mobileSlide === idx ? "is-active" : ""}`}
                  onClick={() => { coastalAudio.playClick(); selectMobileSlide(idx); }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="intro-mobile-dots" aria-hidden="true">
              {([0, 1, 2] as const).map((idx) => (
                <span key={idx} className={mobileSlide === idx ? "is-active" : undefined} />
              ))}
            </div>
          </div>

          <div
            ref={swipeTrackRef}
            className="intro-mobile-swipe"
            aria-label="Swipe left or right to switch sections"
            onScroll={handleSwipeScroll}
            onPointerDown={handleSwipePointerDown}
            onPointerMove={handleSwipePointerMove}
            onPointerUp={handleSwipePointerEnd}
            onPointerCancel={handleSwipePointerEnd}
          >
            <div className="intro-mobile-slide intro-col-left">{bioAndSocials}</div>
            <div className="intro-mobile-slide">
              <div className="intro-mobile-slide-head">
                <span className="intro-big-num">{String(SHOWCASE_PROJECTS.length).padStart(2, "0")}</span>
                <span className="intro-big-cap">ARCHIVED PROJECTS</span>
              </div>
              {projectsList}
            </div>
            <div className="intro-mobile-slide">
              <div className="intro-mobile-slide-head">
                <span className="intro-big-num">{String(PRODUCTS.length).padStart(2, "0")}</span>
                <span className="intro-big-cap">FLAGSHIP RELEASES</span>
              </div>
              {workList}
            </div>
          </div>
        </div>
      ) : (
        <div className="intro-grid" inert={!revealed}>
          <aside className="intro-col intro-col-left">{bioAndSocials}</aside>

          <div className="intro-center">
            <div className="intro-hero-stage">
              <div className="intro-aura" aria-hidden="true" />
              <canvas ref={truckCanvas} className="intro-truck-canvas" aria-label="#06 PRN Custom T100 Rally Truck" />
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
                <div className="intro-big-num">
                  {rightTab === "projects"
                    ? String(SHOWCASE_PROJECTS.length).padStart(2, "0")
                    : String(PRODUCTS.length).padStart(2, "0")}
                </div>
                <div className="intro-big-cap">
                  {rightTab === "projects" ? "ARCHIVED PROJECTS" : "FLAGSHIP RELEASES"}
                </div>
              </div>
            </div>

            {rightTab === "projects" ? projectsList : workList}
          </aside>
        </div>
      )}
    </section>
  );
}
