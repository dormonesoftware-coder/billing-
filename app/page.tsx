"use client";
import { useEffect, useRef, useState } from "react";
import { Armchair, ArrowRight, Banknote, Check, Eye, EyeOff, MessageCircle, Pencil, Printer, ReceiptText, Save, Search, ShoppingBag, Smartphone, Split, Trash2, TrendingUp, Utensils, X, type LucideIcon } from "lucide-react";
import { billMoney, chargesGst, gramsForRupees, lineAmount, makeLine, matches, qtyByUnit, qtyLabel, rs, type Bill, type Line, type OrderType, type Product } from "@/lib/bill";
import { cachedMenu, cachedTopSellers, keepOpenOrder, loadMenu, loadRange, loadTopSellers, localDay, saveBill, SHOP } from "@/lib/db";
import { addedSince, tableLabel, type OpenOrder } from "@/lib/tables";
import { nameIn, useLang } from "@/lib/i18n";
import { isLocked, useShopApp } from "@/lib/lock";
import { usePrefs } from "@/lib/prefs";
import { EDIT_KEY, Food, Modal, Receipt, Rupee, UpiQr, useSections, whatsappLink } from "./ui";
import { PdfButton } from "./invoice";
import { usePrint } from "./printer";
import { TABLE_KEY, TablePicker } from "./tables";


export default function Billing() {
  const { lang, t } = useLang();
  const [menu, setMenu] = useState<Product[]>([]);
  const [cart, setCart] = useState<Line[]>([]);
  const [weighing, setWeighing] = useState<Product | null>(null);
  const [reweigh, setReweigh] = useState<number | null>(null); // bill line whose grams are being changed
  const [adjusting, setAdjusting] = useState<Product | null>(null); // long-pressed tile: change or remove that item
  const [paying, setPaying] = useState<false | "cash" | "upi" | "split">(false);
  const [done, setDone] = useState<Bill | null>(null);
  const [showCart, setShowCart] = useState(false); // phones only: the bill opens as a full-screen sheet
  const [editing, setEditing] = useState<Bill | null>(null); // bill opened from History with Edit
  const [orderType, setOrderType] = useState<OrderType>("takeaway");
  const [top, setTop] = useState<string[]>([]); // best sellers, for the Most sold section
  const [active, setActive] = useState(""); // section under the sticky bar
  const [method, setMethod] = useState<"cash" | "upi" | "split">("cash");
  const [saving, setSaving] = useState(false);
  const [table, setTable] = useState<OpenOrder | null>(null); // dine-in: the table (and customer) this bill is for
  const [picking, setPicking] = useState(false); // table chooser open
  const [tableErr, setTableErr] = useState(false);
  const [before, setBefore] = useState<Line[]>([]); // what the table order already had when it was opened
  const [saved, setSaved] = useState<{ label: string; added: string } | null>(null); // "Order saved" message
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(null), 5000);
    return () => clearTimeout(timer);
  }, [saved]);
  const [undo, setUndo] = useState<{ p: Product; before: Line[]; after: Line[] } | null>(null); // item just taken off with a tile's −
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(timer);
  }, [undo]);
  const scroller = useRef<HTMLElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const today = useToday();
  const { hideTop, tables = [], payFirst } = usePrefs(), app = useShopApp();
  const running = table && !payFirst ? table : null; // a table order kept open until it is paid: saved as it changes
  const unsaved = useRef<(() => void) | null>(null);
  const kept = useRef<Line[] | null>(null); // the cart as last loaded or saved: coming back to this page must not save an old copy again
  useEffect(() => {
    unsaved.current = null;
    if (!running || cart === kept.current) return;
    const save = () => { unsaved.current = null; kept.current = cart; keepOpenOrder({ ...running, items: cart }).then((e) => { if (e) kept.current = null; setTableErr(!!e); }); };
    unsaved.current = save;
    const timer = setTimeout(save, 400);
    return () => clearTimeout(timer);
  }, [cart, running]);
  useEffect(() => () => unsaved.current?.(), []); // going to another page right after tapping an item still saves it
  /** Saves the table order now (leaving it, or switching to another one). */
  const keepNow = () => { if (running) keepOpenOrder({ ...running, items: cart }).then((e) => setTableErr(!!e)); };
  const secret = isLocked(app, "navReport") || isLocked(app, "navHistory"); // sales are private, so not here either
  useEffect(() => { // "/" jumps to the search box on a computer keyboard
    const key = (e: KeyboardEvent) => { if (e.key === "/" && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); search.current?.focus(); } };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const pickOrder = (o: OrderType) => {
    setOrderType(o); localStorage.setItem("order-type", o); // the counter's usual choice stays
    if (o === "dine_in" && tables.length && !editing) setPicking(true);
    if (o === "takeaway" && table) { if (running) { keepNow(); setCart([]); } setTable(null); }
  };
  /** The "Order saved" message: which table, and what was newly added to it. */
  const announce = (o: OpenOrder, items: Line[]) => {
    const added = addedSince(before, items).map((a) => `${nameIn(lang, { name_en: a.line.name, name_mr: a.line.name_mr })} ${qtyLabel(a.line.unit, a.qty)}`);
    setSaved({ label: `${t("table")} ${tableLabel(o.table_name, o.part, o.name)}`, added: added.length ? `${t("newWord")}: ${added.join(", ")}` : t("nothingNew") });
  };
  function pickTable(o: OpenOrder) {
    if (running?.id === o.id) return setPicking(false); // already open here
    setPicking(false); setTableErr(false);
    if (!payFirst) {
      if (running) { keepNow(); announce(running, cart); kept.current = o.items; setCart(o.items); } // the other table's order stays saved
      else setCart([...o.items, ...cart]);        // items tapped before choosing a table join this order
    }
    setTable(o); setBefore(o.items);
  }
  /** Post-bill: the order stays on its table; the counter is free for the next one. */
  async function leaveTable() {
    if (!running) return;
    const e = await keepOpenOrder({ ...running, items: cart });
    if (e) return setTableErr(true);
    announce(running, cart);
    setTable(null); setCart([]); setShowCart(false); setBefore([]);
  }

  useEffect(() => {
    Promise.resolve(cachedMenu()).then((m) => m.length && setMenu(m));
    const usual = localStorage.getItem("order-type");
    if (usual === "dine_in" || usual === "takeaway") Promise.resolve().then(() => setOrderType(usual));
    loadMenu().then(setMenu);
    Promise.resolve(cachedTopSellers()).then(setTop);
    loadTopSellers().then(setTop);
    const picked = sessionStorage.getItem(TABLE_KEY); // a table tapped on the Tables page
    sessionStorage.removeItem(TABLE_KEY);
    if (picked) {
      const o: OpenOrder = JSON.parse(picked);
      Promise.resolve().then(() => { const items = o.items.map((l) => ({ ...l, qty: Number(l.qty) })); setOrderType("dine_in"); setTable(o); kept.current = items; setCart(items); setBefore(items); });
    }
    const raw = sessionStorage.getItem(EDIT_KEY);
    sessionStorage.removeItem(EDIT_KEY);
    if (raw) {
      const b: Bill = JSON.parse(raw);
      // Postgres numeric arrives as text: make qty/gst numbers again.
      const items = b.items.map((l) => ({ ...l, qty: Number(l.qty), gst_rate: Number(l.gst_rate ?? 0) }));
      Promise.resolve().then(() => { setEditing(b); setCart(items); if (b.order_type) setOrderType(b.order_type); });
    }
  }, []);
  const stopEditing = () => {
    if (running) keepOpenOrder({ ...running, items: [] }); // Clear on a table order cancels it: the table is free again
    setEditing(null); setCart([]); setShowCart(false); setTable(null);
  };

  const [query, setQuery] = useState("");
  const found = menu.filter((p) => matches(query, p));
  const [sections] = useSections(menu);
  const cats = sections.filter((s) => found.some((p) => p.category === s.id)); // sections that have items to show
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
  /** The − on a picked item: one plate/piece or 50 g less. Taking the last of it off offers Undo. */
  function less(p: Product) {
    const n = inCart.get(p.id) ?? 0;
    const step = p.unit === "250g" ? 50 : 1;
    if (n > step) return setItemQty(p, n - step);
    const after = cart.filter((l) => l.product_id !== p.id);
    setCart(after);
    setUndo({ p, before: cart, after });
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

  async function finish(cash: number, upi: number, phone: string) {
    const at = orderType === "dine_in" ? table : null;
    setTable(null); // stops the order being saved again; the server closes it with this bill
    const bill: Bill = { id: crypto.randomUUID(), created_at: new Date().toISOString(), total, gst: money.tax, cash, upi, customer_phone: phone, order_type: orderType, items: cart,
      ...(editing && { replaces: editing.id }), ...(at && { table_name: tableLabel(at.table_name, at.part, at.name) }), ...(at && running && { open_order: at.id }) };
    bill.bill_no = await saveBill(bill);
    setPaying(false); setMethod("cash");
    setDone(bill);
  }
  /** Cash: saved and printed at once. UPI: show the QR first, then save. */
  async function saveAndPrint() {
    if (method !== "cash") return setPaying(method); // UPI shows the QR; Split asks how much of each
    setSaving(true);
    await finish(total, 0, "");
    setSaving(false);
  }

  if (done) return <Done bill={done} onNew={() => { setDone(null); stopEditing(); }} />;

  // Most sold: the 6 best sellers that are on the menu now; hidden while searching, or by choice in Settings.
  const best = query || hideTop ? [] : top.map((n) => menu.find((p) => p.name_en === n)).filter((p): p is Product => !!p).slice(0, 6);
  const groups: [string, string, Product[]][] = [
    ...(best.length ? [["top", t("mostSold"), best] as [string, string, Product[]]] : []),
    ...cats.map((s) => [s.id, nameIn(lang, s), found.filter((p) => p.category === s.id)] as [string, string, Product[]])];
  const shown = groups.some((g) => g[0] === active) ? active : groups[0]?.[0];
  /** Lights a section's button and keeps it on screen. */
  function light(id: string) {
    setActive(id);
    document.getElementById(`chip-${id}`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  function jump(id: string) {
    light(id);
    const s = document.getElementById(`sec-${id}`);
    scroller.current?.scrollTo({ top: (s?.offsetTop ?? 0) - (bar.current?.offsetHeight ?? 0) - 4 }); // at once: a smooth scroll lights up every section on the way
  }
  // Which section is under the sticky bar: that button lights up while scrolling.
  function spy() {
    const line = (scroller.current?.scrollTop ?? 0) + (bar.current?.offsetHeight ?? 0) + 12;
    let cur = groups[0]?.[0] ?? "";
    for (const [id] of groups) { const s = document.getElementById(`sec-${id}`); if (s && s.offsetTop <= line) cur = id; }
    if (cur !== active) light(cur);
  }
  /** One item: just the food, its name and price. In the bill, a circle springs up behind it with the amount and a − / + pill. */
  const tile = (p: Product) => {
    const n = inCart.get(p.id);
    const weight = p.unit === "250g";
    const name = nameIn(lang, p);
    const amount = cart.reduce((s, l) => s + (l.product_id === p.id ? l.amount : 0), 0);
    return (
      <div key={p.id} className="food relative" data-on={n !== undefined || undefined}>
        <button {...hold(p, () => tap(p))} style={{ WebkitTouchCallout: "none" }}
          className="w-full h-full select-none rounded-3xl pb-1 text-center flex flex-col items-center focus-visible:outline-3 focus-visible:outline-brand">
          <span className="relative block w-full max-w-48 aspect-square">
            <span className={`food-disc absolute inset-0 rounded-full bg-accent`} />
            {n !== undefined && <span key={n} className={`food-ring absolute inset-0 rounded-full border-2 text-accent`} />}
            <span className="food-pic absolute inset-0 grid place-items-center">
              <span className="food-shadow absolute inset-x-[12%] bottom-[12%] h-[13%]" />
              <Food id={p.id} className="relative w-[94%]" />
            </span>
          </span>
          <span className={`mt-3 text-[1.0625rem] font-semibold leading-tight transition-colors duration-300 ${n ? "text-brand" : ""}`}>{name}</span>
          <span className="text-sm leading-snug text-stone-600">{nameIn(other, p)}</span>
          <span className="mt-0.5 whitespace-nowrap"><b className="text-lg font-semibold"><Rupee />{p.price}</b><span className="text-sm text-stone-600"> / {t(p.unit)}</span></span>
        </button>
        {/* Same box as the picture, lying over it. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 mx-auto max-w-48 aspect-square">
          {n !== undefined && <span key={n} className={`pop absolute top-0 right-0 min-w-9 h-9 px-2.5 rounded-full grid place-items-center bg-brand text-white shadow-md font-bold whitespace-nowrap`}>{weight ? qtyLabel("250g", n) : `×${n}`}</span>}
          <div className="food-pill absolute -bottom-2 left-1/2 flex items-center h-11 rounded-full bg-white shadow-lg" inert={n === undefined}>
            <button type="button" className={`pointer-events-auto size-11 shrink-0 rounded-full text-2xl leading-none font-bold active:scale-90 transition text-brand`}
              aria-label={`${name}: ${n && n > (weight ? 50 : 1) ? t("less") : t("remove")}`} onClick={() => less(p)}>−</button>
            <span className="min-w-12 px-0.5 text-center font-bold tabular-nums" aria-hidden>{n ? `₹${amount}` : ""}</span>
            <button type="button" className={`pointer-events-auto size-11 shrink-0 rounded-full text-2xl leading-none font-bold text-white active:scale-90 transition bg-brand`}
              aria-label={`${name}: ${t("more")}`} onClick={() => setItemQty(p, (n ?? 0) + (weight ? 50 : 1))}>+</button>
          </div>
        </div>
      </div>
    );
  };
  const news = running ? addedSince(before, cart) : [];
  const qtyText = [q.plate && `${q.plate} ${t("plate")}`, q.piece && `${q.piece} ${t("piece")}`, q["250g"] && qtyLabel("250g", q["250g"])].filter(Boolean).join(" + ");

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0">
      {/* Items: one long list; the section buttons stay on top and follow the scroll. */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
      <header className="shrink-0 flex items-center gap-6 bg-white border-b border-stone-200 px-3 md:px-6 py-2.5 md:py-3">
        <form className="relative flex-1 max-w-xl" role="search" onSubmit={(e) => { e.preventDefault(); if (found[0]) tap(found[0]); }}>
          <input ref={search} className="find" type="search" placeholder={t("search")} aria-label={t("search")} value={query}
            onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery("")} />
          <Search className="pointer-events-none absolute left-4 top-3.5 size-5 text-stone-500" aria-hidden />
          {query && <button type="button" className="absolute right-0.5 top-0.5 size-11 rounded-xl grid place-items-center text-stone-500" aria-label={t("clear")} onClick={() => { setQuery(""); search.current?.focus(); }}><X className="size-5" aria-hidden /></button>}
        </form>
        <div className="hidden md:block ml-auto text-right leading-tight whitespace-nowrap">
          <div className="font-semibold">{new Date().toLocaleDateString(lang === "mr" ? "mr-IN" : "en-IN", { weekday: "long" })}</div>
          <div className="text-sm text-stone-500">{new Date().toLocaleDateString(lang === "mr" ? "mr-IN" : "en-IN", { day: "numeric", month: "long", year: "numeric" })}</div>
        </div>
      </header>
      <section ref={scroller} onScroll={spy} className={`relative flex-1 [container-type:size] [--bar:7rem] md:[--bar:5rem] overflow-y-auto overflow-x-hidden px-3 md:px-6 ${cart.length || orderType === "dine_in" ? "pb-24" : "pb-6"} lg:pb-6`}>
        {!query && !secret && <div className="pt-3 md:pt-5"><TodayStrip {...today} /></div>}
        <div ref={bar} className="sticky top-0 z-[2] bg-canvas py-3">
          {/* Sections as picture cards. Four fit a phone side by side; more scroll. */}
          {!query && groups.length > 1 && (
            <div className="flex gap-2 overflow-x-auto no-scrollbar scroll-px-3 md:scroll-px-0 -mx-3 px-3 md:mx-0 md:px-0 pt-4 -mt-1 md:pt-0 md:mt-0 pb-4 -mb-4" role="group" aria-label={t("section")}>
              {groups.map(([id, label, items]) => (
                <button key={id} id={`chip-${id}`} type="button" className="cat" aria-pressed={shown === id} aria-label={label} onClick={() => jump(id)}>
                  <Food id={(id === "top" ? items[0] : items.find((p) => !best.includes(p)) ?? items[0])?.id ?? 0} className="cat-pic" />
                  <span className="min-w-0 max-w-full leading-tight">
                    <span className="block font-semibold text-[0.8125rem] md:text-sm leading-normal truncate">{id === "top" ? t("mostSoldShort") : label}</span>
                    <span className="cat-n block text-xs">{items.length} {t("itemsN")}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        {query && found.length === 0 && <p className="text-lg py-4">{t("noMatch")} “{query}”</p>}
        <div className="space-y-8">
          {/* The last section fills the screen below the sticky bar (its height is --bar), so even a short one can reach the top. */}
          {groups.map(([id, label, items], n) => (
            <div key={id} id={`sec-${id}`} className={!query && n > 0 && n === groups.length - 1 ? "min-h-[calc(100cqh-var(--bar))]" : ""}>
              <h2 className="flex items-baseline gap-2 text-xl font-semibold mb-2">{label}<span className="text-sm font-normal text-stone-500">{items.length} {t("itemsN")}</span></h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-x-3 gap-y-3 md:gap-y-5">{items.map(tile)}</div>
            </div>
          ))}
        </div>
        {menu.length === 0 && <p className="text-lg">{t("emptyMenu")}</p>}
      </section>
      </div>

      {saved && (
        <button role="status" onClick={() => setSaved(null)}
          className="pop fixed left-1/2 -translate-x-1/2 top-[max(0.75rem,env(safe-area-inset-top))] z-[20] w-[min(30rem,calc(100%-1.5rem))] flex items-center gap-3 rounded-2xl bg-green-700 text-white px-4 py-3 shadow-2xl text-left">
          <span className="size-10 shrink-0 rounded-full bg-white text-green-700 grid place-items-center"><Check className="size-6" strokeWidth={3} aria-hidden /></span>
          <span className="min-w-0 leading-snug"><b className="block text-lg">{t("orderSaved")} · {saved.label}</b><span className="block text-sm text-white/90">{saved.added}</span></span>
        </button>
      )}

      {/* Only while the bill is exactly as the − left it, so Undo can never wipe out a later change. */}
      {undo && undo.after === cart && !showCart && (
        <div role="status" className="rise fixed inset-x-3 md:left-40 lg:right-auto bottom-[calc(9.5rem+env(safe-area-inset-bottom))] md:bottom-24 lg:bottom-4 z-[5] flex items-center gap-3 rounded-xl bg-white border border-stone-300 px-4 py-1 shadow-lg">
          <span className="text-lg">{nameIn(lang, undo.p)} {t("removed")}</span>
          <button className="ml-auto min-h-11 px-3 text-lg font-bold text-brand underline underline-offset-4" onClick={() => { setCart(undo.before); setUndo(null); }}>{t("undo")}</button>
        </div>
      )}

      {/* Phones and small tablets: bar with the running total; tapping it opens the bill. */}
      {!cart.length && !table && orderType === "dine_in" && tables.length > 0 && !editing && !showCart && (
        <button onClick={() => setPicking(true)}
          className="rise lg:hidden fixed inset-x-3 md:left-40 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-4 z-[5] flex items-center justify-center gap-2.5 rounded-2xl bg-action text-on-action px-5 py-4 shadow-xl text-lg font-semibold active:scale-[0.98] transition">
          <Armchair className="size-5" aria-hidden />{t("pickTable")}
        </button>
      )}
      {(cart.length > 0 || table) && !showCart && (
        <button onClick={() => setShowCart(true)}
          className="rise lg:hidden fixed inset-x-3 md:left-40 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-4 z-[5] flex items-center gap-3 rounded-2xl bg-action text-on-action px-5 py-3.5 shadow-xl active:scale-[0.98] transition">
          <span className="text-2xl font-semibold"><Rupee />{total}</span>
          <span className="opacity-85 truncate">{table ? `${t("table")} ${tableLabel(table.table_name, table.part)}` : `${count} ${t("itemsN")}`}</span>
          <span className="ml-auto flex items-center gap-1.5 text-lg font-semibold">{t("viewBill")}<ArrowRight className="size-5" aria-hidden /></span>
        </button>
      )}

      {/* Current bill: right panel on big screens, full-screen sheet on phones */}
      <aside className={`${showCart ? "fixed inset-0 z-[6] flex rise" : "hidden"} lg:static lg:z-auto lg:flex lg:w-96 lg:m-4 lg:ml-0 lg:rounded-3xl bg-white lg:border border-stone-200/60 lg:shadow-soft flex-col min-h-0 lg:overflow-hidden`}>
        <div className="flex items-center gap-3 px-5 pt-[max(1rem,env(safe-area-inset-top))] lg:pt-5 pb-2">
          <h2 className="text-xl font-semibold">{t("currentBill")}</h2>
          {cart.length > 0 && <button className="ml-auto flex items-center gap-1.5 min-h-11 px-2 font-medium text-brand" onClick={stopEditing}><Trash2 className="size-4" aria-hidden />{t("clear")}</button>}
          <button className={`lg:hidden size-11 rounded-full bg-stone-100 text-xl active:scale-90 ${cart.length ? "" : "ml-auto"}`} aria-label={t("close")} onClick={() => setShowCart(false)}><X className="size-5 mx-auto" aria-hidden /></button>
        </div>
        {editing && (
          <div className="mx-5 my-1 rounded-xl bg-yellow-50 border border-yellow-300 p-2 flex items-center gap-2">
            <div className="flex-1 leading-tight"><b className="flex items-center gap-1.5"><Pencil className="size-4" aria-hidden />{t("editing")} #{editing.bill_no} (₹{editing.total})</b><div className="text-sm">{t("editNote")}</div></div>
            <button className="btn min-h-11 text-sm" onClick={stopEditing}>{t("stopEdit")}</button>
          </div>
        )}
        <div className="px-5 py-2">
          <div className="seg" role="group" aria-label={t("orderType")}>
            {(["dine_in", "takeaway"] as const).map((o) => (
              <button key={o} aria-pressed={orderType === o} onClick={() => pickOrder(o)}>{o === "dine_in" ? <Utensils className="size-4" aria-hidden /> : <ShoppingBag className="size-4" aria-hidden />}{t(o)}</button>
            ))}
          </div>
          {orderType === "dine_in" && tables.length > 0 && !editing && (
            <button className={`mt-2 w-full min-h-12 rounded-xl border-2 px-3 flex items-center gap-2 text-left active:scale-[0.98] transition ${table ? "border-amber-500 bg-amber-50" : "border-dashed border-stone-300 text-stone-600"}`} onClick={() => setPicking(true)}>
              <Armchair className="size-5 shrink-0" aria-hidden />
              {table ? <b className="flex-1 min-w-0 truncate text-lg">{t("table")} {tableLabel(table.table_name, table.part, table.name)}</b> : <span className="flex-1 font-semibold">{t("pickTable")}</span>}
              {table && <span className="text-sm font-semibold text-brand underline underline-offset-2">{t("changeTable")}</span>}
            </button>
          )}
          {tableErr && <p role="alert" className="mt-2 text-sm text-red-700">{t("orderNotSaved")}</p>}
        </div>
        <ul className="flex-1 overflow-y-auto px-5 divide-y divide-stone-100">
          {running && before.length > 0 && (() => {
            const was = before.reduce((s, l) => s + l.amount, 0), more = news.reduce((s, a) => s + lineAmount(a.line.unit, a.line.rate, a.qty), 0);
            return (
              <li className="py-2 flex gap-2 text-sm">
                <span className="flex-1 rounded-xl bg-stone-100 px-3 py-1.5"><span className="block text-stone-600">{t("alreadyOrdered")}</span><b className="text-base"><Rupee />{was}</b></span>
                <span className={`flex-1 rounded-xl px-3 py-1.5 ${news.length ? "bg-green-100 text-green-900" : "bg-stone-50 text-stone-500"}`}><span className="block">{t("newNow")}</span><b className="text-base"><Rupee />{more}</b></span>
              </li>
            );
          })()}
          {cart.map((l, i) => {
            const weight = l.unit === "250g", step = weight ? 50 : 1, unit = weight ? " 50 g" : "";
            const fresh = running && before.length > 0 ? news.find((a) => a.line === l) : undefined; // added since the order was opened
            return (
              <li key={i} className="py-3 flex items-center gap-3">
                <span className="size-16 shrink-0 rounded-2xl bg-canvas grid place-items-center"><Food id={l.product_id} className="w-[94%]" /></span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="flex-1 min-w-0 font-medium leading-normal truncate">{nameIn(lang, { name_en: l.name, name_mr: l.name_mr })}</span>
                    {fresh && <span className="shrink-0 rounded-full bg-green-600 text-white text-xs font-bold px-2 py-0.5">{fresh.fresh ? t("newWord") : `+${weight ? qtyLabel(l.unit, fresh.qty) : fresh.qty} ${t("newWord")}`}</span>}
                    <span className="font-semibold"><Rupee />{l.amount}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <span className="flex-1 min-w-0 text-sm text-stone-500 leading-tight">₹{l.rate} / {t(l.unit)}
                      <button className="block text-stone-500 underline underline-offset-2 min-h-7" onClick={() => remove(i)}>{t("remove")}</button>
                    </span>
                    <span className="flex items-center rounded-full bg-stone-100">
                      <button className="size-11 rounded-full text-2xl leading-none font-bold active:scale-90 transition" aria-label={`${t("less")}${unit}`} onClick={() => bump(i, -step)}>−</button>
                      {weight
                        ? <button className="min-w-14 h-11 px-1 font-bold underline decoration-dashed decoration-brand/50 underline-offset-4 active:scale-95"
                            aria-label={`${qtyLabel("250g", l.qty)}: ${t("changeWeight")}`} onClick={() => setReweigh(i)}>{qtyLabel("250g", l.qty)}</button>
                        : <span className="min-w-8 text-center text-lg font-bold tabular-nums">{l.qty}</span>}
                      <button className="size-11 rounded-full bg-brand text-white text-2xl leading-none font-bold active:scale-90 transition" aria-label={`${t("more")}${unit}`} onClick={() => bump(i, step)}>+</button>
                    </span>
                  </div>
                </div>
              </li>
            );
          })}
          {cart.length === 0 && (
            <li className="py-14 text-center text-stone-500 space-y-2">
              <span className="mx-auto mb-4 size-20 rounded-full bg-canvas grid place-items-center text-stone-400"><ReceiptText className="size-9" strokeWidth={1.4} aria-hidden /></span>
              <p className="text-lg font-medium text-stone-700">{t("tapItem")}</p>
              <p className="text-sm">{t("holdHint")}</p>
            </li>
          )}
        </ul>
        <div className="px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3 border-t border-stone-100">
          <div className="rounded-2xl bg-tint px-4 py-3 space-y-1.5">
            {cart.length > 0 && <div className="flex justify-between gap-2 text-sm text-stone-600"><span>{cart.length} {t("itemsN")}</span><span>{qtyText}</span></div>}
            {money.tax > 0 && money.rows.map((g) => <div key={g.rate} className="flex justify-between text-sm text-stone-600"><span>{t("inclGst")} {g.rate}%</span><span>₹{rs(g.cgst + g.sgst)}</span></div>)}
            <div className={`flex justify-between items-baseline ${cart.length ? "border-t border-dashed border-stone-300 pt-1.5" : ""}`}>
              <span className="font-medium">{t("total")}</span>
              <span className="text-3xl font-semibold tabular-nums"><Rupee />{total}</span>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2" role="group">
            {(["cash", "upi", "split"] as const).map((m) => (
              <button key={m} aria-pressed={method === m} onClick={() => setMethod(m)}
                className={`min-h-16 rounded-2xl border flex flex-col items-center justify-center gap-1 text-sm font-medium transition active:scale-95 ${method === m ? "border-brand bg-tint text-brand ring-1 ring-brand" : "border-stone-200 bg-white text-stone-600"}`}>
                {m === "cash" ? <Banknote className="size-5" aria-hidden /> : m === "upi" ? <Smartphone className="size-5" aria-hidden /> : <Split className="size-5" aria-hidden />}
                {m === "cash" ? t("cash") : m === "upi" ? "UPI" : t("split")}
              </button>
            ))}
          </div>
          {running && <button className="btn w-full h-14 text-lg flex items-center justify-center gap-2.5 border-2 border-brand text-brand" disabled={!cart.length} onClick={leaveTable}><Save className="size-5" aria-hidden />{t("keepOpen")}</button>}
          <button className="btn btn-primary w-full h-15 text-lg flex items-center justify-center gap-2.5" disabled={!cart.length || saving} onClick={saveAndPrint}><Printer className="size-5" aria-hidden />{t("saveAndPrint")}</button>
          <button className="block w-full text-center text-sm text-stone-500 underline disabled:opacity-40" disabled={!cart.length} onClick={() => setPaying("cash")}>{t("moreOptions")}</button>
        </div>
      </aside>

      {weighing && (
        <WeightSheet p={weighing} onClose={() => setWeighing(null)}
          onPick={(g, amount) => { setCart([...cart, { ...makeLine(weighing, g), ...(amount && { amount }) }]); setWeighing(null); }} />
      )}
      {reweigh !== null && cart[reweigh] && (() => {
        const l = cart[reweigh];
        const p = { id: l.product_id, name_en: l.name, name_mr: l.name_mr, unit: "250g", price: l.rate } as Product; // the bill's own rate
        return <WeightSheet p={p} current={l.qty} action={t("setQty")} onClose={() => setReweigh(null)}
          onPick={(g, amount) => { setCart(cart.map((x, j) => (j === reweigh ? { ...x, qty: g, amount: amount ?? lineAmount(x.unit, x.rate, g) } : x))); setReweigh(null); }} />;
      })()}
      {adjusting && (
        <QtySheet p={adjusting} qty={inCart.get(adjusting.id) ?? 0} rate={cart.find((l) => l.product_id === adjusting.id)?.rate ?? adjusting.price} onSet={(q) => setItemQty(adjusting, q)} onClose={() => setAdjusting(null)} />
      )}
      {picking && <TablePicker onPick={pickTable} onClose={() => setPicking(false)} />}
      {paying && <PaySheet total={total} initial={paying} onClose={() => setPaying(false)} onPaid={finish} />}
    </div>
  );
}

/** Today's revenue on this counter: server total plus unsent bills. "Hide" covers the numbers from customers. */
function useToday() {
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
  const toggle = () => { localStorage.setItem("hide-today", hidden ? "0" : "1"); setHidden(!hidden); };
  return { sum, hidden, toggle };
}

function TodayStrip({ sum, hidden, toggle }: ReturnType<typeof useToday>) {
  const { t } = useLang();
  if (!sum) return null;
  const n = (x: number) => (hidden ? "••••" : <><Rupee />{Math.round(x).toLocaleString("en-IN")}</>);
  const stat = (Icon: LucideIcon, label: string, v: React.ReactNode, eye = false) => (
    <div className={`card flex-1 min-w-0 px-3 md:px-4 py-3 ${eye ? "relative max-sm:col-span-3 max-sm:px-4" : ""}`}>
      <div className={`flex items-center gap-1.5 text-[0.8125rem] text-stone-500 ${eye ? "pr-9" : ""}`}><Icon className={`size-4 shrink-0 ${eye ? "sm:hidden xl:block" : ""}`} aria-hidden /><span className="truncate leading-normal">{label}</span></div>
      <div className={`mt-1 font-semibold tabular-nums leading-tight ${eye ? "text-2xl sm:text-xl xl:text-2xl" : "text-lg sm:text-xl xl:text-2xl"}`}>{v}</div>
      {eye && <button className="absolute right-1 top-0.5 size-11 rounded-full grid place-items-center text-stone-500" aria-label={t(hidden ? "show" : "hide")} title={t(hidden ? "show" : "hide")} onClick={toggle}>{hidden ? <EyeOff className="size-[1.125rem]" aria-hidden /> : <Eye className="size-[1.125rem]" aria-hidden />}</button>}
    </div>
  );
  return (
    <div className="grid grid-cols-3 sm:grid-cols-[1.5fr_1fr_1fr_1fr] gap-2">
      {stat(TrendingUp, t("todayIncome"), n(sum.total), true)}
      {stat(Banknote, t("cash"), n(sum.cash))}
      {stat(Smartphone, "UPI", n(sum.upi))}
      {stat(ReceiptText, t("bills"), sum.bills)}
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
    <Modal title={`${nameIn(lang, p)} · ₹${rate}/${t(p.unit)}`} onClose={onClose} pic={<Food id={p.id} className="w-16 shrink-0" />}>
      <div className="flex items-center justify-center gap-3">
        <button className="btn h-20 w-20 text-4xl" aria-label={t("less")} disabled={qty <= 0} onClick={() => onSet(Math.max(0, qty - step))}>−</button>
        <div className="min-w-32 text-center" aria-live="polite">
          <div className="text-4xl font-bold">{qty ? (weight ? qtyLabel("250g", qty) : qty) : 0}</div>
          <div className="text-lg text-stone-500">{qty ? `₹${lineAmount(p.unit, rate, qty)}` : t("notInBill")}</div>
        </div>
        <button className="btn h-20 w-20 text-4xl" aria-label={t("more")} onClick={() => onSet(qty + step)}>+</button>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {quick.map((q) => (
          <button key={q} aria-pressed={qty === q} className={`btn px-1 ${qty === q ? "bg-brand border-brand text-white" : ""}`} onClick={() => onSet(q)}>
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
        <button className="btn btn-danger flex-1 leading-tight" disabled={qty <= 0} onClick={() => { onSet(0); onClose(); }}>{t("removeFromBill")}</button>
        <button className="btn btn-primary flex-1" onClick={onClose}>{t("done")}</button>
      </div>
    </Modal>
  );
}

/** A weighed item, in two steps so the counter can't mix them up: first "by price" or "by weight",
 *  then one number. By price: the customer's ₹ is the bill amount exactly, and the grams to weigh are shown.
 *  By weight: the grams are entered and the ₹ is shown. `current` = the line's grams when changing it. */
function WeightSheet({ p, onPick, onClose, current, action }: { p: Product; onPick: (grams: number, amount?: number) => void; onClose: () => void; current?: number; action?: string }) {
  const { lang, t } = useLang();
  const [mode, setMode] = useState<"price" | "weight" | null>(null);
  const [val, setVal] = useState("");
  const n = Math.max(0, Math.round(+val || 0));
  const grams = mode === "price" ? gramsForRupees(p.price, n) : n;
  const amount = mode === "price" ? n : lineAmount("250g", p.price, n);
  const ok = n > 0 && grams > 0;
  const add = () => ok && onPick(grams, mode === "price" ? n : undefined);
  const quick = mode === "price" ? [20, 50, 100, 200, 500] : [100, 250, 500, 1000];
  const pick = (m: "price" | "weight") => { setMode(m); setVal(""); };
  // Keyboard only where typing is the quick way (a computer); on a phone it would cover the quick buttons.
  const typing = typeof window !== "undefined" && matchMedia("(pointer: fine)").matches;
  const img = (m: "price" | "weight", cls: string) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/choice/${m}.webp?v=2`} alt="" width={480} height={240} className={`object-contain ${cls}`} draggable={false} />
  );
  return (
    <Modal title={nameIn(lang, p)} onClose={onClose} pic={<Food id={p.id} className="w-20 shrink-0" />}>
      {current !== undefined && <p className="text-lg">{t("inBillNow")}: <b>{qtyLabel("250g", current)}</b></p>}
      {!mode ? (
        <>
          {/* Rate card: common weights in whole rupees only; 250 g = the menu board's price, marked */}
          <div className="rounded-2xl bg-tint p-2">
            <p className="px-1 pb-1 text-sm font-semibold text-stone-600">{t("rateCard")}</p>
            <div className="grid grid-cols-4 gap-1.5 text-center">
              {[100, 250, 500, 1000].map((g) => (
                <div key={g} className={`rounded-xl bg-white py-1.5 ${g === 250 ? "ring-2 ring-brand" : ""}`}>
                  <span className="block text-sm font-semibold leading-tight text-stone-700">{qtyLabel("250g", g)}</span>
                  <b className="block text-xl text-brand">₹{lineAmount("250g", p.price, g)}</b>
                </div>
              ))}
            </div>
          </div>
          <p className="text-lg font-semibold text-center">{t("howSell")}</p>
          <div className="grid grid-cols-2 gap-3">
            {(["price", "weight"] as const).map((m) => (
              <button key={m} autoFocus={m === "price"} onClick={() => pick(m)}
                className="card p-3 flex flex-col items-center gap-2 border-2 active:scale-95 transition hover:border-brand focus-visible:border-brand">
                {img(m, "w-full h-20 sm:h-24 drop-shadow-md")}
                <span className="text-xl font-bold">{t(m === "price" ? "byPrice" : "byWeight")}</span>
                <span className="text-sm text-stone-500 leading-tight">{t(m === "price" ? "byPriceHint" : "byWeightHint")}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); add(); }}>
          {/* Both ways stay on screen: one tap moves to the other if the first pick was wrong */}
          <div role="tablist" className="grid grid-cols-2 gap-1 rounded-2xl bg-stone-100 p-1">
            {(["price", "weight"] as const).map((m) => (
              <button type="button" role="tab" key={m} aria-selected={mode === m} onClick={() => mode !== m && pick(m)}
                className={`min-h-14 rounded-xl flex items-center justify-center gap-2 text-lg font-bold transition active:scale-95 ${mode === m ? "bg-white text-brand shadow ring-2 ring-brand" : "text-stone-500"}`}>
                {img(m, `h-8 w-12 ${mode === m ? "" : "opacity-60"}`)}{t(m === "price" ? "byPrice" : "byWeight")}
              </button>
            ))}
          </div>
          <p className="text-center text-stone-600">{t("rateCard")}: <b className="text-brand">250 g = ₹{p.price}</b> · 1 kg = ₹{p.price * 4}</p>
          {/* Quick buttons first: most orders are one of these. Each shows the other side too. */}
          <div className={`grid gap-2 ${quick.length === 5 ? "grid-cols-5" : "grid-cols-4"}`}>
            {quick.map((q) => (
              <button type="button" key={q} aria-pressed={n === q} onClick={() => setVal(String(q))}
                className={`btn min-h-16 px-1 text-lg ${n === q ? "bg-brand border-brand text-white" : ""}`}>
                <span className="block leading-tight">{mode === "price" ? `₹${q}` : qtyLabel("250g", q)}</span>
                <span className="block text-xs font-normal opacity-80">{mode === "price" ? qtyLabel("250g", gramsForRupees(p.price, q)) : `₹${lineAmount("250g", p.price, q)}`}</span>
              </button>
            ))}
          </div>
          <label className="block">
            <span className="label">{t(mode === "price" ? "otherRupees" : "otherGrams")}</span>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl text-stone-400" aria-hidden>{mode === "price" ? "₹" : "g"}</span>
              <input autoFocus={typing} className="inp text-3xl font-bold h-16 pl-11" type="number" inputMode="numeric" min={1} step={1}
                value={val} onChange={(e) => setVal(e.target.value)} onFocus={(e) => e.target.select()} />
            </div>
          </label>
          {/* The answer as one line: what was said → what to do. The part to act on is the big one. */}
          <div className={`grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl border-2 p-3 text-center ${ok ? "border-brand bg-tint" : "border-dashed border-stone-300"}`} aria-live="polite">
            <div>
              <span className="label">{t(mode === "price" ? "custPays" : "weightWord")}</span>
              <b className="block text-2xl text-stone-700">{ok ? (mode === "price" ? `₹${n}` : qtyLabel("250g", grams)) : "—"}</b>
            </div>
            <ArrowRight className="size-6 text-stone-400" aria-hidden />
            <div>
              <span className="label">{t(mode === "price" ? "weighThis" : "amountIs")}</span>
              <b className="block text-4xl text-brand">{ok ? (mode === "price" ? qtyLabel("250g", grams) : `₹${amount}`) : "—"}</b>
            </div>
          </div>
          {/* Stays in view at the bottom, even when the box scrolls on a small phone */}
          <div className="sticky bottom-0 -mx-4 bg-white px-4 pt-1">
            <button className="btn btn-primary w-full h-16 text-2xl" disabled={!ok}>{action ?? t("add")}{ok && ` · ₹${amount}`}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function PaySheet({ total, initial, onPaid, onClose }: { total: number; initial: "cash" | "upi" | "split"; onPaid: (cash: number, upi: number, phone: string) => Promise<void>; onClose: () => void }) {
  const { t } = useLang();
  const [mode, setMode] = useState<"cash" | "upi" | "split">(initial);
  const [given, setGiven] = useState("");
  const [splitCash, setSplitCash] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const cash = mode === "cash" ? total : mode === "upi" ? 0 : Math.min(total, +splitCash || 0);
  const upi = total - cash;
  const change = (+given || 0) - total;

  return (
    <Modal title={t("payTitle")} onClose={onClose}>
      <div className="rounded-2xl bg-canvas p-4 text-center">
        <div className="label">{t("total")}</div>
        <div className="text-5xl font-semibold"><Rupee />{total}</div>
      </div>
      <div className="grid grid-cols-3 gap-2" role="group">
        {([["cash", Banknote, t("cash")], ["upi", Smartphone, "UPI"], ["split", Split, t("split")]] as const).map(([m, Icon, label]) => (
          <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}
            className={`rounded-2xl border-2 p-3 flex flex-col items-center gap-1 text-lg font-bold active:scale-95 transition ${mode === m ? "border-brand bg-tint text-brand" : "border-stone-200 bg-white"}`}>
            <Icon className="size-6" aria-hidden />{label}
          </button>
        ))}
      </div>

      {mode === "cash" && <>
        <input className="inp text-2xl" type="number" inputMode="numeric" placeholder={t("cashGiven")} value={given} onChange={(e) => setGiven(e.target.value)} />
        <div className="flex gap-2 flex-wrap">
          {[total, 50, 100, 200, 500, 2000].filter((n, i, a) => n >= total && a.indexOf(n) === i).map((n) => (
            <button key={n} className={`min-h-12 px-4 rounded-xl border-2 font-bold active:scale-95 transition ${+given === n ? "bg-brand border-brand text-white" : "bg-white border-stone-200"}`} onClick={() => setGiven(String(n))}>₹{n}</button>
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
      <button className="btn btn-primary w-full text-2xl h-16" disabled={busy || (mode === "cash" && +given > 0 && change < 0)}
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
  const { receipt, print, note } = usePrint();
  useEffect(() => {
    if (printed.current) return;
    const timer = setTimeout(() => { printed.current = true; print(); }, 300);
    return () => clearTimeout(timer);
  }, [print]);
  const action = "card min-h-20 flex flex-col items-center justify-center gap-1 font-bold active:scale-95 transition";
  return (
    <div className="m-auto w-full max-w-md text-center space-y-5 p-6 overflow-y-auto">
      <div className="pop mx-auto size-28 rounded-full bg-green-100 grid place-items-center">
        <div className="size-20 rounded-full bg-green-600 text-white grid place-items-center"><Check className="size-11" strokeWidth={3} aria-hidden /></div>
      </div>
      <div className="rise">
        <p className="label">{t("bill")} #{bill.bill_no ?? `(${t("syncPending")})`}</p>
        <p className="text-6xl font-semibold"><Rupee />{bill.total}</p>
        <p className="text-stone-500 mt-1">{bill.items.length} {t("itemsN")} · {bill.upi ? (bill.cash ? `${t("cash")} + UPI` : "UPI") : t("cash")}{bill.table_name ? ` · ${t("table")} ${bill.table_name}` : bill.order_type && ` · ${t(bill.order_type)}`}</p>
      </div>
      {!bill.bill_no && <p className="alert bg-yellow-50 border-yellow-300 text-yellow-800">{t("savedOffline")}</p>}
      {note}
      <div className="grid grid-cols-3 gap-2 rise">
        <button className={action} onClick={print}><Printer className="size-6" aria-hidden />{t("printAgain")}</button>
        <PdfButton bill={bill} className={action} />
        <a className={`${action} text-green-700`} target="_blank" rel="noreferrer" href={whatsappLink(bill, lang, bill.customer_phone)}><MessageCircle className="size-6" aria-hidden />WhatsApp</a>
      </div>
      <button className="btn btn-primary w-full text-2xl h-16" autoFocus onClick={onNew}>{t("newBill")}</button>
      <Receipt bill={bill} ref={receipt} />
    </div>
  );
}
