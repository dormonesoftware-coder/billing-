"use client";
import { useEffect, useState } from "react";
import { chargesGst, qtyLabel, rs, summarize, type Bill, type GstRow, type ItemSale } from "@/lib/bill";
import { SHOP, loadDayBills, loadItemSales, localDay, pendingForDay } from "@/lib/db";

// Adds paise-exact values: rows are already rounded to 2 decimals.
const sumGst = (rows: GstRow[]) => {
  const add = (f: (g: GstRow) => number) => Math.round(rows.reduce((s, g) => s + f(g) * 100, 0)) / 100;
  return { gross: add((g) => g.gross), taxable: add((g) => g.taxable), cgst: add((g) => g.cgst), sgst: add((g) => g.sgst) };
};
import { nameIn, useLang } from "@/lib/i18n";

export default function Report() {
  const { lang, t } = useLang();
  const [day, setDay] = useState(() => localDay());
  const [bills, setBills] = useState<Bill[]>([]);
  const [state, setState] = useState<"loading" | "ok" | "offline">("loading");

  useEffect(() => {
    let live = true;
    // This device's unsent bills show at once; server bills join when it answers.
    Promise.resolve().then(() => { if (live) { setBills(pendingForDay(day)); setState("loading"); } });
    loadDayBills(day).then(({ bills, error }) => {
      if (!live) return;
      setBills(bills);
      setState(error ? "offline" : "ok");
    });
    return () => { live = false; };
  }, [day]);

  const r = summarize(bills);
  const card = (label: string, v: number, money = true) => (
    <div className="bg-white rounded-xl border-2 p-4">
      <div className="text-neutral-500">{label}</div>
      <div className="text-3xl font-bold">{money ? "₹" : ""}{v}</div>
    </div>
  );

  return (
    <div className="p-3 overflow-y-auto space-y-4 max-w-3xl w-full mx-auto">
      <div className="flex gap-2 items-center flex-wrap">
        <input className="inp max-w-xs" type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
        {state === "loading" && <span className="text-neutral-500">{t("loading")}</span>}
      </div>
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
      <MostSold />
      <p className="text-sm text-neutral-500">{t("reportNote")}</p>
    </div>
  );
}

/** Top 10 items by ₹ over today / 7 / 30 days. Ranked by money: plates, pieces and grams can't be compared. */
function MostSold() {
  const { lang, t } = useLang();
  const [days, setDays] = useState(7);
  const [items, setItems] = useState<ItemSale[] | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let live = true;
    loadItemSales(days).then(({ bills, error }) => {
      if (!live) return;
      setItems(summarize(bills).items.slice(0, 10));
      setOffline(!!error);
    });
    return () => { live = false; };
  }, [days]);

  const top = items?.[0]?.amount || 1;
  return (
    <section className="bg-white rounded-xl border-2 p-3 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="text-lg font-bold">🏆 {t("mostSold")}</h2>
        <div className="flex gap-1" role="group">
          {([[1, "today"], [7, "days7"], [30, "days30"]] as const).map(([d, k]) => (
            <button key={d} onClick={() => { if (d !== days) { setDays(d); setItems(null); setOffline(false); } }} aria-pressed={days === d}
              className={`px-3 py-2 rounded-lg border-2 font-semibold ${days === d ? "bg-orange-700 text-white border-orange-700" : "bg-white"}`}>
              {t(k)}
            </button>
          ))}
        </div>
      </div>
      {offline && <p role="alert" className="bg-red-100 border-2 border-red-300 rounded-xl p-2">{t("serverDown")}</p>}
      {items === null ? <p className="text-neutral-500">{t("loading")}</p>
        : items.length === 0 ? <p>{t("noSalesRange")}</p>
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
