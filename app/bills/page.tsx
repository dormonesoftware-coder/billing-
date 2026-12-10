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

  return (
    <div className="p-3 overflow-y-auto space-y-2 max-w-3xl w-full mx-auto">
      <div className="flex gap-2 items-center">
        <input className="inp max-w-xs" type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
        <button className="btn" onClick={load}>↻</button>
      </div>
      {offline && <p role="alert" className="bg-red-100 border-2 border-red-300 rounded-xl p-3">{t("serverDown")}</p>}
      {rows.length === 0 && <p className="text-lg p-4">{t("noBills")}</p>}
      {rows.map((b) => (
        <details key={b.id} name="bill" className={`bg-white rounded-xl border-2 ${b.status === "void" ? "opacity-50 line-through" : ""}`}>
          <summary className="flex justify-between p-3 cursor-pointer text-lg">
            <span>#{b.bill_no ?? "—"} · {new Date(b.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
              {b.order_type && <span className="ml-2 bg-orange-100 rounded px-2 text-sm">{t(b.order_type)}</span>}
              {b.status === "pending" && <span className="ml-2 bg-yellow-300 rounded px-2 text-sm no-underline">{t("syncPending")}</span>}
              {b.status === "void" && <span className="ml-2 text-sm">{t("cancelled")}: {b.void_reason}</span>}
            </span>
            <span className="font-bold">₹{b.total} <span className="text-sm font-normal">{b.upi ? (b.cash ? `${t("cash")}+UPI` : "UPI") : t("cash")}</span></span>
          </summary>
          <ul className="px-3 pb-2">
            {b.items.map((l, i) => <li key={i}>{nameIn(lang, { name_en: l.name, name_mr: l.name_mr })} {qtyLabel(l.unit, l.qty)} — ₹{l.amount}</li>)}
          </ul>
          <div className="flex gap-2 p-3 pt-0 flex-wrap">
            <button className="btn" onClick={() => print(b)}>{t("print")}</button>
            <PdfButton bill={b} />
            <a className="btn inline-flex items-center" target="_blank" rel="noreferrer" href={whatsappLink(b, lang, b.customer_phone)}>WhatsApp</a>
            {b.status === "paid" && <button className="btn" onClick={() => { sessionStorage.setItem(EDIT_KEY, JSON.stringify(b)); router.push("/"); }}>✏️ {t("editBill")}</button>}
            {b.status === "paid" && <button className="btn btn-danger ml-auto" onClick={() => voidBill(b)}>{t("cancelBill")}</button>}
          </div>
        </details>
      ))}
      {printing && <Receipt bill={printing} />}
    </div>
  );
}
