import { useEffect, useRef } from "react";
import { HudOverlay } from "./components/HudOverlay.tsx";
import { LoaderOverlay } from "./components/LoaderOverlay.tsx";
import { startArenaEngine } from "./engine/startArenaEngine.ts";

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return startArenaEngine(canvas);
  }, []);

  return (
    <>
      <canvas ref={canvasRef} id="viewport" className="fixed inset-0 block h-full w-full" />
      <LoaderOverlay />
      <HudOverlay />
    </>
  );
}
