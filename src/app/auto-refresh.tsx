"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const EVERY_MS = 20_000;
const HANDS_OFF_MS = 5_000;

/**
 * Shows what other people changed: about every 20 seconds, and at once when someone comes back to the page.
 * It waits while the screen is being touched, scrolled or typed on, because the list can move and the tap
 * would land on another customer. Text that was typed and parts that were opened stay as they are.
 */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    let refreshed = Date.now();
    let touched = 0;
    const refresh = () => {
      refreshed = Date.now();
      router.refresh();
    };
    const onTouch = () => {
      touched = Date.now();
    };
    const onReturn = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const timer = setInterval(() => {
      const now = Date.now();
      const due = now - refreshed >= EVERY_MS && now - touched >= HANDS_OFF_MS;
      if (due && document.visibilityState === "visible") refresh();
    }, 1_000);
    const touches = ["pointerdown", "keydown", "scroll"] as const;
    for (const name of touches) window.addEventListener(name, onTouch, { capture: true, passive: true });
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      clearInterval(timer);
      for (const name of touches) window.removeEventListener(name, onTouch, { capture: true });
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [router]);
  return null;
}
