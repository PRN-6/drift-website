import { useEffect, useRef } from "react";
import { subscribeLiveMinimap, useArenaStore, type LiveMinimapSnapshot } from "../store/useArenaStore.ts";
import type { RampDef, ZoneDef } from "../types/arena.ts";

const MAP_SIZE = 172;
const CENTER_U = 8;
const CENTER_V = 16;
const WORLD_SPAN = 112;
const SCALE = MAP_SIZE / WORLD_SPAN;
const PADDOCK_WORLD_HEADING = (-3 * Math.PI) / 4;

const ZONE_SHORT_LABELS: Record<ZoneDef["id"], string> = {
  identity: "NAME",
  paddock: "GARAGE",
  about: "ABOUT",
  ramp: "RAMP",
};

function projectWorld(wx: number, wz: number): { x: number; y: number } {
  const u = (-wx + wz) * Math.SQRT1_2;
  const v = (wx + wz) * Math.SQRT1_2;
  return {
    x: MAP_SIZE * 0.5 + (u - CENTER_U) * SCALE,
    y: MAP_SIZE * 0.5 - (v - CENTER_V) * SCALE,
  };
}

function projectBoxCorners(
  cx: number,
  cz: number,
  heading: number,
  hx: number,
  hz: number
): Array<{ x: number; y: number }> {
  const cosH = Math.cos(heading);
  const sinH = Math.sin(heading);
  const corners = [
    [-hx, -hz],
    [hx, -hz],
    [hx, hz],
    [-hx, hz],
  ] as const;
  return corners.map(([lx, lz]) => {
    const wx = cx + lx * cosH + lz * sinH;
    const wz = cz - lx * sinH + lz * cosH;
    return projectWorld(wx, wz);
  });
}

function drawPolygon(ctx: CanvasRenderingContext2D, pts: Array<{ x: number; y: number }>): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

function headingToScreenAngle(heading: number): number {
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  const du = (-fx + fz) * Math.SQRT1_2;
  const dv = (fx + fz) * Math.SQRT1_2;
  return Math.atan2(-dv, du);
}

function renderRadar(
  canvas: HTMLCanvasElement,
  snap: LiveMinimapSnapshot,
  zones: ZoneDef[],
  ramps: RampDef[],
  activeZoneCode: string
): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetPx = Math.round(MAP_SIZE * dpr);
  if (canvas.width !== targetPx || canvas.height !== targetPx) {
    canvas.width = targetPx;
    canvas.height = targetPx;
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, MAP_SIZE, MAP_SIZE);

  // Subtle architectural studio surface + border grid
  ctx.fillStyle = "#f4f6fa";
  ctx.fillRect(0, 0, MAP_SIZE, MAP_SIZE);

  ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
  ctx.lineWidth = 1;
  for (let g = -60; g <= 80; g += 20) {
    const a = projectWorld(g, -60);
    const b = projectWorld(g, 80);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    const c = projectWorld(-60, g);
    const d = projectWorld(80, g);
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.stroke();
  }

  // Origin ring + spoke routes toward zones
  const originPt = projectWorld(0, 0);
  ctx.save();
  ctx.setLineDash([2.5, 3]);
  ctx.strokeStyle = "rgba(15, 23, 42, 0.14)";
  ctx.lineWidth = 1;
  for (const z of zones) {
    const zPt = projectWorld(z.x, z.z);
    ctx.beginPath();
    ctx.moveTo(originPt.x, originPt.y);
    ctx.lineTo(zPt.x, zPt.y);
    ctx.stroke();
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(originPt.x, originPt.y, 2.5, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(15, 23, 42, 0.28)";
  ctx.fill();

  // Zone silhouettes
  for (const z of zones) {
    const isCurrent = `ZONE ${z.code}` === activeZoneCode;
    if (z.id === "identity") {
      const box = projectBoxCorners(z.x, z.z, PADDOCK_WORLD_HEADING, 11.2, 3.2);
      drawPolygon(ctx, box);
      ctx.fillStyle = isCurrent ? "rgba(15, 23, 42, 0.24)" : "rgba(15, 23, 42, 0.12)";
      ctx.fill();
      ctx.strokeStyle = isCurrent ? "#dc2626" : "rgba(15, 23, 42, 0.35)";
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (z.id === "paddock") {
      const box = projectBoxCorners(z.x, z.z, PADDOCK_WORLD_HEADING, 11.7, 5.0);
      drawPolygon(ctx, box);
      ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
      ctx.fill();
      ctx.strokeStyle = isCurrent ? "#10b981" : "rgba(16, 185, 129, 0.55)";
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Open Bay 01 emerald beacon inside paddock
      const bayX = z.x + -8.625 * Math.cos(PADDOCK_WORLD_HEADING) + -0.15 * Math.sin(PADDOCK_WORLD_HEADING);
      const bayZ = z.z - -8.625 * Math.sin(PADDOCK_WORLD_HEADING) + -0.15 * Math.cos(PADDOCK_WORLD_HEADING);
      const bayPt = projectWorld(bayX, bayZ);
      ctx.beginPath();
      ctx.arc(bayPt.x, bayPt.y, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = "#10b981";
      ctx.fill();
    } else if (z.id === "about") {
      const box = projectBoxCorners(z.x, z.z, PADDOCK_WORLD_HEADING, 13.8, 9.4);
      drawPolygon(ctx, box);
      ctx.fillStyle = isCurrent ? "rgba(59, 130, 246, 0.16)" : "rgba(100, 116, 139, 0.10)";
      ctx.fill();
      ctx.strokeStyle = isCurrent ? "#2563eb" : "rgba(100, 116, 139, 0.40)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // Ramp + landing corridor shapes
  for (const r of ramps) {
    const landingEnd = projectWorld(
      r.x + Math.sin(r.heading) * (r.halfLength + 24),
      r.z + Math.cos(r.heading) * (r.halfLength + 24)
    );
    const lipCenter = projectWorld(
      r.x + Math.sin(r.heading) * r.halfLength,
      r.z + Math.cos(r.heading) * r.halfLength
    );
    ctx.save();
    ctx.setLineDash([2.5, 2.5]);
    ctx.strokeStyle = "rgba(220, 38, 38, 0.45)";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(lipCenter.x, lipCenter.y);
    ctx.lineTo(landingEnd.x, landingEnd.y);
    ctx.stroke();
    ctx.restore();

    const box = projectBoxCorners(r.x, r.z, r.heading, r.halfWidth, r.halfLength);
    drawPolygon(ctx, box);
    ctx.fillStyle = "#1e293b";
    ctx.fill();
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }

  // Numbered zone badges
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "700 8px 'JetBrains Mono', monospace";
  for (const z of zones) {
    const p = projectWorld(z.x, z.z);
    const isCurrent = `ZONE ${z.code}` === activeZoneCode;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = isCurrent ? "#dc2626" : "#0f172a";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.3;
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.fillText(z.code, p.x, p.y + 0.4);
  }

  // Chase AI car diamond marker
  const chasePt = projectWorld(snap.cx, snap.cz);
  if (chasePt.x >= -10 && chasePt.x <= MAP_SIZE + 10 && chasePt.y >= -10 && chasePt.y <= MAP_SIZE + 10) {
    ctx.save();
    ctx.translate(chasePt.x, chasePt.y);
    ctx.rotate(headingToScreenAngle(snap.ch));
    ctx.beginPath();
    ctx.moveTo(5.5, 0);
    ctx.lineTo(-3.5, -3.5);
    ctx.lineTo(-2.0, 0);
    ctx.lineTo(-3.5, 3.5);
    ctx.closePath();
    ctx.fillStyle = "#334155";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  // Player directional chevron (clamped cleanly to border if far out on tarmac)
  const rawPlayerPt = projectWorld(snap.px, snap.pz);
  const pad = 9;
  const px = Math.max(pad, Math.min(MAP_SIZE - pad, rawPlayerPt.x));
  const py = Math.max(pad, Math.min(MAP_SIZE - pad, rawPlayerPt.y));
  const outOfBounds = px !== rawPlayerPt.x || py !== rawPlayerPt.y;
  const pAngle = headingToScreenAngle(snap.ph);

  ctx.save();
  ctx.translate(px, py);

  if (snap.airborne || outOfBounds) {
    ctx.beginPath();
    ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
    ctx.strokeStyle = snap.airborne ? "rgba(220, 38, 38, 0.55)" : "rgba(15, 23, 42, 0.35)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  ctx.rotate(pAngle);

  // Subtle view/heading cone
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(14, -6);
  ctx.lineTo(14, 6);
  ctx.closePath();
  ctx.fillStyle = "rgba(220, 38, 38, 0.14)";
  ctx.fill();

  // Sharp player chevron arrow
  ctx.beginPath();
  ctx.moveTo(7.5, 0);
  ctx.lineTo(-4.5, -4.8);
  ctx.lineTo(-2.2, 0);
  ctx.lineTo(-4.5, 4.8);
  ctx.closePath();
  ctx.fillStyle = "#dc2626";
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

export function MiniMap() {
  const minimapOpen = useArenaStore((s) => s.minimapOpen);
  const toggleMinimap = useArenaStore((s) => s.toggleMinimap);
  const zones = useArenaStore((s) => s.minimapZones);
  const ramps = useArenaStore((s) => s.minimapRamps);
  const zoneCode = useArenaStore((s) => s.zoneCode);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const snapRef = useRef<LiveMinimapSnapshot>({
    px: 0,
    pz: 0,
    ph: 0,
    cx: 0,
    cz: 0,
    ch: 0,
    airborne: false,
  });

  useEffect(() => {
    const unsubscribe = subscribeLiveMinimap((snap) => {
      snapRef.current = snap;
      if (minimapOpen && canvasRef.current) {
        renderRadar(canvasRef.current, snap, zones, ramps, zoneCode);
      }
    });
    if (minimapOpen && canvasRef.current) {
      renderRadar(canvasRef.current, snapRef.current, zones, ramps, zoneCode);
    }
    return unsubscribe;
  }, [minimapOpen, zones, ramps, zoneCode]);

  return (
    <div className="pointer-events-auto relative flex flex-col items-end">
      <button
        id="btn-minimap"
        type="button"
        aria-label={minimapOpen ? "Hide Mini-Map (M)" : "Show Mini-Map (M)"}
        aria-expanded={minimapOpen}
        onClick={toggleMinimap}
        className={`pill-surface flex cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-all duration-150 sm:px-3 sm:py-2 sm:text-xs ${
          minimapOpen
            ? "bg-slate-900 text-white border-slate-900 shadow-[0_6px_18px_rgba(15,23,42,0.22)]"
            : "text-slate-900 hover:bg-white"
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-3.5 w-3.5 shrink-0 fill-none stroke-current"
          strokeWidth={2.1}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
          <line x1="9" x2="9" y1="3" y2="18" />
          <line x1="15" x2="15" y1="6" y2="21" />
        </svg>
        <span>Map</span>
        <span
          className={`hidden font-mono text-[10px] sm:inline ${
            minimapOpen ? "text-slate-300" : "text-slate-400"
          }`}
        >
          M
        </span>
      </button>

      {minimapOpen && (
        <aside
          id="minimap-panel"
          aria-label="Arena Mini-Map"
          className="pill-surface absolute top-full right-0 z-20 mt-2 flex flex-col gap-1.5 rounded-2xl p-2"
        >
          <div className="relative overflow-hidden rounded-xl border border-slate-900/10">
            <canvas
              ref={canvasRef}
              id="minimap-canvas"
              style={{ width: `${MAP_SIZE}px`, height: `${MAP_SIZE}px` }}
              className="block"
            />
            <span className="pointer-events-none absolute top-1.5 left-1.5 rounded bg-white/85 px-1 py-0.5 font-mono text-[8.5px] font-semibold tracking-[0.08em] text-slate-600 shadow-xs">
              RADAR
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1 font-mono text-[9.5px] leading-none">
            {zones.map((z) => {
              const active = `ZONE ${z.code}` === zoneCode;
              return (
                <div
                  key={z.id}
                  className={`flex items-center gap-1 rounded-md px-1.5 py-1 transition-colors ${
                    active ? "bg-slate-900 text-white" : "bg-slate-900/5 text-slate-600"
                  }`}
                >
                  <span
                    className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
                      active ? "bg-red-500" : z.id === "paddock" ? "bg-emerald-500" : "bg-slate-400"
                    }`}
                  />
                  <span className="font-bold">{z.code}</span>
                  <span className="truncate font-medium">{ZONE_SHORT_LABELS[z.id]}</span>
                </div>
              );
            })}
          </div>
        </aside>
      )}
    </div>
  );
}
