"use client";
import { useSyncExternalStore } from "react";
import { supabase } from "./db";
import type { Key } from "./i18n";

export type Secret = { salt: string; hash: string };
/** Shop-wide (shop.app in the database), so a lock holds on every phone and for every login. `logo` is a picture (data:…) or an icon's name. */
export type ShopApp = { lock?: Secret & { on: Key[] }; logo?: string; icons?: Partial<Record<Key, string>> };

// ponytail: the lock is on the screen, not on the database: it keeps counter staff out, not a programmer holding the shop's login. For that, give staff their own login with database rules.
/** The software company's password (icons, forgotten lock). Only its scrambled form is here: this code is public. */
const COMPANY: Secret = { salt: "ebfbcf85f8893e112d6a0277112ea2b0", hash: "9e0b68499ed1522e53c585db94a0ef837734f69e5f4b82447ab4247c2999631f" };

const hex = (b: ArrayBuffer | Uint8Array<ArrayBuffer>) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
async function scramble(pass: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass.trim()), "PBKDF2", false, ["deriveBits"]);
  const bytes = Uint8Array.from(salt.match(/../g) ?? [], (x) => parseInt(x, 16));
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: bytes, iterations: 300_000 }, key, 256));
}
export async function newSecret(pass: string): Promise<Secret> {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await scramble(pass, salt) };
}
export const isPass = async (pass: string, s: Secret) => (await scramble(pass, s.salt)) === s.hash;
export const isCompanyPass = (pass: string) => isPass(pass, COMPANY);

// ---- What the shop chose, cached on this device. ----
const KEY = "shop-app", NONE: ShopApp = {};
let now: ShopApp | null = null;
let open: string | null = null; // the one page opened with the lock password; leaving it locks it again
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());
const listen = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const read = () => (now ??= JSON.parse(localStorage.getItem(KEY) ?? "{}") as ShopApp);
function keep(a: ShopApp) {
  const s = JSON.stringify(a);
  if (s !== localStorage.getItem(KEY)) { now = a; localStorage.setItem(KEY, s); tell(); }
}
/** False on a phone that has never asked the server about locks. */
export const knowsApp = () => localStorage.getItem(KEY) !== null;
export const useShopApp = () => useSyncExternalStore(listen, read, () => NONE);
export const useOpened = () => useSyncExternalStore(listen, () => open, () => null);
export const setOpened = (path: string | null) => { if (open !== path) { open = path; tell(); } };
/** Is this page under lock (opened for now or not)? */
export const isLocked = (a: ShopApp, k: Key) => !!a.lock?.on.includes(k);

export async function loadApp(): Promise<string | undefined> {
  const { data, error } = await supabase.from("shop").select("app").single();
  if (data) keep((data.app as ShopApp) ?? {});
  return error?.message;
}
/** Saves on top of the newest copy, so two phones do not undo each other. Returns an error message, or nothing when it worked. */
export async function saveApp(change: (a: ShopApp) => ShopApp): Promise<string | undefined> {
  const stale = await loadApp();
  if (stale) return stale;
  const a = change(read());
  const { error } = await supabase.from("shop").update({ app: a }).eq("id", 1);
  if (!error) keep(a);
  return error?.message;
}
