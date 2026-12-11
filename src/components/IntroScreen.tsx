import { useEffect, useRef, type PointerEvent } from "react";
import { createIntroTruckStage, type IntroTruckStageController } from "../engine/introTruckStage.ts";

interface IntroScreenProps {
  ready: boolean;
  phase: "idle" | "diving" | "fading";
  pendingPlay: boolean;
  onPlay: () => void;
}

const TERRAIN_BARS = [42, 64, 58, 72, 66, 78, 84, 71, 69, 74, 88, 76, 82, 96];
const TELEMETRY_ROWS = [
  [1, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 0],
  [1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
];

const FEATURED_BUILDS = [
  { rank: 1, name: "Drift 3D Island", detail: "Three.js · 60Hz SAT", pct: "96%", color: "#b696ff", ink: "#19122e" },
  { rank: 2, name: "Web66", detail: "AST Code Radar · 48 Files", pct: "84%", color: "#ccb6ff", ink: "#19122e" },
  { rank: 3, name: "Privacy68", detail: "Rust · 42ms Local AI", pct: "72%", color: "#f26b4a", ink: "#240d07" },
  { rank: 4, name: "Code68", detail: "Autonomous AST Agent", pct: "64%", color: "#f6e6aa", ink: "#2a220c" },
];

const ISLAND_STOPS = [
  { label: "Work Bay", dots: 12 },
  { label: "Projects Hub", dots: 11 },
  { label: "Socials Plaza", dots: 10 },
  { label: "About Podium", dots: 9 },
  { label: "Contact Radio", dots: 8 },
];

export function IntroScreen({ ready, phase, pendingPlay, onPlay }: IntroScreenProps) {
  const truckCanvas = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<IntroTruckStageController | null>(null);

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
          <span className="intro-live-dot" aria-hidden="true" />
          <span className="intro-subtitle">LIVE PORTFOLIO // COASTAL RALLY STAGE</span>
        </div>
        <div className="intro-status-pill">
          <span className={`intro-ready-dot ${ready ? "is-ready" : ""}`} aria-hidden="true" />
          <span>{ready ? "WORLD READY" : "LOADING STAGE"}</span>
        </div>
      </header>

      <div className="intro-grid">
        <aside className="intro-col intro-col-left">
          <div className="intro-hero-stat">
            <div className="intro-big-num">593m</div>
            <div className="intro-big-cap">COASTAL RALLY LOOP CIRCUIT</div>
          </div>

          <div className="intro-tickets">
            <div className="intro-ticket ticket-cream">
              <strong>05</strong>
              <span>PORTFOLIO ZONES</span>
            </div>
            <div className="intro-ticket ticket-purple">
              <strong>60 Hz</strong>
              <span>SAT DRIFT PHYSICS</span>
            </div>
            <div className="intro-ticket ticket-mint">
              <strong>06</strong>
              <span>SOCIAL PLAZA PADS</span>
            </div>
            <div className="intro-ticket ticket-lilac">
              <strong>#28</strong>
              <span>TOYOTA T100 RALLY</span>
            </div>
          </div>

          <div className="intro-ticker" aria-hidden="true">
            MUDDY RAMPS · PIT CRATERS · RALLY BUMPS · WORK · PROJECTS · CONTACT · ABOUT
          </div>

          <div className="intro-chart-block">
            <div className="intro-block-title">ELEVATION &amp; MUD INTENSITY</div>
            <div className="intro-bars" aria-hidden="true">
              {TERRAIN_BARS.map((pct, i) => (
                <span key={i} className={i === TERRAIN_BARS.length - 1 ? "is-peak" : ""} style={{ height: `${pct}%` }} />
              ))}
            </div>
          </div>

          <div className="intro-chart-block">
            <div className="intro-block-title">TURBO &amp; SUSPENSION TELEMETRY</div>
            <div className="intro-dots" aria-hidden="true">
              {TELEMETRY_ROWS.map((row, r) => (
                <div key={r} className="intro-dot-row">
                  {row.map((on, c) => (
                    <span key={c} className={on ? "is-on" : ""} />
                  ))}
                </div>
              ))}
            </div>
          </div>

          <div className="intro-milestones">
            <span>MILESTONES</span>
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
            <canvas ref={truckCanvas} className="intro-truck-canvas" aria-label="Rotating #28 Toyota T100 Rally Truck" />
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
          <div className="intro-hero-stat">
            <div className="intro-big-num">04</div>
            <div className="intro-big-cap">RALLY STAGE ATTRACTIONS</div>
          </div>

          <div className="intro-list-block">
            <div className="intro-block-title">FEATURED BUILDS</div>
            <div className="intro-bars-list">
              {FEATURED_BUILDS.map((b) => (
                <div key={b.name} className="intro-hrow">
                  <span className="intro-rank">{b.rank}</span>
                  <div className="intro-hbar-wrap">
                    <div className="intro-hbar" style={{ width: b.pct, background: b.color, color: b.ink }}>
                      <span>{b.name}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="intro-chip-tags">
            <span className="tag-orange">4 MUDDY RAMPS</span>
            <span className="tag-lilac">8 PIT HOLES</span>
            <span className="tag-lavender">3 WHOOP SECTIONS</span>
          </div>

          <div className="intro-list-block">
            <div className="intro-block-title">ISLAND STOPS</div>
            <div className="intro-cities">
              {ISLAND_STOPS.map((stop) => (
                <div key={stop.label} className="intro-city-row">
                  <span>{stop.label}</span>
                  <div className="intro-city-dots" aria-hidden="true">
                    {Array.from({ length: 12 }, (_, idx) => (
                      <i key={idx} className={idx < stop.dots ? "is-lit" : ""} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="intro-infra">
            <div className="intro-block-title">ENGINE METRICS</div>
            <div className="intro-infra-badges">
              <span className="infra-blue">THREE.JS WEBGL2</span>
              <span className="infra-red">CUSTOM GLSL SAND</span>
              <span className="infra-teal">DRACO + FOLIO 3D</span>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
