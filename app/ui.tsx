"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { SHOP, cachedSections, flushExpenses, flushQueue, loadSections, loadShop, pendingBills, pendingExpenses, recovery, supabase } from "@/lib/db";
import { billGst, chargesGst, qtyLabel, rs, type Bill, type Product, type Section } from "@/lib/bill";
import { nameIn, useLang, type Key, type Lang } from "@/lib/i18n";
import "@/lib/install"; // listens from the first page, whichever it is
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
    const sync = () => { flushQueue(); flushExpenses(); };
    window.addEventListener("online", sync);
    const timer = setInterval(sync, 30_000);
    sync();
    return () => { data.subscription.unsubscribe(); window.removeEventListener("online", sync); clearInterval(timer); };
  }, []);
  if (state === "loading") return <p className="p-8 text-xl">{t("loading")}</p>;
  if (state === "out") return <Login />;
  if (state === "recovery") return <SetPassword onDone={() => { recovery.active = false; setState("in"); }} />;
  return (
    <div className="flex-1 flex flex-col md:flex-row min-h-0">
      <Nav />
      <main className="flex-1 flex flex-col min-h-0 min-w-0">{children}</main>
    </div>
  );
}

const LINKS: [string, Key, string][] = [["/", "navBilling", "🧾"], ["/expenses", "navExpenses", "👛"], ["/bills", "navHistory", "📜"], ["/report", "navReport", "📊"], ["/menu", "navMenu", "📋"]];

/** Computers and tablets: brick-red side menu. Phones: top bar + bottom tabs. */
/** The shop's mark: a serving cloche on a cream-and-gold seal. */
export function Logo({ className = "size-10" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <circle cx="24" cy="24" r="23" fill="#fdf3e1" />
      <circle cx="24" cy="24" r="20" fill="none" stroke="#e0a43c" strokeWidth="1.5" />
      <path d="M12 31a12 12 0 0 1 24 0z" fill="#a3330f" />
      <path d="M17 27a7.5 7.5 0 0 1 5-5.5" fill="none" stroke="#fdf3e1" strokeWidth="1.6" strokeLinecap="round" opacity=".7" />
      <circle cx="24" cy="17" r="2.2" fill="#a3330f" />
      <path d="M9.5 33.5h29" stroke="#e0a43c" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M20 11.5c0-1.3 1-1.3 1-2.6M27 11.5c0-1.3 1-1.3 1-2.6" stroke="#e0a43c" strokeWidth="1.4" strokeLinecap="round" fill="none" />
    </svg>
  );
}

function Nav() {
  const { t } = useLang();
  const path = usePathname();
  const router = useRouter();
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const tick = () => { setPending(pendingBills().length + pendingExpenses().length); setOnline(navigator.onLine); };
    tick();
    const timer = setInterval(tick, 2000);
    return () => clearInterval(timer);
  }, []);
  const logout = () => { router.replace("/"); supabase.auth.signOut(); };
  const status = (
    <>
      {!online && <span className="bg-red-600 text-white rounded-md px-2 py-0.5 text-sm">{t("offline")}</span>}
      {pending > 0 && <span className="bg-yellow-300 text-black rounded-md px-2 py-0.5 text-sm">{pending} {t("notSynced")}</span>}
    </>
  );
  return (
    <>
      {/* Side menu */}
      <aside className="no-print hidden md:flex w-36 shrink-0 flex-col bg-[#a3330f] text-white py-5 px-3 gap-1">
        <div className="flex flex-col items-center gap-2"><Logo className="size-14" /><div className="font-[family-name:var(--font-display)] text-2xl leading-tight text-center break-words tracking-wide">{SHOP.name}</div></div>
        <div className="flex flex-col items-center gap-1 mt-1 mb-4">{status}</div>
        {LINKS.map(([href, key, icon]) => {
          const on = path === href;
          return (
            <Link key={href} href={href} aria-current={on ? "page" : undefined}
              className={`flex flex-col items-center gap-0.5 rounded-xl py-3 font-semibold transition ${on ? "bg-white text-[#a3330f] shadow" : "text-white/90 hover:bg-white/10"}`}>
              <span className="text-2xl leading-none" aria-hidden>{icon}</span>{t(key)}
            </Link>
          );
        })}
        <LangSwitch className="mt-auto border-white/70 py-2" />
        <button className="py-3 rounded-xl font-semibold text-white/90 hover:bg-white/10" onClick={logout}>⎋ {t("logout")}</button>
      </aside>

      {/* Phones: top bar */}
      <header className="no-print md:hidden flex items-center gap-2 bg-[#a3330f] text-white px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] shrink-0">
        <Logo className="size-10 shrink-0" /><span className="min-w-0 font-[family-name:var(--font-display)] text-[1.45rem] leading-none pt-1 truncate">{SHOP.name}</span>
        <span className="ml-auto flex gap-1 whitespace-nowrap">{status}</span>
        <LangSwitch className="border-white/70 shrink-0" />
        <button className="size-10 shrink-0 rounded-full bg-white/15 grid place-items-center" aria-label={t("logout")} title={t("logout")} onClick={logout}>
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3v8M6.3 6.8a8 8 0 1 0 11.4 0" /></svg>
        </button>
      </header>
      {/* Phones: bottom tabs */}
      <nav className="no-print md:hidden order-last shrink-0 grid grid-cols-5 bg-white border-t border-stone-200 pb-[env(safe-area-inset-bottom)]">
        {LINKS.map(([href, key, icon]) => {
          const on = path === href;
          return (
            <Link key={href} href={href} aria-current={on ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 text-xs ${on ? "text-[#a3330f] font-bold" : "text-stone-500"}`}>
              <span className={`text-2xl leading-none px-4 py-1 rounded-full transition ${on ? "bg-orange-100" : ""}`} aria-hidden>{icon}</span>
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
/** Menu sections in order. A product whose section this device does not know yet shows under "Other", never nowhere. */
export function useSections(products: Product[]): [Section[], () => Promise<Section[]>] {
  const { t } = useLang();
  const [list, setList] = useState<Section[]>([]);
  const reload = useCallback(() => loadSections().then((s) => { setList(s); return s; }), []);
  useEffect(() => { Promise.resolve().then(() => setList(cachedSections())); reload(); }, [reload]);
  const unknown = [...new Set(products.map((p) => p.category))].filter((c) => list.length > 0 && !list.some((s) => s.id === c));
  return [[...list, ...unknown.map((id) => ({ id, name_en: t("otherSection"), name_mr: t("otherSection") }))], reload];
}
/** Section colours: light shades of the brick-red theme; `on` is the dark shade a picked tile turns. */
const TONE: Record<string, { tile: string; on: string; icon: string; ink: string }> = {
  nashta: { tile: "bg-[#fbe4dc] border-[#f0c2b0]", on: "bg-[#b5461f] border-[#93360f]", icon: "bg-[#f6cdbd] text-[#a3330f]", ink: "text-[#a3330f]" },
  farsan: { tile: "bg-[#fdebd0] border-[#f3cd96]", on: "bg-[#c2621a] border-[#9c4c0d]", icon: "bg-[#f9d9a8] text-[#b45309]", ink: "text-[#b45309]" },
  mithai: { tile: "bg-[#f8dbe8] border-[#eab3cc]", on: "bg-[#ad2b5d] border-[#8a1d47]", icon: "bg-[#f1c0d6] text-[#9d174d]", ink: "text-[#9d174d]" },
};
/** Sections added by the owner take these in turn (s1, s2, …). */
const MORE = [
  { tile: "bg-[#e3f0dc] border-[#bcd9ad]", on: "bg-[#47762f] border-[#355c22]", icon: "bg-[#cde4c0] text-[#3f6b29]", ink: "text-[#3f6b29]" },
  { tile: "bg-[#dcebf3] border-[#b0d0e1]", on: "bg-[#2b6a8a] border-[#1f526c]", icon: "bg-[#c0dcea] text-[#245d7a]", ink: "text-[#245d7a]" },
  { tile: "bg-[#e9e1f4] border-[#cbbbe3]", on: "bg-[#6b4a9c] border-[#54387d]", icon: "bg-[#d8caeb] text-[#5d3f8a]", ink: "text-[#5d3f8a]" },
  { tile: "bg-[#f5edc6] border-[#e0d08a]", on: "bg-[#7d6710] border-[#62500a]", icon: "bg-[#eadd9b] text-[#6b580c]", ink: "text-[#6b580c]" },
];
export const toneOf = (id: string) => TONE[id] ?? MORE[((parseInt(id.slice(1)) || 1) - 1) % MORE.length];

/** Line icons for the sections: a star, a steaming bowl, a chakli spiral, a wrapped sweet; a covered dish for added ones. */
export function SectionIcon({ id, className = "size-5" }: { id: string; className?: string }) {
  const d = {
    top: "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z",
    nashta: "M3 12h18a9 9 0 0 1-18 0zM8 9c0-1.5 1.2-1.5 1.2-3S8 4.5 8 3M12 9c0-1.5 1.2-1.5 1.2-3S12 4.5 12 3M16 9c0-1.5 1.2-1.5 1.2-3S16 4.5 16 3",
    farsan: "M12 12a1 1 0 0 1 2 0a3 3 0 0 1-6 0a5 5 0 0 1 10 0a7 7 0 0 1-14 0a9 9 0 0 1 9-9",
    mithai: "M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0M8 12L3.5 8.5v7zM16 12l4.5-3.5v7zM10.5 10.5l3 3",
  }[id] ?? "M3 17h18M5 17a7 7 0 0 1 14 0M12 10V8M10.5 8h3M4 20h16";
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** Products (by id) that have a picture in public/food/<id>.webp: cut out, 640 px wide. Phones keep them: raise ?v= below when one is replaced. */
const PICS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 25, 26, 27, 28, 29, 30, 32, 33]);
/** The food itself on no background; an empty plate until an item has its picture (or if it cannot load). */
export function Food({ id, className = "" }: { id: number; className?: string }) {
  const [bad, setBad] = useState(false);
  if (PICS.has(id) && !bad) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/food/${id}.webp?v=2`} alt="" width={640} height={480} loading="lazy" decoding="async" draggable={false} onError={() => setBad(true)} className={`aspect-[4/3] object-contain ${className}`} />;
  }
  return (
    <svg viewBox="0 0 640 480" className={className} aria-hidden>
      <ellipse cx="320" cy="262" rx="300" ry="166" fill="#e7dccb" />
      <ellipse cx="320" cy="250" rx="300" ry="166" fill="#fffdf9" stroke="#d9b165" strokeWidth="5" />
      <ellipse cx="320" cy="254" rx="206" ry="108" fill="#f6f0e6" />
      <ellipse cx="320" cy="260" rx="200" ry="102" fill="#fffdf9" />
    </svg>
  );
}

export const docTitle =(): Key => (chargesGst(SHOP) ? "taxInvoice" : SHOP.gstin && SHOP.gst_on ? "billOfSupply" : "cashMemo");

/** Thermal receipt. Hidden on screen; the only thing printed. */
export function Receipt({ bill, ref }: { bill: Bill; ref?: React.Ref<HTMLDivElement> }) {
  const { lang, t } = useLang();
  const d = new Date(bill.created_at);
  const gst = billGst(bill);
  const sub = gst.reduce((s, g) => s + g.taxable, 0); // taxable value
  const off = Math.round((bill.total - sub - Number(bill.gst)) * 100) / 100; // round off (old added-on-top bills)
  const small = { textAlign: "center", fontSize: "11px" } as const;
  return (
    <div id="receipt" ref={ref}>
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
      <div style={{ textAlign: "center", marginTop: 6 }}>{t("thanks").replace(/\s*\p{Extended_Pictographic}/gu, "")}</div>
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
      <div role="dialog" aria-modal="true" aria-label={title} className="rise bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl p-4 pt-2 sm:pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] w-full sm:max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain space-y-3" onClick={(e) => e.stopPropagation()}>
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
