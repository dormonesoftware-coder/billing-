"use client";
import { useEffect, useState } from "react";
import { billTotal, gramsForRupees, lineAmount, makeLine, matches, qtyLabel, type Bill, type Line, type Product } from "@/lib/bill";
import { cachedMenu, loadMenu, saveBill } from "@/lib/db";
import { nameIn, useLang } from "@/lib/i18n";
import { EDIT_KEY, Receipt, UpiQr, whatsappLink } from "./ui";
import { PdfButton } from "./invoice";

const SECTIONS = ["nashta", "farsan", "mithai"] as const;
const COLORS = { nashta: "bg-amber-100 border-amber-300", farsan: "bg-lime-100 border-lime-300", mithai: "bg-pink-100 border-pink-300" };

export default function Billing() {
  const { lang, t } = useLang();
  const [menu, setMenu] = useState<Product[]>([]);
  const [cart, setCart] = useState<Line[]>([]);
  const [weighing, setWeighing] = useState<Product | null>(null);
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState<Bill | null>(null);
  const [showCart, setShowCart] = useState(false); // phones only: the bill opens as a full-screen sheet
  const [editing, setEditing] = useState<Bill | null>(null); // bill opened from History with Edit

  useEffect(() => {
    Promise.resolve(cachedMenu()).then((m) => m.length && setMenu(m));
    loadMenu().then(setMenu);
    const raw = sessionStorage.getItem(EDIT_KEY);
    sessionStorage.removeItem(EDIT_KEY);
    if (raw) {
      const b: Bill = JSON.parse(raw);
      // Postgres numeric arrives as text: make qty/gst numbers again.
      const items = b.items.map((l) => ({ ...l, qty: Number(l.qty), gst_rate: Number(l.gst_rate ?? 0) }));
      Promise.resolve().then(() => { setEditing(b); setCart(items); });
    }
  }, []);
  const stopEditing = () => { setEditing(null); setCart([]); setShowCart(false); };

  const [query, setQuery] = useState("");
  const found = menu.filter((p) => matches(query, p));
  const total = billTotal(cart);
  const count = cart.reduce((n, l) => n + (l.unit === "250g" ? 1 : l.qty), 0);
  const other = lang === "en" ? "mr" : "en";
  // How much of each item is in the bill: shown as a badge on its tile (pieces/plates, or total grams).
  const inCart = new Map<number, number>();
  for (const l of cart) inCart.set(l.product_id, (inCart.get(l.product_id) ?? 0) + l.qty);

  function tap(p: Product) {
    setQuery(""); // ready for the next item
    if (p.unit === "250g") return setWeighing(p);
    const i = cart.findIndex((l) => l.product_id === p.id);
    if (i < 0) return setCart([...cart, makeLine(p, 1)]);
    bump(i, 1);
  }
  function remove(i: number) {
    const next = cart.filter((_, j) => j !== i);
    setCart(next);
    if (!next.length) setShowCart(false);
  }
  function bump(i: number, by: number) {
    const l = cart[i];
    const qty = l.qty + by;
    if (qty <= 0) return remove(i);
    setCart(cart.map((x, j) => (j === i ? { ...x, qty, amount: lineAmount(x.unit, x.rate, qty) } : x)));
  }

  if (done) return <Done bill={done} onNew={() => { setDone(null); stopEditing(); }} />;

  return (
    <div className="flex-1 flex flex-col md:flex-row min-h-0">
      {/* Item tiles */}
      <section className={`flex-1 overflow-y-auto p-3 pt-0 space-y-4 ${cart.length ? "pb-24" : ""} md:pb-3`}>
        <form className="sticky top-0 z-[1] bg-orange-50 pt-3 pb-1" role="search"
          onSubmit={(e) => { e.preventDefault(); if (found[0]) tap(found[0]); }}>
          <input className="inp" type="search" placeholder={`🔍 ${t("search")}`} aria-label={t("search")} value={query}
            onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery("")} />
        </form>
        {query && found.length === 0 && <p className="text-lg">{t("noMatch")} “{query}”</p>}
        {SECTIONS.filter((cat) => found.some((p) => p.category === cat)).map((cat) => (
          <div key={cat}>
            <h2 className="text-xl font-bold mb-2">{t(cat)}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2">
              {found.filter((p) => p.category === cat).map((p) => (
                <button key={p.id} onClick={() => tap(p)}
                  className={`relative min-h-24 rounded-xl border-2 p-2 text-left active:scale-95 transition ${COLORS[cat]} ${inCart.has(p.id) ? "ring-2 ring-green-700" : ""}`}>
                  {inCart.has(p.id) && (
                    <span className="absolute -top-2 -right-2 min-w-8 h-8 px-2 rounded-full bg-green-700 text-white text-base font-bold flex items-center justify-center shadow">
                      {p.unit === "250g" ? qtyLabel("250g", inCart.get(p.id)!) : inCart.get(p.id)}
                    </span>
                  )}
                  <div className="text-lg sm:text-xl font-bold leading-tight pr-6">{nameIn(lang, p)}</div>
                  <div className="text-xs text-neutral-500">{nameIn(other, p)}</div>
                  <div className="mt-1 font-bold">₹{p.price}<span className="font-normal text-sm">/{t(p.unit)}</span></div>
                </button>
              ))}
            </div>
          </div>
        ))}
        {menu.length === 0 && <p className="text-lg">{t("emptyMenu")}</p>}
      </section>

      {/* Phones: sticky bar with the running total; tapping it opens the bill. */}
      {cart.length > 0 && !showCart && (
        <button onClick={() => setShowCart(true)}
          className="md:hidden fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[5] flex items-center gap-3 rounded-2xl bg-green-700 text-white px-4 py-3 shadow-lg active:scale-[0.98] transition">
          <span className="text-left leading-tight"><span className="block text-sm opacity-90">{count} {t("itemsN")}</span><span className="text-2xl font-bold">₹{total}</span></span>
          <span className="ml-auto text-lg font-bold">{t("viewBill")} →</span>
        </button>
      )}

      {/* Cart: side panel on tablets and computers, full-screen sheet on phones */}
      <aside className={`${showCart ? "fixed inset-0 z-[6] flex" : "hidden"} md:static md:z-auto md:flex md:w-96 bg-white md:border-l-2 border-orange-200 flex-col min-h-0`}>
        <div className="md:hidden flex items-center justify-between px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] border-b-2">
          <h2 className="text-2xl font-bold">{t("bill")}</h2>
          <button className="btn w-12" aria-label={t("close")} onClick={() => setShowCart(false)}>✕</button>
        </div>
        {editing && (
          <div className="bg-yellow-100 border-b-2 border-yellow-300 p-2 flex items-center gap-2">
            <div className="flex-1 leading-tight"><b>✏️ {t("editing")} #{editing.bill_no} (₹{editing.total})</b><div className="text-sm">{t("editNote")}</div></div>
            <button className="btn text-sm" onClick={stopEditing}>{t("stopEdit")}</button>
          </div>
        )}
        <ul className="flex-1 overflow-y-auto divide-y">
          {cart.map((l, i) => (
            <li key={i} className="flex items-center gap-1.5 sm:gap-2 p-2">
              <div className="flex-1 min-w-0">
                <div className="text-lg font-bold truncate">{nameIn(lang, { name_en: l.name, name_mr: l.name_mr })}</div>
                <div className="text-sm text-neutral-500">{qtyLabel(l.unit, l.qty)} · ₹{l.rate}/{t(l.unit)}</div>
              </div>
              {l.unit !== "250g" && <>
                <button className="btn w-12" aria-label={t("less")} onClick={() => bump(i, -1)}>−</button>
                <span className="w-6 text-center text-lg">{l.qty}</span>
                <button className="btn w-12" aria-label={t("more")} onClick={() => bump(i, 1)}>+</button>
              </>}
              <span className="w-14 sm:w-16 text-right text-lg font-bold">₹{l.amount}</span>
              <button className="btn w-12 text-red-600" aria-label={t("remove")} onClick={() => remove(i)}>✕</button>
            </li>
          ))}
          {cart.length === 0 && <li className="p-6 text-center text-neutral-400">{t("tapItem")}</li>}
        </ul>
        <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t-2 space-y-2">
          <div className="flex justify-between items-baseline">
            <span className="text-xl">{t("total")}</span>
            <span className="text-5xl font-bold">₹{total}</span>
          </div>
          <div className="flex gap-2">
            <button className="btn flex-1" disabled={!cart.length} onClick={stopEditing}>{t("clear")}</button>
            <button className="btn btn-primary flex-[2] text-xl sm:text-2xl whitespace-nowrap" disabled={!cart.length} onClick={() => setPaying(true)}>{t("takePayment")}</button>
          </div>
        </div>
      </aside>

      {weighing && (
        <WeightSheet p={weighing} onClose={() => setWeighing(null)}
          onPick={(g) => { setCart([...cart, makeLine(weighing, g)]); setWeighing(null); }} />
      )}
      {paying && (
        <PaySheet total={total} onClose={() => setPaying(false)}
          onPaid={async (cash, upi, phone) => {
            const bill: Bill = { id: crypto.randomUUID(), created_at: new Date().toISOString(), total, cash, upi, customer_phone: phone, items: cart, ...(editing && { replaces: editing.id }) };
            bill.bill_no = await saveBill(bill);
            setPaying(false);
            setDone(bill);
          }} />
      )}
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const { t } = useLang();
  return (
    <div className="no-print fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center sm:p-3 z-10" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="bg-white rounded-t-2xl sm:rounded-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] w-full sm:max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center">
          <h2 className="text-2xl font-bold min-w-0">{title}</h2>
          <button className="btn w-12 shrink-0" aria-label={t("close")} onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function WeightSheet({ p, onPick, onClose }: { p: Product; onPick: (grams: number) => void; onClose: () => void }) {
  const { lang, t } = useLang();
  const [grams, setGrams] = useState("");
  const [rupees, setRupees] = useState("");
  return (
    <Modal title={`${nameIn(lang, p)} · ₹${p.price}/${t("250g")}`} onClose={onClose}>
      <div className="grid grid-cols-2 gap-2">
        {[100, 250, 500, 1000].map((g) => (
          <button key={g} className="btn h-20 text-2xl" onClick={() => onPick(g)}>
            {qtyLabel("250g", g)}<span className="block text-base font-normal">₹{lineAmount("250g", p.price, g)}</span>
          </button>
        ))}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (+grams > 0) onPick(+grams); }}>
        <input className="inp" type="number" inputMode="numeric" min={1} placeholder={t("grams")} value={grams} onChange={(e) => setGrams(e.target.value)} />
        <button className="btn btn-primary">{t("add")}</button>
      </form>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (+rupees > 0) onPick(gramsForRupees(p.price, +rupees)); }}>
        <input className="inp" type="number" inputMode="numeric" min={1} placeholder={t("rupeesWorth")} value={rupees} onChange={(e) => setRupees(e.target.value)} />
        <button className="btn btn-primary">{t("add")}</button>
      </form>
      {+rupees > 0 && <p className="text-lg">₹{rupees} = <b>{gramsForRupees(p.price, +rupees)} g</b> {t("weigh")}</p>}
    </Modal>
  );
}

function PaySheet({ total, onPaid, onClose }: { total: number; onPaid: (cash: number, upi: number, phone: string) => Promise<void>; onClose: () => void }) {
  const { t } = useLang();
  const [mode, setMode] = useState<"cash" | "upi" | "split">("cash");
  const [given, setGiven] = useState("");
  const [splitCash, setSplitCash] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const cash = mode === "cash" ? total : mode === "upi" ? 0 : Math.min(total, +splitCash || 0);
  const upi = total - cash;
  const change = (+given || 0) - total;

  return (
    <Modal title={`₹${total}`} onClose={onClose}>
      <div className="grid grid-cols-3 gap-2">
        {([["cash", t("cash")], ["upi", "UPI"], ["split", t("split")]] as const).map(([m, label]) => (
          <button key={m} className={`btn ${mode === m ? "btn-primary" : ""}`} onClick={() => setMode(m)}>{label}</button>
        ))}
      </div>

      {mode === "cash" && <>
        <input className="inp text-2xl" type="number" inputMode="numeric" placeholder={t("cashGiven")} value={given} onChange={(e) => setGiven(e.target.value)} />
        <div className="flex gap-2 flex-wrap">
          {[total, 50, 100, 200, 500, 2000].filter((n, i, a) => n >= total && a.indexOf(n) === i).map((n) => (
            <button key={n} className="btn" onClick={() => setGiven(String(n))}>₹{n}</button>
          ))}
        </div>
        {+given > 0 && <p className={`text-2xl font-bold ${change < 0 ? "text-red-600" : "text-green-700"}`}>
          {change < 0 ? `${t("shortBy")} ₹${-change}` : `${t("giveBack")} ₹${change}`}
        </p>}
      </>}

      {mode === "split" && (
        <input className="inp text-2xl" type="number" inputMode="numeric" placeholder={t("cashPart")} value={splitCash} onChange={(e) => setSplitCash(e.target.value)} />
      )}
      {upi > 0 && <div className="text-center"><p className="text-lg">UPI ₹{upi} — {t("scanQr")}</p><UpiQr amount={upi} /></div>}

      <input className="inp" type="tel" inputMode="numeric" placeholder={t("phone")} value={phone} onChange={(e) => setPhone(e.target.value)} />
      <button className="btn btn-primary w-full text-2xl h-16" disabled={busy || (mode === "cash" && +given > 0 && change < 0)}
        onClick={async () => { setBusy(true); await onPaid(cash, upi, phone); }}>
        {t("paid")}
      </button>
    </Modal>
  );
}

function Done({ bill, onNew }: { bill: Bill; onNew: () => void }) {
  const { lang, t } = useLang();
  useEffect(() => {
    const timer = setTimeout(() => window.print(), 300);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="m-auto w-full max-w-md sm:max-w-none text-center space-y-4 p-6">
      <p className="text-6xl">✅</p>
      <p className="text-3xl font-bold">₹{bill.total} — {t("bill")} #{bill.bill_no ?? `(${t("syncPending")})`}</p>
      {!bill.bill_no && <p className="text-yellow-700">{t("savedOffline")}</p>}
      <div className="flex flex-col sm:flex-row gap-2 justify-center">
        <button className="btn" onClick={() => window.print()}>{t("printAgain")}</button>
        <PdfButton bill={bill} />
        <a className="btn inline-flex items-center justify-center" target="_blank" rel="noreferrer" href={whatsappLink(bill, lang, bill.customer_phone)}>WhatsApp</a>
        <button className="btn btn-primary text-2xl px-8 order-first sm:order-none" autoFocus onClick={onNew}>{t("newBill")}</button>
      </div>
      <Receipt bill={bill} />
    </div>
  );
}
