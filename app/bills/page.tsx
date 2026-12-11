"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { flushSync } from "react-dom";
import { qtyLabel, type Bill } from "@/lib/bill";
import { loadDayBills, localDay, pendingForDay, supabase } from "@/lib/db";
import { nameIn, useLang } from "@/lib/i18n";
import { EDIT_KEY, Receipt, whatsappLink } from "../ui";
import { PdfButton } from "../invoice";

export default function Bills() {
  const { lang, t } = useLang();
  const router = useRouter();
  const [day, setDay] = useState(() => localDay());
  const [rows, setRows] = useState<Bill[]>([]);
  const [offline, setOffline] = useState(false);
  const [printing, setPrinting] = useState<Bill | null>(null);
  const [refresh, setRefresh] = useState(0);
  const load = () => setRefresh((n) => n + 1);

  useEffect(() => {
    let live = true;
    Promise.resolve().then(() => live && setRows(pendingForDay(day))); // unsent bills show at once, even offline
    loadDayBills(day).then(({ bills, error }) => {
      if (!live) return;
      setRows(bills);
      setOffline(!!error);
    });
    return () => { live = false; };
  }, [day, refresh]);

  // Render the receipt synchronously, then open the print dialog.
  const print = (b: Bill) => { flushSync(() => setPrinting(b)); window.print(); };

  async function voidBill(b: Bill) {
    const reason = prompt(`#${b.bill_no} (₹${b.total}) — ${t("cancelPrompt")}`);
    if (!reason) return;
    const { error } = await supabase.from("bills").update({ status: "void", void_reason: reason }).eq("id", b.id);
    if (error) return alert(t("cancelFailed"));
    load();
  }

  const today = localDay();
  const shiftDay = (v: string, n: number) => { const [y, m, d] = v.split("-").map(Number); return localDay(new Date(y, m - 1, d + n)); };
  const move = (n: number) => setDay(shiftDay(day, n));
  const yesterday = shiftDay(today, -1);
  const kept = rows.filter((b) => b.status !== "void");
  const sum = kept.reduce((s, b) => s + b.total, 0);
  const pay = (b: Bill) => (b.upi ? (b.cash ? `💵+📱 ${t("cash")}+UPI` : "📱 UPI") : `💵 ${t("cash")}`);
  const payColor = (b: Bill) => (b.upi ? (b.cash ? "bg-sky-100 text-sky-800" : "bg-violet-100 text-violet-800") : "bg-emerald-100 text-emerald-800");
  const icon = "card min-h-16 px-2 flex flex-col items-center justify-center gap-0.5 text-sm font-bold active:scale-95 transition";

  return (
    <div className="p-3 overflow-y-auto space-y-3 max-w-3xl w-full mx-auto">
      <div className="card p-3 space-y-2">
        <div className="flex gap-2 items-center">
          <button className="round" aria-label={t("prevPeriod")} onClick={() => move(-1)}>‹</button>
          <input className="inp min-w-0 flex-1 text-center font-bold" type="date" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} />
          <button className="round" aria-label={t("nextPeriod")} disabled={day >= today} onClick={() => move(1)}>›</button>
          <button className="round bg-stone-100" aria-label="↻" onClick={load}>↻</button>
        </div>
        <div className="flex gap-2">
          <button className="chip flex-1 justify-center" aria-pressed={day === today} onClick={() => setDay(today)}>{t("today")}</button>
          <button className="chip flex-1 justify-center" aria-pressed={day === yesterday} onClick={() => setDay(yesterday)}>{t("yesterday")}</button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-linear-to-br from-orange-500 to-red-700 text-white p-3 shadow-md"><div className="label text-orange-100">{t("sales")}</div><div className="text-3xl font-bold">₹{sum.toLocaleString("en-IN")}</div></div>
        <div className="card p-3"><div className="label">{t("bills")}</div><div className="text-3xl font-bold">🧾 {kept.length}</div></div>
      </div>
      {offline && <p role="alert" className="alert bg-red-50 border-red-200 text-red-800">{t("serverDown")}</p>}
      {rows.length === 0 && (
        <div className="py-12 text-center text-stone-400"><div className="text-6xl opacity-60" aria-hidden>📭</div><p className="text-lg mt-2">{t("noBills")}</p></div>
      )}
      {rows.map((b) => (
        <details key={b.id} name="bill" className={`card group overflow-hidden ${b.status === "void" ? "opacity-60" : ""}`}>
          <summary className="flex items-center gap-3 p-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            <span className={`size-12 shrink-0 rounded-2xl grid place-items-center font-bold ${b.status === "void" ? "bg-stone-200 text-stone-500" : "bg-orange-100 text-orange-800"}`}>#{b.bill_no ?? "—"}</span>
            <span className="flex-1 min-w-0">
              <span className={`block truncate font-semibold ${b.status === "void" ? "line-through" : ""}`}>{b.items.map((l) => nameIn(lang, { name_en: l.name, name_mr: l.name_mr })).join(", ")}</span>
              <span className="flex flex-wrap items-center gap-1 text-sm text-stone-500">
                🕒 {new Date(b.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                {b.order_type && <span className="rounded-full bg-stone-100 px-2">{t(b.order_type)}</span>}
                {b.status === "pending" && <span className="rounded-full bg-yellow-200 text-yellow-900 px-2">{t("syncPending")}</span>}
                {b.status === "void" && <span className="rounded-full bg-red-100 text-red-700 px-2">{t("cancelled")}: {b.void_reason}</span>}
              </span>
            </span>
            <span className="text-right shrink-0">
              <span className={`block text-xl font-bold ${b.status === "void" ? "line-through" : ""}`}>₹{b.total}</span>
              <span className={`inline-block rounded-full px-2 text-xs font-bold ${payColor(b)}`}>{pay(b)}</span>
            </span>
            <span className="text-stone-400 transition group-open:rotate-90" aria-hidden>›</span>
          </summary>
          <div className="border-t border-dashed border-stone-300 bg-stone-50/70 p-3 space-y-3">
            <ul className="space-y-1">
              {b.items.map((l, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span>{nameIn(lang, { name_en: l.name, name_mr: l.name_mr })} <span className="text-stone-500">{qtyLabel(l.unit, l.qty)}</span></span>
                  <b>₹{l.amount}</b>
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              <button className={icon} onClick={() => print(b)}>{t("print")}</button>
              <PdfButton bill={b} className={icon} />
              <a className={`${icon} text-green-700`} target="_blank" rel="noreferrer" href={whatsappLink(b, lang, b.customer_phone)}><span className="text-xl" aria-hidden>💬</span>WhatsApp</a>
              {b.status === "paid" && <button className={icon} onClick={() => { sessionStorage.setItem(EDIT_KEY, JSON.stringify(b)); router.push("/"); }}>✏️ {t("editBill")}</button>}
              {b.status === "paid" && <button className={`${icon} text-red-700 bg-red-50 border-red-200`} onClick={() => voidBill(b)}>✖ {t("cancelBill")}</button>}
            </div>
          </div>
        </details>
      ))}
      {printing && <Receipt bill={printing} />}
    </div>
  );
}
