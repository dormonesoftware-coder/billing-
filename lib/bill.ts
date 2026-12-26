export type Unit = "plate" | "piece" | "250g";
export type Product = {
  id: number; name_en: string; name_mr: string | null;
  category: string; unit: Unit; price: number; active: boolean; sort: number;
  gst_rate: number; // percent, already included in price
};
/** A menu section; the owner can add more. */
export type Section = { id: string; name_en: string; name_mr: string | null };
export type Line = { product_id: number; name: string; name_mr?: string | null; unit: Unit; qty: number; rate: number; amount: number; gst_rate?: number };
export type OrderType = "dine_in" | "takeaway";
export type Bill = {
  id: string; created_at: string; total: number; cash: number; upi: number;
  customer_phone?: string; items: Line[]; bill_no?: number;
  status?: "paid" | "void" | "pending"; void_reason?: string; // pending = only on this device so far
  replaces?: string; // edited bill: the server cancels this bill id when it saves the new one
  count?: number; // a server summary standing for this many bills (report only)
  gst?: number;   // GST added on top, ₹ with paise (0 = none charged)
  gstRows?: GstRow[]; // server report summary: GST by rate
  order_type?: OrderType | null;
  table_name?: string | null; // dine-in table, e.g. "4-B · Ramesh"
  open_order?: string;        // the table's running order this bill pays: the server closes it
};

/** qty = plates/pieces, or grams for 250g items. Rounded to whole rupee. */
export const lineAmount = (unit: Unit, rate: number, qty: number) =>
  Math.round(unit === "250g" ? (rate * qty) / 250 : rate * qty);

/** "₹50 worth of kaju katli" -> grams to weigh. */
export const gramsForRupees = (rate: number, rupees: number) => Math.round((rupees * 250) / rate);

export const qtyLabel = (unit: Unit, qty: number) =>
  unit === "250g" ? (qty >= 1000 ? `${qty / 1000} kg` : `${qty} g`) : `× ${qty}`;

/** Puts an item at a place (0 = first) inside its own section; the rest keep their order. */
export function moveItem<T extends { id: number; category: string }>(items: T[], id: number, to: number): T[] {
  const it = items.find((p) => p.id === id)!, mates = items.filter((p) => p.category === it.category && p.id !== id);
  mates.splice(Math.max(0, to), 0, it);
  return items.map((p) => (p.category === it.category ? mates.shift()! : p));
}

export const makeLine = (p: Product, qty: number): Line => ({
  product_id: p.id, name: p.name_en, name_mr: p.name_mr, unit: p.unit, qty, rate: p.price, amount: lineAmount(p.unit, p.price, qty), gst_rate: Number(p.gst_rate ?? 0),
});

/** Shop details printed on bills. Edited on the Settings page. */
export type Shop = {
  name: string; address: string; phone: string; upi_id: string; fssai: string;
  gstin: string; gst_scheme: "regular" | "composition";
  gst_on: boolean; // the shop-wide GST switch on the Settings page
};
/** GST is charged (and shown) only by a registered, regular-scheme shop with the GST switch on. Composition shops issue a "Bill of Supply". */
export const chargesGst = (s: Shop) => s.gst_on && !!s.gstin && s.gst_scheme === "regular";
export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export type GstRow = { rate: number; gross: number; taxable: number; cgst: number; sgst: number };
/**
 * GST added on top of the price (bills made on 10 Dec 2026 only), by rate, split equally into CGST and SGST (sale inside the state).
 * Paise-exact: CGST = SGST = round(taxable × rate / 2) paise. The database's create_bill works it out the same way.
 */
export function gstOnTop(lines: Line[]): GstRow[] {
  const byRate = new Map<number, number>();
  for (const l of lines) {
    const rate = Number(l.gst_rate ?? 0);
    if (rate > 0) byRate.set(rate, (byRate.get(rate) ?? 0) + l.amount);
  }
  return [...byRate].sort(([a], [b]) => a - b).map(([rate, taxable]) => {
    const halfP = Math.round((taxable * rate) / 2);
    return { rate, taxable, cgst: halfP / 100, sgst: halfP / 100, gross: (taxable * 100 + 2 * halfP) / 100 };
  });
}
/**
 * Menu prices include GST: the GST is taken out of each rate group, taxable = gross × 100 / (100 + rate),
 * split into CGST and SGST. Paise-exact; the parts always add up to the price. create_bill works it out the same way.
 */
export function gstIncluded(lines: Line[]): GstRow[] {
  const byRate = new Map<number, number>();
  for (const l of lines) {
    const rate = Number(l.gst_rate ?? 0);
    if (rate > 0) byRate.set(rate, (byRate.get(rate) ?? 0) + l.amount * 100);
  }
  return [...byRate].sort(([a], [b]) => a - b).map(([rate, grossP]) => {
    const taxableP = Math.round((grossP * 100) / (100 + rate));
    const cgstP = Math.round((grossP - taxableP) / 2);
    return { rate, gross: grossP / 100, taxable: taxableP / 100, cgst: cgstP / 100, sgst: (grossP - taxableP - cgstP) / 100 };
  });
}
/** GST on a saved bill, by rate. A bill whose total equals its items had GST inside the prices; a higher total
 *  means GST was added on top (bills from 10 Dec 2026, before prices went back to including GST). gst 0 = none. */
// ponytail: an added-on-top GST under ₹0.50 rounds away and reads as included; only tiny bills, paise apart.
export const billGst = (b: Bill) =>
  Number(b.gst ?? 0) > 0 ? (b.total === billTotal(b.items) ? gstIncluded : gstOnTop)(b.items) : [];
/** A bill's money: prices include GST, so the total is the items' total; tax = the GST inside it. */
export function billMoney(lines: Line[], withGst: boolean) {
  const rows = withGst ? gstIncluded(lines) : [];
  return { rows, total: billTotal(lines), tax: rows.reduce((s, g) => s + Math.round((g.cgst + g.sgst) * 100), 0) / 100 };
}
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
  "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const upTo99 = (n: number) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]} ${ONES[n % 10]}`.trim());
const upTo999 = (n: number) => `${n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred ` : ""}${upTo99(n % 100)}`.trim();
/** 150270 -> "Rupees One Lakh Fifty Thousand Two Hundred Seventy Only" (Indian numbering). */
export function inWords(rupees: number) {
  const n = Math.round(rupees);
  const parts: [number, string][] = [[Math.floor(n / 1e7), "Crore"], [Math.floor(n / 1e5) % 100, "Lakh"], [Math.floor(n / 1000) % 100, "Thousand"]];
  const words = [...parts.filter(([v]) => v).map(([v, w]) => `${upTo999(v)} ${w}`), upTo999(n % 1000)].filter(Boolean).join(" ");
  return `Rupees ${words || "Zero"} Only`;
}
/** 1234.5 -> "1,234.50" */
export const rs = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Quantity in a bill by unit: plates, pieces, and grams of 250 g items. */
export const qtyByUnit = (lines: Line[]) =>
  lines.reduce((s, l) => ({ ...s, [l.unit]: s[l.unit] + Number(l.qty) }), { plate: 0, piece: 0, "250g": 0 } as Record<Unit, number>);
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
    bills: sum((b) => b.count ?? 1), total: sum((b) => b.total), cash: sum((b) => b.cash), upi: sum((b) => b.upi),
    pending: paid.filter((b) => b.status === "pending").length,
    items: [...items.values()].sort((a, b) => b.amount - a.amount),
    gst: mergeGst(paid.flatMap((b) => b.gstRows ?? billGst(b))),
  };
}

function mergeGst(rows: GstRow[]): GstRow[] {
  const m = new Map<number, GstRow>();
  const add = (a: number, b: number) => Math.round((a + b) * 100) / 100;
  for (const g of rows) {
    const s = m.get(g.rate) ?? { rate: g.rate, gross: 0, taxable: 0, cgst: 0, sgst: 0 };
    m.set(g.rate, { rate: g.rate, gross: add(s.gross, g.gross), taxable: add(s.taxable, g.taxable), cgst: add(s.cgst, g.cgst), sgst: add(s.sgst, g.sgst) });
  }
  return [...m.values()].sort((a, b) => a.rate - b.rate);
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
  const two = [[1, "a"], [2, "a"], [9, "b"], [3, "a"]].map(([id, category]) => ({ id: id as number, category: category as string }));
  eq(moveItem(two, 3, 0).map((p) => p.id).join(), "3,1,9,2", "item moved to first in its section");
  eq(moveItem(two, 1, 99).map((p) => p.id).join(), "2,3,9,1", "too big a number = last");
  eq(r.items[0].qty, 450, "report merges same item");
  eq(r.items[0].amount, 162, "report merged amount");
  const q = qtyByUnit([line("Misal", "plate", 2, 180), line("Pav", "piece", 3, 30), line("Bhel", "250g", 350, 126), line("Pedha", "250g", 400, 288)]);
  eq(q.plate + "|" + q.piece + "|" + q["250g"], "2|3|750", "bill quantity by unit");
  eq(summarize([{ id: "server", created_at: "", total: 950, cash: 850, upi: 100, status: "paid", items: [], count: 3 }]).bills, 3, "server summary counts its bills");

  const g = (amount: number, gst_rate: number): Line => ({ ...line("x", "piece", 1, amount), gst_rate });
  const [five] = gstOnTop([g(100, 5)]);
  eq(five.cgst, 2.5, "₹100 at 5%: CGST added");
  eq(five.sgst, 2.5, "₹100 at 5%: SGST added");
  eq(five.gross, 105, "₹100 at 5%: with GST");
  const [odd] = gstOnTop([g(85, 5)]);
  eq(odd.cgst, 2.13, "₹85 at 5%: CGST rounded to paise");
  const mixed = gstOnTop([g(50, 5), g(100, 18), g(30, 0), g(50, 5)]);
  eq(mixed.length, 2, "GST grouped by rate, 0% left out");
  eq(mixed[0].taxable, 100, "5% group taxable");
  eq(mixed[1].cgst, 9, "18% group CGST");
  const vp = billMoney([g(20, 5)], true);
  eq(`${vp.total}|${vp.tax}|${vp.rows[0].taxable}|${vp.rows[0].cgst}|${vp.rows[0].sgst}`, "20|0.95|19.05|0.48|0.47", "Vada Pav ₹20 incl. 5% GST stays ₹20");
  eq(billMoney([g(90, 5), g(118, 18)], true).tax, 22.29, "mixed 5% + 18% included GST, same as create_bill");
  const [odd2] = gstIncluded([g(90, 5)]);
  eq(Math.round((odd2.taxable + odd2.cgst + odd2.sgst) * 100), 9000, "included GST parts add up to the price");
  eq(billGst({ id: "x", created_at: "", total: 1313, cash: 0, upi: 0, gst: 62.5, items: [g(600, 5), g(650, 5)] })[0].cgst, 31.25, "old added-on-top bill still reads as on top");
  eq(billGst({ id: "y", created_at: "", total: 20, cash: 0, upi: 0, gst: 0.95, items: [g(20, 5)] })[0].taxable, 19.05, "new bill reads as included");
  const rep = summarize([{ id: "a", created_at: "", total: 1313, cash: 1313, upi: 0, gst: 62.5, items: [g(600, 5), g(650, 5)] },
    { id: "b", created_at: "", total: 1250, cash: 1250, upi: 0, gst: 0, items: [g(1250, 5)] }]).gst;
  eq(rep.length + "|" + rep[0].cgst + "|" + rep[0].taxable, "1|31.25|1250", "report GST: only bills charged GST");
  const none = billMoney([g(600, 5), g(650, 5)], false);
  eq(`${none.tax}|${none.total}`, "0|1250", "GST off: no GST");
  eq(inWords(270), "Rupees Two Hundred Seventy Only", "words 270");
  eq(inWords(2929), "Rupees Two Thousand Nine Hundred Twenty Nine Only", "words 2929");
  eq(inWords(150000), "Rupees One Lakh Fifty Thousand Only", "words 1.5 lakh");
  eq(inWords(12345678), "Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight Only", "words crore");
  eq(inWords(0), "Rupees Zero Only", "words zero");
  eq(GSTIN_RE.test("27AAPFU0939F1ZV"), true, "valid GSTIN");
  eq(GSTIN_RE.test("27AAPFU0939F1V"), false, "short GSTIN");
  const shop: Shop = { name: "", address: "", phone: "", upi_id: "", fssai: "", gstin: "27AAPFU0939F1ZV", gst_scheme: "regular", gst_on: true };
  eq(chargesGst(shop), true, "registered regular shop charges GST");
  eq(chargesGst({ ...shop, gst_scheme: "composition" }), false, "composition charges no GST");
  eq(chargesGst({ ...shop, gst_on: false }), false, "GST switch off charges no GST");
  eq(chargesGst({ ...shop, gstin: "" }), false, "no GSTIN charges no GST");
  return "ok";
}
// @ts-expect-error -- import.meta.main exists in Node 24+; harmless in the browser bundle
if (import.meta.main) console.log(selfCheck());
