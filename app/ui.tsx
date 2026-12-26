"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { ChairIcon, ChartBarIcon, ClockCounterClockwiseIcon, ForkKnifeIcon, GearSixIcon, ReceiptIcon, UsersThreeIcon, SignOutIcon, WalletIcon, type Icon } from "@phosphor-icons/react";
import { Lock, X } from "lucide-react";
import { SHOP, cachedSections, flushExpenses, flushQueue, loadSections, loadShop, pendingBills, pendingExpenses, recovery, supabase } from "@/lib/db";
import { billGst, chargesGst, qtyLabel, rs, type Bill, type Product, type Section } from "@/lib/bill";
import { nameIn, useLang, type Key, type Lang } from "@/lib/i18n";
import { isLocked, knowsApp, loadApp, useShopApp } from "@/lib/lock";
import { loadPrefs, usePrefs } from "@/lib/prefs";
import "@/lib/install"; // listens from the first page, whichever it is
import { ICONS } from "./icons";
import { Gate } from "./lock";
import { LangSwitch, Login, SetPassword } from "./login";

/** Shows a sign-in form until there is a session, then the nav bar + page. */
export function Shell({ children }: { children: React.ReactNode }) {
  const { t } = useLang();
  const [state, setState] = useState<"loading" | "out" | "in" | "recovery">("loading");
  const [, setShopLoads] = useState(0);
  useEffect(() => {
    // Opened from a reset-password email: ask for a new password before showing the app.
    let turn = 0;
    const apply = async (signedIn: boolean) => {
      const mine = ++turn;
      const asked = signedIn ? loadApp() : null;
      if (asked && !knowsApp()) await Promise.race([asked, new Promise((r) => setTimeout(r, 5000))]); // a new phone learns the locks before it shows a page
      if (mine !== turn) return; // signed out (or in) meanwhile
      setState(!signedIn ? "out" : recovery.active ? "recovery" : "in");
      if (signedIn) { loadShop(); loadPrefs(); }
    };
    supabase.auth.getSession().then(({ data }) => apply(!!data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => { apply(!!s); }); // not returned: Supabase would wait for it and block our own requests
    const sync = () => { flushQueue(); flushExpenses(); };
    const fresh = () => setShopLoads((n) => n + 1); // the top bar shows the shop's name
    window.addEventListener("shop", fresh);
    window.addEventListener("online", sync);
    const timer = setInterval(sync, 30_000);
    sync();
    return () => { data.subscription.unsubscribe(); window.removeEventListener("online", sync); window.removeEventListener("shop", fresh); clearInterval(timer); };
  }, []);
  if (state === "loading") return <p className="p-8 text-xl">{t("loading")}</p>;
  if (state === "out") return <Login />;
  if (state === "recovery") return <SetPassword onDone={() => { recovery.active = false; setState("in"); }} />;
  return (
    <div className="flex-1 flex flex-col md:flex-row min-h-0">
      <Nav />
      <main className="flex-1 flex flex-col min-h-0 min-w-0"><Gate>{children}</Gate></main>
    </div>
  );
}

export const LINKS: [string, Key, Icon][] = [["/", "navBilling", ReceiptIcon], ["/tables", "navTables", ChairIcon], ["/expenses", "navExpenses", WalletIcon], ["/staff", "navStaff", UsersThreeIcon], ["/bills", "navHistory", ClockCounterClockwiseIcon], ["/report", "navReport", ChartBarIcon], ["/menu", "navMenu", ForkKnifeIcon], ["/settings", "navSettings", GearSixIcon]];

/** A page's icon in the menu: the shop's own choice, else the usual one. */
export function NavIcon({ k, ...props }: { k: Key } & React.ComponentProps<Icon>) {
  const Pick = ICONS[useShopApp().icons?.[k] ?? ""] ?? LINKS.find((l) => l[1] === k)![2];
  return <Pick aria-hidden {...props} />;
}

/** The shop's mark: its own picture or icon, else two leaves opening into a V with a laddu held between them. `light` is for coloured backgrounds. */
export function Logo({ className = "size-10", light = false }: { className?: string; light?: boolean }) {
  const own = useShopApp().logo;
  // eslint-disable-next-line @next/next/no-img-element
  if (own?.startsWith("data:image/")) return <img src={own} alt="" className={`rounded-[27%] bg-white object-cover ${className}`} />;
  const Pick = ICONS[own ?? ""];
  if (Pick) return <span className={`rounded-[27%] grid place-items-center ${light ? "bg-white text-brand" : "bg-brand text-white"} ${className}`}><Pick className="size-[62%]" weight="fill" aria-hidden /></span>;
  const [tile, mark] = light ? ["#fff", "var(--color-brand)"] : ["var(--color-brand)", "#fff"];
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <rect width="48" height="48" rx="13" fill={tile} />
      <g fill={mark}>
        <path d="M23 38.5C14 35 8.5 27 9.5 15.500C18 18 23.500 27 23 38.500z" />
        <path d="M25 38.5C34 35 39.500 27 38.500 15.500C30 18 24.500 27 25 38.500z" />
        <circle cx="24" cy="14.500" r="4.500" />
      </g>
    </svg>
  );
}

/** The shop's name on the dark menu: first word strong, the rest quiet below it. */
function ShopName({ className = "" }: { className?: string }) {
  const [first, ...rest] = SHOP.name.trim().split(/\s+/);
  return (
    <span className={`block min-w-0 leading-tight ${className}`}>
      <span className="block truncate text-lg font-semibold tracking-tight">{first}</span>
      {rest.length > 0 && <span className="block truncate text-[0.8125rem] text-white/75">{rest.join(" ")}</span>}
    </span>
  );
}

/** ₹ before a big amount: smaller and quieter than the number. */
export const Rupee = () => <span className="rupee">₹</span>;

/** Computers and tablets: slim dark side menu. Phones: top bar + bottom tabs. */
function Nav() {
  const { lang, t } = useLang();
  const { names: allNames, tables } = usePrefs(), names = allNames?.[lang], app = useShopApp();
  // Tables only once the shop has set some up; phones show every page but Settings at the bottom.
  const links = LINKS.filter(([, k]) => k !== "navTables" || tables?.length), tabs = links.filter(([, k]) => k !== "navSettings");
  const word = (k: Key) => names?.[k] || t(k);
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
      <aside className="no-print hidden md:flex w-28 shrink-0 flex-col frame pt-5 pb-3 overflow-y-auto no-scrollbar">
        <div className="px-2 flex flex-col items-center gap-2 text-center"><Logo light className="size-13" /><ShopName className="max-w-full" /></div>
        <div className="flex flex-col items-center gap-1 mt-2">{status}</div>
        <nav className="my-5 flex flex-col gap-2">
          {links.map(([href, key]) => {
            const on = path === href;
            return (
              <Link key={href} href={href} aria-current={on ? "page" : undefined}
                className="tab">
                <NavIcon k={key} size={26} weight={on ? "fill" : "regular"} />
                {isLocked(app, key) && <Lock className="absolute right-3 top-2 size-3.5" strokeWidth={2.5} aria-label={t("locked")} />}
                <span className="max-w-full px-1 truncate leading-normal">{word(key)}</span>
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto px-3 pt-3 flex flex-col items-center gap-1">
          <LangSwitch className="w-full border-white/35 text-white py-2 text-sm" />
          <button className="flex items-center justify-center gap-1.5 min-h-11 text-sm font-medium text-white/80 hover:text-white" onClick={logout}><SignOutIcon size={18} weight="bold" aria-hidden />{t("logout")}</button>
        </div>
      </aside>

      {/* Phones: top bar */}
      <header className="no-print md:hidden flex items-center gap-2.5 frame [--glow:90%] px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] shrink-0">
        <Logo light className="size-11 shrink-0" /><ShopName />
        <span className="ml-auto flex gap-1 whitespace-nowrap">{status}</span>
        <LangSwitch className="border-white/35 text-white shrink-0" />
        <Link href="/settings" className={`size-11 shrink-0 rounded-full border grid place-items-center ${path === "/settings" ? "bg-white border-white text-brand" : "border-white/35"}`} aria-label={t("navSettings")} title={t("navSettings")}><NavIcon k="navSettings" size={24} /></Link>
      </header>
      {/* Phones: bottom tabs */}
      <nav className="no-print md:hidden order-last shrink-0 grid bg-white border-t border-stone-200 pb-[env(safe-area-inset-bottom)]" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map(([href, key]) => {
          const on = path === href;
          return (
            <Link key={href} href={href} aria-current={on ? "page" : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 text-xs ${on ? "text-brand font-semibold" : "text-stone-500"}`}>
              <span className={`px-3 py-1 rounded-full transition ${on ? "bg-brand text-white" : ""}`}><NavIcon k={key} size={24} /></span>
              {!on && isLocked(app, key) && <Lock className="absolute right-2 top-1 size-3" strokeWidth={2.5} aria-label={t("locked")} />}
              <span className="max-w-full px-0.5 truncate leading-normal">{word(key)}</span>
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
const PICS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 25, 26, 27, 28, 29, 30, 32, 33, 36, 37]);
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

/** Thermal receipt, kept short to save paper. Hidden on screen; the only thing printed. */
export function Receipt({ bill, ref }: { bill: Bill; ref?: React.Ref<HTMLDivElement> }) {
  const { lang, t } = useLang();
  const d = new Date(bill.created_at);
  const gst = billGst(bill);
  const off = Math.round((bill.total - gst.reduce((s, g) => s + g.taxable, 0) - Number(bill.gst)) * 100) / 100; // round off (old added-on-top bills)
  const small = { textAlign: "center", fontSize: 11, lineHeight: 1.25 } as const;
  const ends = { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 } as const;
  const right = { textAlign: "right", whiteSpace: "nowrap", padding: "0 0 0 8px", verticalAlign: "top" } as const;
  const pay = bill.cash > 0 && bill.upi > 0 ? `${t("cash")} ${bill.cash} + UPI ${bill.upi}` : `${bill.items.length} ${t("itemsN")} · ${bill.upi > 0 ? "UPI" : t("cash")}`;
  const ids = [SHOP.gstin && `GSTIN ${SHOP.gstin}`, SHOP.fssai && `FSSAI ${SHOP.fssai}`].filter(Boolean);
  return (
    <div id="receipt" ref={ref} style={{ fontSize: 13, lineHeight: 1.3, fontWeight: 500 }}>
      <div style={{ textAlign: "center", fontWeight: 700, fontSize: 20, lineHeight: 1.2 }}>{SHOP.name}</div>
      {(SHOP.address || SHOP.phone) && <div style={small}>{[SHOP.address, SHOP.phone && `☎ ${SHOP.phone}`].filter(Boolean).join(" · ")}</div>}
      {ids.length > 0 && <div style={{ ...small, fontSize: ids.length > 1 ? 10 : 11, display: "flex", justifyContent: "center", gap: 8, whiteSpace: "nowrap" }}>{ids.map((x) => <span key={x}>{x}</span>)}</div>}
      {SHOP.gstin && SHOP.gst_on && <div style={{ ...small, fontWeight: 700 }}>{t(docTitle())}</div>}
      <div style={{ ...ends, fontSize: 12, borderTop: "1.5px solid #000", borderBottom: "1.5px solid #000", margin: "3px 0 2px", padding: "2px 0 1px", whiteSpace: "nowrap" }}>
        <b>{t("bill")} #{bill.bill_no ?? bill.id.slice(0, 6)}{bill.order_type && ` · ${t(bill.order_type)}`}</b>
        <span>{d.toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "2-digit" })} {d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span>
      </div>
      {bill.table_name && <div style={{ fontWeight: 700, fontSize: 15 }}>{t("table")} {bill.table_name}</div>}
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <tbody>
          {bill.items.map((l, i) => (
            <tr key={i}>
              <td style={{ padding: 0 }}>{nameIn(lang, { name_en: l.name, name_mr: l.name_mr })}</td>
              <td style={right}>{l.unit === "250g" ? qtyLabel(l.unit, l.qty) : `${l.qty} × ${l.rate}`}</td>
              <td style={{ ...right, fontWeight: 700 }}>{l.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ ...ends, borderTop: "1.5px solid #000", marginTop: 2, paddingTop: 1 }}>
        <span style={{ fontSize: 12 }}>{pay}</span>
        <b style={{ fontSize: 20, lineHeight: 1.4, whiteSpace: "nowrap" }}>{t("total")} ₹{bill.total}</b>
      </div>
      {gst.length > 0 && (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, lineHeight: 1.25, borderTop: "1px dashed #000" }}>
          <tbody>
            <tr><td style={{ padding: 0 }}>GST</td><td style={right}>{t("taxable")}</td><td style={right}>CGST</td><td style={right}>SGST</td></tr>
            {gst.map((g) => <tr key={g.rate}><td style={{ padding: 0 }}>{g.rate}%</td><td style={right}>{rs(g.taxable)}</td><td style={right}>{rs(g.cgst)}</td><td style={right}>{rs(g.sgst)}</td></tr>)}
            {off !== 0 && <tr><td colSpan={3} style={{ padding: 0 }}>{t("roundOff")}</td><td style={right}>{rs(off)}</td></tr>}
          </tbody>
        </table>
      )}
      {chargesGst(SHOP) || !SHOP.gstin || !SHOP.gst_on ? null : <div style={small}>{t("compositionNote")}</div>}
      <div style={small}>{t("thanks").replace(/\s*\p{Extended_Pictographic}/gu, "")}</div>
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
/** `pic`: a small picture before the title, e.g. the item, so the counter sees at a glance which item is open. */
export function Modal({ title, onClose, children, pic, wide }: { title: string; onClose: () => void; children: React.ReactNode; pic?: React.ReactNode; wide?: boolean }) {
  const { t } = useLang();
  return (
    <div className="no-print fixed inset-0 bg-stone-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-3 z-10" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`rise bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl p-4 pt-2 sm:pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] w-full ${wide ? "sm:max-w-3xl" : "sm:max-w-md"} max-h-[92dvh] overflow-y-auto overscroll-contain space-y-3`} onClick={(e) => e.stopPropagation()}>
        <div className="sm:hidden mx-auto h-1.5 w-12 rounded-full bg-stone-300" aria-hidden />
        <div className="flex justify-between items-center gap-2">
          <div className="flex items-center gap-3 min-w-0">{pic}<h2 className="text-xl font-semibold min-w-0">{title}</h2></div>
          <button className="size-11 shrink-0 rounded-full bg-stone-100 text-xl active:scale-90 transition" aria-label={t("close")} onClick={onClose}><X className="size-5 mx-auto" aria-hidden /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
