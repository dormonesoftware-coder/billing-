"use client";
import { Check } from "lucide-react";
import { Food, Logo } from "./ui";
import { useEffect, useId, useState } from "react";
import { SHOP, supabase } from "@/lib/db";
import { native } from "@/lib/native";
import { setLang, useLang, type Key } from "@/lib/i18n";

// Supabase only allows redirects listed in Auth → URL Configuration (site/**).
const back = () => `${location.origin}/`;
export const resetLink = (email: string) => supabase.auth.resetPasswordForEmail(email, { redirectTo: back() });

/** Toggle shows the *other* language, written in that language, so either reader can find it. */
export function LangSwitch({ className = "" }: { className?: string }) {
  const { lang } = useLang();
  return (
    <button type="button" className={`rounded-lg border-2 px-3 py-1 font-bold ${className}`} onClick={() => setLang(lang === "en" ? "mr" : "en")}>
      {lang === "en" ? "मराठी" : "English"}
    </button>
  );
}

/** Brand panel (wide screens) + form card. Every signed-out screen uses it. */
function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const { t } = useLang();
  const features: Key[] = ["f1", "f2", "f3"];
  return (
    <div className="min-h-full flex-1 flex">
      <aside className="hidden lg:flex w-[44%] flex-col justify-between p-12 frame">
        <div className="flex items-center gap-3 text-2xl font-semibold"><Logo light className="size-12" />{SHOP.name}</div>
        <div>
          <div className="flex -space-x-6" aria-hidden><Food id={28} className="w-44" /><Food id={20} className="w-44" /><Food id={11} className="w-44" /></div>
          <h2 className="mt-6 text-4xl font-bold leading-tight">{t("tagline")}</h2>
          <ul className="mt-8 space-y-3 text-lg">
            {features.map((k) => <li key={k} className="flex gap-3"><Check className="size-6 shrink-0 text-accent" aria-hidden />{t(k)}</li>)}
          </ul>
        </div>
        <p className="text-sm text-white/80">© {new Date().getFullYear()} {SHOP.name}</p>
      </aside>

      <section className="flex-1 flex flex-col bg-canvas">
        <div className="flex justify-between items-center p-4">
          <span className="lg:invisible flex items-center gap-2 text-xl font-bold text-brand">
            <Logo className="size-11" />{SHOP.name}</span>
          <LangSwitch className="border-stone-300 bg-white" />
        </div>
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="rise w-full max-w-sm bg-white rounded-2xl border border-stone-200 p-6 sm:p-8 space-y-5">
            <div>
              <h1 className="text-2xl font-bold">{title}</h1>
              <p className="text-stone-500 mt-1">{subtitle}</p>
            </div>
            {children}
          </div>
        </div>
      </section>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
      <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}

export function Field({ label, aside, children }: { label: string; aside?: React.ReactNode; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <div className="flex justify-between items-baseline">
        <label htmlFor={id} className="font-semibold">{label}</label>
        {aside}
      </div>
      {children(id)}
    </div>
  );
}

/** Password box with show/hide and a Caps Lock warning. `pin`: hidden by dots but not a password to the browser, which would offer to fill it in for staff. */
export function PasswordInput({ id, value, onChange, autoComplete, pin = false }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string; pin?: boolean }) {
  const { t } = useLang();
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  return (
    <>
      <div className="relative">
        <input id={id} className={`inp pr-20 ${pin && !show ? "[-webkit-text-security:disc]" : ""}`} type={show || pin ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete={autoComplete} required value={value}
          onChange={(e) => onChange(e.target.value)} onKeyUp={(e) => setCaps(e.getModifierState("CapsLock"))} />
        <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 text-sm font-semibold text-brand"
          aria-pressed={show} onClick={() => setShow(!show)}>
          {show ? t("hide") : t("show")}
        </button>
      </div>
      {caps && <p className="text-sm text-amber-700">{t("capsLock")}</p>}
    </>
  );
}

export function Alert({ kind, children }: { kind: "error" | "ok"; children: React.ReactNode }) {
  return (
    <p role={kind === "error" ? "alert" : "status"}
      className={`rounded-lg p-3 text-sm first-letter:uppercase ${kind === "error" ? "bg-red-50 text-red-700 border border-red-200" : "bg-green-50 text-green-800 border border-green-200"}`}>
      {children}
    </p>
  );
}

const Spinner = () => <span className="inline-block w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" aria-hidden="true" />;

export function Login() {
  const { t } = useLang();
  const [mode, setMode] = useState<"signin" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  // A failed Google sign-in comes back as ?error_description=… (or in the #hash).
  const [err, setErr] = useState(() => {
    const msg = new URLSearchParams(location.search + "&" + location.hash.slice(1)).get("error_description");
    return msg ? `${t("googleFailed")} (${msg})` : "";
  });
  useEffect(() => {
    if (/error_description=/.test(location.search + location.hash)) history.replaceState(null, "", location.pathname);
  }, []);

  const go = (m: typeof mode) => { setMode(m); setErr(""); setSent(false); };

  async function google() {
    setErr("");
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: native() ? `${back()}app-login.html?n=${native()!.startLogin()}` : back() } });
    if (error) setErr(`${t("googleFailed")} (${error.message})`);
  }

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setErr(error.message.includes("Invalid login") ? t("wrongLogin") : error.message);
  }

  async function sendReset(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const { error } = await resetLink(email);
    setBusy(false);
    if (error) setErr(error.message); else setSent(true);
  }

  const emailField = (
    <Field label={t("email")}>
      {(id) => <input id={id} className="inp" type="email" inputMode="email" autoComplete="username" required autoFocus
        placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />}
    </Field>
  );

  if (mode === "forgot") {
    return (
      <AuthLayout title={t("resetTitle")} subtitle={t("resetSub")}>
        {sent ? <Alert kind="ok">{t("linkSent")}</Alert> : (
          <form className="space-y-4" onSubmit={sendReset}>
            {emailField}
            {err && <Alert kind="error">{err}</Alert>}
            <button className="btn btn-primary w-full flex items-center justify-center gap-2" disabled={busy}>
              {busy && <Spinner />}{busy ? t("sending") : t("sendLink")}
            </button>
          </form>
        )}
        <button type="button" className="text-brand font-semibold" onClick={() => go("signin")}>{t("backToLogin")}</button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t("welcomeBack")} subtitle={t("signInSub")}>
      <button type="button" className="btn w-full flex items-center justify-center gap-3" onClick={google}>
        <GoogleIcon />{t("google")}
      </button>
      <div className="flex items-center gap-3 text-sm text-stone-400"><hr className="flex-1" />{t("orEmail")}<hr className="flex-1" /></div>
      <form className="space-y-4" onSubmit={signIn}>
        {emailField}
        <Field label={t("password")}
          aside={<button type="button" className="text-sm font-semibold text-brand" onClick={() => go("forgot")}>{t("forgot")}</button>}>
          {(id) => <PasswordInput id={id} value={password} onChange={setPassword} autoComplete="current-password" />}
        </Field>
        {err && <Alert kind="error">{err}</Alert>}
        <button className="btn btn-primary w-full flex items-center justify-center gap-2" disabled={busy}>
          {busy && <Spinner />}{busy ? t("signingIn") : t("login")}
        </button>
      </form>
      <p className="text-sm text-stone-500 text-center">{t("noAccount")}</p>
    </AuthLayout>
  );
}

/** Shown after opening a "reset password" email link (Supabase has signed the user in for this). */
export function SetPassword({ onDone }: { onDone: () => void }) {
  const { t } = useLang();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return setErr(t("passMin"));
    if (pw !== pw2) return setErr(t("passMismatch"));
    setBusy(true); setErr("");
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) setErr(error.message); else onDone();
  }

  return (
    <AuthLayout title={t("newPassTitle")} subtitle={t("passMin")}>
      <form className="space-y-4" onSubmit={save}>
        <Field label={t("newPass")}>{(id) => <PasswordInput id={id} value={pw} onChange={setPw} autoComplete="new-password" />}</Field>
        <Field label={t("confirmPass")}>{(id) => <PasswordInput id={id} value={pw2} onChange={setPw2} autoComplete="new-password" />}</Field>
        {err && <Alert kind="error">{err}</Alert>}
        <button className="btn btn-primary w-full flex items-center justify-center gap-2" disabled={busy}>
          {busy && <Spinner />}{t("savePass")}
        </button>
      </form>
    </AuthLayout>
  );
}
