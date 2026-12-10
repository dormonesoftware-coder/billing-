"use client";
import { useEffect, useState } from "react";
import { chargesGst, qtyLabel, rs, summarize, type Bill, type GstRow, type ItemSale } from "@/lib/bill";
import { SHOP, loadRange, localDay, type Period } from "@/lib/db";

// Adds paise-exact values: rows are already rounded to 2 decimals.
const sumGst = (rows: GstRow[]) => {
  const add = (f: (g: GstRow) => number) => Math.round(rows.reduce((s, g) => s + f(g) * 100, 0)) / 100;
  return { gross: add((g) => g.gross), taxable: add((g) => g.taxable), cgst: add((g) => g.cgst), sgst: add((g) => g.sgst) };
};
import { nameIn, useLang } from "@/lib/i18n";

type Mode = "day" | "month" | "year" | "range";
/** Last day of a yyyy-mm month. */
const monthEnd = (m: string) => localDay(new Date(+m.slice(0, 4), +m.slice(5, 7), 0));
/** Moves a day / month / year value by n steps. */
const shift = (mode: Mode, v: string, n: number) => {
  const [y, m, d] = v.split("-").map(Number);
  return mode === "day" ? localDay(new Date(y, m - 1, d + n))
    : mode === "month" ? localDay(new Date(y, m - 1 + n, 1)).slice(0, 7) : String(y + n);
};

export default function Report() {
  const { lang, t } = useLang();
  const today = localDay();
  const [mode, setMode] = useState<Mode>("day");
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [year, setYear] = useState(today.slice(0, 4));
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);
  const [bills, setBills] = useState<Bill[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [state, setState] = useState<"loading" | "ok" | "offline">("loading");

  const [a, b] = mode === "day" ? [day, day] : mode === "month" ? [`${month}-01`, monthEnd(month)]
    : mode === "year" ? [`${year}-01-01`, `${year}-12-31`] : from <= to ? [from, to] : [to, from];
  const unit = mode === "year" || Date.parse(b) - Date.parse(a) > 62 * 86_400_000 ? "month" : "day";

  useEffect(() => {
    let live = true;
    Promise.resolve().then(() => live && setState("loading"));
    loadRange(a, b, unit).then((r) => {
      if (!live) return;
      setBills(r.bills); setPeriods(r.periods); setState(r.error ? "offline" : "ok");
    });
    return () => { live = false; };
  }, [a, b, unit]);

  const value = { day, month, year }[mode as "day"];
  const set = { day: setDay, month: setMonth, year: setYear }[mode as "day"];
  const open = (p: string) => { if (p.length === 7) { setMonth(p); setMode("month"); } else { setDay(p); setMode("day"); } document.getElementById("report")?.scrollTo({ top: 0 }); };
  const label = (p: string) => new Date(`${p.length === 7 ? p + "-01" : p}T00:00:00`).toLocaleDateString(lang === "mr" ? "mr-IN" : "en-IN",
    p.length === 7 ? { month: "long", year: "numeric" } : { weekday: "short", day: "numeric", month: "short" });
  const years = Array.from({ length: 6 }, (_, i) => String(+today.slice(0, 4) - i));
  const arrow = "min-w-12 min-h-12 rounded-xl border-2 bg-white text-2xl font-bold active:scale-95 disabled:opacity-30";

  const r = summarize(bills);
  const card = (label: string, v: number, money = true) => (
    <div className="bg-white rounded-xl border-2 p-4">
      <div className="text-neutral-500">{label}</div>
      <div className="text-3xl font-bold">{money ? "₹" : ""}{v}</div>
    </div>
  );

  return (
    <div id="report" className="p-3 overflow-y-auto space-y-4 max-w-3xl w-full mx-auto">
      <div className="flex gap-1" role="group">
        {(["day", "month", "year", "range"] as const).map((m) => (
          <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m}
            className={`flex-1 min-h-12 px-1 rounded-xl border-2 font-bold leading-tight ${mode === m ? "bg-orange-700 text-white border-orange-700" : "bg-white"}`}>
            {t(m === "day" ? "modeDay" : m === "month" ? "modeMonth" : m === "year" ? "modeYear" : "modeRange")}
          </button>
        ))}
      </div>
      {mode === "range" ? (
        <div className="grid grid-cols-2 gap-2">
          <label className="font-semibold">{t("dateFrom")}<input className="inp" type="date" value={from} max={today} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
          <label className="font-semibold">{t("dateTo")}<input className="inp" type="date" value={to} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
        </div>
      ) : (
        <div className="flex gap-2 items-center">
          <button className={arrow} aria-label={t("prevPeriod")} onClick={() => set(shift(mode, value, -1))}>‹</button>
          {mode === "year"
            ? <select className="inp flex-1 text-center" value={year} onChange={(e) => setYear(e.target.value)}>
                {(years.includes(year) ? years : [year, ...years]).map((y) => <option key={y}>{y}</option>)}
              </select>
            : <input className="inp flex-1 text-center" type={mode === "day" ? "date" : "month"} value={value} max={mode === "day" ? today : today.slice(0, 7)}
                onChange={(e) => e.target.value && set(e.target.value)} />}
          <button className={arrow} aria-label={t("nextPeriod")} disabled={shift(mode, value, 1) > today.slice(0, value.length)} onClick={() => set(shift(mode, value, 1))}>›</button>
        </div>
      )}
      {state === "loading" && <p className="text-neutral-500">{t("loading")}</p>}
      {state === "offline" && <p role="alert" className="bg-red-100 border-2 border-red-300 rounded-xl p-3">{t("serverDown")}</p>}
      {r.pending > 0 && <p className="bg-yellow-100 border-2 border-yellow-300 rounded-xl p-3">{r.pending} {t("pendingIncluded")}</p>}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {card(t("sales"), r.total)}
        {card(t("cashDrawer"), r.cash)}
        {card("UPI", r.upi)}
        {card(t("bills"), r.bills, false)}
      </div>
      <table className="w-full bg-white rounded-xl border-2">
        <thead><tr className="text-left border-b-2"><th className="p-2">{t("item")}</th><th className="p-2 text-right">{t("qtyWeight")}</th><th className="p-2 text-right">₹</th></tr></thead>
        <tbody>
          {r.items.map((i) => (
            <tr key={i.name + i.unit} className="border-b">
              <td className="p-2">{nameIn(lang, { name_en: i.name, name_mr: i.name_mr })}</td>
              <td className="p-2 text-right">{i.unit === "250g" ? qtyLabel("250g", i.qty) : i.qty}</td>
              <td className="p-2 text-right font-bold">₹{i.amount}</td>
            </tr>
          ))}
          {r.items.length === 0 && state !== "loading" && <tr><td className="p-4" colSpan={3}>{t("noSales")}</td></tr>}
        </tbody>
      </table>
      {chargesGst(SHOP) && r.gst.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full bg-white rounded-xl border-2 text-right">
            <caption className="text-left text-lg font-bold pb-1">{t("gstReport")}</caption>
            <thead><tr className="border-b-2"><th className="p-2 text-left">GST %</th><th className="p-2">{t("taxable")}</th><th className="p-2">CGST</th><th className="p-2">SGST</th><th className="p-2">{t("total")}</th></tr></thead>
            <tbody>
              {[...r.gst, { rate: 0, ...sumGst(r.gst) }].map((g, i) => (
                <tr key={i} className={i === r.gst.length ? "font-bold border-t-2" : "border-b"}>
                  <td className="p-2 text-left">{i === r.gst.length ? t("total") : `${g.rate}%`}</td>
                  <td className="p-2">₹{rs(g.taxable)}</td><td className="p-2">₹{rs(g.cgst)}</td><td className="p-2">₹{rs(g.sgst)}</td><td className="p-2">₹{rs(g.gross)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {periods.length > 1 && (
        <section className="bg-white rounded-xl border-2 p-3 space-y-2">
          <h2 className="text-lg font-bold">📅 {t(unit === "month" ? "byMonth" : "byDay")}</h2>
          <p className="text-sm text-neutral-500">{t("tapToOpen")}</p>
          {periods.map((p) => (
            <button key={p.period} onClick={() => open(p.period)} className="block w-full text-left rounded-lg p-2 active:bg-orange-50">
              <div className="flex justify-between gap-2">
                <span className="font-semibold">{label(p.period)}</span>
                <span className="whitespace-nowrap"><span className="text-neutral-500">🧾 {p.bills}</span> · <b>₹{p.total}</b></span>
              </div>
              <div className="h-2 rounded bg-orange-100"><div className="h-2 rounded bg-orange-600" style={{ width: `${(p.total / Math.max(...periods.map((x) => x.total), 1)) * 100}%` }} /></div>
            </button>
          ))}
        </section>
      )}
      {state !== "loading" && <MostSold items={r.items.slice(0, 10)} />}
      <p className="text-sm text-neutral-500">{t("reportNote")}</p>
    </div>
  );
}

/** Top 10 items by ₹ for the chosen dates. Ranked by money: plates, pieces and grams can't be compared. */
function MostSold({ items }: { items: ItemSale[] }) {
  const { lang, t } = useLang();
  const top = items[0]?.amount || 1;
  return (
    <section className="bg-white rounded-xl border-2 p-3 space-y-3">
      <h2 className="text-lg font-bold">🏆 {t("mostSold")}</h2>
      {items.length === 0 ? <p>{t("noSalesRange")}</p>
        : <ol className="space-y-2">
          {items.map((i, n) => (
            <li key={i.name + i.unit}>
              <div className="flex justify-between gap-2">
                <span className="font-semibold">{["🥇", "🥈", "🥉"][n] ?? `${n + 1}.`} {nameIn(lang, { name_en: i.name, name_mr: i.name_mr })}</span>
                <span className="whitespace-nowrap"><span className="text-neutral-500">{i.unit === "250g" ? qtyLabel("250g", i.qty) : `× ${i.qty}`}</span> · <b>₹{i.amount}</b></span>
              </div>
              <div className="h-2 rounded bg-orange-100"><div className="h-2 rounded bg-orange-600" style={{ width: `${(i.amount / top) * 100}%` }} /></div>
            </li>
          ))}
        </ol>}
    </section>
  );
}
