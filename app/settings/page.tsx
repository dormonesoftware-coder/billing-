"use client";
import { Check, Palette } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { GSTIN_RE, type Shop } from "@/lib/bill";
import { SHOP, saveShop, supabase } from "@/lib/db";
import { useLang, type Key } from "@/lib/i18n";
import { useInstall } from "@/lib/install";
import { APP_FILE, APP_VERSION, isAndroid, native } from "@/lib/native";
import { isCompanyPass, saveApp, useShopApp } from "@/lib/lock";
import { savePrefs, usePrefs } from "@/lib/prefs";
import { THEMES, applyTheme, shades } from "@/lib/theme";
import { Alert, Field, PasswordInput, resetLink } from "../login";
import { OrderCard } from "../order";
import { PrinterCard } from "../printer";
import { TablesCard } from "../tables";
import { ICONS } from "../icons";
import { AskPass, LocksCard, Switch } from "../lock";
import { LINKS, Logo, NavIcon } from "../ui";

const useWhy = () => { const { t } = useLang(); return (m: string) => t("notSaved") + (/fetch|network/i.test(m) ? t("noNet") : m); };

export default function Settings() {
  const { lang, t } = useLang();
  const install = useInstall();
  const router = useRouter();
  const [wantGst, setWantGst] = useState(false); // GST On was tapped but the GSTIN is missing
  const [shopRev, setShopRev] = useState(0);     // bumped when shop details are saved, so the switch re-reads them
  const [apk, setApk] = useState<"" | "install" | "update">(""); // our Android app: missing, or older than the newest
  useEffect(() => { Promise.resolve().then(() => setApk(native() ? (native()!.version() < APP_VERSION ? "update" : "") : isAndroid() ? "install" : "")); }, []);
  return (
    <div className="flex-1 py-4 px-[max(0.75rem,calc(50%-23.25rem))] overflow-y-auto space-y-4 w-full">
      <h1 className="text-xl font-semibold">{t("navSettings")}</h1>
      {apk && (
        <div className="card p-4 space-y-3 border-2 border-brand">
          <div><h2 className="text-lg font-semibold">{t(apk === "update" ? "apkUpdate" : "apkTitle")}</h2><p className="text-stone-600">{t("apkNote")}</p></div>
          <a className="btn btn-primary flex items-center justify-center w-full min-h-16 text-xl" href={APP_FILE}>{t("apkGet")}</a>
          <ol className="list-decimal pl-6 space-y-1"><li>{t("apkStep1")}</li><li>{t("apkStep2")}</li><li>{t("apkStep3")}</li></ol>
        </div>
      )}
      <NamesCard key={lang} />
      <IconsCard />
      <LocksCard />
      <ThemeCard />
      <OrderCard />
      <TopSwitch />
      <PasswordCard />
      <PrinterCard />
      <TablesCard />
      <GstSwitch key={shopRev} onNeedGstin={() => setWantGst(true)} />
      <ShopForm wantGst={wantGst} onSaved={() => { setWantGst(false); setShopRev((n) => n + 1); }} />
      {install && !apk && (
        <div className="card p-4 flex flex-wrap items-center gap-3">
          <span className="flex-1 min-w-52"><b className="block text-lg font-semibold">{t("installApp")}</b>{t("installNote")}</span>
          <button className="btn btn-primary flex-1 sm:flex-none" onClick={install}>{t("installNow")}</button>
        </div>
      )}
      <button className="btn w-full text-brand" onClick={() => { router.replace("/"); supabase.auth.signOut(); }}>{t("logout")}</button>
    </div>
  );
}

/** The hotel's name and the words under the menu icons, in the language on screen. An empty box gives the original word back. */
function NamesCard() {
  const { lang, t } = useLang();
  const prefs = usePrefs(), why = useWhy();
  const [shop, setShop] = useState(SHOP.name);
  const [names, setNames] = useState<Partial<Record<Key, string>>>(prefs.names?.[lang] ?? {});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const clean = Object.fromEntries(Object.entries(names).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    const name = shop.trim();
    const err = (name && name !== SHOP.name ? await saveShop({ ...SHOP, name }) : undefined) ?? await savePrefs({ names: { ...prefs.names, [lang]: clean } });
    setBusy(false);
    setMsg(err ? { ok: false, text: why(err) } : { ok: true, text: t("saved") });
  }
  return (
    <form className="card p-4 space-y-4" onSubmit={save}>
      <div><h2 className="text-lg font-semibold">{t("names")}</h2><p className="text-stone-600">{t("namesNote")}</p></div>
      <Field label={t("shopName")}>{(id) => <input id={id} className="inp" required maxLength={40} value={shop} onChange={(e) => setShop(e.target.value)} />}</Field>
      <div className="grid sm:grid-cols-2 gap-3">
        {LINKS.filter(([, k]) => k !== "navSettings").map(([, k]) => (
          <label key={k} className="flex items-center gap-3">
            <span className="size-12 shrink-0 rounded-2xl bg-tint text-brand grid place-items-center"><NavIcon k={k} size={24} /></span>
            <input className="inp" maxLength={14} aria-label={t(k)} placeholder={t(k)} value={names[k] ?? ""} onChange={(e) => setNames({ ...names, [k]: e.target.value })} />
          </label>
        ))}
      </div>
      {msg && <Alert kind={msg.ok ? "ok" : "error"}>{msg.text}</Alert>}
      <button className="btn btn-primary w-full sm:w-auto sm:px-10" disabled={busy}>{t("save")}</button>
    </form>
  );
}

/** A photo of any size as a small square, on white so a see-through logo shows on the dark menu. */
async function squarePicture(file: File) {
  const pic = await createImageBitmap(file), c = document.createElement("canvas"), n = (c.width = c.height = 192), k = n / Math.max(pic.width, pic.height);
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, n, n); g.imageSmoothingQuality = "high";
  g.drawImage(pic, (n - pic.width * k) / 2, (n - pic.height * k) / 2, pic.width * k, pic.height * k);
  return c.toDataURL("image/jpeg", 0.9);
}

/** The shop's logo and the menu icons. Only the software company's password opens it. */
function IconsCard() {
  const { lang, t } = useLang();
  const app = useShopApp(), names = usePrefs().names?.[lang], why = useWhy();
  const [ok, setOk] = useState(false), [slot, setSlot] = useState<Key | "logo">("logo"), [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const logo = slot === "logo", now = logo ? app.logo : app.icons?.[slot];
  async function put(v: string | undefined) {
    setBusy(true); setMsg(null);
    const e = await saveApp((a) => (logo ? { ...a, logo: v } : { ...a, icons: { ...a.icons, [slot]: v } }));
    setBusy(false);
    setMsg(e ? { ok: false, text: why(e) } : { ok: true, text: t("saved") });
  }
  async function upload(f: File | undefined) {
    if (!f) return;
    const pic = await squarePicture(f).catch(() => null);
    if (pic) put(pic); else setMsg({ ok: false, text: t("badPicture") });
  }
  const tile = (on: boolean) => `rounded-2xl border transition active:scale-95 ${on ? "border-brand ring-1 ring-brand bg-tint text-brand" : "border-stone-200 text-stone-700"}`;
  return (
    <details className="card overflow-hidden">
      <summary className="p-4 cursor-pointer text-lg font-semibold">{t("changeIcons")}</summary>
      <div className="px-4 pb-4 space-y-4">
        {!ok ? <><p className="text-stone-600">{t("companyNote")}</p><AskPass label="companyPass" button="unlock" check={isCompanyPass} onOk={() => setOk(true)} /></> : <>
          <p className="text-stone-600">{t("iconsNote")}</p>
          <div className="grid grid-cols-4 sm:grid-cols-7 gap-2" role="group" aria-label={t("changeIcons")}>
            <button type="button" aria-pressed={logo} onClick={() => { setSlot("logo"); setMsg(null); }} className={`${tile(logo)} p-2 flex flex-col items-center gap-1 text-xs font-medium`}><Logo className="size-9" />{t("logo")}</button>
            {LINKS.map(([, k]) => (
              <button key={k} type="button" aria-pressed={slot === k} onClick={() => { setSlot(k); setMsg(null); }} className={`${tile(slot === k)} p-2 flex flex-col items-center gap-1 text-xs font-medium min-w-0`}>
                <span className="size-9 grid place-items-center"><NavIcon k={k} size={26} /></span><span className="max-w-full truncate leading-normal">{names?.[k] || t(k)}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {logo && <label className="btn btn-primary relative flex-1 grid place-items-center cursor-pointer whitespace-nowrap">{t("uploadPicture")}<input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} /></label>}
            <button type="button" className="btn flex-1 whitespace-nowrap" disabled={busy || !now} onClick={() => put(undefined)}>{t("originalIcon")}</button>
          </div>
          <div className="grid grid-cols-6 sm:grid-cols-10 gap-2" role="group" aria-label={t("pickIcon")}>
            {Object.entries(ICONS).map(([name, I]) => (
              <button key={name} type="button" aria-label={name} title={name} aria-pressed={now === name} disabled={busy} onClick={() => put(name)} className={`${tile(now === name)} aspect-square grid place-items-center`}><I size={26} aria-hidden /></button>
            ))}
          </div>
          {msg && <Alert kind={msg.ok ? "ok" : "error"}>{msg.text}</Alert>}
        </>}
      </div>
    </details>
  );
}

/** A theme as a tiny app: dark menu, picked section, light box and the main button. */
function Preview({ colour, on }: { colour: string; on: boolean }) {
  const s = shades(colour);
  return (
    <span className="relative flex h-16 rounded-xl overflow-hidden border border-stone-200" style={{ background: s.canvas }} aria-hidden>
      <span className="w-1/4 flex flex-col items-center gap-1 pt-2" style={{ background: `linear-gradient(${s.top}, ${s.end})` }}><i className="size-2.5 rounded bg-white" /><i className="size-2.5 rounded bg-white/35" /><i className="size-2.5 rounded bg-white/35" /></span>
      <span className="flex-1 flex flex-col gap-1.5 p-1.5">
        <span className="flex gap-1"><i className="h-3 flex-1 rounded" style={{ background: s.brand }} /><i className="h-3 flex-1 rounded bg-white" /></span>
        <i className="flex-1 rounded" style={{ background: s.pick }} />
        <i className="h-3.5 rounded" style={{ background: s.action }} />
      </span>
      {on && <span className="absolute inset-0 m-auto size-8 rounded-full bg-white shadow-md grid place-items-center text-stone-900"><Check className="size-5" strokeWidth={3} /></span>}
    </span>
  );
}

/** The app's colour: ready-made ones, or any of the 16.7 million. Seen at once, saved a moment later. */
function ThemeCard() {
  const { lang, t } = useLang();
  const saved = usePrefs().theme ?? THEMES[0].id, why = useWhy();
  const [trying, setTrying] = useState<string | null>(null); // picked, not saved yet
  const [err, setErr] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const now = trying ?? saved, own = !THEMES.some((x) => x.id === now);
  function pick(c: string, wait = 0) {
    setTrying(c); setErr(""); applyTheme(c);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const e = await savePrefs({ theme: c === THEMES[0].id ? undefined : c });
      setTrying((x) => (x === c ? null : x));
      if (e) setErr(why(e));
    }, wait);
  }
  return (
    <section className="card p-4 space-y-4">
      <div><h2 className="text-lg font-semibold">{t("theme")}</h2><p className="text-stone-600">{t("themeNote")}</p></div>
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2" role="group" aria-label={t("theme")}>
        {THEMES.map(({ id: c, en, mr }) => (
          <button key={c} type="button" aria-pressed={now === c} onClick={() => pick(c)}
            className={`rounded-2xl border p-2 flex flex-col text-sm font-medium transition active:scale-95 ${now === c ? "border-brand ring-1 ring-brand" : "border-stone-200"}`}>
            <Preview colour={c} on={now === c} />
            <span className="block pt-1.5 text-balance leading-tight">{lang === "mr" ? mr : en}</span>
          </button>
        ))}
      </div>
      {/* The browser's own colour palette opens from anywhere on this row. */}
      <label className={`relative flex items-center gap-3 rounded-2xl border p-2 pr-4 cursor-pointer ${own ? "border-brand ring-1 ring-brand" : "border-stone-200"}`}>
        {own ? <span className="w-24 shrink-0"><Preview colour={now} on /></span>
          : <span className="size-12 shrink-0 rounded-xl grid place-items-center text-white" style={{ background: "conic-gradient(from 90deg, #e5484d, #d9a400, #3fa34d, #0aa5a5, #3b6fe0, #9a4fd8, #e5484d)" }}><Palette className="size-6" aria-hidden /></span>}
        <span className="leading-tight"><b className="block font-semibold">{t("anyColour")}</b><span className="text-sm text-stone-600">{t("anyColourNote")}</span></span>
        <input type="color" className="absolute inset-0 size-full opacity-0 cursor-pointer" aria-label={t("anyColour")} value={own ? now : shades(now).brand} onChange={(e) => pick(e.target.value, 700)} />
      </label>
      {own && shades(now).moved && <p className="text-sm text-stone-600">{t("themeMoved")}</p>}
      {err && <Alert kind="error">{err}</Alert>}
    </section>
  );
}

/** Most sold items on the billing screen: shown or not. Saved at once. */
function TopSwitch() {
  const { t } = useLang();
  const on = !usePrefs().hideTop, why = useWhy();
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function flip() {
    setBusy(true); setErr("");
    const e = await savePrefs({ hideTop: on });
    setBusy(false);
    if (e) setErr(why(e));
  }
  return (
    <section className="card p-4 space-y-3">
      <button type="button" role="switch" aria-checked={on} disabled={busy} onClick={flip} className="w-full min-h-12 flex items-center gap-4 text-left disabled:opacity-60">
        <span className="flex-1"><b className="block text-lg font-semibold">{t("showTop")}</b><span className="text-stone-600">{t("showTopNote")}</span></span>
        <Switch on={on} />
      </button>
      {err && <Alert kind="error">{err}</Alert>}
    </section>
  );
}

/** Change the sign-in password. The present one is asked first, so a phone left open cannot be used to lock the owner out. */
function PasswordCard() {
  const { t } = useLang();
  const [user, setUser] = useState<{ email: string; has: boolean } | null>(null); // has: signs in with a password (not only Google)
  const [old, setOld] = useState(""), [pw, setPw] = useState(""), [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      const u = data.session?.user;
      if (u) setUser({ email: u.email ?? "", has: !(u.app_metadata?.providers as string[] | undefined)?.length || (u.app_metadata.providers as string[]).includes("email") });
    });
  }, []);
  const bad = (m: string) => setMsg({ ok: false, text: /fetch|network/i.test(m) ? t("noNet") : m });
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    if (pw.length < 8) return bad(t("passMin"));
    if (pw !== pw2) return bad(t("passMismatch"));
    setBusy(true); setMsg(null);
    const check = user.has ? (await supabase.auth.signInWithPassword({ email: user.email, password: old })).error : null;
    const error = check ?? (await supabase.auth.updateUser({ password: pw })).error;
    setBusy(false);
    if (error) return bad(error.message.includes("Invalid login") ? t("oldPassWrong") : error.message);
    setOld(""); setPw(""); setPw2("");
    setUser({ ...user, has: true });
    setMsg({ ok: true, text: t("passChanged") });
  }
  async function forgot() {
    if (!user) return;
    const { error } = await resetLink(user.email);
    if (error) bad(error.message); else setMsg({ ok: true, text: t("linkSent") });
  }
  return (
    <details className="card overflow-hidden">
      <summary className="p-4 cursor-pointer text-lg font-semibold">{t("changePass")}</summary>
      <form className="px-4 pb-4 space-y-4" onSubmit={save}>
        {user && <p className="text-stone-600">{t("signedInAs")} <b className="text-stone-900 break-all">{user.email}</b></p>}
        <input type="email" autoComplete="username" value={user?.email ?? ""} readOnly hidden />
        {user?.has && <Field label={t("oldPass")} aside={<button type="button" className="text-sm font-semibold text-brand" onClick={forgot}>{t("forgot")}</button>}>
          {(id) => <PasswordInput id={id} value={old} onChange={setOld} autoComplete="current-password" />}</Field>}
        <Field label={t("newPass")}>{(id) => <PasswordInput id={id} value={pw} onChange={setPw} autoComplete="new-password" />}</Field>
        <Field label={t("confirmPass")}>{(id) => <PasswordInput id={id} value={pw2} onChange={setPw2} autoComplete="new-password" />}</Field>
        {msg && <Alert kind={msg.ok ? "ok" : "error"}>{msg.text}</Alert>}
        <button className="btn btn-primary w-full sm:w-auto sm:px-10" disabled={busy || !user}>{t("savePass")}</button>
      </form>
    </details>
  );
}

/** One switch for the whole shop: GST on bills, or not. Saved at once. */
function GstSwitch({ onNeedGstin }: { onNeedGstin: () => void }) {
  const { t } = useLang();
  const [on, setOn] = useState(SHOP.gst_on);
  const [err, setErr] = useState("");
  const canOn = !!SHOP.gstin && SHOP.gst_scheme === "regular";
  const shown = on && canOn;
  async function flip(v: boolean) {
    if (v && !canOn) return onNeedGstin(); // GST needs a GSTIN: take the owner to that box
    if (v === on) return;
    setOn(v); setErr("");
    const e = await saveShop({ ...SHOP, gst_on: v });
    if (e) { setOn(!v); setErr(t("notSaved") + (/fetch|network/i.test(e) ? t("noNet") : e)); }
  }
  const btn = "flex-1 min-h-13 rounded-xl border border-stone-300 text-lg font-semibold active:scale-95 transition disabled:opacity-40";
  return (
    <section className="card p-4 space-y-2">
      <h2 className="text-lg font-semibold">{t("gstOnBills")}</h2>
      <div className="flex gap-2" role="group" aria-label={t("gstOnBills")}>
        <button className={`${btn} ${shown ? "bg-brand border-brand text-white" : "bg-white"}`} aria-pressed={shown} onClick={() => flip(true)}>{t("gstOn")}</button>
        <button className={`${btn} ${!shown ? "bg-stone-700 border-stone-700 text-white" : "bg-white"}`} aria-pressed={!shown} onClick={() => flip(false)}>{t("gstOff")}</button>
      </div>
      <p className="text-stone-600">{canOn ? t(on ? "gstOnNote" : "gstOffNote") : t("gstNeedsGstin")}</p>
      {err && <p role="alert" className="bg-red-100 border-2 border-red-300 rounded-xl p-2">{err}</p>}
    </section>
  );
}

/** Name, address, GSTIN… printed on every bill. Folded away once filled in. */
function ShopForm({ wantGst, onSaved }: { wantGst: boolean; onSaved: () => void }) {
  const { t } = useLang();
  const [s, setS] = useState<Shop>(() => ({ ...SHOP }));
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState(false);
  const gstinBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!wantGst) return;
    gstinBox.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    gstinBox.current?.focus({ preventScroll: true });
  }, [wantGst]);
  const set = (patch: Partial<Shop>) => setS({ ...s, ...patch });
  const field = (k: Exclude<keyof Shop, "gst_on">, label: string, extra: React.ComponentProps<"input"> = {}) => (
    <label className="block">
      <span className="text-sm font-bold">{label}</span>
      <input className="inp" value={s[k]} onChange={(e) => set({ [k]: e.target.value })} {...extra} />
    </label>
  );
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const gstin = s.gstin.trim().toUpperCase();
    if (gstin && !GSTIN_RE.test(gstin)) return setMsg(t("badGstin"));
    // The switch above owns gst_on, except right after GST On was tapped: then a valid GSTIN turns GST on.
    const gst_on = wantGst && !!gstin && s.gst_scheme === "regular" ? true : SHOP.gst_on;
    const err = await saveShop({ ...s, gstin, name: SHOP.name, gst_on });
    setMsg(err ? t("notSaved") + (/fetch|network/i.test(err) ? t("noNet") : err) : t("saved"));
    if (!err) onSaved();
  }
  return (
    <details className="card overflow-hidden" open={open || wantGst}
      onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; setOpen(o); if (o) setS({ ...SHOP }); }}>
      <summary className="p-4 text-lg font-semibold cursor-pointer">{t("shopDetails")}</summary>
      <form onSubmit={save} className="px-4 pb-4 grid sm:grid-cols-2 gap-3">
        {field("phone", t("shopPhone"), { type: "tel", inputMode: "tel" })}
        <div className="sm:col-span-2">{field("address", t("address"))}</div>
        {field("upi_id", t("upiIdLabel"), { placeholder: "shop@okaxis" })}
        {field("fssai", t("fssaiNo"), { inputMode: "numeric" })}
        {wantGst && <p role="alert" className="sm:col-span-2 bg-yellow-100 border-2 border-yellow-300 rounded-xl p-3 text-lg">{t("gstEnterGstin")}</p>}
        {field("gstin", t("gstinLabel"), { placeholder: "27ABCDE1234F1Z5", className: "inp uppercase", maxLength: 15, autoCapitalize: "characters", ref: gstinBox })}
        <label className="block">
          <span className="text-sm font-bold">{t("gstScheme")}</span>
          <select className="inp" value={s.gst_scheme} disabled={!s.gstin.trim()} onChange={(e) => set({ gst_scheme: e.target.value as Shop["gst_scheme"] })}>
            <option value="regular">{t("regularScheme")}</option>
            <option value="composition">{t("compositionScheme")}</option>
          </select>
        </label>
        <div className="sm:col-span-2 flex items-center gap-3 flex-wrap">
          <button className="btn btn-primary px-8">{t("save")}</button>
          <span role="status" className="text-lg">{msg}</span>
        </div>
      </form>
    </details>
  );
}
