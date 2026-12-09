"use client";
import { useEffect, useState } from "react";
import { qtyLabel, summarize, type Bill } from "@/lib/bill";
import { loadDayBills, localDay, pendingForDay } from "@/lib/db";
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
      <p className="text-sm text-neutral-500">{t("reportNote")}</p>
    </div>
  );
}
