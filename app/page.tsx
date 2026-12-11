"use client";
import { useEffect, useRef, useState } from "react";
import { billMoney, chargesGst, gramsForRupees, lineAmount, makeLine, matches, qtyByUnit, qtyLabel, rs, type Bill, type Line, type OrderType, type Product } from "@/lib/bill";
import { cachedMenu, cachedTopSellers, loadMenu, loadRange, loadTopSellers, localDay, saveBill, SHOP } from "@/lib/db";
import { nameIn, useLang } from "@/lib/i18n";
import { EDIT_KEY, EMOJI, STRIPE, Modal, Receipt, SECTIONS, UpiQr, whatsappLink } from "./ui";
import { PdfButton } from "./invoice";


export default function Billing() {
  const { lang, t } = useLang();
  const [menu, setMenu] = useState<Product[]>([]);
  const [cart, setCart] = useState<Line[]>([]);
  const [weighing, setWeighing] = useState<Product | null>(null);
  const [reweigh, setReweigh] = useState<number | null>(null); // bill line whose grams are being changed
  const [adjusting, setAdjusting] = useState<Product | null>(null); // long-pressed tile: change or remove that item
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState<Bill | null>(null);
  const [showCart, setShowCart] = useState(false); // phones only: the bill opens as a full-screen sheet
  const [editing, setEditing] = useState<Bill | null>(null); // bill opened from History with Edit
  const [orderType, setOrderType] = useState<OrderType>("takeaway");
  const [top, setTop] = useState<string[]>([]); // best sellers, for the Most sold section
  const [view_, setView] = useState<"all" | "top" | (typeof SECTIONS)[number]>("all");
  const pickOrder = (o: OrderType) => { setOrderType(o); localStorage.setItem("order-type", o); }; // the counter's usual choice stays

  useEffect(() => {
    Promise.resolve(cachedMenu()).then((m) => m.length && setMenu(m));
    const usual = localStorage.getItem("order-type");
    if (usual === "dine_in" || usual === "takeaway") Promise.resolve().then(() => setOrderType(usual));
    loadMenu().then(setMenu);
    Promise.resolve(cachedTopSellers()).then(setTop);
    loadTopSellers().then(setTop);
    const raw = sessionStorage.getItem(EDIT_KEY);
    sessionStorage.removeItem(EDIT_KEY);
    if (raw) {
      const b: Bill = JSON.parse(raw);
      // Postgres numeric arrives as text: make qty/gst numbers again.
      const items = b.items.map((l) => ({ ...l, qty: Number(l.qty), gst_rate: Number(l.gst_rate ?? 0) }));
      Promise.resolve().then(() => { setEditing(b); setCart(items); if (b.order_type) setOrderType(b.order_type); });
    }
  }, []);
  const stopEditing = () => { setEditing(null); setCart([]); setShowCart(false); };

  const [query, setQuery] = useState("");
  const found = menu.filter((p) => matches(query, p));
  const cats = SECTIONS.filter((cat) => found.some((p) => p.category === cat)); // sections that have items to show
  const money = billMoney(cart, chargesGst(SHOP)); // prices include GST; shown when the shop charges it
  const total = money.total;
  const q = qtyByUnit(cart);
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
  /** Sets an item's total in the bill (pieces/plates, or grams). 0 removes it. Keeps its place and its rate in the bill. */
  function setItemQty(p: Product, qty: number) {
    const first = cart.findIndex((l) => l.product_id === p.id);
    const rest = cart.filter((l) => l.product_id !== p.id);
    if (qty <= 0) { setCart(rest); if (!rest.length) setShowCart(false); return; }
    const old = cart[first];
    const line = old ? { ...old, qty, amount: lineAmount(old.unit, old.rate, qty) } : makeLine(p, qty);
    setCart(first < 0 ? [...cart, line] : [...rest.slice(0, first), line, ...rest.slice(first)]);
  }
  const hold = useLongPress(setAdjusting);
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

  // Most sold: the 6 best sellers that are on the menu now; hidden while searching.
  const best = query ? [] : top.map((n) => menu.find((p) => p.name_en === n)).filter((p): p is Product => !!p).slice(0, 6);
  // Category bar filters the grid (like a POS). Searching always looks through everything.
  const view = query ? "all" : view_ === "top" && !best.length ? "all" : view_;
  const shownCats = view === "all" ? cats : cats.filter((c) => c === view);
  const heading = "flex items-center gap-2 text-lg font-bold mb-2 text-stone-800 after:flex-1 after:h-px after:bg-stone-300";
  const grid = "grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5";
  const tile = (p: Product) => {
    const n = inCart.get(p.id);
    return (
      <button key={p.id} {...hold(p, () => tap(p))} style={{ WebkitTouchCallout: "none" }}
        className={`card relative select-none min-h-28 p-3 pl-4 text-left overflow-hidden flex flex-col active:scale-95 hover:-translate-y-0.5 hover:shadow-lg transition ${n ? "ring-2 ring-green-600 bg-green-50/60" : ""}`}>
        <span className={`absolute inset-y-0 left-0 w-1.5 ${STRIPE[p.category]}`} aria-hidden />
        <div className="text-lg sm:text-xl font-bold leading-tight">{nameIn(lang, p)}</div>
        <div className="text-xs text-stone-500">{nameIn(other, p)}</div>
        <div className="mt-auto pt-2 flex items-center justify-between gap-1">
          <span className="font-bold text-lg">₹{p.price}<span className="text-xs font-normal text-stone-500">/{t(p.unit)}</span></span>
          {n
            ? <span className="rounded-full bg-green-600 text-white text-sm font-bold px-2.5 py-1 shadow">✓ {p.unit === "250g" ? qtyLabel("250g", n) : n}</span>
            : <span className="rounded-lg border-2 border-orange-500 text-orange-600 text-xs font-extrabold px-2 py-1 uppercase">+ {t("add")}</span>}
        </div>
      </button>
    );
  };
  const chips: [typeof view_, string, string][] = [["all", "🍽️", t("allItems")], ...(best.length ? [["top", "⭐", t("popular")] as [typeof view_, string, string]] : []),
    ...cats.map((c) => [c, EMOJI[c], t(c)] as [typeof view_, string, string])];

  return (
    <div className="flex-1 flex flex-col md:flex-row min-h-0">
      {/* Item tiles */}
      <section className={`flex-1 overflow-y-auto p-3 pt-0 space-y-4 ${cart.length ? "pb-24" : ""} md:pb-3`}>
        <Today />
        <form className="sticky top-0 z-[1] bg-[#faf6f0]/95 backdrop-blur -mx-3 px-3 pt-3 pb-2" role="search"
          onSubmit={(e) => { e.preventDefault(); if (found[0]) tap(found[0]); }}>
          <input className="inp" type="search" placeholder={`🔍 ${t("search")}`} aria-label={t("search")} value={query}
            onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery("")} />
          {!query && chips.length > 2 && (
            <div className="flex gap-2 pt-2 overflow-x-auto no-scrollbar -mx-3 px-3" role="group" aria-label={t("section")}>
              {chips.map(([v, icon, label]) => (
                <button key={v} type="button" className="chip" aria-pressed={view === v} onClick={() => setView(v)}>
                  <span aria-hidden>{icon}</span>{label}
                </button>
              ))}
            </div>
          )}
        </form>
        {menu.length > 0 && <p className="text-sm text-stone-500 -mt-2">💡 {t("holdHint")}</p>}
        {query && found.length === 0 && <p className="text-lg">{t("noMatch")} “{query}”</p>}
        {(view === "all" || view === "top") && best.length > 0 && (
          <div>
            <h2 className={heading}>⭐ {t("mostSold")}</h2>
            <div className={grid}>{best.map(tile)}</div>
          </div>
        )}
        {view !== "top" && shownCats.map((cat) => (
          <div key={cat}>
            <h2 className={heading}>{EMOJI[cat]} {t(cat)}</h2>
            <div className={grid}>{found.filter((p) => p.category === cat).map(tile)}</div>
          </div>
        ))}
        {menu.length === 0 && <p className="text-lg">{t("emptyMenu")}</p>}
      </section>

      {/* Phones: sticky bar with the running total; tapping it opens the bill. */}
      {cart.length > 0 && !showCart && (
        <button onClick={() => setShowCart(true)}
          className="rise md:hidden fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[5] flex items-center gap-3 rounded-2xl bg-linear-to-r from-green-600 to-green-800 text-white pl-2 pr-4 py-2 shadow-xl shadow-green-900/30 active:scale-[0.98] transition">
          <span className="size-12 rounded-xl bg-white/20 grid place-items-center text-xl font-bold">{count}</span>
          <span className="text-left leading-tight"><span className="block text-xs uppercase tracking-wider opacity-90">{t("itemsN")}</span><span className="text-2xl font-bold">₹{total}</span></span>
          <span className="ml-auto text-lg font-bold">{t("viewBill")} →</span>
        </button>
      )}

      {/* Cart: floating panel on tablets and computers, full-screen sheet on phones */}
      <aside className={`${showCart ? "fixed inset-0 z-[6] flex rise" : "hidden"} md:static md:z-auto md:flex md:w-[25rem] md:m-3 md:ml-0 md:rounded-3xl md:shadow-xl md:border md:border-stone-200 md:overflow-hidden bg-[#fffdf9] flex-col min-h-0`}>
        <div className="flex items-center justify-between gap-2 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] md:pt-3 bg-linear-to-r from-orange-600 to-red-700 text-white">
          <h2 className="text-2xl font-bold">🧾 {t("bill")} {cart.length > 0 && <span className="ml-1 align-middle text-sm bg-white/25 rounded-full px-2.5 py-0.5">{cart.length}</span>}</h2>
          <button className="md:hidden size-11 rounded-full bg-white/20 text-xl active:scale-90" aria-label={t("close")} onClick={() => setShowCart(false)}>✕</button>
        </div>
        {editing && (
          <div className="bg-yellow-100 border-b border-yellow-300 p-2 flex items-center gap-2">
            <div className="flex-1 leading-tight"><b>✏️ {t("editing")} #{editing.bill_no} (₹{editing.total})</b><div className="text-sm">{t("editNote")}</div></div>
            <button className="btn text-sm" onClick={stopEditing}>{t("stopEdit")}</button>
          </div>
        )}
        <div className="px-3 pt-3">
          <div className="seg" role="group" aria-label={t("orderType")}>
            {(["dine_in", "takeaway"] as const).map((o) => (
              <button key={o} aria-pressed={orderType === o} onClick={() => pickOrder(o)}>{o === "dine_in" ? "🍽️" : "🛍️"} {t(o)}</button>
            ))}
          </div>
        </div>
        <ul className="flex-1 overflow-y-auto p-3 space-y-2">
          {cart.map((l, i) => (
            <li key={i} className="card p-3 space-y-2">
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-lg font-bold leading-tight">{nameIn(lang, { name_en: l.name, name_mr: l.name_mr })}</div>
                  <div className="text-sm text-stone-500">₹{l.rate}/{t(l.unit)}</div>
                </div>
                <span className="text-xl font-bold">₹{l.amount}</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 p-1">
                  {l.unit === "250g" ? <>
                    <button className="round size-10 text-xl" aria-label={`${t("less")} 50 g`} onClick={() => bump(i, -50)}>−</button>
                    <button className="min-w-24 h-10 px-2 rounded-full text-lg font-bold underline decoration-dashed decoration-orange-400 underline-offset-4 active:scale-95"
                      aria-label={`${qtyLabel("250g", l.qty)}: ${t("changeWeight")}`} onClick={() => setReweigh(i)}>{qtyLabel("250g", l.qty)} ✎</button>
                    <button className="round size-10 text-xl" aria-label={`${t("more")} 50 g`} onClick={() => bump(i, 50)}>+</button>
                  </> : <>
                    <button className="round size-10 text-xl" aria-label={t("less")} onClick={() => bump(i, -1)}>−</button>
                    <span className="min-w-10 text-center text-xl font-bold">{l.qty}</span>
                    <button className="round size-10 text-xl" aria-label={t("more")} onClick={() => bump(i, 1)}>+</button>
                  </>}
                </div>
                <button className="ml-auto size-11 rounded-full bg-red-50 text-red-600 text-lg active:scale-90" aria-label={t("remove")} onClick={() => remove(i)}>🗑</button>
              </div>
            </li>
          ))}
          {cart.length === 0 && (
            <li className="py-12 text-center text-stone-400 space-y-2">
              <div className="text-6xl opacity-60" aria-hidden>🛒</div>
              <p className="text-lg">{t("tapItem")}</p>
            </li>
          )}
        </ul>
        <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-stone-200 bg-white space-y-2">
          {cart.length > 0 && (
            <div className="flex justify-between gap-2 text-stone-600">
              <span>{t("itemsLabel")}: <b className="text-stone-900">{cart.length}</b></span>
              <span className="text-right">{t("qtyWord")}: <b className="text-stone-900">{[q.plate && `${q.plate} ${t("plate")}`, q.piece && `${q.piece} ${t("piece")}`, q["250g"] && qtyLabel("250g", q["250g"])].filter(Boolean).join(" + ")}</b></span>
            </div>
          )}
          {money.tax > 0 && (
            <div className="leading-snug">
              {money.rows.map((g) => <div key={g.rate} className="flex justify-between text-stone-500"><span>{t("inclGst")} {g.rate}%</span><span>₹{rs(g.cgst + g.sgst)}</span></div>)}
            </div>
          )}
          <div className="flex justify-between items-center rounded-2xl bg-orange-50 border border-orange-200 px-4 py-2">
            <span className="label text-orange-800">{t("total")}</span>
            <span className="text-5xl font-bold text-orange-900">₹{total}</span>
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
      {reweigh !== null && cart[reweigh] && (() => {
        const l = cart[reweigh];
        const p = { id: l.product_id, name_en: l.name, name_mr: l.name_mr, unit: "250g", price: l.rate } as Product; // the bill's own rate
        return <WeightSheet p={p} current={l.qty} action={t("setQty")} onClose={() => setReweigh(null)}
          onPick={(g) => { bump(reweigh, g - l.qty); setReweigh(null); }} />;
      })()}
      {adjusting && (
        <QtySheet p={adjusting} qty={inCart.get(adjusting.id) ?? 0} rate={cart.find((l) => l.product_id === adjusting.id)?.rate ?? adjusting.price} onSet={(q) => setItemQty(adjusting, q)} onClose={() => setAdjusting(null)} />
      )}
      {paying && (
        <PaySheet total={total} onClose={() => setPaying(false)}
          onPaid={async (cash, upi, phone) => {
            const bill: Bill = { id: crypto.randomUUID(), created_at: new Date().toISOString(), total, gst: money.tax, cash, upi, customer_phone: phone, order_type: orderType, items: cart, ...(editing && { replaces: editing.id }) };
            bill.bill_no = await saveBill(bill);
            setPaying(false);
            setDone(bill);
          }} />
      )}
    </div>
  );
}

/** Today's income on this counter's screen: server total plus unsent bills. Tap the eye to hide it from customers. */
function Today() {
  const { t } = useLang();
  const [sum, setSum] = useState<{ total: number; bills: number; cash: number; upi: number } | null>(null);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    Promise.resolve().then(() => setHidden(localStorage.getItem("hide-today") === "1"));
    const day = localDay();
    loadRange(day, day, "day").then(({ bills, error }) => {
      if (error) return; // offline: show nothing rather than a wrong number
      setSum(bills.reduce((s, b) => ({ total: s.total + b.total, bills: s.bills + (b.count ?? 1), cash: s.cash + b.cash, upi: s.upi + b.upi }),
        { total: 0, bills: 0, cash: 0, upi: 0 }));
    });
  }, []);
  if (!sum) return null;
  const n = (x: number) => (hidden ? "••••" : `₹${Math.round(x).toLocaleString("en-IN")}`);
  const toggle = () => { localStorage.setItem("hide-today", hidden ? "0" : "1"); setHidden(!hidden); };
  return (
    <div className="mt-3 rounded-3xl bg-linear-to-br from-emerald-500 via-green-600 to-teal-700 text-white px-4 py-3 shadow-lg shadow-green-900/20 relative overflow-hidden">
      <span className="absolute -right-6 -top-6 size-28 rounded-full bg-white/10" aria-hidden />
      <span className="absolute right-10 -bottom-10 size-24 rounded-full bg-white/10" aria-hidden />
      <div className="flex items-center gap-2 relative">
        <span className="text-sm font-bold uppercase tracking-wider opacity-90">💰 {t("todayIncome")}</span>
        <button className="ml-auto rounded-full bg-white/20 px-3 py-1 text-sm font-bold active:scale-95" onClick={toggle}>{hidden ? `👁 ${t("show")}` : `🙈 ${t("hide")}`}</button>
      </div>
      <div className="text-4xl font-bold relative">{n(sum.total)}</div>
      <div className="flex flex-wrap gap-1.5 mt-1.5 text-sm relative">
        <span className="rounded-full bg-white/20 px-2.5 py-0.5">🧾 {sum.bills} {t("bills")}</span>
        <span className="rounded-full bg-white/20 px-2.5 py-0.5">💵 {t("cash")} {n(sum.cash)}</span>
        <span className="rounded-full bg-white/20 px-2.5 py-0.5">📱 UPI {n(sum.upi)}</span>
      </div>
    </div>
  );
}

/** Press and hold (or right-click) a tile for `onLong`; a plain tap still runs `onTap`.
 *  Moving the finger (scrolling) cancels the hold; a hold never also counts as a tap. */
function useLongPress(onLong: (p: Product) => void, ms = 500) {
  const timer = useRef<number | undefined>(undefined);
  const start = useRef({ x: 0, y: 0 });
  const fired = useRef(false);
  const cancel = () => clearTimeout(timer.current);
  return (p: Product, onTap: () => void) => {
    const long = () => { cancel(); fired.current = true; navigator.vibrate?.(30); onLong(p); };
    return {
      onPointerDown: (e: React.PointerEvent) => {
        fired.current = false; start.current = { x: e.clientX, y: e.clientY };
        cancel(); timer.current = window.setTimeout(long, ms);
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel();
      },
      onPointerUp: cancel, onPointerLeave: cancel, onPointerCancel: cancel,
      onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); if (!fired.current) long(); }, // right-click; Android's own long-press
      onClick: () => { if (fired.current) { fired.current = false; return; } onTap(); },
    };
  };
}

/** Change or remove one item: big −/+ , quick amounts, exact grams. Every change goes straight into the bill. */
function QtySheet({ p, qty, rate, onSet, onClose }: { p: Product; qty: number; rate: number; onSet: (qty: number) => void; onClose: () => void }) {
  const { lang, t } = useLang();
  const [grams, setGrams] = useState("");
  const weight = p.unit === "250g";
  const step = weight ? 50 : 1;
  const quick = weight ? [100, 250, 500, 1000] : [1, 2, 3, 4, 5, 6, 8, 10];
  return (
    <Modal title={`${nameIn(lang, p)} · ₹${rate}/${t(p.unit)}`} onClose={onClose}>
      <div className="flex items-center justify-center gap-3">
        <button className="btn h-20 w-20 text-4xl" aria-label={t("less")} disabled={qty <= 0} onClick={() => onSet(Math.max(0, qty - step))}>−</button>
        <div className="min-w-32 text-center" aria-live="polite">
          <div className="text-4xl font-bold">{qty ? (weight ? qtyLabel("250g", qty) : qty) : 0}</div>
          <div className="text-lg text-neutral-500">{qty ? `₹${lineAmount(p.unit, rate, qty)}` : t("notInBill")}</div>
        </div>
        <button className="btn h-20 w-20 text-4xl" aria-label={t("more")} onClick={() => onSet(qty + step)}>+</button>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {quick.map((q) => (
          <button key={q} aria-pressed={qty === q} className={`btn px-1 ${qty === q ? "bg-green-700 border-green-700 text-white" : ""}`} onClick={() => onSet(q)}>
            {weight ? qtyLabel("250g", q) : q}
          </button>
        ))}
      </div>
      {weight && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (+grams > 0) { onSet(Math.round(+grams)); setGrams(""); } }}>
          <input className="inp" type="number" inputMode="numeric" min={1} placeholder={t("grams")} value={grams} onChange={(e) => setGrams(e.target.value)} />
          <button className="btn btn-primary">{t("setQty")}</button>
        </form>
      )}
      <div className="flex gap-2">
        <button className="btn btn-danger flex-1 leading-tight" disabled={qty <= 0} onClick={() => { onSet(0); onClose(); }}>🗑 {t("removeFromBill")}</button>
        <button className="btn btn-primary flex-1" onClick={onClose}>{t("done")}</button>
      </div>
    </Modal>
  );
}

/** Pick a weight: quick buttons, typed grams, or "₹ worth". `current` marks the weight a bill line already has (changing it). */
function WeightSheet({ p, onPick, onClose, current, action }: { p: Product; onPick: (grams: number) => void; onClose: () => void; current?: number; action?: string }) {
  const { lang, t } = useLang();
  const [grams, setGrams] = useState("");
  const [rupees, setRupees] = useState("");
  return (
    <Modal title={`${nameIn(lang, p)} · ₹${p.price}/${t("250g")}`} onClose={onClose}>
      {current !== undefined && <p className="text-lg">{t("inBillNow")}: <b>{qtyLabel("250g", current)}</b> · ₹{lineAmount("250g", p.price, current)}</p>}
      <div className="grid grid-cols-2 gap-2">
        {[100, 250, 500, 1000].map((g) => (
          <button key={g} aria-pressed={current === g} className={`btn h-20 text-2xl ${current === g ? "bg-green-700 border-green-700 text-white" : ""}`} onClick={() => onPick(g)}>
            {qtyLabel("250g", g)}<span className="block text-base font-normal">₹{lineAmount("250g", p.price, g)}</span>
          </button>
        ))}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (+grams > 0) onPick(+grams); }}>
        <input className="inp" type="number" inputMode="numeric" min={1} placeholder={t("grams")} value={grams} onChange={(e) => setGrams(e.target.value)} />
        <button className="btn btn-primary">{action ?? t("add")}</button>
      </form>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (+rupees > 0) onPick(gramsForRupees(p.price, +rupees)); }}>
        <input className="inp" type="number" inputMode="numeric" min={1} placeholder={t("rupeesWorth")} value={rupees} onChange={(e) => setRupees(e.target.value)} />
        <button className="btn btn-primary">{action ?? t("add")}</button>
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
    <Modal title={t("payTitle")} onClose={onClose}>
      <div className="rounded-2xl bg-linear-to-br from-orange-500 via-orange-600 to-red-700 text-white p-4 text-center shadow-lg shadow-orange-900/20">
        <div className="label text-orange-100">{t("total")}</div>
        <div className="text-5xl font-bold">₹{total}</div>
      </div>
      <div className="grid grid-cols-3 gap-2" role="group">
        {([["cash", "💵", t("cash")], ["upi", "📱", "UPI"], ["split", "➗", t("split")]] as const).map(([m, icon, label]) => (
          <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}
            className={`rounded-2xl border-2 p-3 flex flex-col items-center gap-1 text-lg font-bold active:scale-95 transition ${mode === m ? "border-green-600 bg-green-50 text-green-800 shadow-md" : "border-stone-200 bg-white"}`}>
            <span className="text-3xl" aria-hidden>{icon}</span>{label}
          </button>
        ))}
      </div>

      {mode === "cash" && <>
        <input className="inp text-2xl" type="number" inputMode="numeric" placeholder={t("cashGiven")} value={given} onChange={(e) => setGiven(e.target.value)} />
        <div className="flex gap-2 flex-wrap">
          {[total, 50, 100, 200, 500, 2000].filter((n, i, a) => n >= total && a.indexOf(n) === i).map((n) => (
            <button key={n} className={`min-h-12 px-4 rounded-xl border-2 font-bold active:scale-95 transition ${+given === n ? "bg-emerald-600 border-emerald-600 text-white" : "bg-emerald-50 border-emerald-300 text-emerald-900"}`} onClick={() => setGiven(String(n))}>₹{n}</button>
          ))}
        </div>
        {+given > 0 && <p className={`rounded-2xl p-3 text-center text-2xl font-bold ${change < 0 ? "bg-red-50 text-red-600" : "bg-green-50 text-green-700"}`}>
          {change < 0 ? `${t("shortBy")} ₹${-change}` : `${t("giveBack")} ₹${change}`}
        </p>}
      </>}

      {mode === "split" && (
        <input className="inp text-2xl" type="number" inputMode="numeric" placeholder={t("cashPart")} value={splitCash} onChange={(e) => setSplitCash(e.target.value)} />
      )}
      {upi > 0 && <div className="card text-center p-3"><p className="text-lg font-bold">UPI ₹{upi}</p><p className="text-stone-500">{t("scanQr")}</p><UpiQr amount={upi} /></div>}

      <input className="inp" type="tel" inputMode="numeric" placeholder={t("phone")} value={phone} onChange={(e) => setPhone(e.target.value)} />
      <button className="btn btn-primary w-full text-2xl h-16 rounded-2xl" disabled={busy || (mode === "cash" && +given > 0 && change < 0)}
        onClick={async () => { setBusy(true); await onPaid(cash, upi, phone); }}>
        {t("paid")}
      </button>
    </Modal>
  );
}

function Done({ bill, onNew }: { bill: Bill; onNew: () => void }) {
  const { lang, t } = useLang();
  // Next keeps this screen alive while another page is open and re-runs effects on return: print each bill once only.
  const printed = useRef(false);
  useEffect(() => {
    if (printed.current) return;
    const timer = setTimeout(() => { printed.current = true; window.print(); }, 300);
    return () => clearTimeout(timer);
  }, []);
  const action = "card min-h-20 flex flex-col items-center justify-center gap-1 font-bold active:scale-95 transition";
  return (
    <div className="m-auto w-full max-w-md text-center space-y-5 p-6 overflow-y-auto">
      <div className="pop mx-auto size-28 rounded-full bg-green-100 grid place-items-center">
        <div className="size-20 rounded-full bg-linear-to-br from-green-500 to-green-700 text-white text-5xl grid place-items-center shadow-lg shadow-green-900/30">✓</div>
      </div>
      <div className="rise">
        <p className="label">{t("bill")} #{bill.bill_no ?? `(${t("syncPending")})`}</p>
        <p className="text-6xl font-bold">₹{bill.total}</p>
        <p className="text-stone-500 mt-1">{bill.items.length} {t("itemsN")} · {bill.upi ? (bill.cash ? `${t("cash")} + UPI` : "📱 UPI") : `💵 ${t("cash")}`}{bill.order_type && ` · ${t(bill.order_type)}`}</p>
      </div>
      {!bill.bill_no && <p className="alert bg-yellow-50 border-yellow-300 text-yellow-800">{t("savedOffline")}</p>}
      <div className="grid grid-cols-3 gap-2 rise">
        <button className={action} onClick={() => window.print()}>{t("printAgain")}</button>
        <PdfButton bill={bill} className={action} />
        <a className={`${action} text-green-700`} target="_blank" rel="noreferrer" href={whatsappLink(bill, lang, bill.customer_phone)}><span className="text-2xl" aria-hidden>💬</span>WhatsApp</a>
      </div>
      <button className="btn btn-primary w-full text-2xl h-16 rounded-2xl" autoFocus onClick={onNew}>{t("newBill")}</button>
      <Receipt bill={bill} />
    </div>
  );
}
