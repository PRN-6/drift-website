import { useCallback, useEffect, useRef, useState } from "react";
import { startCoastalWorld } from "./engine/startCoastalWorld.ts";
import type { CoastalSocialActive } from "./engine/coastalSocialsPlaza.ts";

import { DrivingTouchControls } from "./components/MobileControls.tsx";
import type { InputState } from "./types/arena.ts";

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<ReturnType<typeof startCoastalWorld> | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "carError" | "graphicsError">("loading");
  const [activeSocial, setActiveSocial] = useState<CoastalSocialActive | null>(null);
  const [activeKeys, setActiveKeys] = useState<InputState>({
    forward: false, backward: false, left: false, right: false, handbrake: false,
  });
  const setTouchInput = useCallback((key: keyof InputState, pressed: boolean) => {
    world.current?.setTouchInput(key, pressed);
  }, []);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const frame = requestAnimationFrame(() => {
      try {
        const coast = startCoastalWorld(element, setActiveKeys, setActiveSocial);
        world.current = coast;
        void coast.ready.then(() => {
          if (world.current === coast) setStatus("ready");
        }).catch(cause => {
          console.error("Could not load the drift car", cause);
          if (world.current === coast) setStatus("carError");
        });
      } catch (cause) {
        console.error("Could not start the coast", cause);
        setStatus("graphicsError");
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      world.current?.dispose();
      world.current = null;
    };
  }, []);
  return (
    <main className="coast">
      <canvas ref={canvas} tabIndex={0} aria-label="Coastal drive. Use WASD or arrow keys to drive, Space to drift and R to respawn. Scroll or pinch to zoom." />
      {status === "ready" && activeSocial && (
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
      {status === "ready" && <div className="coast-driving"><DrivingTouchControls activeKeys={activeKeys} setTouchInput={setTouchInput} /></div>}
      {status === "graphicsError" ? <p className="coast-tools" role="alert">This landscape needs WebGL 2. Enable hardware acceleration and reload.</p> :
        status === "carError" ? <div className="coast-tools" role="alert">Car failed to load. <button type="button" onClick={() => location.reload()}>Retry</button></div> :
        status === "loading" ? <p className="coast-tools coast-loading" role="status">Loading Rally Truck...</p> :
        <div className="coast-tools">
          <span className="coast-key-hint">WASD / arrows to drive | Space to drift</span>
          <button type="button" onClick={() => { world.current?.reset(); canvas.current?.focus(); }} aria-label="Respawn car" title="Respawn car (R)">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M4 11a8 8 0 1 1 2.3 6.6M4 5v6h6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>}
    </main>
  );
}
