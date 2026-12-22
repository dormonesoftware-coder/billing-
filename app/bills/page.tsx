"use client";
import { Fragment, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Inbox, MessageCircle, Pencil, Printer, X } from "lucide-react";
import { flushSync } from "react-dom";
import { qtyLabel, type Bill } from "@/lib/bill";
import { loadBills, loadRange, localDay, pendingBetween, supabase } from "@/lib/db";
import { nameIn, useLang } from "@/lib/i18n";
import { isLocked, useShopApp } from "@/lib/lock";
import { EDIT_KEY, Receipt, whatsappLink } from "../ui";
import { PdfButton } from "../invoice";
import { usePrint } from "../printer";
import { PeriodPicker, periodLabel, usePeriod } from "../period";

/** Adds bills that are not in the list yet (one may sync, or a new one be made, while we were loading). */
const join = (a: Bill[], b: Bill[]) => { const have = new Set(b.map((x) => x.id)); return [...a.filter((x) => !have.has(x.id)), ...b]; };

export default function Bills() {
  const { lang, t } = useLang();
  const router = useRouter();
  const p = usePeriod(), app = useShopApp();
  const { a, b, mode } = p;
  const [rows, setRows] = useState<Bill[]>([]);
  const [more, setMore] = useState(false);             // older bills are still on the server
  const [busy, setBusy] = useState(false);
  const [sum, setSum] = useState({ total: 0, bills: 0 }); // of the whole period, not only the bills on screen
  const [offline, setOffline] = useState(false);
  const [printing, setPrinting] = useState<Bill | null>(null);
  const [refresh, setRefresh] = useState(0);
  const load = () => setRefresh((n) => n + 1);

  useEffect(() => {
    let live = true;
    const unsent = () => pendingBetween(a, b);
    Promise.resolve().then(() => { // unsent bills show at once, even offline
      if (!live) return;
      const x = unsent(); setRows(x); setMore(false); setBusy(true);
      setSum({ total: x.reduce((s, y) => s + y.total, 0), bills: x.length });
    });
    Promise.all([loadBills(a, b), loadRange(a, b, "month")]).then(([list, range]) => {
      if (!live) return;
      setRows(join(unsent(), list.bills)); setMore(list.more); setBusy(false);
      setSum({ total: range.bills.reduce((s, y) => s + y.total, 0), bills: range.bills.reduce((s, y) => s + (y.count ?? 1), 0) });
      setOffline(!!(list.error || range.error));
    });
    return () => { live = false; };
  }, [a, b, refresh]);
  async function showMore() {
    setBusy(true);
    const list = await loadBills(a, b, rows.filter((x) => x.status !== "pending").length);
    setBusy(false); setOffline(!!list.error);
    if (!list.error) { setRows((r) => (r === rows ? join(rows, list.bills) : r)); setMore(list.more); }
  }

  const { receipt, print: printIt, note } = usePrint();
  // Render the receipt synchronously, then print it.
  const print = (b: Bill) => { flushSync(() => setPrinting(b)); printIt(); };

  async function voidBill(b: Bill) {
    const reason = prompt(`#${b.bill_no} (₹${b.total}) — ${t("cancelPrompt")}`);
    if (!reason) return;
    const { error } = await supabase.from("bills").update({ status: "void", void_reason: reason }).eq("id", b.id);
    if (error) return alert(t("cancelFailed"));
    load();
  }

  const pay = (b: Bill) => (b.upi ? (b.cash ? `${t("cash")} + UPI` : "UPI") : t("cash"));
  const payColor = (b: Bill) => (b.upi ? (b.cash ? "bg-sky-50 text-sky-800" : "bg-violet-50 text-violet-800") : "bg-emerald-50 text-emerald-800");
  const icon = "card min-h-16 px-2 flex flex-col items-center justify-center gap-0.5 text-sm font-bold active:scale-95 transition";

  return (
    <div className="py-3 px-[max(0.75rem,calc(50%-23.25rem))] overflow-y-auto space-y-3 w-full">
      <div className="card p-3 space-y-2">
        <PeriodPicker p={p} />
      </div>
      {!isLocked(app, "navReport") && <div className="grid grid-cols-2 gap-2">
        <div className="card p-4"><div className="label">{t("sales")}</div><div className="text-3xl font-bold">₹{sum.total.toLocaleString("en-IN")}</div></div>
        <div className="card p-4"><div className="label">{t("bills")}</div><div className="text-3xl font-bold">{sum.bills}</div></div>
      </div>}
      {offline && <p role="alert" className="alert bg-red-50 border-red-200 text-red-800">{t("serverDown")}</p>}
      {busy && rows.length === 0 && <p className="text-lg text-stone-500">{t("loading")}</p>}
      {!busy && rows.length === 0 && (
        <div className="py-12 text-center text-stone-400"><Inbox className="size-14 mx-auto" strokeWidth={1.2} aria-hidden /><p className="text-lg mt-2">{t("noBills")}</p></div>
      )}
      {rows.map((b, i) => (
        <Fragment key={b.id}>
        {mode !== "day" && (i === 0 || localDay(rows[i - 1].created_at) !== localDay(b.created_at)) && (
          <button className="block w-full text-left pt-2 text-lg font-bold text-stone-700" onClick={() => p.open(localDay(b.created_at))}>{periodLabel(localDay(b.created_at), lang)} <span className="text-stone-400" aria-hidden>›</span></button>
        )}
        <details name="bill" className={`card group overflow-hidden ${b.status === "void" ? "opacity-60" : ""}`}>
          <summary className="flex items-center gap-3 p-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            <span className={`size-12 shrink-0 rounded-xl grid place-items-center text-sm font-semibold ${b.status === "void" ? "bg-stone-200 text-stone-500" : "bg-tint text-brand"}`}>#{b.bill_no ?? "—"}</span>
            <span className="flex-1 min-w-0">
              <span className={`block truncate font-semibold ${b.status === "void" ? "line-through" : ""}`}>{b.items.map((l) => nameIn(lang, { name_en: l.name, name_mr: l.name_mr })).join(", ")}</span>
              <span className="flex flex-wrap items-center gap-1 text-sm text-stone-500">
                {new Date(b.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                {b.order_type && <span className="rounded-full bg-stone-100 px-2">{t(b.order_type)}</span>}
                {b.table_name && <span className="rounded-full bg-amber-100 px-2">{t("table")} {b.table_name}</span>}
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
            {printing?.id === b.id && note}
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              <button className={icon} onClick={() => print(b)}><Printer className="size-5" aria-hidden />{t("print")}</button>
              <PdfButton bill={b} className={icon} />
              <a className={`${icon} text-green-700`} target="_blank" rel="noreferrer" href={whatsappLink(b, lang, b.customer_phone)}><MessageCircle className="size-5" aria-hidden />WhatsApp</a>
              {b.status === "paid" && <button className={icon} onClick={() => { sessionStorage.setItem(EDIT_KEY, JSON.stringify(b)); router.push("/"); }}><Pencil className="size-5" aria-hidden />{t("editBill")}</button>}
              {b.status === "paid" && <button className={`${icon} text-red-700 bg-red-50 border-red-200`} onClick={() => voidBill(b)}><X className="size-5" aria-hidden />{t("cancelBill")}</button>}
            </div>
          </div>
        </details>
        </Fragment>
      ))}
      {more && <button className="btn w-full" disabled={busy} onClick={showMore}>{busy ? t("loading") : t("showMore")}</button>}
      {printing && <Receipt bill={printing} ref={receipt} />}
    </div>
  );
}
