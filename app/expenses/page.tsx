"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { matches } from "@/lib/bill";
import { cachedExpenseItems, cachedExpenses, keepExpenseItems, loadExpenseItems, loadExpenses, localDay, saveExpenses, supabase } from "@/lib/db";
import { dayTotals, dues, merge, recentAmounts, type Due, type Expense, type ExpenseItem, type Method } from "@/lib/expense";
import { nameIn, useLang, type Key } from "@/lib/i18n";
import { toEnglish, toMarathi } from "@/lib/translit";
import { Modal } from "../ui";

const METHODS: [Method, Key | null][] = [["cash", "cash"], ["phonepe", null], ["credit", "credit"]];
const DOT = { cash: "bg-green-600", phonepe: "bg-violet-600", credit: "bg-red-600" };
const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const shiftDay = (day: string, by: number) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + by); return localDay(d); };

/** What the amount sheet is open for: a new purchase, a correction of `entry`, or paying back `due`. */
type Sheet = { item_id: number; name: string; name_mr: string | null; icon: string; kind: "buy" | "pay"; entry?: Expense; due?: number };

export default function Expenses() {
  const { lang, t } = useLang();
  const [today, setToday] = useState(() => localDay());
  const [day, setDay] = useState(today);
  const [items, setItems] = useState<ExpenseItem[]>([]);
  const [rows, setRows] = useState<Expense[]>([]);
  const [loadErr, setLoadErr] = useState(false);
  const [view, setView] = useState<"add" | "list" | "owed">("add"); // phones only: wide screens show everything
  const [query, setQuery] = useState("");
  const [editMode, setEditMode] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [itemSheet, setItemSheet] = useState<Partial<ExpenseItem> | null>(null);
  const [dailyOpen, setDailyOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; rows: Expense[]; items: ExpenseItem[] } | null>(null);
  const lastTap = useRef({ id: 0, at: 0 });

  const refresh = useCallback(async (d: string) => {
    const [i, e] = await Promise.all([loadExpenseItems(), loadExpenses(d)]);
    setItems(i.items); setRows((old) => merge(old, e.rows)); setLoadErr(!!(i.error || e.error));
  }, []);
  useEffect(() => {
    Promise.resolve().then(() => { setItems((x) => (x.length ? x : cachedExpenseItems())); setRows((x) => merge(x, cachedExpenses())); }); // instant, even offline
    Promise.resolve().then(() => refresh(day));
  }, [day, refresh]);
  useEffect(() => { // left open overnight: move on to the new day by itself
    const timer = setInterval(() => { const d = localDay(); if (d !== today) { setToday(d); setDay((x) => (x === today ? d : x)); } }, 20_000);
    return () => clearInterval(timer);
  }, [today]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(timer);
  }, [toast]);

  const totals = dayTotals(rows, day);
  const entries = rows.filter((e) => e.day === day && !e.removed);
  const owed = dues(rows);
  const bought = new Map<number, number>(); // item → spent on it this day
  for (const e of entries) if (e.kind === "buy") bought.set(e.item_id, (bought.get(e.item_id) ?? 0) + e.amount);
  const daily = items.filter((i) => i.active && i.daily && !bought.has(i.id));
  const shown = items.filter((i) => (editMode || i.active) && matches(query, i));
  const iconOf = (id: number) => items.find((i) => i.id === id)?.icon ?? "🛒";

  /** Keeps the entries, shows them at once, and offers Undo. `list` may be new entries or corrected ones. */
  function keep(list: Expense[], text: string, undo: Expense[]) {
    saveExpenses(list);
    setRows((r) => merge(r, list));
    setToast({ text, rows: undo, items });
    if (day === today) { // the item starts from this price next time; the database does the same
      const price = new Map(list.filter((e) => e.kind === "buy" && !e.removed).map((e) => [e.item_id, e.amount]));
      const next = items.map((i) => ({ ...i, amount: price.get(i.id) ?? i.amount }));
      setItems(next); keepExpenseItems(next);
    }
  }
  const entry = (i: { id: number; name_en: string; name_mr: string | null }, amount: number, method: Method = "cash", kind: "buy" | "pay" = "buy"): Expense =>
    ({ id: crypto.randomUUID(), item_id: i.id, name: i.name_en, name_mr: i.name_mr, kind, method, amount, day, created_at: new Date().toISOString(), removed: false });
  const gone = (list: Expense[]) => list.map((e) => ({ ...e, removed: true }));

  function tap(i: ExpenseItem, at: number) {
    if (editMode) return setItemSheet(i);
    if (i.ask || i.amount <= 0) return setSheet({ item_id: i.id, name: i.name_en, name_mr: i.name_mr, icon: i.icon, kind: "buy" });
    // A shaky double tap must not add the item twice.
    if (lastTap.current.id === i.id && at - lastTap.current.at < 1200) return;
    lastTap.current = { id: i.id, at };
    const e = entry(i, i.amount);
    keep([e], `${nameIn(lang, i)} ${inr(i.amount)}`, gone([e]));
  }
  function undo() {
    if (!toast) return;
    saveExpenses(toast.rows); setRows((r) => merge(r, toast.rows));
    setItems(toast.items); keepExpenseItems(toast.items);
    setToast(null);
  }
  const openEntry = (e: Expense) => setSheet({ item_id: e.item_id, name: e.name, name_mr: e.name_mr, icon: iconOf(e.item_id), kind: e.kind, entry: e });
  const openDue = (d: Due) => setSheet({ item_id: d.item_id, name: d.name, name_mr: d.name_mr, icon: iconOf(d.item_id), kind: "pay", due: d.due });
  function saveSheet(amount: number, method: Method) {
    if (!sheet) return;
    const e = sheet.entry ? { ...sheet.entry, amount, method } : entry({ id: sheet.item_id, name_en: sheet.name, name_mr: sheet.name_mr }, amount, method, sheet.kind);
    keep([e], `${nameIn(lang, sheet)} ${inr(amount)}`, sheet.entry ? [sheet.entry] : gone([e]));
    setSheet(null); setQuery("");
  }
  const toastEntry = toast?.rows.length === 1 && toast.rows[0].removed ? rows.find((e) => e.id === toast.rows[0].id && !e.removed) : undefined;

  const list = (
    <section className="card overflow-hidden">
      <h2 className="px-4 pt-3 pb-1 text-lg font-bold">{t("list")} <span className="text-sm rounded-full bg-stone-200 px-2.5">{entries.length}</span></h2>
      {entries.length === 0 && <p className="px-4 pb-4 text-lg text-stone-500">{t("noExpenses")}</p>}
      <ul className="divide-y divide-stone-100">
        {entries.map((e) => (
          <li key={e.id}>
            <button className="w-full min-h-16 px-4 py-2 flex items-center gap-3 text-left active:bg-orange-50" onClick={() => openEntry(e)}>
              <span className="text-2xl" aria-hidden>{iconOf(e.item_id)}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-lg font-semibold truncate">{nameIn(lang, e)}</span>
                <span className="flex items-center gap-1.5 text-sm text-stone-500"><span className={`size-2.5 rounded-full ${DOT[e.method]}`} aria-hidden />{methodName(e.method, t)}{e.kind === "pay" && ` · ${t("creditPaid")}`}</span>
              </span>
              <span className="text-xl font-bold">{inr(e.amount)}</span>
              <span className="text-2xl text-stone-300" aria-hidden>›</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
  const owedList = (
    <section className="card overflow-hidden">
      <h2 className="px-4 pt-3 pb-1 text-lg font-bold flex justify-between">{t("owed")}{owed.length > 0 && <span className="text-red-700">{inr(owed.reduce((s, d) => s + d.due, 0))}</span>}</h2>
      {owed.length === 0 && <p className="px-4 pb-4 text-lg text-stone-500">{t("noDues")}</p>}
      <ul className="divide-y divide-stone-100">
        {owed.map((d) => (
          <li key={d.item_id} className="min-h-16 px-4 py-2 flex items-center gap-3">
            <span className="text-2xl" aria-hidden>{iconOf(d.item_id)}</span>
            <span className="flex-1 min-w-0"><span className="block text-lg font-semibold truncate">{nameIn(lang, d)}</span><span className="text-xl font-bold text-red-700">{inr(d.due)}</span></span>
            {d.due > 0 && <button className="btn btn-primary min-h-12" onClick={() => openDue(d)}>{t("payNow")}</button>}
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div className="flex-1 flex min-h-0">
      <div className="flex-1 min-w-0 overflow-y-auto px-3 md:px-6 pb-28 space-y-3">
        <div className="card p-3 mt-3 space-y-3">
          <div className="flex gap-2 items-center">
            <button className="round" aria-label={t("prevPeriod")} onClick={() => setDay(shiftDay(day, -1))}>‹</button>
            <input className="inp min-w-0 flex-1 text-center font-bold" type="date" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} />
            <button className="round" aria-label={t("nextPeriod")} disabled={day >= today} onClick={() => setDay(shiftDay(day, 1))}>›</button>
          </div>
          <div className="flex items-baseline justify-between gap-2 px-1">
            <span className="text-lg">{t(day === today ? "spentToday" : "spent")}</span>
            <span className="text-4xl font-bold">{inr(totals.total)}</span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-stone-600">
            {METHODS.map(([m]) => <span key={m} className="flex items-center gap-1.5"><span className={`size-2.5 rounded-full ${DOT[m]}`} aria-hidden />{methodName(m, t)} <b className="text-stone-900">{inr(totals[m])}</b></span>)}
            {totals.settled > 0 && <span>{t("oldCreditPaid")} <b className="text-stone-900">{inr(totals.settled)}</b></span>}
          </div>
          {loadErr && <p role="status" className="text-sm text-amber-800">{t("oldCopy")}</p>}
        </div>

        <div className="seg lg:hidden" role="group">
          {(["add", "list", "owed"] as const).map((v) => (
            <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{v === "add" ? t("addItems") : v === "list" ? `${t("list")} (${entries.length})` : t("credit")}</button>
          ))}
        </div>

        <div className={`${view === "add" ? "" : "hidden"} lg:block space-y-3`}>
          {!editMode && items.some((i) => i.daily && i.active) && (
            <button className="btn btn-primary w-full h-16 text-xl" disabled={!daily.length} onClick={() => setDailyOpen(true)}>✓ {daily.length ? `${t("addDaily")} (${daily.length})` : t("dailyDone")}</button>
          )}
          <div className="flex gap-2">
            <input className="inp min-w-0" type="search" placeholder={`🔍 ${t("searchExpense")}`} aria-label={t("searchExpense")} value={query} onChange={(e) => setQuery(e.target.value)} />
            <button className="btn shrink-0 min-h-12 text-base whitespace-nowrap" onClick={() => setItemSheet({ icon: "🛒" })}>{t("newExpense")}</button>
          </div>
          {editMode && <p className="alert bg-yellow-50 border-yellow-300 text-lg">✏️ {t("editItemsOn")}</p>}
          {query && !shown.length && <p className="text-lg">{t("noMatch")} “{query}”</p>}
          <div className="grid grid-cols-2 sm:grid-cols-3 2xl:grid-cols-4 gap-3">
            {shown.map((i) => {
              const spent = editMode ? undefined : bought.get(i.id);
              return (
                <button key={i.id} onClick={(e) => tap(i, e.timeStamp)}
                  className={`select-none min-h-32 rounded-2xl border p-3 text-left flex flex-col transition active:scale-95 ${spent ? "bg-green-50 border-green-600" : editMode ? "bg-white border-dashed border-stone-400" : "bg-white border-stone-200"} ${i.active ? "" : "opacity-50"}`}>
                  <span className="flex justify-between items-start">
                    <span className="text-3xl leading-none" aria-hidden>{i.icon}</span>
                    {spent ? <span className="rounded-full bg-green-700 text-white text-sm font-bold px-2.5 py-0.5">✓ {inr(spent)}</span> : editMode && <span aria-hidden>✏️</span>}
                  </span>
                  <span className="mt-2 text-xl font-semibold leading-tight">{nameIn(lang, i)}</span>
                  <span className="mt-auto pt-1 text-stone-600">
                    {i.ask ? <>{i.amount > 0 && <>{t("lastPaid")} {inr(i.amount)}</>}{!i.active && ` · ${t("hiddenTag")}`}</> : <><b className="text-xl text-stone-900">{inr(i.amount)}</b>{!i.active && ` · ${t("hiddenTag")}`}</>}
                  </span>
                </button>
              );
            })}
          </div>
          {items.length > 0 && <button className="btn w-full" onClick={() => { setEditMode(!editMode); setQuery(""); }}>{editMode ? `✓ ${t("finished")}` : `✏️ ${t("editItems")}`}</button>}
        </div>
        <div className={`${view === "list" ? "" : "hidden"} lg:hidden`}>{list}</div>
        <div className={`${view === "owed" ? "" : "hidden"} lg:hidden`}>{owedList}</div>
      </div>
      <aside className="hidden lg:block w-[26rem] shrink-0 overflow-y-auto border-l border-stone-200 bg-white/50 p-4 space-y-4">{list}{owedList}</aside>

      {toast && (
        <div role="status" className="rise fixed inset-x-3 md:left-40 lg:right-auto bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-4 z-[5] flex items-center gap-1 rounded-xl bg-stone-900 text-white pl-4 pr-1 py-1 shadow-xl">
          <span className="text-lg min-w-0 flex-1 lg:pr-6">✓ {toast.text}</span>
          {toastEntry && <button className="min-h-12 px-3 text-lg font-bold underline underline-offset-4" onClick={() => { setToast(null); openEntry(toastEntry); }}>{t("change")}</button>}
          <button className="min-h-12 px-3 text-lg font-bold text-amber-300 underline underline-offset-4" onClick={undo}>{t("undo")}</button>
        </div>
      )}
      {dailyOpen && <DailySheet items={daily} onClose={() => setDailyOpen(false)}
        onSave={(picked) => { const es = picked.map(([i, a]) => entry(i, a)); keep(es, `${es.length} ${t("added")} · ${inr(es.reduce((s, e) => s + e.amount, 0))}`, gone(es)); setDailyOpen(false); }} />}
      {sheet && <AmountSheet key={sheet.entry?.id ?? sheet.item_id} sheet={sheet} recent={recentAmounts(rows, sheet.item_id)} last={items.find((i) => i.id === sheet.item_id)?.amount ?? 0}
        onClose={() => setSheet(null)} onSave={saveSheet}
        onRemove={() => { const e = sheet.entry!; keep(gone([e]), `${nameIn(lang, e)} ${t("removed")}`, [e]); setSheet(null); }} />}
      {itemSheet && <ItemSheet item={itemSheet} onClose={() => setItemSheet(null)} onDone={() => { setItemSheet(null); setQuery(""); refresh(day); }} />}
    </div>
  );
}

const methodName = (m: Method, t: (k: Key) => string) => (m === "cash" ? t("cash") : m === "credit" ? t("credit") : "PhonePe");

/** All the daily items in one go: untick what was not bought, correct a price, save. */
function DailySheet({ items, onClose, onSave }: { items: ExpenseItem[]; onClose: () => void; onSave: (picked: [ExpenseItem, number][]) => void }) {
  const { lang, t } = useLang();
  const [off, setOff] = useState<Set<number>>(new Set());
  const [amounts, setAmounts] = useState<Record<number, number>>(() => Object.fromEntries(items.map((i) => [i.id, i.amount])));
  const picked = items.filter((i) => !off.has(i.id) && amounts[i.id] > 0).map((i) => [i, amounts[i.id]] as [ExpenseItem, number]);
  const flip = (id: number) => { const n = new Set(off); if (!n.delete(id)) n.add(id); setOff(n); };
  return (
    <Modal title={t("addDaily")} onClose={onClose}>
      <p className="text-stone-600">{t("dailyHelp")}</p>
      <ul className="divide-y divide-stone-100">
        {items.map((i) => {
          const on = !off.has(i.id);
          return (
            <li key={i.id} className="flex items-center gap-2 py-1.5">
              <label className={`flex-1 min-w-0 min-h-12 flex items-center gap-3 text-lg font-semibold ${on ? "" : "text-stone-400 line-through"}`}>
                <input type="checkbox" className="size-7 shrink-0 accent-green-700" checked={on} onChange={() => flip(i.id)} />
                <span aria-hidden>{i.icon}</span><span className="leading-tight">{nameIn(lang, i)}</span>
              </label>
              <span className="text-lg">₹</span>
              <input className="inp !w-24 px-2 text-right font-bold" type="text" inputMode="numeric" aria-label={`${nameIn(lang, i)} ${t("amountRs")}`} disabled={!on}
                value={amounts[i.id] || ""} onFocus={(e) => e.target.select()} onChange={(e) => setAmounts({ ...amounts, [i.id]: digits(e.target.value) })} />
            </li>
          );
        })}
      </ul>
      <button className="btn btn-primary w-full h-16 text-xl sticky bottom-0" disabled={!picked.length} onClick={() => onSave(picked)}>{t("save")} · {inr(picked.reduce((s, [, a]) => s + a, 0))}</button>
    </Modal>
  );
}

/** Keeps digits only (Marathi digits too), at most 7 of them. */
const digits = (s: string) => +s.replace(/[०-९]/g, (d) => `${d.charCodeAt(0) - 0x966}`).replace(/\D/g, "").slice(0, 7);

/** Big number pad with the last prices as buttons, and how it was paid. */
function AmountSheet({ sheet, recent, last, onClose, onSave, onRemove }: {
  sheet: Sheet; recent: number[]; last: number; onClose: () => void; onSave: (amount: number, method: Method) => void; onRemove: () => void;
}) {
  const { lang, t } = useLang();
  const pay = sheet.kind === "pay";
  const [amount, setAmount] = useState(sheet.entry?.amount ?? sheet.due ?? 0);
  const [fresh, setFresh] = useState(true); // the first key replaces the amount that was filled in
  const [method, setMethod] = useState<Method>(sheet.entry?.method ?? "cash");
  const type = (k: string) => { setAmount(digits(k === "⌫" ? `${amount}`.slice(0, -1) : `${fresh ? "" : amount || ""}${k}`)); setFresh(false); };
  const quick = pay ? (sheet.due ? [sheet.due] : []) : recent.length ? recent : last > 0 ? [last] : [];
  return (
    <Modal title={`${sheet.icon} ${nameIn(lang, sheet)}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (amount > 0) onSave(amount, method); }}>
        <label className="flex items-center gap-2 rounded-xl border-2 border-stone-300 px-4 focus-within:border-orange-700">
          <span className="text-3xl font-bold">₹</span>
          <input className="min-w-0 flex-1 h-16 text-4xl font-bold text-right bg-transparent outline-none" type="text" inputMode="numeric" aria-label={t("amountRs")} placeholder="0"
            value={amount || ""} onChange={(e) => { setAmount(digits(e.target.value)); setFresh(false); }} />
        </label>
        {quick.length > 0 && (
          <div className="flex gap-2">
            {quick.map((a) => <button key={a} type="button" aria-pressed={amount === a} className="chip flex-1 justify-center px-1 min-h-12 text-lg font-bold" onClick={() => { setAmount(a); setFresh(true); }}>{inr(a)}</button>)}
          </div>
        )}
        <div className="grid grid-cols-3 gap-2">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "⌫"].map((k) => (
            <button key={k} type="button" aria-label={k === "⌫" ? t("erase") : k} className="min-h-13 rounded-xl bg-stone-100 text-2xl font-bold active:bg-stone-300 transition" onClick={() => type(k)}>{k}</button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2" role="group">
          {METHODS.filter(([m]) => !pay || m !== "credit").map(([m]) => (
            <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}
              className={`min-h-13 rounded-xl text-lg font-bold transition active:scale-95 ${method === m ? "border-2 border-green-700 bg-green-50 text-green-800" : "border border-stone-300 bg-white"}`}>{methodName(m, t)}{method === m && " ✓"}</button>
          ))}
        </div>
        <button className="btn btn-primary w-full h-16 text-xl" disabled={amount <= 0}>{pay ? t("payNow") : t("save")} {amount > 0 && inr(amount)}</button>
        {sheet.entry && <button type="button" className="btn w-full border-red-300 text-red-700" onClick={onRemove}>🗑 {t("remove")}</button>}
      </form>
    </Modal>
  );
}

const ICONS = ["🛒", "🍞", "🥬", "🥔", "🌶️", "🥛", "🧈", "🌾", "🏪", "🔥", "⛽", "🚚", "📦", "🛍️", "🧴", "🔧", "💡", "👤"];

/** Add or change an item. One name is enough: the other language is filled in. */
function ItemSheet({ item, onClose, onDone }: { item: Partial<ExpenseItem>; onClose: () => void; onDone: () => void }) {
  const { lang, t } = useLang();
  const before = item.id ? nameIn(lang, item) : "";
  const [name, setName] = useState(before);
  const [r, setR] = useState({ icon: item.icon ?? "🛒", amount: item.amount ?? 0, ask: item.ask ?? false, daily: item.daily ?? false, active: item.active ?? true });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return setErr(t("enterName"));
    setBusy(true);
    const mr = /[ऀ-ॿ]/.test(n);
    const names = n === before ? {} : mr ? { name_mr: n, name_en: await toEnglish(n) } : { name_en: n, name_mr: (await toMarathi(n))[0] ?? null };
    const { error } = item.id ? await supabase.from("expense_items").update({ ...r, ...names }).eq("id", item.id) : await supabase.from("expense_items").insert({ ...r, ...names });
    setBusy(false);
    if (error) setErr(t("notSaved") + (/fetch|network/i.test(error.message) ? t("noNet") : error.message)); else onDone();
  }
  const check = (k: "ask" | "daily" | "active", label: Key) => (
    <label className="flex items-center gap-3 min-h-14 rounded-xl border border-stone-300 px-3 text-lg font-semibold">
      <input type="checkbox" className="size-7 accent-green-700" checked={r[k]} onChange={(e) => setR({ ...r, [k]: e.target.checked })} />{t(label)}
    </label>
  );
  return (
    <Modal title={item.id ? before : t("newExpense")} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <label className="block"><span className="font-bold">{t("itemName")}</span><input className="inp" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="block"><span className="font-bold">{t("price")}</span>
          <input className="inp text-2xl font-bold" type="text" inputMode="numeric" value={r.amount || ""} onChange={(e) => setR({ ...r, amount: digits(e.target.value) })} /></label>
        {check("ask", "askAmount")}
        {check("daily", "inDaily")}
        {item.id && check("active", "showItem")}
        <div><span className="font-bold">{t("picture")}</span>
          <div className="grid grid-cols-6 gap-2" role="group" aria-label={t("picture")}>
            {[...new Set([r.icon, ...ICONS])].slice(0, 18).map((i) => (
              <button key={i} type="button" aria-pressed={r.icon === i} aria-label={i} onClick={() => setR({ ...r, icon: i })}
                className={`h-12 rounded-xl text-2xl ${r.icon === i ? "border-2 border-green-700 bg-green-50" : "border border-stone-200"}`}>{i}</button>
            ))}
          </div>
        </div>
        {err && <p role="alert" className="alert bg-red-100 border-red-300">{err}</p>}
        <button className="btn btn-primary w-full text-xl" disabled={busy}>{t("save")}</button>
      </form>
    </Modal>
  );
}
