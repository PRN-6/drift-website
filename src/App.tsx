import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { startCoastalWorld } from "./engine/startCoastalWorld.ts";
import type { CoastalSocialActive } from "./engine/coastalSocialsPlaza.ts";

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
  const [nearby, setNearby] = useState<IslandView | null>(null);
  const [activeSocial, setActiveSocial] = useState<CoastalSocialActive | null>(null);
  const [activeKeys, setActiveKeys] = useState<InputState>({
    forward: false, backward: false, left: false, right: false, handbrake: false,
  });
  const setTouchInput = useCallback((key: keyof InputState, pressed: boolean) => {
    world.current?.setTouchInput(key, pressed);
  }, []);
  const startWorldEntry = useCallback(() => {
    if (introState !== "idle") return;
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
    if (!view && introState === "done" && world.current) canvas.current?.focus({ preventScroll: true });
  }, [view]);
  useEffect(() => {
    if (introState === "done" && !view) canvas.current?.focus({ preventScroll: true });
  }, [introState, view]);
  useEffect(() => {
    if (introState === "idle" && revealed) {
      function introKey(event: KeyboardEvent) {
        if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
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
        setView(null);
      } else if (event.code === "KeyM") {
        event.preventDefault();
        setView(view === "map" ? null : "map");
      } else if (!view && nearby && (event.code === "KeyE" ||
        (event.code === "Enter" && !(event.target instanceof Element && event.target.closest("button, a"))))) {
        event.preventDefault();
        setView(nearby);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [handlePlay, introState, nearby, revealed, status, view]);

  const entered = introState === "done";

  return (
    <main className={view === "projects" ? "coast viewing-projects" : "coast"}>
      <canvas ref={canvas} tabIndex={0} aria-label="Coastal drive. Use WASD or arrow keys to drive, Space to drift and R to respawn. M opens the island map. E opens a nearby area. Scroll or pinch to zoom." />
      <div className="coast-edge-blur" aria-hidden="true" />
      {status === "ready" && entered && <>
        {view === "projects" ?
          <button type="button" className="project-exit" title="Return to driving (Esc)" aria-label="Leave Projects" onClick={() => setView(null)}>×</button> :
          <button className="map-trigger" type="button" title="Island map (M)" aria-label="Open island map"
            onClick={() => setView("map")}><img src="/folio-env/map.svg" alt="" /><span>Map</span><kbd>M</kbd></button>}
        {nearby && !view && (
          <button
            type="button"
            ref={areaPrompt}
            className="area-prompt"
            aria-label={`Open ${nearby === "map" ? "Island map" : nearby} (Enter)`}
            title="Open (Enter)"
            onClick={() => setView(nearby)}
          >
            <span className="area-prompt-label">{nearby === "map" ? "Map" : nearby}</span>
            <svg className="area-prompt-diamond" width="58" height="58" viewBox="0 0 64 64" fill="none" aria-hidden="true">
              <path fill="#251f2b" d="M32 0 64 32 32 64 0 32Z" />
              <path stroke="#ffffff" strokeWidth="3.2" d="M32 9 55 32 32 55 9 32Z" />
              <path stroke="#ffffff" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" d="M39 23v12H24m6-6-6 6 6 6" />
            </svg>
          </button>
        )}
        {view && view !== "projects" && world.current && <IslandPanel key={view} view={view} player={world.current.player()}
          close={() => setView(null)} travel={site => { world.current?.travel(site); setView(null); }} />}
      </>}
      {status === "ready" && entered && activeSocial && (
        <div className="coast-social-prompt" role="region" aria-label="Active social link">
          <span className="coast-social-tag">{activeSocial.platform}</span>
          <span className="coast-social-handle">{activeSocial.handle}</span>
          <button
            type="button"
            onClick={() => window.open(activeSocial.href, "_blank", "noopener,noreferrer")}
          >
            Open ↗
          </button>
        </div>
      )}
      {status === "ready" && entered && !view && <div className="coast-driving"><DrivingTouchControls activeKeys={activeKeys} setTouchInput={setTouchInput} /></div>}
      {entered && !view && <div className="coast-tools">
          <span className="coast-key-hint">WASD / arrows to drive | Space to drift</span>
          <button type="button" onClick={() => { world.current?.reset(); canvas.current?.focus(); }} aria-label="Respawn car" title="Respawn car (R)">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M4 11a8 8 0 1 1 2.3 6.6M4 5v6h6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>}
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
