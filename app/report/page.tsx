"use client";
import { Banknote, ReceiptText, Smartphone, Wallet, type LucideIcon } from "lucide-react";
import { Rupee } from "../ui";
import { useEffect, useState } from "react";
import { chargesGst, qtyLabel, rs, summarize, type Bill, type GstRow, type ItemSale } from "@/lib/bill";
import { SHOP, loadExpenses, loadRange, type Period } from "@/lib/db";
import { totalsFor } from "@/lib/expense";
import { PeriodPicker, periodLabel, shift, usePeriod } from "../period";

// Adds paise-exact values: rows are already rounded to 2 decimals.
const sumGst = (rows: GstRow[]) => {
  const add = (f: (g: GstRow) => number) => Math.round(rows.reduce((s, g) => s + f(g) * 100, 0)) / 100;
  return { gross: add((g) => g.gross), taxable: add((g) => g.taxable), cgst: add((g) => g.cgst), sgst: add((g) => g.sgst) };
};
import { nameIn, useLang } from "@/lib/i18n";
import { isLocked, useShopApp } from "@/lib/lock";

export default function Report() {
  const { lang, t } = useLang();
  const p = usePeriod(), app = useShopApp();
  const { mode, date: day, a, b } = p;
  const [bills, setBills] = useState<Bill[]>([]);
  const [spent, setSpent] = useState<number | null>(null); // null = still loading
  const [periods, setPeriods] = useState<Period[]>([]);
  const [state, setState] = useState<"loading" | "ok" | "offline">("loading");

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

  useEffect(() => {
    let live = true;
    Promise.resolve().then(() => live && setSpent(null));
    loadExpenses(a, b).then((e) => { if (live) { setSpent(totalsFor(e.rows, a, b).total); if (e.error) setState("offline"); } });
    return () => { live = false; };
  }, [a, b]);

  // Graph range: the 7 days up to the chosen day, else the chosen month / year / dates.
  const [g0, g1] = mode === "day" ? [shift(day, -6), day] : [a, b];
  const [week, setWeek] = useState<Period[]>([]);
  useEffect(() => {
    if (mode !== "day") return;
    let live = true;
    loadRange(g0, g1, "day").then((r) => live && setWeek(r.periods));
    return () => { live = false; };
  }, [mode, g0, g1]);
  const got = new Map((mode === "day" ? week : periods).map((p) => [p.period, p]));
  const keys: string[] = [];
  for (let k = g0.slice(0, unit === "month" ? 7 : 10); k <= g1.slice(0, k.length); ) {
    keys.push(k);
    k = shift(k, 1);
  }
  const graph = keys.map((k) => ({ key: k, total: got.get(k)?.total ?? 0, bills: got.get(k)?.bills ?? 0 }));

  const open = (k: string) => { p.open(k); document.getElementById("report")?.scrollTo({ top: 0 }); };
  const label = (k: string) => periodLabel(k, lang);

  const r = summarize(bills);
  const inr = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;
  const card = (Icon: LucideIcon, label: string, v: string) => (
    <div className="card p-3 flex items-center gap-3">
      <span className="size-11 shrink-0 rounded-xl grid place-items-center bg-tint text-brand"><Icon className="size-5" aria-hidden /></span>
      <span className="min-w-0"><span className="block label leading-tight">{label}</span><span className="block text-2xl font-bold">{v}</span></span>
    </div>
  );

  return (
    <div id="report" className="py-3 px-[max(0.75rem,calc(50%-23.25rem))] overflow-y-auto space-y-4 w-full">
      <div className="card p-3"><PeriodPicker p={p} range /></div>
      {state === "loading" && <p className="text-stone-500">{t("loading")}</p>}
      {state === "offline" && <p role="alert" className="alert bg-red-50 border-red-200 text-red-800">{t("serverDown")}</p>}
      {r.pending > 0 && <p className="alert bg-yellow-50 border-yellow-300">{r.pending} {t("pendingIncluded")}</p>}
      <div className="card p-5">
        <div className="label">{t("sales")}</div>
        <div className="text-5xl font-semibold"><Rupee />{Math.round(r.total).toLocaleString("en-IN")}</div>
        <div className="mt-3 h-2.5 rounded-full bg-stone-100 overflow-hidden flex gap-0.5" aria-hidden>
          <span className="bg-brand" style={{ width: `${r.total ? (r.cash / r.total) * 100 : 0}%` }} />
          <span className="bg-accent" style={{ width: `${r.total ? (r.upi / r.total) * 100 : 0}%` }} />
        </div>
        <div className="mt-1 flex justify-between text-sm text-stone-600"><span><i className="inline-block size-2.5 rounded-full bg-brand mr-1.5" />{t("cash")} {inr(r.cash)}</span><span><i className="inline-block size-2.5 rounded-full bg-accent mr-1.5" />UPI {inr(r.upi)}</span></div>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {card(Banknote, t("cash"), inr(r.cash))}
        {card(Smartphone, "UPI", inr(r.upi))}
        {card(ReceiptText, t("bills"), String(r.bills))}
        {!isLocked(app, "navExpenses") && card(Wallet, t(mode === "day" && day === p.today ? "todayExpenses" : "spent"), spent === null ? "…" : inr(spent))}
      </div>
      {state !== "loading" && graph.length > 1 && (
        <RevenueChart data={graph} unit={unit} current={mode === "day" ? day : ""} label={label} onOpen={open} />
      )}
      <table className="card w-full overflow-hidden">
        <thead className="bg-stone-50"><tr className="text-left border-b border-stone-200"><th className="p-3 label">{t("item")}</th><th className="p-3 label text-right">{t("qtyWeight")}</th><th className="p-3 label text-right">₹</th></tr></thead>
        <tbody>
          {r.items.map((i) => (
            <tr key={i.name + i.unit} className="border-b border-stone-100 last:border-0">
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
          <table className="card w-full text-right overflow-hidden">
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
        <section className="card p-4 space-y-2">
          <h2 className="text-lg font-bold">{t(unit === "month" ? "byMonth" : "byDay")}</h2>
          <p className="text-sm text-stone-500">{t("tapToOpen")}</p>
          {periods.map((p) => (
            <button key={p.period} onClick={() => open(p.period)} className="block w-full text-left rounded-xl p-2 hover:bg-tint active:bg-tint">
              <div className="flex justify-between gap-2">
                <span className="font-semibold">{label(p.period)}</span>
                <span className="whitespace-nowrap"><span className="text-stone-500">{p.bills} {t("bills")}</span> · <b>₹{p.total}</b></span>
              </div>
              <div className="h-2.5 rounded-full bg-tint mt-1"><div className="h-2.5 rounded-full bg-brand" style={{ width: `${(p.total / Math.max(...periods.map((x) => x.total), 1)) * 100}%` }} /></div>
            </button>
          ))}
        </section>
      )}
      {state !== "loading" && <MostSold items={r.items.slice(0, 10)} />}
      <p className="text-sm text-stone-500">{t("reportNote")}</p>
    </div>
  );
}

/** Top 10 items by ₹ for the chosen dates. Ranked by money: plates, pieces and grams can't be compared. */
function MostSold({ items }: { items: ItemSale[] }) {
  const { lang, t } = useLang();
  const top = items[0]?.amount || 1;
  return (
    <section className="card p-4 space-y-3">
      <h2 className="text-lg font-bold">{t("mostSold")}</h2>
      {items.length === 0 ? <p>{t("noSalesRange")}</p>
        : <ol className="space-y-2">
          {items.map((i, n) => (
            <li key={i.name + i.unit}>
              <div className="flex justify-between gap-2">
                <span className="font-semibold">{`${n + 1}.`} {nameIn(lang, { name_en: i.name, name_mr: i.name_mr })}</span>
                <span className="whitespace-nowrap"><span className="text-stone-500">{i.unit === "250g" ? qtyLabel("250g", i.qty) : `× ${i.qty}`}</span> · <b>₹{i.amount}</b></span>
              </div>
              <div className="h-2.5 rounded-full bg-tint mt-1"><div className="h-2.5 rounded-full bg-brand" style={{ width: `${(i.amount / top) * 100}%` }} /></div>
            </li>
          ))}
        </ol>}
    </section>
  );
}

/** Revenue per day (or month) as bars, one colour. Hover or tap a bar to read it; tap again to open that day. */
function RevenueChart({ data, unit, current, label, onOpen }: {
  data: { key: string; total: number; bills: number }[]; unit: "day" | "month"; current: string;
  label: (p: string) => string; onOpen: (p: string) => void;
}) {
  const { lang, t } = useLang();
  const [pick, setPick] = useState<number | null>(null);
  const [kind, setKind] = useState<"bar" | "line">(() => (typeof localStorage !== "undefined" && localStorage.getItem("chart-kind") === "line" ? "line" : "bar"));
  const choose = (k: "bar" | "line") => { setKind(k); localStorage.setItem("chart-kind", k); };
  const line = kind === "line";
  const x = (i: number) => ((i + 0.5) / data.length) * 100; // centre of column i, in %
  const y = (v: number) => 100 - (v / max) * 100;
  const top = Math.max(...data.map((d) => d.total), 1);
  const mag = 10 ** Math.floor(Math.log10(top));
  const max = Math.ceil(top / mag) * mag; // a round number for the top line
  const short = (v: number) => (v >= 1000 ? `${+(v / 1000).toFixed(1)}k` : String(Math.round(v)));
  const lastSale = data.findLastIndex((d) => d.total > 0);
  const at = data.findIndex((d) => d.key === current);
  const shown = data[pick ?? (at >= 0 ? at : Math.max(0, lastSale))]; // the chosen day, else the latest day with sales
  const every = Math.ceil(data.length / 8); // at most ~8 labels under the bars
  const tick = (k: string) => new Date(`${k.length === 7 ? k + "-01" : k}T00:00:00`).toLocaleDateString(lang === "mr" ? "mr-IN" : "en-IN",
    unit === "month" ? { month: "short" } : data.length <= 7 ? { weekday: "short" } : { day: "numeric" });
  return (
    <section className="card p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{t("revenueGraph")}</h2>
        <div className="seg w-44" role="group">
          <button aria-pressed={!line} onClick={() => choose("bar")}>{t("chartBars")}</button>
          <button aria-pressed={line} onClick={() => choose("line")}>{t("chartLine")}</button>
        </div>
      </div>
      <div>
        <p className="text-stone-600 mt-1" aria-live="polite">{label(shown.key)}: <b className="text-stone-900">₹{shown.total.toLocaleString("en-IN")}</b> · {shown.bills} {t("bills")}</p>
      </div>
      <div className="relative h-52 mt-4 ml-11">
        {[0, 0.5, 1].map((f) => (
          <div key={f} className="absolute inset-x-0 border-t border-stone-200" style={{ bottom: `${f * 100}%` }}>
            <span className="absolute -left-11 w-9 -translate-y-1/2 text-right text-xs text-stone-500">₹{short(max * f)}</span>
          </div>
        ))}
        {line && (() => {
          const pts = data.map((d, i) => `${x(i)},${y(d.total)}`).join(" ");
          const si = data.indexOf(shown);
          return <>
            <svg className="absolute inset-0 size-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              <polygon points={`${x(0)},100 ${pts} ${x(data.length - 1)},100`} fill="var(--color-brand)" fillOpacity={0.1} />
              <polyline points={pts} fill="none" stroke="var(--color-brand)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              <line x1={x(si)} x2={x(si)} y1={0} y2={100} stroke="var(--color-brand)" strokeOpacity={0.35} strokeDasharray="3 3" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            </svg>
            <span className="absolute size-3.5 rounded-full bg-brand ring-2 ring-white -translate-x-1/2 translate-y-1/2 pointer-events-none"
              style={{ left: `${x(si)}%`, bottom: `${100 - y(shown.total)}%` }} />
          </>;
        })()}
        <div className={`absolute inset-0 flex items-end ${line ? "" : "gap-[2px]"}`} onMouseLeave={() => setPick(null)}>
          {data.map((d, i) => {
            const on = d === shown;
            return (
              <button key={d.key} className="flex-1 min-w-0 h-full flex items-end" aria-label={`${label(d.key)}: ₹${d.total}`}
                onMouseEnter={() => setPick(i)} onFocus={() => setPick(i)} onClick={() => (pick === i || on ? onOpen(d.key) : setPick(i))}>
                {!line && <span className={`w-full max-w-4 mx-auto rounded-t-[4px] transition-colors ${on ? "bg-brand" : "bg-brand/35 hover:bg-brand/70"}`}
                  style={{ height: `${(d.total / max) * 100}%`, minHeight: d.total ? 3 : 0 }} />}
              </button>
            );
          })}
        </div>
      </div>
      <div className={`flex ml-11 mt-1 ${line ? "" : "gap-[2px]"}`}>
        {data.map((d, i) => (
          <span key={d.key} className="flex-1 min-w-0 relative h-4">
            {(i % every === 0 || data.length <= 8) && <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-xs text-stone-500">{tick(d.key)}</span>}
          </span>
        ))}
      </div>
      <p className="text-sm text-stone-500 mt-2">{t("tapBar")}</p>
    </section>
  );
}
