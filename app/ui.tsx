"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { SHOP, flushQueue, loadShop, pendingBills, recovery, supabase } from "@/lib/db";
import { billGst, chargesGst, qtyLabel, rs, type Bill } from "@/lib/bill";
import { nameIn, useLang, type Key, type Lang } from "@/lib/i18n";
import { LangSwitch, Login, SetPassword } from "./login";

/** Shows a sign-in form until there is a session, then the nav bar + page. */
export function Shell({ children }: { children: React.ReactNode }) {
  const { t } = useLang();
  const [state, setState] = useState<"loading" | "out" | "in" | "recovery">("loading");
  const [, setShopLoads] = useState(0);
  useEffect(() => {
    // Opened from a reset-password email: ask for a new password before showing the app.
    const apply = (signedIn: boolean) => {
      setState(!signedIn ? "out" : recovery.active ? "recovery" : "in");
      if (signedIn) loadShop().then(() => setShopLoads((n) => n + 1)); // re-render the top bar with fresh shop details
    };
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
  const { lang, t } = useLang();
  const path = usePathname();
  const router = useRouter();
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
      <header className="no-print flex items-center gap-2 bg-linear-to-r from-orange-600 via-orange-700 to-red-800 text-white px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] shrink-0 shadow-md">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon-192.png" alt="" className="size-9 rounded-xl shadow ring-2 ring-white/40 shrink-0" />
        <span className="min-w-0 leading-tight"><span className="block font-bold text-lg truncate tracking-wide">{SHOP.name}</span>
          <span className="block text-xs text-orange-100 truncate">{new Date().toLocaleDateString(lang === "mr" ? "mr-IN" : "en-IN", { weekday: "long", day: "numeric", month: "long" })}</span></span>
        <span className="ml-auto flex gap-1 text-sm whitespace-nowrap">
          {!online && <span className="bg-red-600 rounded px-2 py-1">{t("offline")}</span>}
          {pending > 0 && <span className="bg-yellow-400 text-black rounded px-2 py-1">{pending} {t("notSynced")}</span>}
        </span>
        <LangSwitch className="border-white/70 shrink-0" />
        <button className="text-sm underline px-1 shrink-0" onClick={() => { router.replace("/"); supabase.auth.signOut(); }}>{t("logout")}</button>
      </header>
      <nav className="no-print order-last md:order-none shrink-0 grid grid-cols-4 bg-white/95 backdrop-blur shadow-[0_-4px_16px_rgba(194,65,12,0.08)] md:shadow-sm border-t md:border-t-0 md:border-b border-orange-200 pb-[env(safe-area-inset-bottom)] md:flex md:gap-1 md:px-2">
        {LINKS.map(([href, key, icon]) => {
          const on = path === href;
          return (
            <Link key={href} href={href} aria-current={on ? "page" : undefined}
              className={`flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-2 py-1.5 md:py-2 md:px-4 text-xs md:text-base ${on ? "text-orange-800 font-bold md:border-b-4 md:border-orange-700" : "text-neutral-600"}`}>
              <span className={`text-2xl md:text-lg leading-none px-5 py-1 md:p-0 rounded-full transition ${on ? "bg-orange-100 md:bg-transparent scale-110" : ""}`} aria-hidden>{icon}</span>
              {t(key)}
            </Link>
          );
        })}
      </nav>
    </>
  );
}

/** What the bill is called by law: Tax Invoice (regular GST), Bill of Supply (composition), else a plain cash memo. */
/** History → Billing hand-over of the bill to edit (this tab only). */
export const EDIT_KEY = "edit-bill";
export const SECTIONS = ["nashta", "farsan", "mithai"] as const;
export const COLORS = { nashta: "bg-amber-100 border-amber-300", farsan: "bg-lime-100 border-lime-300", mithai: "bg-pink-100 border-pink-300" };
export const STRIPE = { nashta: "bg-amber-400", farsan: "bg-lime-500", mithai: "bg-pink-400" };
export const EMOJI = { nashta: "🥘", farsan: "🥨", mithai: "🍬" };

export const docTitle =(): Key => (chargesGst(SHOP) ? "taxInvoice" : SHOP.gstin && SHOP.gst_on ? "billOfSupply" : "cashMemo");

/** Thermal receipt. Hidden on screen; the only thing printed. */
export function Receipt({ bill }: { bill: Bill }) {
  const { lang, t } = useLang();
  const d = new Date(bill.created_at);
  const gst = billGst(bill);
  const sub = gst.reduce((s, g) => s + g.taxable, 0); // taxable value
  const off = Math.round((bill.total - sub - Number(bill.gst)) * 100) / 100; // round off (old added-on-top bills)
  const small = { textAlign: "center", fontSize: "11px" } as const;
  return (
    <div id="receipt">
      <div style={{ textAlign: "center", fontWeight: 700, fontSize: "16px" }}>{SHOP.name}</div>
      {SHOP.address && <div style={small}>{SHOP.address}</div>}
      {SHOP.phone && <div style={small}>☎ {SHOP.phone}</div>}
      {SHOP.gstin && <div style={small}>GSTIN: {SHOP.gstin}</div>}
      <div style={{ ...small, fontWeight: 700, marginTop: 2 }}>{t(docTitle())}</div>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <span>{t("bill")} #{bill.bill_no ?? bill.id.slice(0, 6)}</span>
        <span>{d.toLocaleDateString("en-IN")} {d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
      </div>
      {bill.order_type && <div style={{ ...small, fontWeight: 700, fontSize: "13px" }}>{t(bill.order_type)}</div>}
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
      {gst.length > 0 && <>
        <div style={{ display: "flex", justifyContent: "space-between" }}><span>{t("taxable")}</span><span>₹{rs(sub)}</span></div>
        {gst.map((g) => <div key={g.rate} style={{ display: "flex", justifyContent: "space-between" }}><span>CGST {g.rate / 2}% + SGST {g.rate / 2}%</span><span>₹{rs(g.cgst + g.sgst)}</span></div>)}
        {off !== 0 && <div style={{ display: "flex", justifyContent: "space-between" }}><span>{t("roundOff")}</span><span>{rs(off)}</span></div>}
      </>}
      <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: "16px" }}>
        <span>{t("total")}</span><span>₹{bill.total}</span>
      </div>
      <div style={{ fontSize: "11px" }}>{t("itemsLabel")}: {bill.items.length}</div>
      <div style={{ fontSize: "11px" }}>
        {bill.cash > 0 && `${t("cash")} ₹${bill.cash} `}{bill.upi > 0 && `UPI ₹${bill.upi}`}
      </div>
      {gst.length > 0 && (
        <table style={{ width: "100%", fontSize: "10px", marginTop: 4, borderTop: "1px dashed #000" }}>
          <tbody>
            <tr><td>GST%</td><td style={{ textAlign: "right" }}>{t("taxable")}</td><td style={{ textAlign: "right" }}>CGST</td><td style={{ textAlign: "right" }}>SGST</td></tr>
            {gst.map((g) => (
              <tr key={g.rate}><td>{g.rate}%</td><td style={{ textAlign: "right" }}>{rs(g.taxable)}</td><td style={{ textAlign: "right" }}>{rs(g.cgst)}</td><td style={{ textAlign: "right" }}>{rs(g.sgst)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      {chargesGst(SHOP) || !SHOP.gstin || !SHOP.gst_on ? null : <div style={small}>{t("compositionNote")}</div>}
      {SHOP.fssai && <div style={small}>FSSAI Lic. No. {SHOP.fssai}</div>}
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
    if (!SHOP.upi_id || amount <= 0) return;
    const url = `upi://pay?pa=${encodeURIComponent(SHOP.upi_id)}&pn=${encodeURIComponent(SHOP.name)}&am=${amount}&cu=INR`;
    QRCode.toDataURL(url, { width: 260, margin: 1 }).then(setSrc);
  }, [amount]);
  if (!SHOP.upi_id) return <p className="text-red-600">{t("noUpi")}</p>;
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt={`UPI QR ₹${amount}`} width={260} height={260} className="mx-auto" /> : null;
}

/** Bottom sheet on phones, centred dialog on wide screens. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const { t } = useLang();
  return (
    <div className="no-print fixed inset-0 bg-stone-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-3 z-10" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="rise bg-[#fffdf9] rounded-t-3xl sm:rounded-3xl shadow-2xl p-4 pt-2 sm:pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] w-full sm:max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="sm:hidden mx-auto h-1.5 w-12 rounded-full bg-stone-300" aria-hidden />
        <div className="flex justify-between items-center gap-2">
          <h2 className="text-2xl font-bold min-w-0">{title}</h2>
          <button className="size-11 shrink-0 rounded-full bg-stone-100 text-xl active:scale-90 transition" aria-label={t("close")} onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
