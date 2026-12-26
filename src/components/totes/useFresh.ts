import { useEffect, useRef } from "react";

const EVERY_MS = 15_000;

/** Several phones, one packing list: look again every few seconds while it's on screen, and on coming back to it. */
export function useFresh(look: () => void, on = true) {
  const latest = useRef(look);
  useEffect(() => {
    latest.current = look;
  });
  useEffect(() => {
    if (!on) return;
    const go = () => document.visibilityState === "visible" && latest.current();
    const timer = setInterval(go, EVERY_MS);
    document.addEventListener("visibilitychange", go);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", go);
    };
  }, [on]);
}
