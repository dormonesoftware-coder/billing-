"use client";
import { useSyncExternalStore } from "react";

/** Chrome and Edge offer the app for installing soon after it opens; the offer is kept here until the Install button is tapped. */
type Offer = Event & { prompt(): Promise<{ outcome: string }> };
let offer: Offer | null = null;
const watchers = new Set<() => void>();
const set = (o: Offer | null) => { offer = o; watchers.forEach((f) => f()); };
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); set(e as Offer); });
  window.addEventListener("appinstalled", () => set(null));
}

/** A function that installs the app, or null when it is already installed or this browser cannot install it. */
export function useInstall() {
  const o = useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, () => offer, () => null);
  return o && (async () => { set(null); await o.prompt(); }); // an offer works only once; the browser makes a new one if it was refused
}
