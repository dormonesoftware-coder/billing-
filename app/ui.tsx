"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { SHOP, flushQueue, pendingBills, recovery, supabase } from "@/lib/db";
import { qtyLabel, type Bill } from "@/lib/bill";
import { nameIn, useLang, type Key, type Lang } from "@/lib/i18n";
import { LangSwitch, Login, SetPassword } from "./login";

/** Shows a sign-in form until there is a session, then the nav bar + page. */
export function Shell({ children }: { children: React.ReactNode }) {
  const { t } = useLang();
  const [state, setState] = useState<"loading" | "out" | "in" | "recovery">("loading");
  useEffect(() => {
    // Opened from a reset-password email: ask for a new password before showing the app.
    const apply = (signedIn: boolean) => setState(!signedIn ? "out" : recovery.active ? "recovery" : "in");
    supabase.auth.getSession().then(({ data }) => apply(!!data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => apply(!!s));
    const sync = () => flushQueue();
    window.addEventListener("online", sync);
    const timer = setInterval(sync, 30_000);
    sync();
    return () => { data.subscription.unsubscribe(); window.removeEventListener("online", sync); clearInterval(timer); };
  }, []);
  if (state === "loading") return <p className="p-8 text-xl">{t("loading")}</p>;
  if (state === "out") return <Login />;
  if (state === "recovery") return <SetPassword onDone={() => { recovery.active = false; setState("in"); }} />;
  return (
    <>
      <Nav />
      <main className="flex-1 flex flex-col min-h-0">{children}</main>
    </>
  );
}

const LINKS: [string, Key, string][] = [["/", "navBilling", "🧾"], ["/bills", "navHistory", "📜"], ["/report", "navReport", "📊"], ["/menu", "navMenu", "📋"]];

/** Top bar (shop, status, language, logout) + page tabs: a bottom tab bar on phones, a tab strip on wider screens. */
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
    <>
      <header className="no-print flex items-center gap-2 bg-orange-700 text-white px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] shrink-0">
        <span className="font-bold text-lg truncate">{SHOP.name}</span>
        <span className="ml-auto flex gap-1 text-sm whitespace-nowrap">
          {!online && <span className="bg-red-600 rounded px-2 py-1">{t("offline")}</span>}
          {pending > 0 && <span className="bg-yellow-400 text-black rounded px-2 py-1">{pending} {t("notSynced")}</span>}
        </span>
        <LangSwitch className="border-white/70 shrink-0" />
        <button className="text-sm underline px-1 shrink-0" onClick={() => supabase.auth.signOut()}>{t("logout")}</button>
      </header>
      <nav className="no-print order-last md:order-none shrink-0 grid grid-cols-4 bg-white border-t-2 md:border-t-0 md:border-b-2 border-orange-200 pb-[env(safe-area-inset-bottom)] md:flex md:gap-1 md:px-2">
        {LINKS.map(([href, key, icon]) => {
          const on = path === href;
          return (
            <Link key={href} href={href} aria-current={on ? "page" : undefined}
              className={`flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-2 py-2 md:px-4 text-xs md:text-base ${on ? "text-orange-700 font-bold md:border-b-4 md:border-orange-700" : "text-neutral-600"}`}>
              <span className="text-2xl md:text-lg leading-none" aria-hidden>{icon}</span>
              {t(key)}
            </Link>
          );
        })}
      </nav>
    </>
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
