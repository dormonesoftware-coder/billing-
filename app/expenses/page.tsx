"use client";
import { Pencil, ShoppingBasket } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { matches } from "@/lib/bill";
import { cachedExpenseItems, cachedExpenses, keepExpenseItems, loadExpenseItems, loadExpenses, saveExpenses, supabase } from "@/lib/db";
import { UNITS, dues, merge, qtyInput, recentBuys, recentItems, totalsFor, type Due, type Expense, type ExpenseItem, type Method, type Unit } from "@/lib/expense";
import { nameIn, useLang, type Key } from "@/lib/i18n";
import { bothNames } from "@/lib/translit";
import { PeriodPicker, periodLabel, usePeriod } from "../period";
import { Modal, Rupee } from "../ui";

const METHODS: [Method, Key | null][] = [["cash", "cash"], ["phonepe", null], ["credit", "credit"]];
const DOT = { cash: "bg-green-600", phonepe: "bg-violet-600", credit: "bg-red-600" };
const PILL = { cash: "bg-emerald-100 text-emerald-800", phonepe: "bg-violet-100 text-violet-800", credit: "bg-red-100 text-red-800" };
const PAGE = 100; // rows drawn at a time, so a whole year stays quick on a phone
const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** What the amount sheet is open for: a new purchase, a correction of `entry`, or paying back `due`. */
type Sheet = { item_id: number; name: string; name_mr: string | null; icon: string; kind: "buy" | "pay"; entry?: Expense; due?: number; method?: Method };

export default function Expenses() {
  const { lang, t } = useLang();
  const p = usePeriod();
  const { a, b, today } = p;
  const [items, setItems] = useState<ExpenseItem[]>([]);
  const [rows, setRows] = useState<Expense[]>([]);
  const [loaded, setLoaded] = useState(""); // the period the server has answered for
  const [loadErr, setLoadErr] = useState(false);
  const [view, setView] = useState<"list" | "owed">("list"); // phones and tablets only: wide screens show both
  const [find, setFind] = useState("");   // top search: things to buy, shown as tiles
  const [query, setQuery] = useState(""); // search inside the table
  const [limit, setLimit] = useState(PAGE);
  const [by, setBy] = useState<Method | null>(null); // the table shows only cash, UPI or credit
  const [adding, setAdding] = useState<Method | null>(null); // the item sheet is open; new entries start with this payment
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [itemSheet, setItemSheet] = useState<ExpenseItem | null>(null);
  const [toast, setToast] = useState<{ text: string; rows: Expense[]; items: ExpenseItem[] } | null>(null);

  const loadItems = useCallback(() => loadExpenseItems().then((i) => { setItems(i.items); if (i.error) setLoadErr(true); }), []);
  useEffect(() => {
    Promise.resolve().then(() => setItems((x) => (x.length ? x : cachedExpenseItems()))); // instant, even offline
    loadItems();
  }, [loadItems]);
  useEffect(() => {
    let live = true;
    Promise.resolve().then(() => { if (live) { setRows((x) => merge(x, cachedExpenses())); setLimit(PAGE); } });
    loadExpenses(a, b).then((e) => { if (live) { setRows((old) => merge(old, e.rows)); setLoadErr(!!e.error); setLoaded(a + b); } });
    return () => { live = false; };
  }, [a, b]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(timer);
  }, [toast]);

  const totals = totalsFor(rows, a, b);
  const found = rows.filter((e) => e.day >= a && e.day <= b && !e.removed && (!by || e.method === by) && matches(query, { name_en: e.name, name_mr: e.name_mr }));
  const sum = (l: Expense[]) => l.reduce((s, e) => s + (e.kind === "buy" ? e.amount : 0), 0);
  const owed = dues(rows);
  const owedSum = owed.reduce((s, d) => s + d.due, 0);
  const iconOf = (id: number) => items.find((i) => i.id === id)?.icon ?? "🛒";
  const days: [string, Expense[]][] = []; // the rows on screen, day by day
  for (const e of found.slice(0, limit)) { if (days[days.length - 1]?.[0] !== e.day) days.push([e.day, []]); days[days.length - 1][1].push(e); }

  const srNo = new Map(found.map((e, n) => [e.id, n + 1]));

  /** Keeps the entries, shows them at once, and offers Undo. `list` may be new entries or corrected ones. */
  function keep(list: Expense[], text: string, undo: Expense[]) {
    saveExpenses(list);
    setRows((r) => merge(r, list));
    setToast({ text, rows: undo, items });
    // The item starts from this price next time; the database does the same.
    const price = new Map(list.filter((e) => e.day === today && e.kind === "buy" && !e.removed).map((e) => [e.item_id, e]));
    const next = items.map((i) => ({ ...i, amount: price.get(i.id)?.amount ?? i.amount, unit: price.get(i.id)?.unit ?? i.unit }));
    setItems(next); keepExpenseItems(next);
  }
  const gone = (list: Expense[]) => list.map((e) => ({ ...e, removed: true }));
  function undo() {
    if (!toast) return;
    saveExpenses(toast.rows); setRows((r) => merge(r, toast.rows));
    setItems(toast.items); keepExpenseItems(toast.items);
    setToast(null);
  }
  const openItem = (i: ExpenseItem) => setSheet({ item_id: i.id, name: i.name_en, name_mr: i.name_mr, icon: i.icon, kind: "buy", method: adding ?? "cash" });
  const openEntry = (e: Expense) => setSheet({ item_id: e.item_id, name: e.name, name_mr: e.name_mr, icon: iconOf(e.item_id), kind: e.kind, entry: e });
  const openDue = (d: Due) => setSheet({ item_id: d.item_id, name: d.name, name_mr: d.name_mr, icon: iconOf(d.item_id), kind: "pay", due: d.due });
  function saveSheet(amount: number, method: Method, day: string, qty: number | null, unit: Unit | null) {
    if (!sheet) return;
    const e: Expense = sheet.entry ? { ...sheet.entry, amount, method, day, qty, unit }
      : { id: crypto.randomUUID(), item_id: sheet.item_id, name: sheet.name, name_mr: sheet.name_mr, kind: sheet.kind, method, amount, qty, unit, day, created_at: new Date().toISOString(), removed: false };
    keep([e], [nameIn(lang, sheet), qtyOf(e, t), inr(amount)].filter(Boolean).join(" "), sheet.entry ? [sheet.entry] : gone([e]));
    setSheet(null); setQuery(""); setFind(""); setBy((x) => (x === method ? x : null));
    if (day < a || day > b) p.open(day); // show the list it went into
  }
  const pick: PickProps = { items, recent: recentItems(rows), onPick: openItem, onNew: (i) => { const next = [...items, i]; setItems(next); keepExpenseItems(next); openItem(i); } };
  const heading = "flex items-center justify-between gap-2 px-1 pt-1 text-lg font-bold";

  const list = (
    <section className="space-y-2">
      <h2 className={heading}>
        <span>{t("list")} <span className="text-sm rounded-full bg-stone-200 px-2.5">{found.length}</span></span>
        {(query || by) && found.length > 0 && <span className="text-brand">{by && methodName(by, t)} {inr(sum(found))}</span>}
      </h2>
      {found.length === 0 && !query && !by && (
        <div className="card py-10 px-4 text-center text-stone-500"><ShoppingBasket className="size-14 mx-auto text-stone-400" strokeWidth={1.2} aria-hidden />
          <p className="text-lg mt-2">{t(loaded !== a + b ? "loading" : "noExpenses")}</p></div>
      )}
      {(found.length > 0 || query || by) && (
        <table className="card w-full overflow-hidden border-separate border-spacing-0">
          <thead className="bg-stone-50 text-stone-600">
            <tr>
              <th scope="col" className="w-12 py-3 pl-2 text-sm leading-tight">{t("srNo")}</th>
              <th scope="col" className="py-2 px-2 text-left w-1/2">
                <label className="flex items-center gap-2">{t("itemCol")}
                  <input className="min-w-0 w-full max-w-60 h-10 rounded-lg border border-stone-300 bg-white px-3 text-base font-normal text-stone-900 placeholder:text-stone-500" type="search" placeholder={`${t("searchTable")}`} aria-label={`${t("itemCol")}: ${t("searchTable")}`}
                    value={query} onChange={(e) => setQuery(e.target.value)} /></label></th>
              <th scope="col" className="py-3 px-2 text-right">{t("qtyOf")}</th>
              <th scope="col" className="py-3 pl-2 pr-3 text-right">{t("amount")}</th>
            </tr>
          </thead>
          {found.length === 0 && <tbody><tr><td colSpan={4} className="p-6 text-center text-lg text-stone-500">{query ? `${t("noExpenseFound")} “${query}”` : t(loaded !== a + b ? "loading" : "noExpenses")}</td></tr></tbody>}
          {days.map(([d, es]) => (
            <tbody key={d}>
              {p.mode !== "day" && (
                <tr className="bg-tint text-brand cursor-pointer" onClick={() => p.open(d)}>
                  <th scope="rowgroup" colSpan={3} className="px-3 py-2 text-left"><button>{periodLabel(d, lang)} <span aria-hidden>›</span></button></th>
                  <td className="pl-2 pr-3 text-right font-bold">{inr(sum(found.filter((e) => e.day === d)))}</td>
                </tr>
              )}
              {es.map((e) => (
                <tr key={e.id} className="cursor-pointer hover:bg-tint active:bg-tint [&>td]:border-t [&>td]:border-stone-200 [&>td]:py-2.5" onClick={() => openEntry(e)}>
                  <td className="pl-2 text-center text-stone-500">{srNo.get(e.id)}</td>
                  <td className="px-2"><span className="flex items-center gap-2"><span className="w-10 shrink-0 text-center text-2xl" aria-hidden><Pic icon={iconOf(e.item_id)} className="size-10" /></span><span><button className="text-left text-lg font-semibold leading-tight">{nameIn(lang, e)}</button>{e.kind === "pay" && <span className="block text-sm text-stone-500">{t("creditPaid")}</span>}{e.advance && <span className="block text-sm text-sky-700">{t("advanceGiven")}</span>}</span></span></td>
                  <td className="px-2 text-right font-semibold">{qtyOf(e, t) || <span className="text-stone-400">–</span>}</td>
                  <td className="pl-2 pr-3 text-right whitespace-nowrap"><b className="block text-lg leading-tight">{inr(e.amount)}</b><span className={`inline-block rounded-full px-2 text-xs font-bold ${PILL[e.method]}`}>{methodName(e.method, t)}</span></td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      )}
      {found.length > limit && <button className="btn w-full" onClick={() => setLimit(limit + PAGE)}>{t("showMore")}</button>}
    </section>
  );
  const owedList = (
    <section className="space-y-2">
      <h2 className={heading}>{t("owed")}{owed.length > 0 && <span className="text-red-700">{inr(owedSum)}</span>}</h2>
      <button className="btn w-full border-red-300 text-red-700" onClick={() => setAdding("credit")}>+ {t("addCredit")}</button>
      <ul className="card divide-y divide-stone-100">
        {owed.length === 0 && <li className="p-4 text-lg text-stone-600">{t("noDues")}<span className="block pt-1 text-base text-stone-500">{t("creditHelp")}</span></li>}
        {owed.map((d) => (
          <li key={d.item_id} className="min-h-16 px-3 py-2 flex items-center gap-3">
            <span className="size-12 shrink-0 rounded-xl bg-red-50 border border-red-100 grid place-items-center text-2xl" aria-hidden><Pic icon={iconOf(d.item_id)} className="size-10" /></span>
            <span className="flex-1 min-w-0"><span className="block text-lg font-semibold leading-tight">{nameIn(lang, d)}</span><span className="text-xl font-bold text-red-700">{inr(d.due)}</span></span>
            {d.due > 0 && <button className="btn btn-primary min-h-12" onClick={() => openDue(d)}>{t("payNow")}</button>}
          </li>
        ))}
      </ul>
    </section>
  );
  const note = toast && (
    <div role="status" className="rise flex items-center gap-1 rounded-xl bg-stone-900 text-white pl-4 pr-1 py-1 shadow-xl">
      <span className="text-lg min-w-0 flex-1 lg:pr-6">✓ {toast.text}</span>
      <button className="min-h-12 px-3 text-lg font-bold text-amber-300 underline underline-offset-4" onClick={undo}>{t("undo")}</button>
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-6xl mx-auto p-3 md:p-5 pb-28 space-y-3">
        <div className="card p-3 space-y-3">
          <PeriodPicker p={p} />
          <div className="flex items-baseline justify-between gap-2 px-1">
            <span className="text-lg">{t("spent")}</span>
            <span className="text-4xl font-semibold"><Rupee />{totals.total.toLocaleString("en-IN")}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="group" aria-label={t("paidBy")}>
            {[null, ...METHODS.map(([m]) => m)].map((m) => (
              <button key={m ?? "all"} aria-pressed={by === m} onClick={() => { setBy(m); setLimit(PAGE); setFind(""); setView("list"); }}
                className={`min-h-12 px-3 rounded-xl border flex items-center gap-1.5 text-left transition active:scale-95 ${by === m ? "bg-brand border-brand text-white" : "bg-white border-stone-300"}`}>
                {m && <span className={`size-2.5 shrink-0 rounded-full ring-2 ring-white ${DOT[m]}`} aria-hidden />}{m ? methodName(m, t) : t("all")}<b className="ml-auto">{inr(m ? totals[m] : totals.total)}</b>
              </button>
            ))}
          </div>
          {totals.settled > 0 && <p className="px-1 text-stone-600">{t("oldCreditPaid")} <b className="text-stone-900">{inr(totals.settled)}</b></p>}
          {loadErr && <p role="status" className="text-sm text-amber-800">{t("oldCopy")}</p>}
        </div>
        <div className="flex flex-col sm:flex-row-reverse gap-3">
          <button className="btn btn-primary h-16 sm:h-14 text-xl sm:px-8 whitespace-nowrap" onClick={() => setAdding("cash")}>+ {t("addExpense")}</button>
          <input className="inp" type="search" placeholder={`${t("searchItems")}`} aria-label={t("searchItems")} value={find} onChange={(e) => setFind(e.target.value)} />
        </div>
        {find.trim() ? <ItemTiles {...pick} query={find} /> : <>
        <div className="seg lg:hidden" role="group">
          <button aria-pressed={view === "list"} onClick={() => setView("list")}>{t("list")}</button>
          <button aria-pressed={view === "owed"} onClick={() => setView("owed")}>{t("owed")}{owedSum > 0 && <span className="text-red-700"> {inr(owedSum)}</span>}</button>
        </div>
        <div className="lg:grid lg:grid-cols-[1fr_22rem] lg:gap-6 lg:items-start">
          <div className={`${view === "list" ? "" : "hidden"} lg:block`}>{list}</div>
          <div className={`${view === "owed" ? "" : "hidden"} lg:block`}>{owedList}</div>
        </div>
        </>}
      </div>

      {note && !adding && <div className="fixed inset-x-3 md:left-40 lg:right-auto bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-4 z-[5]">{note}</div>}
      {adding && <PickSheet {...pick} title={t(adding === "credit" ? "boughtOnCredit" : "whatBought")} note={note} onEdit={setItemSheet} onClose={() => setAdding(null)} />}
      {sheet && <AmountSheet key={sheet.entry?.id ?? sheet.item_id} sheet={sheet} recent={recentBuys(rows, sheet.item_id)} item={items.find((i) => i.id === sheet.item_id)}
        day={sheet.entry?.day ?? (p.mode === "day" && sheet.kind === "buy" ? p.date : today)} today={today} onClose={() => setSheet(null)} onSave={saveSheet}
        onRemove={() => { const e = sheet.entry!; keep(gone([e]), `${nameIn(lang, e)} ${t("removed")}`, [e]); setSheet(null); }} />}
      {itemSheet && <ItemSheet item={itemSheet} onClose={() => setItemSheet(null)} onDone={() => { setItemSheet(null); loadItems(); }} />}
    </div>
  );
}

const methodName = (m: Method, t: (k: Key) => string) => (m === "cash" ? t("cash") : m === "credit" ? t("credit") : "UPI");
/** "25 kg", "10 नग", or nothing. */
const qtyOf = (e: { qty?: number | null; unit?: Unit | null }, t: (k: Key) => string) => (e.qty && e.unit ? `${e.qty.toLocaleString("en-IN")} ${t(`u_${e.unit}`)}` : "");

type PickProps = { items: ExpenseItem[]; recent: number[]; onPick: (i: ExpenseItem) => void; onNew: (i: ExpenseItem) => void };
const shownFor = (items: ExpenseItem[], query: string, hidden = false) => items.filter((i) => (hidden || i.active) && matches(query, i));

/** The things the shop buys, as tiles. A name that is not there yet can be added on the spot. */
function ItemTiles({ items, recent, query, editMode = false, onPick, onNew }: PickProps & { query: string; editMode?: boolean }) {
  const { lang, t } = useLang();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const name = query.trim();
  const shown = shownFor(items, query, editMode);
  // Just added things on top, newest first; the rest keep their usual places. A search or editing shows them all together.
  const top = name || editMode ? [] : recent.flatMap((id) => shown.find((i) => i.id === id) ?? []);
  const exact = items.some((i) => [i.name_en, i.name_mr].some((n) => n?.trim().toLowerCase() === name.toLowerCase()));
  async function create() {
    setBusy(true); setErr("");
    const { data, error } = await supabase.from("expense_items").insert({ ...(await bothNames(name)), ask: true }).select().single();
    setBusy(false);
    if (error) return setErr(t("notSaved") + (/fetch|network/i.test(error.message) ? t("noNet") : error.message));
    onNew(data as ExpenseItem);
  }
  return (
    <div className="space-y-3">
      {name && !exact && <button className="btn w-full border-brand text-brand" disabled={busy} onClick={create}>+ {t("addNew")}: “{name}”</button>}
      {err && <p role="alert" className="alert bg-red-100 border-red-300">{err}</p>}
      {([["recentlyAdded", top], ["otherItems", shown.filter((i) => !top.includes(i))]] as const).map(([title, list]) => list.length > 0 && (
        <section key={title} className="space-y-2">
          {top.length > 0 && <h3 className="text-brand font-bold">{t(title)}</h3>}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(6.25rem,1fr))] gap-2">
            {list.map((i) => (
              <button key={i.id} className={`relative min-h-28 rounded-2xl border border-stone-200 bg-white hover:border-brand px-1.5 py-2.5 flex flex-col items-center text-center active:scale-95 transition ${i.active ? "" : "opacity-50"}`} onClick={() => onPick(i)}>
                {editMode && <Pencil className="absolute top-2 right-2 size-4 text-stone-500" aria-hidden />}
                <span className="text-3xl" aria-hidden><Pic icon={i.icon} className="size-14" /></span>
                <span className="my-auto py-1 font-semibold leading-tight break-words max-w-full">{nameIn(lang, i)}{!i.active && <span className="block text-xs font-normal">{t("hiddenTag")}</span>}</span>
                {i.amount > 0 && <span className="text-sm text-stone-600">{inr(i.amount)}</span>}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Step 1 of adding: pick what was bought, or type a new name. Stays open so several things can be added in a row. */
function PickSheet({ title, note, onEdit, onClose, ...pick }: PickProps & { title: string; note: React.ReactNode; onEdit: (i: ExpenseItem) => void; onClose: () => void }) {
  const { t } = useLang();
  const [query, setQuery] = useState("");
  const [editMode, setEditMode] = useState(false);
  const onPick = (i: ExpenseItem) => { if (editMode) return onEdit(i); setQuery(""); pick.onPick(i); };
  return (
    <Modal title={title} onClose={onClose}>
      {note}
      <form onSubmit={(e) => { e.preventDefault(); const first = query.trim() && shownFor(pick.items, query, editMode)[0]; if (first) onPick(first); }}>
        <input className="inp" type="search" placeholder={`${t("findOrType")}`} aria-label={t("findOrType")} value={query} onChange={(e) => setQuery(e.target.value)} />
      </form>
      {editMode && <p className="alert bg-yellow-50 border-yellow-300">{t("editItemsOn")}</p>}
      <div className="h-[48dvh] overflow-y-auto overscroll-contain -mx-1 px-1">
        <ItemTiles {...pick} query={query} editMode={editMode} onPick={onPick} onNew={(i) => { setQuery(""); pick.onNew(i); }} />
      </div>
      <div className="flex gap-2">
        <button className="btn flex-1 text-base" onClick={() => setEditMode(!editMode)}>{editMode ? t("finished") : t("editItems")}</button>
        {!editMode && <button className="btn btn-primary flex-1" onClick={onClose}>{t("finished")}</button>}
      </div>
    </Modal>
  );
}

/** Keeps digits only (Marathi digits too), at most 7 of them. */
const digits = (s: string) => +s.replace(/[०-९]/g, (d) => `${d.charCodeAt(0) - 0x966}`).replace(/\D/g, "").slice(0, 7);

/** Quantity and amount on one big number pad, the last purchases as buttons, and how it was paid. */
function AmountSheet({ sheet, recent, item, day: startDay, today, onClose, onSave, onRemove }: {
  sheet: Sheet; recent: Expense[]; item?: ExpenseItem; day: string; today: string; onClose: () => void; onSave: (amount: number, method: Method, day: string, qty: number | null, unit: Unit | null) => void; onRemove: () => void;
}) {
  const { lang, t } = useLang();
  const last = item?.amount ?? 0;
  const pay = sheet.kind === "pay";
  const [amount, setAmount] = useState(sheet.entry?.amount ?? sheet.due ?? (item?.ask ? 0 : last)); // a fixed price is filled in: just tap Save
  const counted = !pay && (sheet.entry?.unit ?? item?.unit ?? null); // wages and rent have no quantity
  const [qty, setQty] = useState(`${(sheet.entry ?? (item?.ask ? undefined : recent[0]))?.qty ?? ""}`);
  const [unit, setUnit] = useState<Unit>(counted || "pc");
  const [at, setAt] = useState<"qty" | "amount">("amount"); // the box the number pad types into
  const [day, setDay] = useState(startDay);
  const [fresh, setFresh] = useState(true); // the first key replaces the number that was filled in
  const [method, setMethod] = useState<Method>(sheet.entry?.method ?? sheet.method ?? "cash");
  const type = (k: string) => {
    const old = at === "qty" ? qty : `${amount || ""}`;
    const next = k === "⌫" ? old.slice(0, -1) : `${fresh ? "" : old}${k}`;
    if (at === "qty") setQty(qtyInput(next)); else setAmount(digits(next));
    setFresh(false);
  };
  const focus = (box: "qty" | "amount") => { if (box !== at) { setAt(box); setFresh(true); } };
  const quick: { amount: number; qty?: number | null; unit?: Unit | null }[] = pay ? (sheet.due ? [{ amount: sheet.due }] : []) : recent.length ? recent : last > 0 ? [{ amount: last }] : [];
  const bought = { qty: counted ? +qty || null : null, unit: counted ? unit : null };
  const box = (on: boolean) => `flex items-center gap-2 rounded-xl border-2 ${on ? "border-brand" : "border-stone-300"}`;
  return (
    <Modal title={nameIn(lang, sheet)} onClose={onClose} pic={<span className="text-3xl"><Pic icon={sheet.icon} /></span>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (amount > 0) onSave(amount, method, day, bought.qty, bought.unit); }}>
        {counted && (
          <div className="flex gap-2">
            <label className={`${box(at === "qty")} flex-1 min-w-0 px-4`}>
              <span className="font-bold">{t("qtyOf")}</span>
              <input className="min-w-0 flex-1 h-14 text-3xl font-bold text-right bg-transparent outline-none" type="text" inputMode="none" aria-label={t("qtyOf")} placeholder="0"
                value={qty} onFocus={() => focus("qty")} onClick={() => focus("qty")} onChange={(e) => { setQty(qtyInput(e.target.value)); setFresh(false); }} />
            </label>
            <select className="inp w-27 h-auto px-2 text-lg font-bold" aria-label={t("unitOf")} value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
              {UNITS.map((u) => <option key={u} value={u}>{t(`u_${u}`)}</option>)}
            </select>
          </div>
        )}
        <label className={`${box(!counted || at === "amount")} px-4`}>
          <span className="text-3xl font-bold">₹</span>
          <input className="min-w-0 flex-1 h-16 text-4xl font-bold text-right bg-transparent outline-none" type="text" inputMode="none" aria-label={t("amountRs")} placeholder="0"
            value={amount || ""} onFocus={() => focus("amount")} onClick={() => focus("amount")} onChange={(e) => { setAmount(digits(e.target.value)); setFresh(false); }} />
        </label>
        {quick.length > 0 && (
          <div className="flex gap-2">
            {quick.map((q, n) => (
              <button key={n} type="button" aria-pressed={amount === q.amount && (!counted || (+qty || null) === (q.qty ?? null))} className="chip flex-1 flex-col gap-0 justify-center px-1 min-h-12 text-lg font-bold leading-tight"
                onClick={() => { setAmount(q.amount); if (counted) { setQty(`${q.qty ?? ""}`); if (q.unit) setUnit(q.unit); } setFresh(true); }}>
                {inr(q.amount)}{counted && q.qty && <span className="text-sm font-semibold">{qtyOf(q, t)}</span>}</button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-3 gap-2">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", at === "qty" ? "." : "00", "0", "⌫"].map((k) => (
            <button key={k} type="button" aria-label={k === "⌫" ? t("erase") : k} className="min-h-13 rounded-xl bg-stone-100 text-2xl font-bold active:bg-stone-300 transition" onClick={() => type(k)}>{k}</button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2" role="group">
          {METHODS.filter(([m]) => !pay || m !== "credit").map(([m]) => (
            <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}
              className={`min-h-13 rounded-xl text-lg font-bold transition active:scale-95 ${method === m ? "border-2 border-brand bg-tint text-brand" : "border border-stone-300 bg-white"}`}>{methodName(m, t)}</button>
          ))}
        </div>
        <label className="flex items-center gap-3 font-semibold">{t("onDay")}
          <input className="inp flex-1 min-w-0 text-center" type="date" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} /></label>
        <button className="btn btn-primary w-full h-16 text-xl" disabled={amount <= 0}>{pay ? t("payNow") : t("save")} {amount > 0 && [qtyOf(bought, t), inr(amount)].filter(Boolean).join(" · ")}</button>
        {sheet.entry && <button type="button" className="btn w-full border-red-300 text-red-700" onClick={onRemove}>{t("remove")}</button>}
      </form>
    </Modal>
  );
}

/** Photos in public/expense/<name>.webp: an item whose icon is "pic:<name>" shows it instead of an emoji. */
const PICS = ["pic:apron","pic:biscuit","pic:bowl","pic:bread","pic:butterpaper","pic:capsicum","pic:cauliflower","pic:chilli","pic:chivda","pic:cloth","pic:coconut","pic:coins","pic:container","pic:coriander","pic:curry","pic:dates","pic:garbage","pic:garlic","pic:gas","pic:ginger","pic:gloves","pic:glucose","pic:haircap","pic:handwash","pic:ice","pic:jaggery","pic:kewra","pic:lemon","pic:matki","pic:menustand","pic:mint","pic:napkin","pic:oil","pic:onion","pic:peas","pic:pista","pic:potato","pic:rosewater","pic:saffron","pic:samosa","pic:scale","pic:scrubber","pic:silver","pic:spoon","pic:sweetbox","pic:tamarind","pic:tape","pic:tissueroll","pic:tomato","pic:vim","pic:waterjar"];
function Pic({ icon, className = "size-12" }: { icon: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return icon.startsWith("pic:") ? <img src={`/expense/${icon.slice(4)}.webp`} alt="" className={`object-contain ${className}`} /> : <>{icon}</>;
}
const ICONS = ["🛒", "🍞", "🥬", "🥔", "🌶️", "🥛", "🧈", "🌾", "🏪", "🔥", "⛽", "🚚", "📦", "🛍️", "🧴", "🔧", "💡", "👤"];

/** Change an item: name, price, picture, or hide it. */
function ItemSheet({ item, onClose, onDone }: { item: ExpenseItem; onClose: () => void; onDone: () => void }) {
  const { lang, t } = useLang();
  const before = nameIn(lang, item);
  const [name, setName] = useState(before);
  const [r, setR] = useState({ icon: item.icon, amount: item.amount, unit: item.unit, ask: item.ask, active: item.active });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return setErr(t("enterName"));
    setBusy(true);
    const names = n === before ? {} : await bothNames(n);
    const { error } = await supabase.from("expense_items").update({ ...r, ...names }).eq("id", item.id);
    setBusy(false);
    if (error) setErr(t("notSaved") + (/fetch|network/i.test(error.message) ? t("noNet") : error.message)); else onDone();
  }
  const check = (k: "ask" | "active", label: Key) => (
    <label className="flex items-center gap-3 min-h-14 rounded-xl border border-stone-300 px-3 text-lg font-semibold">
      <input type="checkbox" className="size-7 accent-brand" checked={r[k]} onChange={(e) => setR({ ...r, [k]: e.target.checked })} />{t(label)}
    </label>
  );
  return (
    <Modal title={before} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <label className="block"><span className="font-bold">{t("itemName")}</span><input className="inp" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="block"><span className="font-bold">{t("price")}</span>
          <input className="inp text-2xl font-bold" type="text" inputMode="numeric" value={r.amount || ""} onChange={(e) => setR({ ...r, amount: digits(e.target.value) })} /></label>
        <label className="block"><span className="font-bold">{t("unitOf")}</span>
          <select className="inp text-lg font-bold" value={r.unit ?? ""} onChange={(e) => setR({ ...r, unit: (e.target.value || null) as Unit | null })}>
            <option value="">{t("u_none")}</option>{UNITS.map((u) => <option key={u} value={u}>{t(`u_${u}`)}</option>)}
          </select></label>
        {check("ask", "askAmount")}
        {check("active", "showItem")}
        <div><span className="font-bold">{t("picture")}</span>
          <div className="grid grid-cols-6 gap-2" role="group" aria-label={t("picture")}>
            {[...new Set([r.icon, ...PICS, ...ICONS])].map((i) => (
              <button key={i} type="button" aria-pressed={r.icon === i} aria-label={i.replace("pic:", "")} onClick={() => setR({ ...r, icon: i })}
                className={`h-12 rounded-xl text-2xl ${r.icon === i ? "border-2 border-brand bg-tint" : "border border-stone-200"}`}><Pic icon={i} className="size-10 mx-auto" /></button>
            ))}
          </div>
        </div>
        {err && <p role="alert" className="alert bg-red-100 border-red-300">{err}</p>}
        <button className="btn btn-primary w-full text-xl" disabled={busy}>{t("save")}</button>
      </form>
    </Modal>
  );
}
