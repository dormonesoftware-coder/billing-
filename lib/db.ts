"use client";
import { createClient } from "@supabase/supabase-js";
import { chargesGst, summarize, type Bill, type GstRow, type Line, type Product, type Shop, type Section } from "./bill";
import { merge, type Expense, type ExpenseItem } from "./expense";
import type { OpenOrder } from "./tables";

// NEXT_PUBLIC_ values are baked in at build time, so they must exist when `next build` runs (e.g. on Vercel).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const missing = [!url && "NEXT_PUBLIC_SUPABASE_URL", !key && "NEXT_PUBLIC_SUPABASE_ANON_KEY"].filter(Boolean);
if (missing.length) {
  throw new Error(
    `Missing environment variable(s): ${missing.join(", ")}. ` +
    "Locally: copy .env.example to .env.local and fill it in. " +
    "On Vercel: Project → Settings → Environment Variables, add them for Production and Preview, then redeploy.",
  );
}
// The database refusing the login (expired or bad session) is not "offline": sign out so the login screen shows.
// Unsent bills stay in the queue and go out after the next login.
export const supabase = createClient(url!, key!, {
  global: {
    fetch: async (input, init) => {
      const r = await fetch(input, init);
      if (r.status === 401 && String(input instanceof Request ? input.url : input).includes("/rest/v1/")) {
        supabase.auth.signOut({ scope: "local" });
      }
      return r;
    },
  },
});

/** True when the page was opened from a "reset password" email link (read before Supabase clears the #hash). */
export const recovery = { active: typeof location !== "undefined" && /type=recovery/.test(location.hash) };

// ---- Offline queue: a finished bill is kept on this device until Supabase confirms it. ----
const QKEY = "pending-bills";
const MKEY = "menu-cache";

export const pendingBills = (): Bill[] => JSON.parse(localStorage.getItem(QKEY) ?? "[]");
const setPending = (b: Bill[]) => localStorage.setItem(QKEY, JSON.stringify(b));

/** Save locally first (never lose a sale), then try to send. Returns bill_no if online. */
export async function saveBill(bill: Bill): Promise<number | undefined> {
  if (!chargesGst(SHOP)) bill = { ...bill, items: bill.items.map((l) => ({ ...l, gst_rate: 0 })) }; // no GST charged = none recorded
  setPending([...pendingBills(), bill]);
  // Never make the queue wait on a slow network: after 2 s show "sync pending" and keep syncing in background.
  const sent = await Promise.race([flushQueue(), new Promise<Record<string, number>>((r) => setTimeout(() => r({}), 2000))]);
  return sent[bill.id];
}

let flushing = false;
// ponytail: one device, one queue in localStorage; move to IndexedDB if bills pile into thousands offline.
/** Sends queued bills in order. Returns bill numbers of those sent, by bill id. */
export async function flushQueue(): Promise<Record<string, number>> {
  const sent: Record<string, number> = {};
  if (flushing || !navigator.onLine || !pendingBills().length) return sent;
  flushing = true;
  try {
    if (!(await supabase.auth.getSession()).data.session) return sent; // sends after login
    for (const b of pendingBills()) {
      const { data, error } = await supabase.rpc("create_bill", { p: b });
      if (error) { console.error("bill sync", error.message); break; } // retry later; create_bill is idempotent on id
      sent[b.id] = data as number;
      setPending(pendingBills().filter((x) => x.id !== b.id));
    }
  } finally {
    flushing = false;
  }
  return sent;
}

// ---- Dine-in orders still running at tables. Shared by every phone, so they need the internet. ----
/** Running table orders, oldest first. `error` = could not reach the server. */
export async function loadOpenOrders(): Promise<{ orders: OpenOrder[]; error?: string }> {
  const { data, error } = await supabase.from("open_orders").select("id, table_name, part, name, guests, items, created_at").order("created_at");
  return { orders: (data ?? []) as OpenOrder[], error: error?.message };
}
/** Saves a table order (or removes it when it has no items). Returns an error message, or nothing. */
// ponytail: last save wins if two phones change the same order at the same moment; fine for one counter + a waiter.
export async function keepOpenOrder(o: OpenOrder): Promise<string | undefined> {
  const { error } = o.items.length
    ? await supabase.from("open_orders").upsert({ id: o.id, table_name: o.table_name, part: o.part, name: o.name || null, guests: Math.max(1, o.guests ?? 1), items: o.items, updated_at: new Date().toISOString() })
    : await supabase.from("open_orders").delete().eq("id", o.id);
  return error?.message;
}

/** Menu from Supabase, falling back to the last copy so billing works offline. */
export async function loadMenu(includeHidden = false): Promise<Product[]> {
  let q = supabase.from("products").select("*").order("sort").order("id");
  if (!includeHidden) q = q.eq("active", true);
  const { data, error } = await q;
  if (!error && data) {
    if (!includeHidden) localStorage.setItem(MKEY, JSON.stringify(data));
    return data as Product[];
  }
  return cachedMenu();
}

/** Saves the items' order: 1, 2, 3… inside each section. Only items whose number changed are sent. Returns an error message, or nothing. */
export async function saveOrder(items: Product[]): Promise<string | undefined> {
  const count: Record<string, number> = {};
  const changed = items.map((p) => ({ p, sort: (count[p.category] = (count[p.category] ?? 0) + 1) })).filter(({ p, sort }) => p.sort !== sort);
  const done = await Promise.all(changed.map(({ p, sort }) => supabase.from("products").update({ sort }).eq("id", p.id)));
  const error = done.find((r) => r.error)?.error?.message;
  if (!error) for (const { p, sort } of changed) p.sort = sort; // on a failure the next try sends them all again
  return error;
}

const CKEY = "sections-cache";
const FIRST: Section[] = [{ id: "nashta", name_en: "Snacks", name_mr: "नाश्ता" }, { id: "farsan", name_en: "Farsan", name_mr: "फरसाण" }, { id: "mithai", name_en: "Sweets", name_mr: "मिठाई" }];
export const cachedSections = (): Section[] => JSON.parse(localStorage.getItem(CKEY) ?? "null") ?? FIRST;
/** Menu sections in order, falling back to the last copy so billing works offline. */
export async function loadSections(): Promise<Section[]> {
  const { data } = await supabase.from("menu_sections").select("id, name_en, name_mr").order("sort").order("created_at");
  if (data?.length) localStorage.setItem(CKEY, JSON.stringify(data));
  return cachedSections();
}

/** yyyy-mm-dd in this device's local time (the shop's day). */
export const localDay = (d: Date | string = new Date()) => new Date(d).toLocaleDateString("en-CA");

/** Bills of this device not yet sent, from day `a` to day `b`. Instant, works offline. */
export const pendingBetween = (a: string, b: string): Bill[] =>
  pendingBills().filter((x) => { const d = localDay(x.created_at); return d >= a && d <= b; }).map((x) => ({ ...x, status: "pending" as const })).reverse();

const PAGE = 100;
/** Bills from day `a` to day `b`, newest first, 100 at a time after the first `skip`. `error` = server unreachable. */
export async function loadBills(a: string, b: string, skip = 0): Promise<{ bills: Bill[]; more: boolean; error?: string }> {
  const to = new Date(`${b}T00:00:00`); to.setDate(to.getDate() + 1);
  const { data, error } = await supabase.from("bills").select("*, items:bill_items(*)")
    .gte("created_at", new Date(`${a}T00:00:00`).toISOString()).lt("created_at", to.toISOString())
    .order("bill_no", { ascending: false }).range(skip, skip + PAGE - 1);
  return { bills: (data ?? []) as Bill[], more: data?.length === PAGE, error: error?.message };
}

export type Period = { period: string; total: number; bills: number };
type Report = { bills: number; total: number; cash: number; upi: number; items: Line[]; periods: Period[]; gst?: Omit<GstRow, "gross">[] };

/** Sales from day `from` to day `to` (yyyy-mm-dd, both included), summed on the server, plus this device's unsent bills.
 *  periods = sales per day or per month, in this device's time zone. */
export async function loadRange(from: string, to: string, unit: "day" | "month") {
  const a = new Date(`${from}T00:00:00`), b = new Date(`${to}T00:00:00`); b.setDate(b.getDate() + 1);
  const { data, error } = await supabase.rpc("sales_report", {
    p_from: a.toISOString(), p_to: b.toISOString(), p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone, p_unit: unit });
  // Read the queue after the server answers: a bill that synced meanwhile is then missed once, never counted twice.
  const pending = pendingBills().filter((x) => { const d = new Date(x.created_at); return d >= a && d < b; })
    .map((x) => ({ ...x, status: "pending" as const }));
  const r: Report = data ?? { bills: 0, total: 0, cash: 0, upi: 0, items: [], periods: [] };
  const periods = new Map(r.periods.map((p) => [p.period, { ...p }]));
  for (const x of pending) {
    const k = localDay(x.created_at).slice(0, unit === "month" ? 7 : 10);
    const p = periods.get(k) ?? { period: k, total: 0, bills: 0 };
    p.total += x.total; p.bills++; periods.set(k, p);
  }
  const server: Bill = { id: "server", created_at: "", total: r.total, cash: r.cash, upi: r.upi, status: "paid", items: r.items, count: r.bills,
    gstRows: (r.gst ?? []).map((g) => ({ ...g, gross: Math.round((g.taxable + g.cgst + g.sgst) * 100) / 100 })) };
  return { bills: [server, ...pending], periods: [...periods.values()].sort((x, y) => x.period.localeCompare(y.period)), error: error?.message };
}

/** Best sellers of the last 30 days (English names, most ₹ sold first), from the same numbers as the report.
 *  Kept on this device so the section still shows offline. */
const TKEY = "top-sellers";
export const cachedTopSellers = (): string[] => JSON.parse(localStorage.getItem(TKEY) ?? "[]");
export async function loadTopSellers(): Promise<string[]> {
  const { bills, error } = await loadRange(localDay(new Date(Date.now() - 29 * 864e5)), localDay(), "day");
  if (error) return cachedTopSellers();
  const names = summarize(bills).items.map((i) => i.name);
  localStorage.setItem(TKEY, JSON.stringify(names));
  return names;
}

/** Last menu seen on this device: shown instantly while the network call (and its retries) runs. */
export const cachedMenu = (): Product[] => JSON.parse(localStorage.getItem(MKEY) ?? "[]");

// ---- Shop details (name, address, GSTIN…): the shop table, cached here; env values fill any blanks. ----
const SKEY = "shop-cache";
const fromEnv: Shop = {
  name: process.env.NEXT_PUBLIC_SHOP_NAME ?? "Sweet Shop", upi_id: process.env.NEXT_PUBLIC_UPI_ID ?? "",
  address: "", phone: "", fssai: "", gstin: "", gst_scheme: "regular", gst_on: true,
};
const withEnv = (s: Partial<Shop> | null): Shop =>
  Object.fromEntries(Object.entries(fromEnv).map(([k, v]) => { const x = s?.[k as keyof Shop]; return [k, x === "" || x == null ? v : x]; })) as Shop;

/** Read anywhere while rendering. Filled from this device's cache at once, then from Supabase by loadShop(). */
export const SHOP: Shop = withEnv(typeof localStorage === "undefined" ? null : JSON.parse(localStorage.getItem(SKEY) ?? "null"));
const keep = (s: Shop) => { localStorage.setItem(SKEY, JSON.stringify(s)); Object.assign(SHOP, withEnv(s)); window.dispatchEvent(new Event("shop")); };

export async function loadShop() {
  const { data } = await supabase.from("shop").select("name, address, phone, upi_id, fssai, gstin, gst_scheme, gst_on").single();
  if (data) keep(data as Shop);
}
export async function saveShop(s: Shop): Promise<string | undefined> {
  const { error } = await supabase.from("shop").update(s).eq("id", 1);
  if (!error) keep(s);
  return error?.message;
}

// ---- Expenses: same promise as bills. Every change (new, corrected, removed) waits on this device until Supabase has it. ----
const EQKEY = "pending-expenses", EKEY = "expenses-cache", IKEY = "expense-items-cache";
const read = <T,>(k: string): T[] => JSON.parse(localStorage.getItem(k) ?? "[]");
export const pendingExpenses = () => read<Expense>(EQKEY);
/** What this device knows right now: the last copy from the server plus unsent changes. */
export const cachedExpenses = () => merge(read<Expense>(EKEY), pendingExpenses());
export const cachedExpenseItems = () => read<ExpenseItem>(IKEY);
export const keepExpenseItems = (items: ExpenseItem[]) => localStorage.setItem(IKEY, JSON.stringify(items));

/** Saves new or changed entries on this device at once; sends them in the background. */
export function saveExpenses(rows: Expense[]) {
  localStorage.setItem(EQKEY, JSON.stringify(merge(pendingExpenses(), rows)));
  flushExpenses();
}

let sendingExpenses = false;
export async function flushExpenses() {
  if (sendingExpenses || !navigator.onLine || !pendingExpenses().length) return;
  sendingExpenses = true;
  try {
    if (!(await supabase.auth.getSession()).data.session) return; // sends after login
    for (let batch = pendingExpenses(); batch.length; batch = pendingExpenses()) {
      const { error } = await supabase.from("expenses").upsert(batch); // same id = same entry, so a retry is safe
      if (error) { console.error("expense sync", error.message); return; } // retry later
      const sent = new Set(batch.map((e) => JSON.stringify(e)));
      localStorage.setItem(EKEY, JSON.stringify(merge(read<Expense>(EKEY), batch)));
      localStorage.setItem(EQKEY, JSON.stringify(pendingExpenses().filter((e) => !sent.has(JSON.stringify(e))))); // changed meanwhile: send again
    }
  } finally {
    sendingExpenses = false;
  }
}

export async function loadExpenseItems() {
  const { data, error } = await supabase.from("expense_items").select("*").order("sort").order("id");
  if (data) keepExpenseItems(data as ExpenseItem[]);
  return { items: (data as ExpenseItem[] | null) ?? cachedExpenseItems(), error: error?.message };
}

const COLS = "id, item_id, name, name_mr, kind, method, amount, qty, unit, day, created_at, removed, advance";
/** The last 4 weeks (kept on this device), days `a`–`b`, and everything bought on credit or paid back (for what is still owed). */
export async function loadExpenses(a: string, b: string) {
  await flushExpenses(); // send first, so the copy that comes back is up to date
  const table = () => supabase.from("expenses").select(COLS).order("day", { ascending: false }).order("created_at", { ascending: false }).order("id");
  // Supabase sends at most 1000 rows at a time, so long lists are read page by page.
  // ponytail: a year and the whole credit history are read in full; sum them on the server if that ever gets slow.
  const all = async (q: () => ReturnType<typeof table>) => {
    const rows: Expense[] = [];
    for (;;) {
      const { data, error } = await q().range(rows.length, rows.length + 999);
      if (error) throw error;
      rows.push(...(data as Expense[]));
      if (data.length < 1000) return rows;
    }
  };
  try {
    const [recent, opened, owed] = await Promise.all([
      all(() => table().gte("day", localDay(new Date(Date.now() - 27 * 864e5)))), all(() => table().gte("day", a).lte("day", b)), all(() => table().or("method.eq.credit,kind.eq.pay"))]);
    localStorage.setItem(EKEY, JSON.stringify(merge(recent, owed)));
    return { rows: merge(opened, cachedExpenses()) };
  } catch (e) {
    return { rows: cachedExpenses(), error: (e as Error).message };
  }
}
