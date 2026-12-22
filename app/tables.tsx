"use client";
import { useEffect, useState } from "react";
import { Plus, Trash2, UserPlus } from "lucide-react";
import { loadOpenOrders } from "@/lib/db";
import { useLang } from "@/lib/i18n";
import { savePrefs, usePrefs } from "@/lib/prefs";
import { chairSpots, nextPart, tableLabel, type OpenOrder, type Shape, type Table } from "@/lib/tables";
import { Alert } from "./login";
import { Switch } from "./lock";
import { Modal, Rupee } from "./ui";

const SHAPES: Shape[] = ["square", "rect", "circle"];
const shapeKey = { square: "shapeSquare", rect: "shapeRect", circle: "shapeCircle" } as const;

/** A table seen from above, with its chairs around it. busy = someone is sitting there (orange), else free (green). */
export function TableShape({ table, busy, small, children }: { table: Table; busy?: boolean; small?: boolean; children?: React.ReactNode }) {
  const tone = busy ? "bg-amber-100 border-amber-500 text-amber-950" : "bg-green-50 border-green-600 text-green-950";
  const chair = busy ? "bg-amber-500" : "bg-green-600";
  return (
    <span className={`relative block mx-auto ${table.shape === "rect" ? "w-full aspect-[3/2]" : "w-[78%] aspect-square"} ${small ? "max-w-16" : ""}`}>
      {chairSpots(table.seats, table.shape).map((p, i) => (
        <span key={i} className={`absolute size-[11%] min-w-1.5 min-h-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${chair}`} style={{ left: `${p.x}%`, top: `${p.y}%` }} />
      ))}
      <span className={`absolute inset-[11%] border-2 grid place-items-center text-center leading-tight ${tone} ${table.shape === "circle" ? "rounded-full" : "rounded-xl"}`}>{children}</span>
    </span>
  );
}

/** Pick the table (and, when others already sit there, which customer) for a dine-in order. */
export function TablePicker({ onPick, onClose }: { onPick: (o: OpenOrder) => void; onClose: () => void }) {
  const { t } = useLang();
  const { tables = [], payFirst, askName } = usePrefs();
  const [orders, setOrders] = useState<OpenOrder[]>([]);
  const [err, setErr] = useState("");
  const [at, setAt] = useState<string | null>(null);      // table tapped that already has customers
  const [naming, setNaming] = useState<string | null>(null); // table whose new customer's name is asked
  const [name, setName] = useState("");
  useEffect(() => {
    if (payFirst) return;
    const load = () => loadOpenOrders().then(({ orders, error }) => { setOrders(orders); setErr(error ? t("ordersNotLoaded") : ""); });
    load();
    const timer = setInterval(load, 5000); // a waiter's phone may add orders meanwhile
    return () => clearInterval(timer);
  }, [payFirst, t]);

  // Tables from Settings, plus any table still running an order after it was renamed or removed.
  const all: Table[] = [...tables, ...[...new Set(orders.map((o) => o.table_name))].filter((n) => !tables.some((x) => x.name === n)).map((name) => ({ name, seats: 0, shape: "square" as Shape }))];
  const start = (table: string, who = "") => onPick({ id: crypto.randomUUID(), table_name: table, part: payFirst ? "" : nextPart(orders, table), name: who.trim() || null, items: [] });
  const fresh = (table: string) => (askName ? (setNaming(table), setName("")) : start(table));
  const total = (o: OpenOrder) => o.items.reduce((s, l) => s + l.amount, 0);

  if (naming !== null) return (
    <Modal title={`${t("table")} ${naming} · ${t("newCustomer")}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); start(naming, name); }}>
        <input className="inp text-lg" autoFocus maxLength={30} aria-label={t("customerName")} placeholder={t("customerName")} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-primary w-full h-14 text-lg">{t("startOrder")}</button>
      </form>
    </Modal>
  );
  if (at !== null) {
    const here = orders.filter((o) => o.table_name === at);
    return (
      <Modal title={`${t("table")} ${at}`} onClose={onClose}>
        <ul className="space-y-2">
          {here.map((o) => (
            <li key={o.id}>
              <button className="w-full min-h-16 rounded-2xl border-2 border-amber-500 bg-amber-50 px-4 py-2 flex items-center gap-3 text-left active:scale-[0.98] transition" onClick={() => onPick(o)}>
                <span className="flex-1 min-w-0"><b className="block text-lg truncate">{tableLabel(at, o.part, o.name)}</b><span className="text-sm text-stone-600">{o.items.length} {t("itemsN")} · {t("addToOrder")}</span></span>
                <b className="text-xl"><Rupee />{total(o)}</b>
              </button>
            </li>
          ))}
        </ul>
        <button className="btn w-full h-14 text-lg flex items-center justify-center gap-2" onClick={() => fresh(at)}><UserPlus className="size-5" aria-hidden />{t("newCustomer")} ({at}-{nextPart(orders, at)})</button>
      </Modal>
    );
  }
  return (
    <Modal title={t("pickTable")} onClose={onClose}>
      {err && <Alert kind="error">{err}</Alert>}
      {!all.length && <p className="text-lg">{t("noTables")}</p>}
      <div className="grid grid-cols-3 gap-x-2 gap-y-3">
        {all.map((x) => {
          const here = orders.filter((o) => o.table_name === x.name);
          return (
            <button key={x.name} className="rounded-2xl p-1 active:scale-95 transition focus-visible:outline-3 focus-visible:outline-brand"
              onClick={() => (here.length ? setAt(x.name) : fresh(x.name))}>
              <TableShape table={x} busy={here.length > 0}>
                <span><b className="block text-xl">{x.name}</b>
                  <span className="block text-xs font-semibold">{here.length ? <><Rupee />{here.reduce((s, o) => s + total(o), 0)}{here.length > 1 && ` · ${here.map((o) => o.part).join(" ")}`}</> : !payFirst && t("free")}</span></span>
              </TableShape>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

/** Settings: the shop's tables (any number, any chairs, a shape), when the dine-in bill prints, and whether to ask names. */
export function TablesCard() {
  const { t } = useLang();
  const { tables = [], payFirst, askName } = usePrefs();
  const [draft, setDraft] = useState<Table[] | null>(null); // changed, not saved yet
  const [note, setNote] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const list = draft ?? tables;
  const change = (i: number, c: Partial<Table>) => { setDraft(list.map((x, j) => (j === i ? { ...x, ...c } : x))); setNote(null); };
  async function save(p: Parameters<typeof savePrefs>[0], done?: string) {
    setBusy(true); setNote(null);
    const e = await savePrefs(p);
    setBusy(false);
    if (e) setNote({ kind: "error", text: t("notSaved") + e });
    else if (done) { setDraft(null); setNote({ kind: "ok", text: done }); }
  }
  function saveTables() {
    const clean = list.map((x, i) => ({ ...x, name: x.name.trim() || String(i + 1), seats: Math.max(0, Math.floor(Number(x.seats) || 0)) }));
    if (new Set(clean.map((x) => x.name)).size < clean.length) return setNote({ kind: "error", text: t("sameName") });
    save({ tables: clean }, t("tablesSaved"));
  }
  function add() {
    let n = list.length + 1;
    while (list.some((x) => x.name === String(n))) n++;
    setDraft([...list, { name: String(n), seats: 4, shape: list.at(-1)?.shape ?? "square" }]); setNote(null);
  }
  return (
    <section className="card p-4 space-y-4">
      <div><h2 className="text-lg font-semibold">{t("tables")}</h2><p className="text-stone-600">{t("tablesNote")}</p></div>

      <div className="space-y-2">
        <b className="block">{t("billWhen")}</b>
        <div className="seg" role="group" aria-label={t("billWhen")}>
          <button aria-pressed={!payFirst} disabled={busy} onClick={() => save({ payFirst: undefined })}>{t("payLater")}</button>
          <button aria-pressed={!!payFirst} disabled={busy} onClick={() => save({ payFirst: true })}>{t("payFirst")}</button>
        </div>
        <p className="text-sm text-stone-600">{t(payFirst ? "payFirstNote" : "payLaterNote")}</p>
      </div>

      <button type="button" role="switch" aria-checked={!!askName} disabled={busy} onClick={() => save({ askName: askName ? undefined : true })} className="w-full min-h-12 flex items-center gap-4 text-left disabled:opacity-60">
        <span className="flex-1"><b className="block font-semibold">{t("askName")}</b><span className="text-sm text-stone-600">{t("askNameNote")}</span></span>
        <Switch on={!!askName} />
      </button>

      <ul className="space-y-3">
        {list.map((x, i) => (
          <li key={i} className="rounded-2xl border border-stone-200 p-3 flex gap-3 items-start">
            <span className="w-16 shrink-0 pt-1"><TableShape table={x} small><b className="text-sm">{x.name}</b></TableShape></span>
            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex gap-2">
                <input className="inp flex-1 min-w-0" maxLength={12} aria-label={t("tableName")} placeholder={t("tableName")} value={x.name} onChange={(e) => change(i, { name: e.target.value })} />
                <label className="flex items-center gap-1.5 shrink-0"><span className="text-sm text-stone-600">{t("seats")}</span>
                  <input className="inp w-20 px-2 text-center" type="number" inputMode="numeric" min={0} value={x.seats} onChange={(e) => change(i, { seats: e.target.value === "" ? 0 : Number(e.target.value) })} /></label>
              </div>
              <div className="flex gap-2 items-center">
                <div className="seg flex-1" role="group" aria-label={t("shape")}>
                  {SHAPES.map((s) => <button key={s} type="button" aria-pressed={x.shape === s} onClick={() => change(i, { shape: s })}>{t(shapeKey[s])}</button>)}
                </div>
                <button type="button" className="size-11 shrink-0 rounded-full grid place-items-center text-stone-500" aria-label={`${t("removeTable")} ${x.name}`} onClick={() => { setDraft(list.filter((_, j) => j !== i)); setNote(null); }}><Trash2 className="size-5" aria-hidden /></button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <button type="button" className="btn flex-1 flex items-center justify-center gap-2" onClick={add}><Plus className="size-5" aria-hidden />{t("addTable")}</button>
        {draft && <button type="button" className="btn btn-primary flex-1" disabled={busy} onClick={saveTables}>{t("saveTables")}</button>}
      </div>
      {note && <Alert kind={note.kind}>{note.text}</Alert>}
    </section>
  );
}
