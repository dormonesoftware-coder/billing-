export type Unit = "plate" | "piece" | "250g";
export type Product = {
  id: number; name_en: string; name_mr: string | null;
  category: "nashta" | "farsan" | "mithai"; unit: Unit; price: number; active: boolean; sort: number;
};
export type Line = { product_id: number; name: string; name_mr?: string | null; unit: Unit; qty: number; rate: number; amount: number };
export type Bill = {
  id: string; created_at: string; total: number; cash: number; upi: number;
  customer_phone?: string; items: Line[]; bill_no?: number;
  status?: "paid" | "void" | "pending"; void_reason?: string; // pending = only on this device so far
};

/** qty = plates/pieces, or grams for 250g items. Rounded to whole rupee. */
export const lineAmount = (unit: Unit, rate: number, qty: number) =>
  Math.round(unit === "250g" ? (rate * qty) / 250 : rate * qty);

/** "₹50 worth of kaju katli" -> grams to weigh. */
export const gramsForRupees = (rate: number, rupees: number) => Math.round((rupees * 250) / rate);

export const qtyLabel = (unit: Unit, qty: number) =>
  unit === "250g" ? (qty >= 1000 ? `${qty / 1000} kg` : `${qty} g`) : `× ${qty}`;

export const makeLine = (p: Product, qty: number): Line => ({
  product_id: p.id, name: p.name_en, name_mr: p.name_mr, unit: p.unit, qty, rate: p.price, amount: lineAmount(p.unit, p.price, qty),
});

export const billTotal = (lines: Line[]) => lines.reduce((s, l) => s + l.amount, 0);

/** Search box match on either name, any case. Empty query matches everything. */
export const matches = (q: string, x: { name_en?: string | null; name_mr?: string | null }) => {
  const s = q.trim().toLowerCase();
  return !s || [x.name_en, x.name_mr].some((n) => n?.toLowerCase().includes(s));
};

export type ItemSale = { name: string; name_mr?: string | null; unit: Unit; qty: number; amount: number };
/** Day-end report from a day's bills. Cancelled bills are left out; unsent (pending) ones count. */
export function summarize(bills: Bill[]) {
  const paid = bills.filter((b) => b.status !== "void");
  const items = new Map<string, ItemSale>();
  for (const l of paid.flatMap((b) => b.items)) {
    const k = `${l.name}|${l.unit}`;
    const s = items.get(k) ?? { name: l.name, name_mr: l.name_mr, unit: l.unit, qty: 0, amount: 0 };
    s.qty += Number(l.qty); // Postgres numeric arrives as a string
    s.amount += l.amount;
    items.set(k, s);
  }
  const sum = (f: (b: Bill) => number) => paid.reduce((s, b) => s + f(b), 0);
  return {
    bills: paid.length, total: sum((b) => b.total), cash: sum((b) => b.cash), upi: sum((b) => b.upi),
    pending: paid.filter((b) => b.status === "pending").length,
    items: [...items.values()].sort((a, b) => b.amount - a.amount),
  };
}

/** Run: node --experimental-strip-types lib/bill.ts */
export function selfCheck() {
  const eq = (a: unknown, b: unknown, m: string) => { if (a !== b) throw new Error(`${m}: ${a} !== ${b}`); };
  eq(lineAmount("250g", 300, 250), 300, "250g kaju katli");
  eq(lineAmount("250g", 300, 100), 120, "100g kaju katli");
  eq(lineAmount("250g", 300, 1000), 1200, "1kg kaju katli");
  eq(gramsForRupees(300, 50), 42, "₹50 kaju katli");
  eq(lineAmount("piece", 20, 3), 60, "3 vada pav");
  eq(qtyLabel("250g", 500), "500 g", "label g");
  eq(qtyLabel("250g", 1000), "1 kg", "label kg");

  const kaju = { name_en: "Kaju Katli", name_mr: "काजू कतली" };
  eq(matches("kaju", kaju), true, "search english, lower case");
  eq(matches("KATLI", kaju), true, "search upper case");
  eq(matches("काजू", kaju), true, "search marathi");
  eq(matches("pedha", kaju), false, "search miss");
  eq(matches("  ", kaju), true, "empty search");

  const line = (name: string, unit: Unit, qty: number, amount: number): Line => ({ product_id: 1, name, unit, qty, rate: 0, amount });
  const r = summarize([
    { id: "a", created_at: "", total: 180, cash: 100, upi: 80, status: "paid", items: [line("Bhel", "250g", 350, 126), line("Vada Pav", "piece", 3, 54)] },
    { id: "b", created_at: "", total: 36, cash: 36, upi: 0, status: "pending", items: [line("Bhel", "250g", 100, 36)] },
    { id: "c", created_at: "", total: 999, cash: 999, upi: 0, status: "void", items: [line("Bhel", "250g", 1000, 999)] },
  ]);
  eq(r.bills, 2, "report bill count skips void");
  eq(r.total, 216, "report total");
  eq(r.cash, 136, "report cash");
  eq(r.upi, 80, "report upi");
  eq(r.pending, 1, "report pending count");
  eq(r.items[0].name, "Bhel", "report sorted by amount");
  eq(r.items[0].qty, 450, "report merges same item");
  eq(r.items[0].amount, 162, "report merged amount");
  return "ok";
}
// @ts-expect-error -- import.meta.main exists in Node 24+; harmless in the browser bundle
if (import.meta.main) console.log(selfCheck());
