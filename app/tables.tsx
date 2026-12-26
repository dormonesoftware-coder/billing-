"use client";
import { useEffect, useState } from "react";
import { Plus, Trash2, UserPlus } from "lucide-react";
import { loadOpenOrders } from "@/lib/db";
import { useLang } from "@/lib/i18n";
import { savePrefs, usePrefs } from "@/lib/prefs";
import { chairSpots, nextPart, partyColour, peopleAt, placesLeft, seating, tableLabel, type OpenOrder, type Shape, type Table } from "@/lib/tables";
import { Alert } from "./login";
import { Switch } from "./lock";
import { Modal, Rupee } from "./ui";

const SHAPES: Shape[] = ["square", "rect", "circle"];
const shapeKey = { square: "shapeSquare", rect: "shapeRect", circle: "shapeCircle" } as const;

/** A table seen from above, people around it in their party's shirt colour. Rectangle = the steel-bench table. */
export function TableArt({ table, orders = [], children }: { table: Table; orders?: OpenOrder[]; children?: React.ReactNode }) {
  const { seats, extra } = seating(table, orders);
  const rect = table.shape === "rect";
  const spots = chairSpots(seats.length, table.shape);
  const row = Math.ceil(seats.length / 2);
  const size = rect ? Math.min(26, 92 / Math.max(1, row)) : Math.min(30, 300 / Math.max(4, seats.length));
  return (
    <span className={`relative block w-full ${rect ? "aspect-[929/760]" : "aspect-square"}`}>
      {rect
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src="/tables/rect.webp" alt="" className="absolute inset-0 size-full" draggable={false} />
        : <span className={`absolute inset-[22%] border-2 border-stone-700/60 shadow-md ${table.shape === "circle" ? "rounded-full" : "rounded-xl"}`} style={{ background: "url(/tables/top.webp) center / cover" }} />}
      {seats.map((c, i) => {
        const p = spots[i];
        const x = rect ? 8 + p.x * 0.84 : 50 + (p.x - 50) * 0.8, y = rect ? (p.y ? 87 : 13) : 50 + (p.y - 50) * 0.8;
        const turn = rect ? (p.y ? 180 : 0) : (Math.atan2(50 - y, 50 - x) * 180) / Math.PI - 90; // facing the table
        const at = { left: `${x}%`, top: `${y}%`, width: `${size}%`, transform: `translate(-50%, -50%) rotate(${turn}deg)` };
        return c < 0
          ? (!rect && <span key={i} className="absolute aspect-square rounded-full border border-stone-400 bg-gradient-to-br from-stone-100 to-stone-300 shadow-sm" style={{ ...at, width: `${size * 0.7}%` }} />)
          // eslint-disable-next-line @next/next/no-img-element
          : <img key={i} src={`/tables/p${c}.webp`} alt="" draggable={false} className="absolute aspect-[150/128] drop-shadow" style={at} />;
      })}
      {extra > 0 && <span className="absolute right-0 top-0 rounded-full bg-stone-800 text-white text-xs font-bold px-1.5">+{extra}</span>}
      <span className="absolute inset-0 grid place-items-center text-center leading-tight pointer-events-none">{children}</span>
    </span>
  );
}

/** Pick the table for a dine-in order. A busy table opens its order at once; only a table shared by several parties asks whose. */
/** Tables page → Billing hand-over of the table order to open (this tab only). */
export const TABLE_KEY = "open-table";

export function TablePicker({ onPick, onClose, page }: { onPick: (o: OpenOrder) => void; onClose: () => void; page?: boolean }) {
  const { t } = useLang();
  const { tables = [], payFirst, askName } = usePrefs();
  const [orders, setOrders] = useState<OpenOrder[]>([]);
  const [loaded, setLoaded] = useState(false); // until then a busy table would look free
  const [opening, setOpening] = useState("");  // order being opened
  const [err, setErr] = useState("");
  const [at, setAt] = useState<string | null>(null);      // table tapped that already has customers
  const [sitting, setSitting] = useState<string | null>(null); // table a new party is sitting down at
  const [name, setName] = useState("");
  const [guests, setGuests] = useState(1);
  useEffect(() => {
    if (payFirst) return;
    const load = () => loadOpenOrders().then(({ orders, error }) => { if (!error) { setOrders(orders); setLoaded(true); } setErr(error ? t("ordersNotLoaded") : ""); });
    load();
    const timer = setInterval(load, 5000); // a waiter's phone may add orders meanwhile
    return () => clearInterval(timer);
  }, [payFirst, t]);

  // Next keeps a page's state after leaving it: start clean next time, not with the last card still open or old orders shown.
  useEffect(() => () => { setAt(null); setSitting(null); setOpening(""); setLoaded(false); }, []);

  // Tables from Settings, plus any table still running an order after it was renamed or removed.
  const all: Table[] = [...tables, ...[...new Set(orders.map((o) => o.table_name))].filter((n) => !tables.some((x) => x.name === n)).map((name) => ({ name, seats: 0, shape: "square" as Shape }))];
  const find = (name: string) => all.find((x) => x.name === name)!;
  const start = (table: string, who = "", n = 1) => onPick({ id: crypto.randomUUID(), table_name: table, part: payFirst ? "" : nextPart(orders, table), name: who.trim() || null, guests: n, items: [] });
  // Pay-first keeps no running orders, so only the name (if asked) is needed there.
  const fresh = (table: string) => (payFirst && !askName ? start(table) : (setSitting(table), setName(""), setGuests(1)));
  /** Opens a running order with its latest items: another phone may have just added some, or taken the payment. */
  async function open(o: OpenOrder) {
    setOpening(o.id);
    const { orders: now, error } = await loadOpenOrders();
    setOpening("");
    if (error) return onPick(o);
    setOrders(now);
    const latest = now.find((x) => x.id === o.id);
    if (latest) onPick(latest); else setAt(null); // paid meanwhile: back to the tables
  }
  const total = (o: OpenOrder) => o.items.reduce((s, l) => s + l.amount, 0);
  const free = (table: string) => placesLeft(find(table), orders);
  const back = () => (page ? (setAt(null), setSitting(null)) : onClose()); // on the Tables page a step closes back to the tables

  if (sitting !== null) {
    const left = payFirst ? Infinity : free(sitting), part = payFirst ? "" : nextPart(orders, sitting);
    return (
      <Modal title={`${t("table")} ${sitting}${part && `-${part}`} · ${t("newCustomer")}`} onClose={back}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(sitting, name, guests); }}>
          {!payFirst && (
            <>
              {/* The table as it will be, so a wrong number is seen before starting */}
              <div className="mx-auto w-44">
                <TableArt table={find(sitting)} orders={[...orders, { id: "new", table_name: sitting, part, guests, items: [] }]}>
                  <b className="rounded-xl bg-white/85 px-2.5 py-0.5 text-lg shadow">{sitting}</b>
                </TableArt>
              </div>
              <div className="text-center leading-tight"><b className="block text-2xl">{t("howMany")}</b><span className="text-stone-600">{left === Infinity ? t("noLimit") : `${t("placesLeftN")}: ${left}`}</span></div>
              <div className="grid grid-cols-4 gap-2" role="group" aria-label={t("howMany")}>
                {Array.from({ length: Math.min(left, 8) }, (_, i) => i + 1).map((n) => (
                  <button key={n} type="button" aria-pressed={guests === n} aria-label={`${n} ${t(n === 1 ? "person" : "people")}`} onClick={() => setGuests(n)}
                    className={`rounded-2xl border-2 p-1.5 flex flex-col items-center active:scale-95 transition focus-visible:outline-3 focus-visible:outline-brand ${guests === n ? "border-brand bg-brand text-white shadow-lg" : "border-stone-200 bg-stone-50"}`}>
                    <span className="h-14 w-full rounded-xl bg-white flex flex-wrap content-center justify-center gap-0.5" aria-hidden>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {Array.from({ length: n }, (_, i) => <img key={i} src={`/tables/p${partyColour(part)}.webp`} alt="" draggable={false} className={n === 1 ? "w-11" : n <= 4 ? "w-7" : "w-[1.125rem]"} />)}
                    </span>
                    <b className="text-3xl leading-tight tabular-nums">{n}</b>
                  </button>
                ))}
              </div>
              {left > 8 && (guests <= 8
                ? <button type="button" className="btn w-full h-14 text-lg" onClick={() => setGuests(9)}>{t("moreThan8")}</button>
                : (
                  <div className="flex items-center justify-between rounded-full border-2 border-brand p-1">
                    <button type="button" className="size-14 rounded-full bg-stone-100 text-3xl font-bold" aria-label={t("less")} onClick={() => setGuests(guests - 1)}>−</button>
                    <b className="text-3xl tabular-nums" aria-live="polite">{guests}</b>
                    <button type="button" className="size-14 rounded-full bg-brand text-white text-3xl font-bold disabled:opacity-30" aria-label={t("more")} disabled={guests >= left} onClick={() => setGuests(guests + 1)}>+</button>
                  </div>
                ))}
            </>
          )}
          {askName && <input className="inp text-lg" autoFocus={payFirst /* else the keyboard would cover the numbers */} maxLength={30} aria-label={t("customerName")} placeholder={t("customerName")} value={name} onChange={(e) => setName(e.target.value)} />}
          <button className="btn btn-primary w-full h-16 text-xl">{t("startOrder")}{!payFirst && ` · ${guests} ${t(guests === 1 ? "person" : "people")}`}</button>
        </form>
      </Modal>
    );
  }
  if (at !== null) {
    const here = orders.filter((o) => o.table_name === at), full = free(at) <= 0;
    return (
      <Modal title={`${t("table")} ${at}`} onClose={back}>
        <ul className="space-y-2">
          {here.map((o) => (
            <li key={o.id}>
              <button className="w-full min-h-16 rounded-2xl border-2 border-amber-500 bg-amber-50 px-3 py-2 flex items-center gap-3 text-left active:scale-[0.98] transition disabled:opacity-60" disabled={!!opening} onClick={() => open(o)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/tables/p${partyColour(o.part)}.webp`} alt="" className="w-12 shrink-0" />
                <span className="flex-1 min-w-0"><b className="block text-lg truncate">{tableLabel(at, o.part, o.name)}</b><span className="text-sm text-stone-600">{o.guests ?? 1} {t("people")} · {o.items.length} {t("itemsN")} · {t("addToOrder")}</span></span>
                <b className="text-xl"><Rupee />{total(o)}</b>
              </button>
            </li>
          ))}
        </ul>
        {full
          ? <p className="alert bg-red-50 border-red-200 text-red-700">{t("tableFull")}</p>
          : <button className="btn w-full h-14 text-lg flex items-center justify-center gap-2" onClick={() => fresh(at)}><UserPlus className="size-5" aria-hidden />{t("newCustomer")} ({at}-{nextPart(orders, at)})</button>}
      </Modal>
    );
  }
  const grid = (
    <>
      {err && <Alert kind="error">{err}</Alert>}
      {!all.length && <p className="text-lg">{t("noTables")}</p>}
      <div className={`grid ${page ? "grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3" : "grid-cols-2 min-[420px]:grid-cols-3 gap-2"} items-start`}>
        {all.map((x) => {
          const here = orders.filter((o) => o.table_name === x.name), full = placesLeft(x, orders) <= 0;
          const ready = payFirst || loaded, busy = here.some((o) => o.id === opening);
          const pill = !ready ? "bg-stone-500 text-white" : here.length ? (full ? "bg-red-600 text-white" : "bg-amber-500 text-white") : "bg-green-600 text-white";
          return (
            <div key={x.name} className={`rounded-2xl p-1.5 border-2 ${here.length ? "border-amber-400 bg-amber-50" : "border-transparent"} ${busy ? "animate-pulse" : ""}`}>
            <button className="block w-full rounded-xl active:scale-95 transition focus-visible:outline-3 focus-visible:outline-brand" disabled={!ready || !!opening}
              onClick={() => (here.length > 1 ? setAt(x.name) : here.length ? open(here[0]) : fresh(x.name))}>
              <TableArt table={x} orders={orders}>
                <span className="rounded-xl bg-white/85 px-1.5 py-0.5 shadow">
                  <b className="block text-lg">{x.name}</b>
                  {!payFirst && <span className={`block rounded-full px-1.5 text-[0.6875rem] font-bold whitespace-nowrap ${pill}`}>{here.length ? <>{full ? `${t("full")} · ` : ""}<Rupee />{here.reduce((s, o) => s + total(o), 0)}</> : ready ? t("free") : "…"}</span>}
                </span>
              </TableArt>
            </button>
            {here.length > 0 && (
              <div className="mt-1.5 space-y-1.5">
                {here.map((o) => (
                  <button key={o.id} disabled={!!opening} onClick={() => open(o)} className="w-full min-h-11 rounded-xl bg-white border border-amber-400 px-2 py-1 flex items-center gap-1.5 text-left active:scale-95 transition focus-visible:outline-3 focus-visible:outline-brand">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/tables/p${partyColour(o.part)}.webp`} alt="" className="w-7 shrink-0" />
                    <span className="flex-1 min-w-0 leading-tight font-semibold">{o.part}{o.name && <span className="block text-sm break-words">{o.name}</span>}</span>
                    <b><Rupee />{total(o)}</b>
                  </button>
                ))}
                {!full && <button disabled={!!opening} onClick={() => fresh(x.name)} aria-label={`${t("table")} ${x.name}: ${t("newCustomer")}`} className="w-full min-h-11 rounded-xl border border-dashed border-stone-400 bg-white/70 px-1 flex items-center justify-center gap-1.5 text-sm font-semibold active:scale-95 transition focus-visible:outline-3 focus-visible:outline-brand"><UserPlus className="size-4 shrink-0" aria-hidden />{t("newCustomer")}</button>}
              </div>
            )}
            </div>
          );
        })}
      </div>
    </>
  );
  if (!page) return <Modal title={t("pickTable")} onClose={onClose} wide>{grid}</Modal>;
  const busy = new Set(orders.map((o) => o.table_name)).size, people = all.reduce((n, x) => n + peopleAt(orders, x.name), 0);
  return (
    <div className="space-y-3">
      {!payFirst && all.length > 0 && <p className="text-stone-600"><b className="text-stone-900">{busy}/{all.length}</b> {t("busyTables")} · <b className="text-stone-900">{people}</b> {t("seated")} · {t("tablesLive")}</p>}
      {grid}
    </div>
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
    const clean = list.map((x, i) => ({ ...x, name: x.name.trim() || String(i + 1), seats: Math.max(0, Math.floor(Number(x.seats) || 0)) })); // 0 = no limit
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
            <span className="w-20 shrink-0 pt-1"><TableArt table={x}><b className="rounded bg-white/90 px-1 text-sm">{x.name}</b></TableArt></span>
            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex gap-2">
                <input className="inp flex-1 min-w-0" maxLength={12} aria-label={t("tableName")} placeholder={t("tableName")} value={x.name} onChange={(e) => change(i, { name: e.target.value })} />
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-2 items-center">
                <label className="flex items-center gap-2"><span className="font-medium">{t("seats")}</span>
                  <input className="inp w-20 px-2 text-center disabled:bg-stone-100" type="number" inputMode="numeric" min={1} disabled={!x.seats} value={x.seats || ""} placeholder="∞"
                    onChange={(e) => change(i, { seats: Math.max(1, Math.floor(Number(e.target.value)) || 1) })} /></label>
                <label className="flex items-center gap-2 min-h-11 cursor-pointer"><input type="checkbox" className="size-5 accent-brand" checked={!x.seats} onChange={(e) => change(i, { seats: e.target.checked ? 0 : 4 })} />{t("noLimit")}</label>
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
