"use client";
import { useEffect, useState } from "react";
import { matches, type Product } from "@/lib/bill";
import { cachedMenu, loadMenu, supabase } from "@/lib/db";
import { nameIn, useLang } from "@/lib/i18n";

type Draft = Omit<Product, "id"> & { id?: number };
const blank: Draft = { name_en: "", name_mr: "", category: "mithai", unit: "250g", price: 0, active: true, sort: 100 };

export default function Menu() {
  const { lang, t } = useLang();
  const [rows, setRows] = useState<Draft[]>([]);
  const [msg, setMsg] = useState("");
  const reload = () => loadMenu(true).then(setRows);
  useEffect(() => {
    Promise.resolve(cachedMenu()).then((m) => m.length && setRows((r) => (r.length ? r : m))); // instant, even offline
    reload();
  }, []);

  const [query, setQuery] = useState("");
  // Keep each row's real index for editing; unsaved new rows always stay visible.
  const shown = rows.map((r, i) => ({ r, i })).filter(({ r }) => !r.id || matches(query, r));

  const set = (i: number, patch: Partial<Draft>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function save(r: Draft) {
    if (!r.name_en.trim()) return setMsg(t("enterName"));
    const row = { ...r, name_mr: r.name_mr?.trim() || null };
    const { error } = r.id
      ? await supabase.from("products").update(row).eq("id", r.id)
      : await supabase.from("products").insert(row);
    setMsg(error ? t("notSaved") + error.message : `✓ ${nameIn(lang, row)} ${t("saved")}`);
    if (!error) reload();
  }

  return (
    <div className="p-3 overflow-y-auto max-w-5xl w-full mx-auto space-y-2">
      <div className="flex gap-2 items-center flex-wrap">
        <button className="btn btn-primary shrink-0" onClick={() => setRows([{ ...blank }, ...rows])}>{t("newItem")}</button>
        <input className="inp max-w-md" type="search" placeholder={`🔍 ${t("search")}`} aria-label={t("search")} value={query}
          onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery("")} />
        <span role="status" className="text-lg">{msg}</span>
      </div>
      <p className="text-sm text-neutral-500">{t("unitNote")}</p>
      {query && shown.length === 0 && <p className="text-lg">{t("noMatch")} “{query}”</p>}
      {shown.map(({ r, i }) => (
        <div key={r.id ?? `new${i}`} className={`bg-white rounded-xl border-2 p-2 grid grid-cols-2 md:grid-cols-[2fr_2fr_1fr_1fr_1fr_5rem_auto_auto] gap-2 items-center ${r.active ? "" : "opacity-50"}`}>
          <input className="inp" aria-label={t("nameEn")} placeholder={t("nameEn")} required value={r.name_en} onChange={(e) => set(i, { name_en: e.target.value })} />
          <input className="inp" aria-label={t("nameMr")} placeholder={`${t("nameMr")} (optional)`} value={r.name_mr ?? ""} onChange={(e) => set(i, { name_mr: e.target.value })} />
          <input className="inp" aria-label={t("price")} type="number" inputMode="numeric" min={0} value={r.price} onChange={(e) => set(i, { price: +e.target.value })} />
          <select className="inp" aria-label={t("unit")} value={r.unit} onChange={(e) => set(i, { unit: e.target.value as Product["unit"] })}>
            <option value="plate">{t("plate")}</option><option value="piece">{t("piece")}</option><option value="250g">{t("250g")}</option>
          </select>
          <select className="inp" aria-label={t("section")} value={r.category} onChange={(e) => set(i, { category: e.target.value as Product["category"] })}>
            <option value="nashta">{t("nashta")}</option><option value="farsan">{t("farsan")}</option><option value="mithai">{t("mithai")}</option>
          </select>
          <input className="inp" aria-label={t("order")} title={t("order")} type="number" value={r.sort} onChange={(e) => set(i, { sort: +e.target.value })} />
          <label className="flex items-center gap-1 text-lg"><input type="checkbox" className="w-6 h-6" checked={r.active} onChange={(e) => set(i, { active: e.target.checked })} />{t("active")}</label>
          <button className="btn btn-primary" onClick={() => save(r)}>{t("save")}</button>
        </div>
      ))}
    </div>
  );
}
