"use client";
import { useEffect, useState } from "react";
import { chargesGst, matches, type Product, type Section } from "@/lib/bill";
import { SHOP, cachedMenu, loadMenu, supabase } from "@/lib/db";
import { nameIn, useLang } from "@/lib/i18n";
import { Food, Modal, SectionIcon, useSections } from "../ui";
import { bothNames, toEnglish, toMarathi } from "@/lib/translit";

type Draft = Omit<Product, "id"> & { id?: number };
const blank: Draft = { name_en: "", name_mr: "", category: "mithai", unit: "250g", price: 0, active: true, sort: 100, gst_rate: 5 };

export default function Menu() {
  const { lang, t } = useLang();
  const [rows, setRows] = useState<Product[]>([]);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Draft | null>(null);
  const [msg, setMsg] = useState("");
  const reload = () => loadMenu(true).then(setRows);
  useEffect(() => {
    Promise.resolve(cachedMenu()).then((m) => m.length && setRows((r) => (r.length ? r : m))); // instant, even offline
    reload();
  }, []);

  const [sections, reloadSections] = useSections(rows);
  const found = rows.filter((r) => matches(query, r));
  const done = (text: string) => { setEditing(null); setMsg(text); reload(); };
  const other = lang === "en" ? "mr" : "en";

  return (
    <div className="overflow-y-auto w-full">
      <div className="sticky top-0 z-[5] bg-canvas/95 backdrop-blur p-3 pb-2 flex gap-2 max-w-3xl mx-auto">
        <input className="inp" type="search" placeholder={`${t("search")}`} aria-label={t("search")} value={query}
          onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery("")} />
        <button className="btn btn-primary shrink-0 whitespace-nowrap" onClick={() => setEditing({ ...blank })}>{t("newItem")}</button>
      </div>
      <div className="px-3 pb-6 space-y-4 max-w-3xl mx-auto">
        {msg && <p role="status" className="alert bg-green-50 border-green-200 text-green-800 text-lg">{msg}</p>}
        {query && found.length === 0 && <p className="text-lg">{t("noMatch")} “{query}”</p>}
        {sections.map((s) => {
          const items = found.filter((r) => r.category === s.id);
          return items.length > 0 && (
            <section key={s.id} className="space-y-2">
              <h2 className="flex items-center gap-2 text-lg font-bold text-stone-800"><span className={"size-8 rounded-lg grid place-items-center bg-tint text-brand"}><SectionIcon id={s.id} /></span>{nameIn(lang, s)} <span className="text-sm rounded-full bg-stone-200 px-2.5">{items.length}</span></h2>
              <ul className="card divide-y divide-stone-100 overflow-hidden">
                {items.map((r) => (
                  <li key={r.id}>
                    <button className={`w-full min-h-16 px-3 py-2 flex items-center gap-3 text-left hover:bg-tint active:bg-tint ${r.active ? "" : "opacity-60"}`}
                      onClick={() => setEditing({ ...r, gst_rate: Number(r.gst_rate ?? 0) })}>
                      <Food id={r.id} className={`w-16 shrink-0 ${r.active ? "" : "grayscale"}`} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-lg font-semibold truncate">{nameIn(lang, r)}</span>
                        <span className="block text-sm text-neutral-500 truncate">{nameIn(other, r)}</span>
                      </span>
                      <span className="text-right shrink-0">
                        <span className="inline-block text-lg font-semibold">₹{r.price}<span className="text-sm font-normal text-stone-500"> / {t(r.unit)}</span></span>
                        {!r.active && <span className="inline-block text-xs font-bold px-2 rounded-full bg-neutral-200">{t("hiddenTag")}</span>}
                      </span>
                      <span className="text-2xl text-stone-300" aria-hidden>›</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {editing && <ItemSheet item={editing} sections={sections} reloadSections={reloadSections} isEmpty={(id) => !rows.some((r) => r.category === id)} onClose={() => setEditing(null)} onDone={done} />}
    </div>
  );
}

/** Edit, add or delete one menu item: labelled fields and big buttons instead of a crowded row. */
function ItemSheet({ item, sections, reloadSections, isEmpty, onClose, onDone }: {
  item: Draft; sections: Section[]; reloadSections: () => Promise<Section[]>; isEmpty: (id: string) => boolean; onClose: () => void; onDone: (msg: string) => void;
}) {
  const { lang, t } = useLang();
  const [r, setR] = useState(item);
  const [err, setErr] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Draft>) => setR({ ...r, ...patch });

  // Typing one name fills the other (sound-alike spelling) while that one is empty or still our own guess.
  const [typed, setTyped] = useState<"en" | "mr" | null>(null); // the name field the user is typing in
  const [auto, setAuto] = useState<"en" | "mr" | null>(null);   // the name field we filled in
  const [others, setOthers] = useState<string[]>([]);           // Marathi spellings to pick from
  const source = typed === "en" ? r.name_en : typed === "mr" ? r.name_mr ?? "" : "";
  const other = typed === "en" ? "mr" : "en";
  const free = typed !== null && (!(other === "mr" ? r.name_mr : r.name_en)?.trim() || auto === other);
  useEffect(() => {
    if (!free || !source.trim()) return;
    let live = true;
    const id = setTimeout(async () => {
      const list = typed === "en" ? await toMarathi(source) : [await toEnglish(source)];
      if (!live || !list[0]) return;
      setR((x) => ({ ...x, [typed === "en" ? "name_mr" : "name_en"]: list[0] }));
      setAuto(other); setOthers(list);
    }, 500);
    return () => { live = false; clearTimeout(id); };
  }, [free, source, typed, other]);
  const typeName = (f: "en" | "mr", v: string) => {
    set(f === "en" ? { name_en: v } : { name_mr: v });
    setTyped(f);
    if (auto === f) { setAuto(null); setOthers([]); } // the user took over this field
  };
  const autoNote = (f: "en" | "mr") => auto === f && (
    <div className="pt-1 space-y-1">
      <p className="text-sm text-green-800">{t("autoFilled")}</p>
      {others.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {others.map((o) => (
            <button key={o} type="button" aria-pressed={r.name_mr === o} onClick={() => set({ name_mr: o })}
              className={`px-3 min-h-10 rounded-full border-2 text-lg active:scale-95 ${r.name_mr === o ? "bg-brand border-brand text-white" : "bg-white"}`}>{o}</button>
          ))}
        </div>
      )}
    </div>
  );
  // ---- Sections: pick one, add a new one, or take away one nobody uses. ----
  const [naming, setNaming] = useState<string | null>(null); // the new section's name while it is typed
  async function addSection() {
    const n = naming?.trim();
    if (!n || busy) return;
    const same = sections.find((s) => [s.name_en, s.name_mr].some((x) => x?.trim().toLowerCase() === n.toLowerCase()));
    if (same) { set({ category: same.id }); return setNaming(null); }
    setBusy(true); setErr("");
    const { data, error } = await supabase.from("menu_sections").insert(await bothNames(n)).select("id").single();
    if (!error) await reloadSections();
    setBusy(false);
    if (error) return setErr(t("notSaved") + why(error.message));
    setR((x) => ({ ...x, category: data.id })); setNaming(null);
  }
  async function dropSection(id: string) {
    setBusy(true); setErr("");
    const { error } = await supabase.from("menu_sections").delete().eq("id", id);
    if (!error) await reloadSections();
    setBusy(false);
    if (error) setErr(t("notDeleted") + why(error.message)); else setR((x) => ({ ...x, category: "nashta" }));
  }
  const why = (m: string) => (/fetch|network/i.test(m) ? t("noNet") : m);
  const pick = "btn flex-1 px-1 min-h-12 text-base";
  const on = "bg-brand border-brand text-white";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!r.name_en.trim()) return setErr(t("enterName"));
    setBusy(true);
    // id: undefined is left out of the request; the database makes ids and never lets them change
    const row = { ...r, id: undefined, name_en: r.name_en.trim(), name_mr: r.name_mr?.trim() || null };
    const { error } = r.id ? await supabase.from("products").update(row).eq("id", r.id) : await supabase.from("products").insert(row);
    setBusy(false);
    if (error) setErr(t("notSaved") + why(error.message)); else onDone(`${nameIn(lang, row)} ${t("saved")}`);
  }
  async function remove() {
    setBusy(true);
    const { error } = await supabase.from("products").delete().eq("id", r.id!);
    setBusy(false);
    if (error) { setAsking(false); setErr(t("notDeleted") + why(error.message)); } else onDone(`${nameIn(lang, item)} ${t("deleted")}`);
  }

  if (asking) return (
    <Modal title={t("deleteAsk")} onClose={() => setAsking(false)}>
      <p className="text-2xl font-bold">{nameIn(lang, item)}</p>
      <p className="text-lg">{t("deleteNote")}</p>
      <button className="btn btn-danger w-full" disabled={busy} onClick={remove}>{t("yesDelete")}</button>
      <button className="btn w-full" onClick={() => setAsking(false)}>{t("keepIt")}</button>
    </Modal>
  );

  return (
    <Modal title={item.id ? nameIn(lang, item) : t("newItem")} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <label className="block"><span className="font-bold">{t("nameMr")}</span>
          <input className="inp" lang="mr" value={r.name_mr ?? ""} onChange={(e) => typeName("mr", e.target.value)} /></label>
        {autoNote("mr")}
        <label className="block"><span className="font-bold">{t("nameEn")} *</span>
          <input className="inp" required value={r.name_en} onChange={(e) => typeName("en", e.target.value)} /></label>
        {autoNote("en")}
        <div>
          <label className="block"><span className="font-bold">{t("price")}</span>
            <input className="inp text-2xl font-bold" type="number" inputMode="numeric" min={0} required value={r.price || ""}
              onChange={(e) => set({ price: +e.target.value })} /></label>
          <div className="flex gap-2 pt-2" role="group" aria-label={t("unit")}>
            {(["plate", "piece", "250g"] as const).map((u) => (
              <button key={u} type="button" aria-pressed={r.unit === u} className={`${pick} ${r.unit === u ? on : ""}`} onClick={() => set({ unit: u })}>/ {t(u)}</button>
            ))}
          </div>
          {r.unit === "250g" && <p className="text-sm text-neutral-500 pt-1">{t("unitNote")}</p>}
        </div>
        <div>
          <span className="font-bold">{t("section")}</span>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label={t("section")}>
            {sections.map(({ id, ...s }) => (
              <button key={id} type="button" aria-pressed={r.category === id} onClick={() => set({ category: id })}
                className={`${pick} leading-tight ${r.category === id ? on : ""}`}>{nameIn(lang, s)}</button>
            ))}
            {naming === null && <button type="button" className={`${pick} leading-tight border-dashed border-2 border-brand text-brand`} onClick={() => setNaming("")}>+ {t("newSection")}</button>}
          </div>
          {naming !== null && (
            <div className="mt-2 rounded-xl border-2 border-brand bg-tint p-3 space-y-2">
              <label className="block"><span className="font-semibold">{t("sectionName")}</span>
                <input className="inp" autoFocus maxLength={30} value={naming} onChange={(e) => setNaming(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSection(); } }} /></label>
              <div className="flex gap-2">
                <button type="button" className="btn flex-1" onClick={() => setNaming(null)}>{t("close")}</button>
                <button type="button" className="btn btn-primary flex-1" disabled={busy || !naming.trim()} onClick={addSection}>+ {t("addIt")}</button>
              </div>
            </div>
          )}
          {/^s\d+$/.test(r.category) && isEmpty(r.category) && naming === null && (
            <button type="button" className="min-h-11 text-red-700 font-semibold underline underline-offset-4" disabled={busy} onClick={() => dropSection(r.category)}>{t("deleteSection")}</button>
          )}
        </div>
        <div>
          <span className="font-bold">{t("gstPct")}</span>
          {!chargesGst(SHOP) && <p className="text-sm text-neutral-500">{t("gstShopOff")}</p>}
          <div className="flex gap-2" role="group" aria-label={t("gstPct")}>
            {[0, 5, 12, 18, 28].map((g) => (
              <button key={g} type="button" aria-pressed={r.gst_rate === g} className={`${pick} ${r.gst_rate === g ? on : ""}`} onClick={() => set({ gst_rate: g })}>{g}%</button>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-3 min-h-14 rounded-xl border-2 px-3 text-lg font-semibold">
          <input type="checkbox" className="w-7 h-7 accent-green-700" checked={r.active} onChange={(e) => set({ active: e.target.checked })} />
          {t("showOnBilling")}
        </label>
        <label className="block"><span className="font-bold">{t("order")}</span>
          <input className="inp" type="number" inputMode="numeric" value={r.sort} onChange={(e) => set({ sort: +e.target.value })} /></label>
        {err && <p role="alert" className="bg-red-100 border-2 border-red-300 rounded-xl p-3">{err}</p>}
        <button className="btn btn-primary w-full text-xl" disabled={busy}>{t("save")}</button>
        {item.id && <button type="button" className="btn w-full border-red-300 text-red-700" onClick={() => setAsking(true)}>{t("deleteItem")}</button>}
      </form>
    </Modal>
  );
}

