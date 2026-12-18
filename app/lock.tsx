"use client";
import { Lock } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useLang, type Key } from "@/lib/i18n";
import { isCompanyPass, isLocked, isPass, newSecret, saveApp, setOpened, useOpened, useShopApp } from "@/lib/lock";
import { usePrefs } from "@/lib/prefs";
import { Alert, Field, PasswordInput } from "./login";
import { LINKS, NavIcon } from "./ui";

const IDLE = 5 * 60_000;
const MIN = 4;

/** One password box and a button. */
export function AskPass({ label, button, check, onOk, children }: { label: Key; button: Key; check: (p: string) => Promise<boolean>; onOk: () => void; children?: React.ReactNode }) {
  const { t } = useLang();
  const [pw, setPw] = useState(""), [bad, setBad] = useState(false), [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setBad(false);
    const ok = await check(pw);
    setBusy(false); setPw("");
    if (ok) onOk(); else setBad(true);
  }
  return (
    <form className="space-y-4 text-left" onSubmit={go}>
      <Field label={t(label)}>{(id) => <PasswordInput id={id} value={pw} onChange={setPw} autoComplete="off" pin />}</Field>
      {bad && <Alert kind="error">{t("wrongPass")}</Alert>}
      <button className="btn btn-primary w-full" disabled={busy}>{t(busy ? "checking" : button)}</button>
      {children}
    </form>
  );
}

/** Sets the lock password, twice to be sure. The first time, the private pages get their lock. */
function NewPass({ onDone }: { onDone: () => void }) {
  const { t } = useLang();
  const [pw, setPw] = useState(""), [pw2, setPw2] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (pw.trim().length < MIN) return setErr(t("lockMin"));
    if (pw.trim() !== pw2.trim()) return setErr(t("passMismatch"));
    setBusy(true); setErr("");
    const secret = await newSecret(pw);
    const bad = await saveApp((a) => ({ ...a, lock: { ...secret, on: a.lock?.on ?? ["navExpenses", "navStaff", "navHistory", "navReport", "navMenu"] } }));
    setBusy(false);
    if (bad) return setErr(t("notSaved") + (/fetch|network/i.test(bad) ? t("noNet") : bad));
    onDone();
  }
  return (
    <form className="space-y-4 text-left" onSubmit={save}>
      <Field label={t("newLockPass")}>{(id) => <PasswordInput id={id} value={pw} onChange={setPw} autoComplete="off" pin />}</Field>
      <Field label={t("confirmLockPass")}>{(id) => <PasswordInput id={id} value={pw2} onChange={setPw2} autoComplete="off" pin />}</Field>
      {err && <Alert kind="error">{err}</Alert>}
      <button className="btn btn-primary w-full" disabled={busy}>{t("saveLockPass")}</button>
    </form>
  );
}

/** Asks for the lock password. Forgotten: the software company's password lets a new one be set. */
function Unlock({ onOk }: { onOk: () => void }) {
  const { t } = useLang();
  const { lock } = useShopApp();
  const [step, setStep] = useState<"ask" | "company" | "new">("ask");
  const link = (to: "ask" | "company", text: Key) => <button type="button" className="w-full min-h-11 font-semibold text-brand" onClick={() => setStep(to)}>{t(text)}</button>;
  if (step === "new") return <NewPass onDone={onOk} />;
  if (step === "company") return <AskPass key="c" label="companyPass" button="next" check={isCompanyPass} onOk={() => setStep("new")}>{link("ask", "back")}</AskPass>;
  return <AskPass key="a" label="lockPass" button="unlock" check={async (p) => !lock || isPass(p, lock)} onOk={onOk}>{link("company", "forgot")}</AskPass>;
}

/** Stands in front of every page: a locked one asks for the password, each time it is opened. */
export function Gate({ children }: { children: React.ReactNode }) {
  const { lang, t } = useLang();
  const path = usePathname(), app = useShopApp(), opened = useOpened(), names = usePrefs().names?.[lang];
  const key = LINKS.find(([href]) => href === path)?.[1];
  useEffect(() => () => setOpened(null), [path]);
  useEffect(() => { // an opened page left alone locks itself
    if (opened !== path) return;
    let last = Date.now();
    const touch = () => { if (Date.now() - last < IDLE) last = Date.now(); };
    const look = () => { if (Date.now() - last >= IDLE) setOpened(null); };
    const on = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
    on.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    document.addEventListener("visibilitychange", look);
    const timer = setInterval(look, 5000);
    return () => { on.forEach((e) => window.removeEventListener(e, touch)); document.removeEventListener("visibilitychange", look); clearInterval(timer); };
  }, [opened, path]);
  if (!key || !isLocked(app, key) || opened === path) return children;
  return (
    <div className="flex-1 overflow-y-auto grid place-items-center p-4">
      <section key={path} className="card w-full max-w-sm p-6 space-y-5 text-center">
        <span className="mx-auto size-16 rounded-full bg-tint text-brand grid place-items-center"><Lock className="size-8" aria-hidden /></span>
        <div><h1 className="text-xl font-semibold">{names?.[key] || t(key)}</h1><p className="text-stone-600">{t("lockedNote")}</p></div>
        <Unlock onOk={() => setOpened(path)} />
      </section>
    </div>
  );
}

/** Settings: the lock password, and which pages ask for it. */
export function LocksCard() {
  const { lang, t } = useLang();
  const { lock } = useShopApp(), ok = useOpened() === "/settings", names = usePrefs().names?.[lang];
  const [changing, setChanging] = useState(false), [busy, setBusy] = useState<Key | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const saved = () => { setOpened("/settings"); setChanging(false); setMsg({ ok: true, text: t("lockSaved") }); };
  async function flip(k: Key) {
    setBusy(k); setMsg(null);
    const want = !lock!.on.includes(k);
    const bad = await saveApp((a) => ({ ...a, lock: a.lock && { ...a.lock, on: [...a.lock.on.filter((x) => x !== k), ...(want ? [k] : [])] } }));
    setBusy(null);
    if (bad) setMsg({ ok: false, text: t("notSaved") + (/fetch|network/i.test(bad) ? t("noNet") : bad) });
  }
  return (
    <section className="card p-4 space-y-4">
      <div><h2 className="text-lg font-semibold">{t("locks")}</h2><p className="text-stone-600">{t(lock && !ok ? "locksAsk" : "locksNote")}</p></div>
      {!lock ? <NewPass onDone={saved} /> : !ok ? <Unlock onOk={() => setOpened("/settings")} /> : <>
        <div className="divide-y divide-stone-200">
          {LINKS.slice(1).map(([, k]) => {
            const on = lock.on.includes(k);
            return (
              <button key={k} type="button" role="switch" aria-checked={on} disabled={!!busy} onClick={() => flip(k)} className={`w-full min-h-16 flex items-center gap-3 text-left ${busy === k ? "opacity-60" : ""}`}>
                <span className="size-11 shrink-0 rounded-xl bg-tint text-brand grid place-items-center"><NavIcon k={k} size={22} /></span>
                <span className="flex-1 min-w-0"><b className="block font-semibold truncate">{names?.[k] || t(k)}</b><span className="text-sm text-stone-600">{t(on ? "asksPass" : "openToAll")}</span></span>
                <Switch on={on} />
              </button>
            );
          })}
        </div>
        {changing ? <NewPass onDone={saved} /> : <button type="button" className="btn w-full" onClick={() => { setChanging(true); setMsg(null); }}>{t("changeLockPass")}</button>}
      </>}
      {ok && msg && <Alert kind={msg.ok ? "ok" : "error"}>{msg.text}</Alert>}
    </section>
  );
}

export const Switch = ({ on }: { on: boolean }) => (
  <span className={`w-14 h-8 shrink-0 rounded-full p-1 transition ${on ? "bg-brand" : "bg-stone-300"}`} aria-hidden><span className={`block size-6 rounded-full bg-white shadow transition-transform ${on ? "translate-x-6" : ""}`} /></span>
);
