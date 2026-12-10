import { useEffect, useState } from "react";

function detectMobileViewport(): boolean {
  if (typeof window === "undefined") return false;
  const isCoarse = window.matchMedia("(pointer: coarse)").matches;
  const isCompact = window.innerWidth < 768 || window.innerHeight < 520;
  return isCoarse || isCompact;
}

export function useIsMobileControls(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(detectMobileViewport);

  useEffect(() => {
    const update = () => setIsMobile(detectMobileViewport());
    const mq = window.matchMedia("(pointer: coarse)");
    window.addEventListener("resize", update);
    mq.addEventListener("change", update);
    return () => {
      window.removeEventListener("resize", update);
      mq.removeEventListener("change", update);
    };
  }, []);

  return isMobile;
}
