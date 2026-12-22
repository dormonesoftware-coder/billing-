"use client";
import { useSyncExternalStore } from "react";
import { supabase } from "./db";
import type { Key, Lang } from "./i18n";
import type { Table } from "./tables";
import { applyTheme } from "./theme";

/** The owner's own choices. Kept with their login (Supabase user_metadata), so every device signed in to it follows; cached here for a quick, offline start. */
export type Prefs = { names?: Partial<Record<Lang, Partial<Record<Key, string>>>>; hideTop?: boolean; theme?: string; printer?: string /* its Wi-Fi address */; helper?: string /* shop computer running the print helper */;
  tables?: Table[]; payFirst?: boolean /* dine-in billed and printed at once, not at the end */; askName?: boolean /* ask the customer's name for a table order */ };
const KEY = "prefs", NONE: Prefs = {};
let now: Prefs | null = null;
const listeners = new Set<() => void>();
const read = () => (now ??= JSON.parse(localStorage.getItem(KEY) ?? "{}") as Prefs);
function keep(p: Prefs) {
  if (JSON.stringify(p) === JSON.stringify(read())) return;
  now = p; localStorage.setItem(KEY, JSON.stringify(p)); applyTheme(p.theme); listeners.forEach((f) => f());
}
if (typeof document !== "undefined") applyTheme(read().theme); // before the first screen shows, sign-in page included
export const usePrefs = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, read, () => NONE);

export async function loadPrefs() {
  const { data } = await supabase.auth.getUser();
  if (data.user) keep((data.user.user_metadata?.app_prefs as Prefs) ?? {});
}
/** Saves and returns an error message, or nothing when it worked. */
export async function savePrefs(change: Prefs): Promise<string | undefined> {
  const p = { ...read(), ...change };
  const { error } = await supabase.auth.updateUser({ data: { app_prefs: p } });
  if (!error) keep(p); else applyTheme(read().theme); // a colour being tried out goes back
  return error?.message;
}
