import type { Expense } from "./expense";

export type Status = "P" | "H" | "A" | "L";
export type Staff = {
  id: number; name: string; phone: string | null; role: string | null; photo: string | null;
  pay_type: "day" | "month"; rate: number; joined: string | null; since: string;
  aadhaar_last4: string | null; aadhaar_photo?: string | null; pan: string | null; pan_photo?: string | null; bank: string | null; emergency: string | null; notes: string | null;
  dob: string | null; gender: "M" | "F" | "O" | null; address: string | null;
  item_id: number; active: boolean;
};
export type Mark = { staff_id: number; day: string; status: Status; extra: number; in_time?: string | null; out_time?: string | null };

/** How much of a day's pay each mark earns. Paid leave counts as a day worked. */
export const SHARE: Record<Status, number> = { P: 1, H: 0.5, L: 1, A: 0 };
export const STATUSES: Status[] = ["P", "H", "A", "L"];

const daysIn = (month: string) => new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate();

/** What `s` earned from these marks (days a–b): day rate × days, or the month's salary shared over its days. Each month is rounded to the rupee. */
export function earned(s: Pick<Staff, "pay_type" | "rate">, marks: Mark[], a = "", b = "9999") {
  const months = new Map<string, number>();
  let extra = 0;
  for (const m of marks) {
    if (m.day < a || m.day > b) continue;
    months.set(m.day.slice(0, 7), (months.get(m.day.slice(0, 7)) ?? 0) + SHARE[m.status]);
    extra += m.extra;
  }
  let pay = 0;
  for (const [month, days] of months) pay += Math.round(s.pay_type === "day" ? s.rate * days : (s.rate * days) / daysIn(month));
  return pay + extra;
}

/** Money given to `s` (days a–b): every entry on their wage item that was not taken off. `advance`: only advances (true) or only wages (false). */
export const paid = (s: Pick<Staff, "item_id">, rows: Expense[], a = "", b = "9999", advance?: boolean) =>
  rows.filter((e) => e.item_id === s.item_id && !e.removed && e.day >= a && e.day <= b && (advance === undefined || !!e.advance === advance)).reduce((n, e) => n + e.amount, 0);

/** Advances given since the last wage payment: still to be taken off the next pay. */
export function openAdvance(s: Pick<Staff, "item_id" | "since">, rows: Expense[]) {
  const mine = rows.filter((e) => e.item_id === s.item_id && !e.removed && e.day >= s.since).sort((x, y) => (x.day + x.created_at < y.day + y.created_at ? -1 : 1));
  const last = mine.findLastIndex((e) => !e.advance);
  return mine.slice(last + 1).reduce((n, e) => n + e.amount, 0);
}

/** Still to pay (> 0), or given ahead as an advance (< 0), counted from `since`. */
export const balance = (s: Staff, marks: Mark[], rows: Expense[]) =>
  earned(s, marks.filter((m) => m.staff_id === s.id), s.since) - paid(s, rows, s.since);

/** A month counts as 30 days when a day wage is turned into a month wage, or back. */
export const dayRate = (s: Pick<Staff, "pay_type" | "rate">) => (s.pay_type === "day" ? s.rate : Math.round(s.rate / 30));
export const monthRate = (s: Pick<Staff, "pay_type" | "rate">) => (s.pay_type === "day" ? s.rate * 30 : s.rate);

/** Minutes between coming and going ("09:00" → "18:30"); past midnight counts as the next day. */
export function minutes(m: Pick<Mark, "in_time" | "out_time">) {
  if (!m.in_time || !m.out_time) return 0;
  const at = (x: string) => +x.slice(0, 2) * 60 + +x.slice(3, 5);
  return (at(m.out_time) - at(m.in_time) + 1440) % 1440;
}

/** Days of each kind in a list of marks. */
export function count(marks: Mark[]) {
  const n: Record<Status, number> = { P: 0, H: 0, A: 0, L: 0 };
  for (const m of marks) n[m.status]++;
  return n;
}

/** PAN as written on the card: 5 letters, 4 digits, a letter. */
export const panOk = (p: string) => /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(p);

export function selfCheck() {
  const m = (day: string, status: Status, extra = 0): Mark => ({ staff_id: 1, day, status, extra });
  const daily = { pay_type: "day" as const, rate: 600 };
  console.assert(earned(daily, [m("2026-12-01", "P"), m("2026-12-02", "H"), m("2026-12-03", "A"), m("2026-12-04", "L")]) === 1500, "day rate");
  console.assert(earned(daily, [m("2026-12-01", "P", 100), m("2026-12-02", "P", -50)]) === 1250, "overtime and fine");
  const monthly = { pay_type: "month" as const, rate: 15000 };
  const nov = Array.from({ length: 30 }, (_, i) => m(`2026-11-${String(i + 1).padStart(2, "0")}`, "P"));
  console.assert(earned(monthly, nov) === 15000, "full month");
  console.assert(earned(monthly, nov.slice(0, 10)) === 5000, "10 of 30 days");
  console.assert(earned(monthly, [m("2026-12-01", "P")]) === 484, "1 of 31 days, rounded");
  console.assert(earned(daily, [m("2026-11-30", "P"), m("2026-12-01", "P")], "2026-12-01") === 600, "from a day on");
  const s: Staff = { id: 1, name: "A", phone: null, role: null, photo: null, pay_type: "day", rate: 600, joined: null, since: "2026-12-01", aadhaar_last4: null, pan: null, bank: null, emergency: null, notes: null, dob: null, gender: null, address: null, item_id: 7, active: true };
  const e = (day: string, amount: number, removed = false): Expense => ({ id: day + amount, item_id: 7, name: "", name_mr: null, kind: "buy", method: "cash", amount, day, created_at: "", removed });
  const rows = [e("2026-11-30", 600), e("2026-12-01", 500), e("2026-12-02", 1000), e("2026-12-02", 300, true)];
  console.assert(balance(s, [m("2026-12-01", "P"), m("2026-12-02", "P")], rows) === -300, "advance given");
  const adv = (day: string, amount: number, at: string): Expense => ({ ...e(day, amount), id: at, created_at: at, advance: true });
  console.assert(openAdvance(s, [adv("2026-12-02", 200, "a")]) === 200, "advance before any pay");
  console.assert(openAdvance(s, [adv("2026-12-02", 200, "a"), { ...e("2026-12-03", 1000), created_at: "b" }]) === 0, "taken off at pay");
  console.assert(openAdvance(s, [{ ...e("2026-12-03", 1000), created_at: "b" }, adv("2026-12-03", 300, "c"), adv("2026-12-04", 100, "d")]) === 400, "advances after pay");
  console.assert(paid(s, [adv("2026-12-02", 200, "a"), e("2026-12-02", 500)], "", "9999", true) === 200, "advances only");
  console.assert(dayRate({ pay_type: "month", rate: 6000 }) === 200 && monthRate({ pay_type: "day", rate: 200 }) === 6000, "day ↔ month");
  console.assert(minutes({ in_time: "09:00:00", out_time: "18:30:00" }) === 570 && minutes({ in_time: "20:00", out_time: "02:00" }) === 360 && minutes({ in_time: "09:00" }) === 0, "hours");
  console.assert(panOk("ABCDE1234F") && !panOk("abcde1234f") && !panOk("ABCD1234F"), "pan");
  console.log("ok");
}
// @ts-expect-error -- import.meta.main exists in Node 24+; harmless in the browser bundle
if (import.meta.main) selfCheck();
