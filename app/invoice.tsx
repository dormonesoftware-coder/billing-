"use client";
import { base64, native } from "@/lib/native";
import { FileText } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { billGst, chargesGst, inWords, qtyLabel, rs, type Bill } from "@/lib/bill";
import { SHOP } from "@/lib/db";
import { nameIn, useLang } from "@/lib/i18n";
import { docTitle } from "./ui";

// Fixed colours (not Tailwind classes): the bill is turned into an image, so it must look the same everywhere.
// In the app's theme (lib/theme.ts sets these on the page).
const C = { brand: "var(--color-brand)", deep: "var(--color-deep)", pick: "var(--color-accent)", cream: "var(--color-canvas)", stripe: "var(--color-tint)", ink: "#292524", soft: "#78716c", line: "var(--color-line)" };
const cell = { padding: "8px 10px" } as const;
const right = { ...cell, textAlign: "right" } as const;

/** The designed A5 bill that becomes the PDF. */
function Invoice({ bill }: { bill: Bill }) {
  const { lang, t } = useLang();
  const other = lang === "en" ? "mr" : "en";
  const gstOn = chargesGst(SHOP);
  const gst = billGst(bill);
  const tax = Number(bill.gst ?? 0);
  const sub = gst.reduce((s, g) => s + g.taxable, 0); // taxable value
  const off = Math.round((bill.total - sub - tax) * 100) / 100; // round off (old added-on-top bills)
  const d = new Date(bill.created_at);
  const no = bill.bill_no ? `#${bill.bill_no}` : `(${t("syncPending")})`;

  return (
    <div style={{ width: 600, fontFamily: "var(--font-noto)", background: C.cream, color: C.ink, fontSize: 14, lineHeight: 1.35 }}>
      {/* Header band */}
      <div style={{ background: `linear-gradient(135deg, ${C.brand}, ${C.deep})`, color: "#fff", padding: "22px 26px 18px", display: "flex", gap: 16 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, letterSpacing: 6, opacity: 0.9 }}>🪔 🍬 🥮</div>
          <div style={{ fontSize: 30, fontWeight: 700, lineHeight: 1.15 }}>{SHOP.name}</div>
          {SHOP.address && <div style={{ fontSize: 12, opacity: 0.9, marginTop: 4 }}>{SHOP.address}</div>}
          <div style={{ fontSize: 12, opacity: 0.9 }}>
            {[SHOP.phone && `☎ ${SHOP.phone}`, SHOP.gstin && `GSTIN ${SHOP.gstin}`].filter(Boolean).join("  ·  ")}
          </div>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div style={{ display: "inline-block", background: C.pick, color: C.deep, fontWeight: 700, fontSize: 12, letterSpacing: 1.5, padding: "4px 10px", borderRadius: 999, textTransform: "uppercase" }}>
            {t(docTitle())}
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 8 }}>{no}</div>
          <div style={{ fontSize: 12, opacity: 0.9 }}>{d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</div>
          <div style={{ fontSize: 12, opacity: 0.9 }}>{d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</div>
        </div>
      </div>
      {/* Toran: festive zig-zag under the header */}
      <div style={{ height: 14, background: `linear-gradient(-45deg, transparent 7px, ${C.pick} 0) 0 0 / 14px 14px, linear-gradient(45deg, transparent 7px, ${C.pick} 0) 0 0 / 14px 14px`, backgroundRepeat: "repeat-x" }} />

      <div style={{ padding: "14px 26px 0" }}>
        {bill.order_type && <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>{t(bill.order_type)}{bill.table_name && ` · ${t("table")} ${bill.table_name}`}</div>}
        {bill.customer_phone && <div style={{ fontSize: 12, color: C.soft, marginBottom: 8 }}>{t("customer")}: {bill.customer_phone}</div>}
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ color: C.deep, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.5, borderBottom: `2px solid ${C.deep}` }}>
              <th style={{ ...cell, textAlign: "left" }}>{t("item")}</th>
              <th style={right}>{t("qty")}</th>
              <th style={right}>{t("rate")}</th>
              {gst.length > 0 && <th style={right}>GST</th>}
              <th style={right}>{t("amount")}</th>
            </tr>
          </thead>
          <tbody>
            {bill.items.map((l, i) => {
              const names = { name_en: l.name, name_mr: l.name_mr };
              const second = nameIn(other, names);
              return (
                <tr key={i} style={{ background: i % 2 ? "transparent" : C.stripe }}>
                  <td style={cell}>
                    <div style={{ fontWeight: 700 }}>{nameIn(lang, names)}</div>
                    {second !== nameIn(lang, names) && <div style={{ fontSize: 11, color: C.soft }}>{second}</div>}
                  </td>
                  <td style={right}>{qtyLabel(l.unit, Number(l.qty)).replace("× ", "")}</td>
                  <td style={{ ...right, color: C.soft }}>₹{l.rate}/{t(l.unit)}</td>
                  {gst.length > 0 && <td style={{ ...right, color: C.soft }}>{Number(l.gst_rate ?? 0)}%</td>}
                  <td style={{ ...right, fontWeight: 700 }}>₹{l.amount}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Totals */}
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
          <div style={{ width: 260 }}>
            {gst.length > 0 && <>
              <Row label={t("taxable")} value={`₹${rs(sub)}`} />
              <Row label="CGST" value={`₹${rs(gst.reduce((s, g) => s + g.cgst, 0))}`} />
              <Row label="SGST" value={`₹${rs(gst.reduce((s, g) => s + g.sgst, 0))}`} />
              {off !== 0 && <Row label={t("roundOff")} value={rs(off)} />}
            </>}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: C.deep, color: "#fff", borderRadius: 12, padding: "10px 14px", marginTop: 6 }}>
              <span style={{ fontSize: 14 }}>{t("total")}</span>
              <span style={{ fontSize: 26, fontWeight: 700 }}>₹{bill.total}</span>
            </div>
            <div style={{ fontSize: 12, color: C.soft, textAlign: "right", marginTop: 4 }}>
              {[bill.cash > 0 && `${t("cash")} ₹${bill.cash}`, bill.upi > 0 && `UPI ₹${bill.upi}`].filter(Boolean).join(" + ")}
            </div>
          </div>
        </div>
        <div style={{ fontSize: 12, fontStyle: "italic", marginTop: 6 }}>{inWords(bill.total)}</div>

        {/* GST by rate */}
        {gst.length > 0 && (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, marginTop: 14, border: `1px solid ${C.line}` }}>
            <thead>
              <tr style={{ background: C.stripe, color: C.deep }}>
                <th style={{ ...cell, textAlign: "left" }}>GST %</th><th style={right}>{t("taxable")}</th><th style={right}>CGST</th><th style={right}>SGST</th><th style={right}>{t("totalTax")}</th>
              </tr>
            </thead>
            <tbody>
              {gst.map((g) => (
                <tr key={g.rate} style={{ borderTop: `1px solid ${C.line}` }}>
                  <td style={cell}>{g.rate}% <span style={{ color: C.soft }}>({g.rate / 2}% + {g.rate / 2}%)</span></td>
                  <td style={right}>₹{rs(g.taxable)}</td><td style={right}>₹{rs(g.cgst)}</td><td style={right}>₹{rs(g.sgst)}</td><td style={right}>₹{rs(g.cgst + g.sgst)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Footer */}
      <div style={{ textAlign: "center", padding: "18px 26px 8px" }}>
        <div style={{ fontSize: 20, fontWeight: 700, color: C.brand }}>धन्यवाद! पुन्हा भेट द्या 🙏</div>
        <div style={{ fontSize: 13, color: C.soft }}>Thank you, visit again!</div>
      </div>
      <div style={{ borderTop: `1px dashed ${C.line}`, margin: "0 26px", padding: "8px 0 16px", fontSize: 10.5, color: C.soft, textAlign: "center" }}>
        {[gst.length > 0 && bill.total === sub + tax && t("inclGst"), SHOP.gstin && !gstOn && t("compositionNote"), SHOP.fssai && `FSSAI Lic. No. ${SHOP.fssai}`, t("computerBill")]
          .filter(Boolean).join("  ·  ")}
      </div>
      <div style={{ height: 8, background: `linear-gradient(90deg, ${C.brand}, ${C.pick}, ${C.deep})` }} />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "2px 4px" }}><span style={{ color: C.soft }}>{label}</span><span>{value}</span></div>;
}

/** Turns the bill into a PDF: shares it on phones (WhatsApp, Drive…), downloads it on computers. */
export function PdfButton({ bill, className = "btn" }: { bill: Bill; className?: string }) {
  const { t } = useLang();
  const ref = useRef<HTMLDivElement>(null);
  const [making, setMaking] = useState(false);

  async function make() {
    flushSync(() => setMaking(true)); // render the bill off-screen first
    try {
      const [{ toCanvas }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
      await document.fonts.ready;
      const canvas = await toCanvas(ref.current!, { pixelRatio: 2, backgroundColor: "#fff" });
      const w = 148; // A5 width in mm; the page is as long as the bill
      const h = (w * canvas.height) / canvas.width;
      const pdf = new jsPDF({ unit: "mm", format: [w, h], orientation: h >= w ? "portrait" : "landscape" });
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, w, h);
      const name = `${SHOP.name.replace(/[^\w]+/g, "-")}-bill-${bill.bill_no ?? bill.id.slice(0, 6)}.pdf`;
      const file = new File([pdf.output("blob")], name, { type: "application/pdf" });
      if (native()) {
        if (!native()!.share(name, file.type, base64(new Uint8Array(await file.arrayBuffer())))) throw new Error("share");
      } else if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: name }).catch(() => {}); // closing the share sheet is fine
      } else {
        const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: name });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      }
    } catch (e) {
      console.error("pdf", e);
      alert(t("pdfFailed"));
    } finally {
      setMaking(false);
    }
  }

  return (
    <>
      <button className={className} disabled={making} onClick={make}>{making ? t("makingPdf") : <><FileText className="size-5" aria-hidden />{t("pdfBill")}</>}</button>
      {making && <div aria-hidden style={{ position: "fixed", left: -10_000, top: 0 }}><div ref={ref}><Invoice bill={bill} /></div></div>}
    </>
  );
}
