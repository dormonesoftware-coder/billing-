"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Bill } from "@/lib/bill";
import { useLang } from "@/lib/i18n";
import { canPrintDirect, choosePrinter, forgetPrinter, printReceipt, savedPrinter } from "@/lib/printer";
import { Receipt } from "./ui";

/** Prints the <Receipt ref={receipt}> on the page, and says how it went when it goes straight to the printer. */
export function usePrint() {
  const { t } = useLang();
  const receipt = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"" | "busy" | "sent" | "failed">("");
  const print = useCallback(async () => {
    if (!receipt.current) return;
    if (canPrintDirect() && await savedPrinter()) setState("busy");
    try { setState(await printReceipt(receipt.current) ? "sent" : ""); } catch (e) { console.error("print", e); setState("failed"); }
  }, []);
  const note = state && (
    <div role={state === "failed" ? "alert" : "status"} className={`alert text-lg ${state === "failed" ? "bg-red-50 border-red-200 text-red-800" : "bg-green-50 border-green-200 text-green-800"}`}>
      {state === "busy" ? `🖨️ ${t("printingNow")}` : state === "sent" ? `✓ ${t("printSent")}` : <>
        {t("printerOff")}
        <span className="mt-2 flex gap-2">
          <button className="btn btn-primary flex-1" onClick={print}>{t("printAgain")}</button>
          <button className="btn flex-1" onClick={() => window.print()}>{t("otherPrinter")}</button>
        </span>
      </>}
    </div>
  );
  return { receipt, print, note };
}

const TEST: Bill = {
  id: "test", bill_no: 0, created_at: "2026-01-01T06:30:00Z", total: 110, gst: 0, cash: 110, upi: 0, order_type: "takeaway",
  items: [{ product_id: 0, name: "Vada Pav", name_mr: "वडा पाव", unit: "piece", qty: 1, rate: 20, amount: 20, gst_rate: 0 }, { product_id: 0, name: "Pedha", name_mr: "पेढा", unit: "250g", qty: 125, rate: 180, amount: 90, gst_rate: 0 }],
};

/** Menu page: choose the Bluetooth printer once, then bills print by themselves on this device. */
export function PrinterCard() {
  const { t } = useLang();
  const { receipt, print, note } = usePrint();
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState("");
  const [can, setCan] = useState(true);
  const look = () => savedPrinter().then((p) => setReady(!!p));
  useEffect(() => { Promise.resolve().then(() => setCan(canPrintDirect())); look(); }, []);
  async function choose() {
    setErr("");
    try {
      const r = await choosePrinter();
      if (r !== "ok") return setErr(t(r === "none" ? "printerNotChosen" : "printerNoList"));
      await look(); await print();
    } catch (e) { setErr((e as Error).message); }
  }
  return (
    <details className="card overflow-hidden">
      <summary className="p-4 cursor-pointer text-lg font-bold">🖨️ {t("billPrinter")} <span className={`ml-1 rounded-full px-2.5 py-0.5 text-sm ${ready ? "bg-green-100 text-green-800" : "bg-stone-200 text-stone-700"}`}>{ready ? `✓ ${t("printerReady")}` : t("printerNone")}</span></summary>
      <div className="px-4 pb-4 space-y-3">
        {!can ? <p className="text-lg">{t("printerBrowser")}</p> : <>
          {!ready && <ol className="list-decimal pl-6 text-lg space-y-1"><li>{t("printerStep1")}</li><li>{t("printerStep2")}</li><li>{t("printerStep3")}</li></ol>}
          {note}
          {err && <p role="alert" className="alert text-lg bg-red-50 border-red-200 text-red-800">{err}</p>}
          <div className="flex flex-wrap gap-2">
            {ready && <button className="btn btn-primary flex-1" onClick={print}>{t("testPrint")}</button>}
            <button className={`btn flex-1 ${ready ? "" : "btn-primary"}`} onClick={choose}>{t(ready ? "changePrinter" : "choosePrinter")}</button>
            {ready && <button className="btn flex-1 text-red-700" onClick={() => forgetPrinter().then(look)}>{t("remove")}</button>}
          </div>
        </>}
      </div>
      <Receipt bill={TEST} ref={receipt} />
    </details>
  );
}
