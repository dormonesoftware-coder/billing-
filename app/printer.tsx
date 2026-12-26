"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Bill } from "@/lib/bill";
import { useLang, type Key } from "@/lib/i18n";
import { savePrefs, usePrefs } from "@/lib/prefs";
import { APP_FILE, isAndroid, native, nativeChoose, nativePrinter } from "@/lib/native";
import { canPrintDirect, canWifi, choosePrinter, forgetPrinter, printReceipt, savedPrinter, setViaApp, viaApp, wifiAddress, type Trouble } from "@/lib/printer";
import { Receipt } from "./ui";

const WHY: Record<Trouble, Key> = { helper: "printerHelper", off: "printerOff", paper: "printerPaper", cover: "printerCover", unsure: "printerUnsure" };

/** Prints the <Receipt ref={receipt}> on the page, and says how it went when it goes straight to the printer. */
export function usePrint() {
  const { t } = useLang();
  const { printer: wifi, helper } = usePrefs();
  const receipt = useRef<HTMLDivElement>(null);
  const last = useRef<string>(undefined); // address tried last, for Print again
  const [state, setState] = useState<"" | "busy" | "sent" | Trouble>("");
  /** True when the bill reached a printer. */
  const printTo = useCallback(async (ip?: string) => {
    if (!receipt.current) return false;
    last.current = ip;
    if (native() || (ip && canWifi()) || await savedPrinter()) setState("busy");
    try {
      const sent = await printReceipt(receipt.current, ip, helper); setState(sent ? "sent" : "");
      if (typeof sent === "string" && sent !== helper) savePrefs({ helper: sent }); // phones find the shop computer by this
      return !!sent;
    } catch (e) { console.error("print", e); const m = (e as Error).message; setState(m in WHY ? m as Trouble : "off"); return false; }
  }, [helper]);
  /** The printer chosen on this device (print app or Bluetooth) comes before the shop's Wi-Fi one. */
  const print = useCallback(async () => printTo(native() || viaApp() || await savedPrinter() ? undefined : wifi), [printTo, wifi]);
  const bad = state in WHY;
  const note = state && (
    <div role={bad ? "alert" : "status"} className={`alert text-lg ${bad ? "bg-red-50 border-red-200 text-red-800" : "bg-green-50 border-green-200 text-green-800"}`}>
      {state === "busy" ? t("printingNow") : state === "sent" ? t("printSent") : <>
        {t(WHY[state])}
        <span className="mt-2 flex gap-2">
          <button className="btn btn-primary flex-1" onClick={() => printTo(last.current)}>{t("printAgain")}</button>
          <button className="btn flex-1" onClick={() => window.print()}>{t("otherPrinter")}</button>
        </span>
      </>}
    </div>
  );
  return { receipt, print, printTo, note };
}

const TEST: Bill = {
  id: "test", bill_no: 0, created_at: "2026-01-01T06:30:00Z", total: 110, gst: 0, cash: 110, upi: 0, order_type: "takeaway",
  items: [{ product_id: 0, name: "Vada Pav", name_mr: "वडा पाव", unit: "piece", qty: 1, rate: 20, amount: 20, gst_rate: 0 }, { product_id: 0, name: "Pedha", name_mr: "पेढा", unit: "250g", qty: 125, rate: 180, amount: 90, gst_rate: 0 }],
};

/** Settings page: the Wi-Fi printer is set once for every device of the shop; a Bluetooth one is chosen on each device. */
export function PrinterCard() {
  const { t } = useLang();
  const { receipt, printTo, note } = usePrint();
  const wifi = usePrefs().printer ?? "";
  const [typed, setTyped] = useState<string | null>(null); // null = not touched
  const [bt, setBt] = useState(false);
  const [wifiOk, setWifiOk] = useState(true);
  const [android, setAndroid] = useState(false); // tablets call themselves plain Linux
  const [app, setApp] = useState(false);
  const [inside, setInside] = useState(false); // opened in our own Android app
  const [name, setName] = useState(""); // its printer
  const ready = inside ? !!name : app || bt || (!!wifi && wifiOk);
  const [err, setErr] = useState("");
  const [can, setCan] = useState(true);
  const [own, setOwn] = useState(false); // phone or tablet: Bluetooth needs no computer, so it comes first
  const look = () => savedPrinter().then((p) => setBt(!!p));
  useEffect(() => { Promise.resolve().then(() => { setCan(canPrintDirect()); setWifiOk(canWifi()); setOwn(!/Windows/.test(navigator.userAgent)); setAndroid(isAndroid()); setInside(!!native()); if (native()) setName(nativePrinter()); setApp(viaApp()); }); look(); }, []);
  /** Prints first and keeps the address only if the printer took it. */
  async function saveWifi() {
    setErr("");
    const ip = wifiAddress(typed ?? wifi);
    if (!ip) return setErr(t("wifiBad"));
    if (!await printTo(ip)) return;
    const e = ip === wifi ? undefined : await savePrefs({ printer: ip });
    if (e) setErr(e); else setTyped(null);
  }
  async function choose() {
    setErr("");
    try {
      const r = await choosePrinter();
      if (r !== "ok") return setErr(t(r === "none" ? "printerNotChosen" : "printerNoList"));
      setViaApp(false); setApp(false);
      await look(); await printTo();
    } catch (e) { setErr((e as Error).message); }
  }
  const wifiPart = (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveWifi(); }}>
          <label className="block text-lg font-bold">{t("wifiPrinter")}
            <input className="inp mt-1 text-lg" inputMode="decimal" autoComplete="off" placeholder="192.168.1.50" value={typed ?? wifi} onChange={(e) => setTyped(e.target.value)} />
          </label>
          <p className="text-stone-600">{t("wifiHint")}</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary flex-1">{t(typed === null && wifi ? "testPrint" : "wifiSave")}</button>
            {wifi && <button type="button" className="btn flex-1 text-red-700" onClick={async () => { setErr(await savePrefs({ printer: "" }) ?? ""); setTyped(null); }}>{t("remove")}</button>}
          </div>
        </form>
  );
  const pickApp = (on: boolean) => { setErr(""); setViaApp(on); setApp(on); if (on) printTo(); };
  const insidePart = (
    <div className="space-y-3">
      <p className="text-lg">{name ? <>{t("printerNow")} <b>{name}</b></> : t("insideHint")}</p>
      <div className="flex flex-wrap gap-2">
        {name && <button className="btn btn-primary flex-1 min-h-16 text-xl" onClick={() => printTo()}>{t("testPrint")}</button>}
        <button className={`btn flex-1 min-h-16 text-xl ${name ? "" : "btn-primary"}`} onClick={async () => { await nativeChoose(); setName(nativePrinter()); }}>{t(name ? "changePrinter" : "insideConnect")}</button>
      </div>
    </div>
  );
  const appPart = (
    <div className="space-y-3">
      {!app && <ol className="list-decimal pl-6 text-lg space-y-1"><li>{t("appStep1")}</li><li>{t("appStep2")}</li><li>{t("appStep3")}</li></ol>}
      {!app && <a className="btn flex items-center justify-center w-full min-h-16 text-xl" href={APP_FILE} download>{t("getPrinterApp")}</a>}
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary flex-1 min-h-16 text-xl" onClick={() => pickApp(true)}>{t(app ? "testPrint" : "connectPrinter")}</button>
        {app && <button className="btn flex-1 text-red-700" onClick={() => pickApp(false)}>{t("remove")}</button>}
      </div>
    </div>
  );
  const btPart = (
    <div className="space-y-3">
      {!bt && <ol className="list-decimal pl-6 text-lg space-y-1"><li>{t("printerStep1")}</li><li>{t("printerStep2")}</li><li>{t("printerStep3")}</li></ol>}
      <div className="flex flex-wrap gap-2">
        {bt && <button className="btn btn-primary flex-1" onClick={() => printTo()}>{t("testPrint")}</button>}
        <button className={`btn flex-1 ${bt ? "" : "btn-primary min-h-16 text-xl"}`} onClick={choose}>{t(bt ? "changePrinter" : "connectBt")}</button>
        {bt && <button className="btn flex-1 text-red-700" onClick={() => forgetPrinter().then(look)}>{t("remove")}</button>}
      </div>
    </div>
  );
  return (
    <details className="card overflow-hidden">
      <summary className="p-4 cursor-pointer text-lg font-bold">{t("billPrinter")} <span className={`ml-1 rounded-full px-2.5 py-0.5 text-sm ${ready ? "bg-green-100 text-green-800" : "bg-stone-200 text-stone-700"}`}>{ready ? t("printerReady") : t("printerNone")}</span></summary>
      <div className="px-4 pb-4 space-y-3">
        {note}
        {err && <p role="alert" className="alert text-lg bg-red-50 border-red-200 text-red-800">{err}</p>}
        {!inside && !can && !wifiOk && <p className="text-lg">{t("printerBrowser")}</p>}
        {inside ? insidePart : own ? <>
          {android ? appPart : can && btPart}
          {android && can && !app && <details className="border-t border-stone-200 pt-3 space-y-3"><summary className="cursor-pointer text-lg font-bold">{t("chromeBt")}</summary>{btPart}</details>}
          {wifiOk && !app && <details className="border-t border-stone-200 pt-3 space-y-3"><summary className="cursor-pointer text-lg font-bold">{t("viaComputer")}</summary>{wifiPart}</details>}
        </> : <>
          {wifiOk && wifiPart}
          {can && <details className="border-t border-stone-200 pt-3 space-y-3" open={bt || undefined}><summary className="cursor-pointer text-lg font-bold">{t("btPrinter")}</summary>{btPart}</details>}
        </>}
      </div>
      <Receipt bill={TEST} ref={receipt} />
    </details>
  );
}
