export type Method = "cash" | "phonepe" | "credit";
export const UNITS = ["pc", "kg", "g", "l", "pkt", "box"] as const;
export type Unit = (typeof UNITS)[number];
/** unit null = nothing to count (wages, rent). */
export type ExpenseItem = { id: number; name_en: string; name_mr: string | null; icon: string; amount: number; unit: Unit | null; ask: boolean; active: boolean; sort: number };
/** kind "pay" settles earlier credit: money goes out, but it is not a new expense. */
export type Expense = { id: string; item_id: number; name: string; name_mr: string | null; kind: "buy" | "pay"; method: Method; amount: number; qty?: number | null; unit?: Unit | null; day: string; created_at: string; removed: boolean; advance?: boolean };

/** Joins lists of entries; the same id in a later list wins. Newest first. */
export function merge(...lists: Expense[][]): Expense[] {
  const m = new Map<string, Expense>();
  for (const l of lists) for (const e of l) m.set(e.id, e);
  return [...m.values()].sort((a, b) => b.day.localeCompare(a.day) || Date.parse(b.created_at) - Date.parse(a.created_at));
}

/** Spending from day `a` to day `b`: total and how it was paid. Old credit paid back is kept apart, so nothing counts twice. */
export function totalsFor(rows: Expense[], a: string, b = a) {
  const r = { total: 0, cash: 0, phonepe: 0, credit: 0, settled: 0 };
  for (const e of rows) {
    if (e.day < a || e.day > b || e.removed) continue;
    if (e.kind === "pay") r.settled += e.amount;
    else { r.total += e.amount; r[e.method] += e.amount; }
  }
  return r;
}

export type Due = { item_id: number; name: string; name_mr: string | null; due: number };
/** What is still owed on each item: bought on credit minus paid back. Biggest first. `rows` newest first. */
export function dues(rows: Expense[]): Due[] {
  const m = new Map<number, Due>();
  for (const e of rows) {
    if (e.removed || (e.kind === "buy" && e.method !== "credit")) continue;
    const d = m.get(e.item_id) ?? { item_id: e.item_id, name: e.name, name_mr: e.name_mr, due: 0 };
    d.due += e.kind === "pay" ? -e.amount : e.amount;
    m.set(e.item_id, d);
  }
  return [...m.values()].filter((d) => d.due !== 0).sort((a, b) => b.due - a.due);
}

/** The last few different purchases of an item (price and quantity), newest first. `rows` newest first. */
export const recentBuys = (rows: Expense[], item_id: number, n = 3) =>
  [...new Map(rows.filter((e) => e.item_id === item_id && e.kind === "buy" && !e.removed).map((e) => [`${e.amount}/${e.qty ?? ""}/${e.unit ?? ""}`, e]).reverse() as [string, Expense][]).values()]
    .sort((a, b) => rows.indexOf(a) - rows.indexOf(b)).slice(0, n);

/** Items added to the list most recently come first (by when they were entered), at most `n`. */
export function recentItems(rows: Expense[], n = 8): number[] {
  const last = [...rows].filter((e) => e.kind === "buy" && !e.removed).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return [...new Set(last.map((e) => e.item_id))].slice(0, n);
}

/** Keeps a typed quantity valid while typing: Marathi digits, comma or dot, up to 3 decimals. */
export const qtyInput = (s: string) =>
  s.replace(/[०-९]/g, (d) => `${d.charCodeAt(0) - 0x966}`).replace(",", ".").replace(/[^\d.]/g, "").replace(/^\./, "0.").match(/^\d{0,5}(\.\d{0,3})?/)![0];

/** Run: node --experimental-strip-types lib/expense.ts */
export function selfCheck() {
  const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };
  let n = 0;
  const e = (p: Partial<Expense>): Expense => ({ id: `${++n}`, item_id: 1, name: "Gas", name_mr: null, kind: "buy", method: "cash", amount: 100, day: "2026-12-12", created_at: `2026-12-12T10:00:${String(n).padStart(2, "0")}Z`, removed: false, ...p });
  const rows = merge([e({ amount: 2700 }), e({ amount: 5400, method: "credit" }), e({ amount: 900, method: "phonepe", item_id: 2 }),
    e({ amount: 400, kind: "pay" }), e({ amount: 999, removed: true }), e({ amount: 2700, day: "2026-12-11" })]);
  eq(totalsFor(rows, "2026-12-12"), { total: 9000, cash: 2700, phonepe: 900, credit: 5400, settled: 400 }, "day totals");
  eq(totalsFor(rows, "2026-12-01", "2026-12-31").total, 11700, "month total");
  eq(dues(rows).map((d) => [d.item_id, d.due]), [[1, 5000]], "credit minus paid back");
  eq(recentBuys(rows, 1).map((x) => x.amount), [5400, 2700], "recent prices, no repeats");
  eq(recentBuys([e({ qty: 5, unit: "kg" }), e({ qty: 10, unit: "kg" }), e({ qty: 5, unit: "kg" })], 1).map((x) => x.qty), [5, 10], "same price, other quantity");
  eq(recentItems(rows), [1, 2], "last entered item first");
  eq(["२.५", "1,25", ".5", "12.3456", "1.2.3", "abc"].map(qtyInput), ["2.5", "1.25", "0.5", "12.345", "1.2", ""], "quantity typing");
  eq(merge(rows, [{ ...rows[0], amount: 1 }]).find((x) => x.id === rows[0].id)?.amount, 1, "later copy wins");
  eq(merge(rows)[5].day, "2026-12-11", "newest first");
  console.log("expense selfCheck ok");
}
if (typeof process !== "undefined" && process.argv?.[1]?.endsWith("expense.ts")) selfCheck();
