import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { startCoastalWorld, type NearbyLocation } from "./engine/startCoastalWorld.ts";
import { coastalAudio } from "./engine/coastalAudio.ts";
import type { CoastalSocialActive } from "./engine/coastalSocialsPlaza.ts";
import { WORKSHOP_EXHIBITS, type WorkshopExhibit } from "./portfolioData.ts";

import { IslandPanel, type IslandView } from "./components/IslandPanel.tsx";
import { IntroScreen } from "./components/IntroScreen.tsx";
import { DrivingTouchControls } from "./components/MobileControls.tsx";
import type { InputState } from "./types/arena.ts";

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const areaPrompt = useRef<HTMLButtonElement>(null);
  const world = useRef<ReturnType<typeof startCoastalWorld> | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "loadError" | "graphicsError">("loading");
  const [introState, setIntroState] = useState<"idle" | "diving" | "fading" | "done">("idle");
  const [progress, setProgress] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const onReveal = useCallback(() => setRevealed(true), []);
  const diveTimers = useRef<number[]>([]);
  const [view, setView] = useState<IslandView | null>(null);
  const [nearby, setNearby] = useState<NearbyLocation | null>(null);
  const [score, setScore] = useState({ blue: 0, red: 0 });
  const [firefliesReleased, setFirefliesReleased] = useState(0);
  const [exhibitHud, setExhibitHud] = useState<{ item: WorkshopExhibit; index: number; total: number }>(() => ({
    item: WORKSHOP_EXHIBITS[0],
    index: 0,
    total: WORKSHOP_EXHIBITS.length,
  }));
  const [copiedCli, setCopiedCli] = useState(false);
  const [activeSocial, setActiveSocial] = useState<CoastalSocialActive | null>(null);
  const activateNearby = useCallback(() => {
    if (nearby === "airfield" || nearby === "fireflies" || nearby === "reefkeys" || nearby === "football") {
      world.current?.activateAttraction(nearby);
    } else if (nearby) {
      coastalAudio.playEnter("open");
      setView(nearby);
    } else if (activeSocial) {
      coastalAudio.playEnter("open");
      window.open(activeSocial.href, "_blank", "noopener,noreferrer");
    }
  }, [activeSocial, nearby]);
  const [activeKeys, setActiveKeys] = useState<InputState>({
    forward: false, backward: false, left: false, right: false, handbrake: false,
  });
  useEffect(() => {
    const unlock = () => coastalAudio.unlock();
    window.addEventListener("pointerdown", unlock, { capture: true, passive: true });
    window.addEventListener("keydown", unlock, { capture: true, passive: true });
    const onHide = () => { if (document.hidden) coastalAudio.silenceDriving(); };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pointerdown", unlock, { capture: true });
      window.removeEventListener("keydown", unlock, { capture: true });
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);
  const setTouchInput = useCallback((key: keyof InputState, pressed: boolean) => {
    world.current?.setTouchInput(key, pressed);
  }, []);
  const startWorldEntry = useCallback(() => {
    if (introState !== "idle") return;
    coastalAudio.playEnter("start");
    setIntroState("diving");
    const tFade = window.setTimeout(() => {
      setIntroState("fading");
      world.current?.enterWorld();
    }, 420);
    const tDone = window.setTimeout(() => {
      setIntroState("done");
      canvas.current?.focus({ preventScroll: true });
    }, 920);
    diveTimers.current.push(tFade, tDone);
  }, [introState]);
  const handlePlay = useCallback(() => {
    if (revealed && status === "ready") startWorldEntry();
  }, [revealed, startWorldEntry, status]);
  useEffect(() => {
    const timers = diveTimers.current;
    const element = canvas.current;
    if (!element) return;
    const frame = requestAnimationFrame(() => {
      try {
        const coast = startCoastalWorld(element, setActiveKeys, setActiveSocial, setNearby, setView, areaPrompt, {
          waitForIntro: true,
          onPitchScore: setScore,
          onFireflyRelease: setFirefliesReleased,
          onExhibitChange(item, index, total) {
            setExhibitHud({ item, index, total });
          },
          onProgress(done, total) {
            // Include the final scene setup step. Nested GLTF requests can grow the total.
            if (world.current === coast) setProgress(prev => Math.max(prev, Math.floor(100 * done / (total + 1))));
          },
        });
        world.current = coast;
        void coast.ready.then(() => {
          if (world.current === coast) setStatus("ready");
        }).catch(cause => {
          console.error("Could not load the island", cause);
          if (world.current === coast) setStatus("loadError");
        });
      } catch (cause) {
        console.error("Could not start the coast", cause);
        setStatus("graphicsError");
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      for (const timer of timers) clearTimeout(timer);
      diveTimers.current = [];
      world.current?.dispose();
      world.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    world.current?.setView(view);
    if (view === "work" || view === "projects") {
      const current = world.current?.workshopInfo();
      if (current) setExhibitHud(current);
      setCopiedCli(false);
    }
    if (!view && introState === "done" && world.current) canvas.current?.focus({ preventScroll: true });
  }, [view]);
  useEffect(() => {
    if (introState === "done" && !view) canvas.current?.focus({ preventScroll: true });
  }, [introState, view]);
  const isEditableTarget = (target: EventTarget | null) =>
    target instanceof HTMLElement && (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");

  useEffect(() => {
    function muteKey(event: KeyboardEvent) {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isEditableTarget(event.target)) return;
      if (event.code === "KeyN") {
        coastalAudio.toggleMuted();
      }
    }
    window.addEventListener("keydown", muteKey);
    return () => window.removeEventListener("keydown", muteKey);
  }, []);

  useEffect(() => {
    if (introState === "idle" && revealed) {
      function introKey(event: KeyboardEvent) {
        if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isEditableTarget(event.target)) return;
        if (event.code === "Enter" && !(event.target instanceof Element && event.target.closest("button, a"))) {
          event.preventDefault();
          handlePlay();
        }
      }
      window.addEventListener("keydown", introKey);
      return () => window.removeEventListener("keydown", introKey);
    }
    if (status !== "ready" || introState !== "done") return;
    function shortcut(event: KeyboardEvent) {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code === "Escape" && view) {
        event.preventDefault();
        coastalAudio.playClick();
        setView(null);
        return;
      }
      if (isEditableTarget(event.target)) return;
      if (event.code === "KeyM") {
        event.preventDefault();
        coastalAudio.playClick();
        setView(view === "map" ? null : "map");
      } else if (!view && (nearby || activeSocial) && (event.code === "KeyE" ||
        (event.code === "Enter" && !(event.target instanceof Element && event.target.closest("button, a"))))) {
        event.preventDefault();
        activateNearby();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [activateNearby, activeSocial, handlePlay, introState, nearby, revealed, status, view]);

  const entered = introState === "done";
  const nearbyAction = nearby === "fireflies" ? "Release a firefly"
    : nearby === "airfield" ? "Launch a plane"
    : nearby === "reefkeys" ? "Play melody"
    : nearby === "football" ? "Reset ball"
    : null;
  const promptVisible = Boolean(!view && (nearby || activeSocial));
  const promptTitle = nearbyAction
    ?? (nearby === "map" ? "Map" : nearby ?? activeSocial?.platform ?? "");
  const promptSub = !nearby && activeSocial ? activeSocial.handle : null;

  const isShowcaseView = view === "projects" || view === "work";

  return (
    <main className={isShowcaseView ? "coast viewing-projects" : view === "controls" ? "coast viewing-controls" : "coast"}>
      <canvas ref={canvas} tabIndex={0} aria-label="Coastal drive. Use WASD or arrow keys to drive, Space to drift and R to respawn. M opens the island map. E opens a nearby area. N toggles sound. Scroll or pinch to zoom." />
      <div className="coast-edge-blur" aria-hidden="true" />
      {status === "ready" && entered && <>
        {!view && nearby === "football" && (
          <output className="pitch-score" aria-label="Football score" aria-live="polite" aria-atomic="true">
            <span className="pitch-blue">Blue <b>{score.blue}</b></span>
            <span className="pitch-red"><b>{score.red}</b> Red</span>
          </output>
        )}
        {isShowcaseView && (
          <>
            <button type="button" className="project-exit" title="Return to driving (Esc)" aria-label={view === "work" ? "Leave Work" : "Leave Projects"} onClick={() => { coastalAudio.playClick(); setView(null); }}>×</button>
            <div className="projects-hud-bar" role="region" aria-label={view === "work" ? "Flagship product controls" : "Active project showcase controls"}>
              <div className="projects-hud-meta">
                <span className="projects-hud-count">
                  {String(exhibitHud.index + 1).padStart(2, "0")} / {String(exhibitHud.total).padStart(2, "0")}
                </span>
                <strong>{exhibitHud.item.title}</strong>
                <span className="projects-hud-tags">{exhibitHud.item.tags.slice(0, 3).join(" · ")}</span>
              </div>
              <div className="projects-hud-actions">
                <button type="button" aria-label="Previous project" onClick={() => { setCopiedCli(false); world.current?.navigateWorkshop(-1); }}>◀</button>
                <button type="button" aria-label="Next project" onClick={() => { setCopiedCli(false); world.current?.navigateWorkshop(1); }}>▶</button>
                {exhibitHud.item.command && (
                  <button
                    type="button"
                    className="projects-hud-cli"
                    title={exhibitHud.item.command}
                    onClick={() => {
                      coastalAudio.playClick();
                      navigator.clipboard?.writeText(exhibitHud.item.command!).catch(() => {});
                      setCopiedCli(true);
                      window.setTimeout(() => setCopiedCli(false), 1600);
                    }}
                  >
                    {copiedCli ? "COPIED ✓" : "COPY CLI"}
                  </button>
                )}
                {exhibitHud.item.github && (
                  <a href={exhibitHud.item.github} target="_blank" rel="noopener noreferrer">
                    REPO ↗
                  </a>
                )}
                {exhibitHud.item.demo && (
                  <a className="is-primary" href={exhibitHud.item.demo} target="_blank" rel="noopener noreferrer">
                    LIVE ↗
                  </a>
                )}
              </div>
            </div>
          </>
        )}
        {promptVisible && (
          <button
            type="button"
            ref={areaPrompt}
            className="area-prompt"
            aria-label={`${nearbyAction ?? (promptSub ? `Open ${promptTitle} (${promptSub})` : `Open ${nearby === "map" ? "Island map" : promptTitle}`)} (Enter)`}
            title={`${nearbyAction ?? "Open"} (E or Enter)`}
            onClick={activateNearby}
          >
            <span className="area-prompt-body">
              <span className="area-prompt-label">{promptTitle}</span>
              {promptSub && <span className="area-prompt-sub">{promptSub}</span>}
            </span>
            <svg className="area-prompt-diamond" width="58" height="58" viewBox="0 0 64 64" fill="none" aria-hidden="true">
              <path fill="#251f2b" d="M32 0 64 32 32 64 0 32Z" />
              <path stroke="#ffffff" strokeWidth="3.2" d="M32 9 55 32 32 55 9 32Z" />
              <path stroke="#ffffff" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" d="M39 23v12H24m6-6-6 6 6 6" />
            </svg>
          </button>
        )}
        {nearby === "fireflies" && !view && <output className="sr-only" aria-live="polite">Fireflies released: {firefliesReleased}</output>}
        {view && !isShowcaseView && world.current && <IslandPanel key={view} view={view} player={world.current.player()}
          close={() => setView(null)} travel={site => { world.current?.travel(site); setView(null); }} />}
      </>}
      {status === "ready" && entered && !view && <div className="coast-driving"><DrivingTouchControls activeKeys={activeKeys} setTouchInput={setTouchInput} /></div>}
      {introState !== "done" && (
        <IntroScreen
          status={status}
          progress={progress}
          onReveal={onReveal}
          phase={introState}
          onPlay={handlePlay}
        />
      )}
    </main>
  );
}
