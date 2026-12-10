import { useEffect, type ReactNode } from "react";
import { useIsMobileControls } from "../hooks/useIsMobileControls.ts";
import { useArenaStore } from "../store/useArenaStore.ts";
import type { InputState } from "../types/arena.ts";

interface TouchControlButtonProps {
  id: string;
  label: string;
  active: boolean;
  controlKey: keyof InputState;
  onToggle: (key: keyof InputState, pressed: boolean) => void;
  className?: string;
  activeClassName?: string;
  children: ReactNode;
}

function TouchControlButton({
  id,
  label,
  active,
  controlKey,
  onToggle,
  className = "",
  activeClassName = "bg-slate-900 text-white border-slate-900 scale-[0.96]",
  children,
}: TouchControlButtonProps) {
  useEffect(() => {
    return () => onToggle(controlKey, false);
  }, [controlKey, onToggle]);

  const release = () => onToggle(controlKey, false);

  return (
    <button
      id={id}
      type="button"
      aria-label={label}
      aria-pressed={active}
      onPointerDown={(e) => {
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic pointer ids without active capture support
        }
        onToggle(controlKey, true);
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        release();
      }}
      onPointerCancel={(e) => {
        e.preventDefault();
        release();
      }}
      onTouchEnd={(e) => {
        if (e.targetTouches.length === 0) release();
      }}
      onTouchCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
      className={`pill-surface touch-none select-none flex items-center justify-center rounded-2xl transition-all duration-75 ${
        active ? `active ${activeClassName}` : "text-slate-900"
      } ${className}`}
    >
      {children}
    </button>
  );
}

export function MobileControls() {
  const activeKeys = useArenaStore((s) => s.activeKeys);
  const setTouchInput = useArenaStore((s) => s.actions.setTouchInput);

  return <DrivingTouchControls activeKeys={activeKeys} setTouchInput={setTouchInput} />;
}

export function DrivingTouchControls({ activeKeys, setTouchInput }: {
  activeKeys: InputState;
  setTouchInput: (key: keyof InputState, pressed: boolean) => void;
}) {
  if (!useIsMobileControls()) return null;

  return (
    <div
      id="mobile-controls"
      aria-label="Touch Driving Controls"
      className="pointer-events-none flex items-end justify-between gap-2 pb-[env(safe-area-inset-bottom,0px)]"
    >
      {/* Left Thumb: Steering */}
      <div className="pointer-events-auto flex items-end gap-2.5">
        <TouchControlButton
          id="touch-left"
          label="Steer Left"
          controlKey="left"
          active={activeKeys.left}
          onToggle={setTouchInput}
          className="h-[60px] w-[64px]"
        >
          <svg viewBox="0 0 24 24" className="h-7 w-7 fill-none stroke-current" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </TouchControlButton>

        <TouchControlButton
          id="touch-right"
          label="Steer Right"
          controlKey="right"
          active={activeKeys.right}
          onToggle={setTouchInput}
          className="h-[60px] w-[64px]"
        >
          <svg viewBox="0 0 24 24" className="h-7 w-7 fill-none stroke-current" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </TouchControlButton>
      </div>

      {/* Right Thumb: Handbrake Drift + Reverse/Brake + Throttle */}
      <div className="pointer-events-auto flex flex-col items-end gap-2 [@media(max-height:500px)]:flex-row [@media(max-height:500px)]:items-end">
        <TouchControlButton
          id="touch-drift"
          label="Handbrake Drift"
          controlKey="handbrake"
          active={activeKeys.handbrake}
          onToggle={setTouchInput}
          activeClassName="bg-red-600 text-white border-red-600 scale-[0.96] shadow-[0_6px_18px_rgba(220,38,38,0.35)]"
          className="h-10 w-[138px] font-mono text-[11px] font-bold tracking-[0.1em] [@media(max-height:500px)]:h-[56px] [@media(max-height:500px)]:w-[74px]"
        >
          DRIFT
        </TouchControlButton>

        <div className="flex items-end gap-2">
          <TouchControlButton
            id="touch-reverse"
            label="Brake or Reverse"
            controlKey="backward"
            active={activeKeys.backward}
            onToggle={setTouchInput}
            activeClassName="bg-slate-800 text-white border-slate-800 scale-[0.96]"
            className="h-[60px] w-[58px] font-mono text-[11px] font-bold tracking-[0.06em] [@media(max-height:500px)]:h-[56px]"
          >
            REV
          </TouchControlButton>

          <TouchControlButton
            id="touch-gas"
            label="Accelerate"
            controlKey="forward"
            active={activeKeys.forward}
            onToggle={setTouchInput}
            activeClassName="bg-emerald-600 text-white border-emerald-600 scale-[0.96] shadow-[0_6px_18px_rgba(5,150,105,0.32)]"
            className="h-[60px] w-[72px] font-mono text-[12px] font-bold tracking-[0.08em] [@media(max-height:500px)]:h-[56px]"
          >
            GAS
          </TouchControlButton>
        </div>
      </div>
    </div>
  );
}
