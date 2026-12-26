"use client";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { moveItem, type Product } from "@/lib/bill";
import { loadMenu, saveOrder } from "@/lib/db";
import { nameIn, useLang } from "@/lib/i18n";
import { Alert } from "./login";
import { Food, SectionIcon, useSections } from "./ui";

/** Settings: which food item comes first, second, third… in each section of the billing screen. */
export function OrderCard() {
  const { lang, t } = useLang();
  const [items, setItems] = useState<Product[]>([]);
  const [picked, setPicked] = useState("");   // section on screen
  const [moved, setMoved] = useState(0);      // item moved last, shown in colour
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [sections] = useSections(items);
  useEffect(() => { loadMenu().then(setItems); }, []);
  const shown = sections.filter((s) => items.some((p) => p.category === s.id));
  const section = shown.some((s) => s.id === picked) ? picked : shown[0]?.id;
  const list = items.filter((p) => p.category === section);

  const move = (p: Product, to: number) => { setItems(moveItem(items, p.id, to)); setMoved(p.id); setDirty(true); setMsg(null); };
  /** Arrow: the page scrolls along, so the same button stays under the finger for the next tap. */
  function step(p: Product, to: number, button: HTMLElement) {
    const top = button.getBoundingClientRect().top;
    flushSync(() => move(p, to));
    button.closest(".overflow-y-auto")?.scrollBy(0, button.getBoundingClientRect().top - top);
  }
  async function save() {
    setBusy(true); setMsg(null);
    const e = await saveOrder(items);
    setBusy(false);
    if (e) return setMsg({ ok: false, text: t("notSaved") + (/fetch|network/i.test(e) ? t("noNet") : e) });
    setDirty(false); setMoved(0); setMsg({ ok: true, text: t("orderDone") });
  }
  async function cancel() { setItems(await loadMenu()); setDirty(false); setMoved(0); setMsg(null); }

  return (
    <details className="card">
      <summary className="p-4 cursor-pointer text-lg font-semibold">{t("itemOrder")}</summary>
      <div className="px-4 pb-4 space-y-4">
        <p className="text-stone-600">{t("itemOrderNote")}</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("itemOrder")}>
          {shown.map((s) => (
            <button key={s.id} type="button" aria-pressed={s.id === section} onClick={() => setPicked(s.id)}
              className={`min-h-12 rounded-2xl border px-4 flex items-center gap-2 font-semibold active:scale-95 transition ${s.id === section ? "border-brand bg-brand text-white" : "border-stone-200"}`}><SectionIcon id={s.id} />{nameIn(lang, s)}</button>
          ))}
        </div>
        <ol className="space-y-2">
          {list.map((p, i) => (
            <li key={p.id} className={`rounded-2xl border-2 p-1.5 sm:p-2 flex items-center gap-1.5 sm:gap-3 ${p.id === moved ? "border-brand bg-tint" : "border-stone-200"}`}>
              {/* key: shows the new number after any move */}
              <input key={i} className="inp w-12 sm:w-16 shrink-0 px-0 text-center text-xl font-bold" type="number" inputMode="numeric" min={1} max={list.length} defaultValue={i + 1} disabled={busy}
                aria-label={`${nameIn(lang, p)}: ${t("itemNumber")}`} onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                onBlur={(e) => { const n = Math.floor(Number(e.target.value)); if (n >= 1 && n !== i + 1) move(p, n - 1); if (!(n >= 1) || n > list.length) e.target.value = String(n > list.length ? list.length : i + 1); }} />
              <Food id={p.id} className="w-12 sm:w-16 shrink-0" />
              <span className="flex-1 min-w-0 font-semibold leading-tight break-words">{nameIn(lang, p)}</span>
              <button type="button" disabled={busy || i === 0} className="size-11 sm:size-12 shrink-0 rounded-full bg-stone-100 grid place-items-center disabled:opacity-30" aria-label={`${nameIn(lang, p)}: ${t("moveUp")}`} onClick={(e) => step(p, i - 1, e.currentTarget)}><ChevronUp className="size-7" aria-hidden /></button>
              <button type="button" disabled={busy || i === list.length - 1} className="size-11 sm:size-12 shrink-0 rounded-full bg-stone-100 grid place-items-center disabled:opacity-30" aria-label={`${nameIn(lang, p)}: ${t("moveDown")}`} onClick={(e) => step(p, i + 1, e.currentTarget)}><ChevronDown className="size-7" aria-hidden /></button>
            </li>
          ))}
        </ol>
        {msg && <Alert kind={msg.ok ? "ok" : "error"}>{msg.text}</Alert>}
        {dirty && (
          <div className="sticky bottom-2 flex gap-2 rounded-2xl bg-white p-2 shadow-lg border border-stone-200">
            <button type="button" className="btn flex-1" disabled={busy} onClick={cancel}>{t("cancel")}</button>
            <button type="button" className="btn btn-primary flex-[2] text-lg" disabled={busy} onClick={save}>{t("saveOrderBtn")}</button>
          </div>
        )}
      </div>
    </details>
  );
}
