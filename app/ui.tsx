"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { SHOP, flushQueue, pendingBills, supabase } from "@/lib/db";
import { qtyLabel, type Bill } from "@/lib/bill";
import { nameIn, setLang, useLang, type Key, type Lang } from "@/lib/i18n";

/** Shows a sign-in form until there is a session, then the nav bar + page. */
export function Shell({ children }: { children: React.ReactNode }) {
  const { t } = useLang();
  const [state, setState] = useState<"loading" | "out" | "in">("loading");
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setState(data.session ? "in" : "out"));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setState(s ? "in" : "out"));
    const sync = () => flushQueue();
    window.addEventListener("online", sync);
    const timer = setInterval(sync, 30_000);
    sync();
    return () => { data.subscription.unsubscribe(); window.removeEventListener("online", sync); clearInterval(timer); };
  }, []);
  if (state === "loading") return <p className="p-8 text-xl">{t("loading")}</p>;
  if (state === "out") return <Login />;
  return (
    <>
      <Nav />
      <main className="flex-1 flex flex-col min-h-0">{children}</main>
    </>
  );
}

/** Toggle shows the *other* language, written in that language, so either reader can find it. */
function LangSwitch({ className = "" }: { className?: string }) {
  const { lang } = useLang();
  return (
    <button className={`rounded-lg border-2 px-3 py-1 font-bold ${className}`} onClick={() => setLang(lang === "en" ? "mr" : "en")}>
      {lang === "en" ? "मराठी" : "English"}
    </button>
  );
}

function Login() {
  const { t } = useLang();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // A failed Google sign-in comes back as ?error_description=… (or in the #hash): show it, then clean the URL.
  const [err, setErr] = useState(() => {
    const p = new URLSearchParams(location.search + "&" + location.hash.slice(1));
    const msg = p.get("error_description");
    return msg ? `${t("googleFailed")} (${msg})` : "";
  });
  useEffect(() => {
    if (/error_description=/.test(location.search + location.hash)) history.replaceState(null, "", location.pathname);
  }, []);
  const google = async () => {
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin } });
    if (error) setErr(`${t("googleFailed")} (${error.message})`);
  };
  return (
    <form
      className="m-auto w-full max-w-sm flex flex-col gap-4 p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        setErr(error ? t("wrongLogin") : "");
      }}
    >
      <LangSwitch className="self-end border-neutral-300" />
      <h1 className="text-3xl font-bold text-center">{SHOP.name}</h1>
      <input className="inp" type="email" placeholder="Email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <input className="inp" type="password" placeholder="Password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      {err && <p className="text-red-600" role="alert">{err}</p>}
      <button className="btn btn-primary">{t("login")}</button>
      <div className="flex items-center gap-2 text-neutral-400"><hr className="flex-1" />{t("or")}<hr className="flex-1" /></div>
      <button type="button" className="btn flex items-center justify-center gap-2" onClick={google}>
        <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
          <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
          <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
        </svg>
        {t("google")}
      </button>
    </form>
  );
}

const LINKS: [string, Key][] = [["/", "navBilling"], ["/bills", "navHistory"], ["/report", "navReport"], ["/menu", "navMenu"]];

function Nav() {
  const { t } = useLang();
  const path = usePathname();
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const tick = () => { setPending(pendingBills().length); setOnline(navigator.onLine); };
    tick();
    const timer = setInterval(tick, 2000);
    return () => clearInterval(timer);
  }, []);
  return (
    <nav className="no-print flex items-center gap-1 bg-orange-700 text-white px-2 py-1 shrink-0">
      <span className="font-bold text-lg px-2 hidden md:block">{SHOP.name}</span>
      {LINKS.map(([href, key]) => (
        <Link key={href} href={href}
          className={`px-4 py-2 rounded-lg ${path === href ? "bg-white text-orange-800 font-bold" : "hover:bg-orange-600"}`}>
          {t(key)}
        </Link>
      ))}
      <span className="ml-auto text-sm px-2 whitespace-nowrap">
        {!online && <span className="bg-red-600 rounded px-2 py-1 mr-2">{t("offline")}</span>}
        {pending > 0 && <span className="bg-yellow-400 text-black rounded px-2 py-1">{pending} {t("notSynced")}</span>}
      </span>
      <LangSwitch className="border-white/70" />
      <button className="text-sm underline px-2" onClick={() => supabase.auth.signOut()}>{t("logout")}</button>
    </nav>
  );
}

/** Thermal receipt. Hidden on screen; the only thing printed. */
export function Receipt({ bill }: { bill: Bill }) {
  const { lang, t } = useLang();
  const d = new Date(bill.created_at);
  return (
    <div id="receipt">
      <div style={{ textAlign: "center", fontWeight: 700, fontSize: "16px" }}>{SHOP.name}</div>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <span>{t("bill")} #{bill.bill_no ?? bill.id.slice(0, 6)}</span>
        <span>{d.toLocaleDateString("en-IN")} {d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
      </div>
      <hr />
      <table style={{ width: "100%" }}>
        <tbody>
          {bill.items.map((l, i) => (
            <tr key={i}>
              <td>{nameIn(lang, { name_en: l.name, name_mr: l.name_mr })}</td>
              <td style={{ textAlign: "right" }}>{qtyLabel(l.unit, l.qty)}</td>
              <td style={{ textAlign: "right" }}>₹{l.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <hr />
      <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: "16px" }}>
        <span>{t("total")}</span><span>₹{bill.total}</span>
      </div>
      <div style={{ fontSize: "11px" }}>
        {bill.cash > 0 && `${t("cash")} ₹${bill.cash} `}{bill.upi > 0 && `UPI ₹${bill.upi}`}
      </div>
      <div style={{ textAlign: "center", marginTop: 6 }}>{t("thanks")}</div>
    </div>
  );
}

export function whatsappLink(b: Bill, lang: Lang, phone?: string) {
  const mr = lang === "mr";
  const text = [`*${SHOP.name}*`, `${mr ? "बिल" : "Bill"} #${b.bill_no ?? b.id.slice(0, 6)}`,
    ...b.items.map((l) => `${nameIn(lang, { name_en: l.name, name_mr: l.name_mr })} ${qtyLabel(l.unit, l.qty)} - ₹${l.amount}`),
    `*${mr ? "एकूण" : "Total"} ₹${b.total}*`, mr ? "धन्यवाद!" : "Thank you!"].join("\n");
  const digits = (phone ?? "").replace(/\D/g, "");
  const to = digits.length === 10 ? "91" + digits : digits;
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

export function UpiQr({ amount }: { amount: number }) {
  const { t } = useLang();
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!SHOP.upiId || amount <= 0) return;
    const url = `upi://pay?pa=${encodeURIComponent(SHOP.upiId)}&pn=${encodeURIComponent(SHOP.name)}&am=${amount}&cu=INR`;
    QRCode.toDataURL(url, { width: 260, margin: 1 }).then(setSrc);
  }, [amount]);
  if (!SHOP.upiId) return <p className="text-red-600">{t("noUpi")}</p>;
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt={`UPI QR ₹${amount}`} width={260} height={260} className="mx-auto" /> : null;
}
