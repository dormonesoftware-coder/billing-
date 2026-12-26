"use client";
import { native } from "@/lib/native";
import { ArrowLeft, ChevronLeft, ChevronRight, Pencil, Phone, Plus, Printer, UserRound } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Card } from "@/lib/aadhaar";
import { merge, type Expense, type Method } from "@/lib/expense";
import { localDay, pendingExpenses, saveExpenses, supabase } from "@/lib/db";
import { useLang, type Key } from "@/lib/i18n";
import { useShopApp } from "@/lib/lock";
import { STATUSES, balance, count, dayRate, earned, minutes, monthRate, openAdvance, paid, panOk, type Mark, type Staff, type Status } from "@/lib/staff";
import { Alert } from "../login";
import { Switch } from "../lock";
import { Modal } from "../ui";

const COLS = "id, name, phone, role, photo, pay_type, rate, joined, since, aadhaar_last4, pan, bank, emergency, notes, dob, gender, address, item_id, active"; // the Aadhaar photo only when a person is opened
const STATUS_KEY: Record<Status, Key> = { P: "stP", H: "stH", A: "stA", L: "stL" };
const STATUS_ON: Record<Status, string> = { P: "bg-green-600 border-green-600 text-white", H: "bg-amber-500 border-amber-500 text-white", A: "bg-red-600 border-red-600 text-white", L: "bg-sky-600 border-sky-600 text-white" };
const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const shift = (day: string, n: number) => { const d = new Date(day + "T12:00"); d.setDate(d.getDate() + n); return localDay(d); };
/** Posts to pick from. Stored as the key, shown in the language on screen; anything else is kept as typed. */
const ROLES = { cook: "roleCook", halwai: "roleHalwai", helper: "roleHelper", counter: "roleCounter", waiter: "roleWaiter", cleaner: "roleCleaner", dish: "roleDish", delivery: "roleDelivery", manager: "roleManager" } as const satisfies Record<string, Key>;
const roleName = (r: string | null, t: (k: Key) => string) => (r ? (r in ROLES ? t(ROLES[r as keyof typeof ROLES]) : r) : "");
const wageName = (s: Pick<Staff, "name">) => ({ name: `${s.name} wage`, name_mr: `${s.name} पगार` }); // as the database names the wage item

/** Reads a whole table page by page (Supabase sends at most 1000 rows at a time). */
async function all<T>(q: (from: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await q(rows.length);
    if (error) throw new Error(error.message);
    rows.push(...(data as T[]));
    if ((data?.length ?? 0) < 1000) return rows;
  }
}

/** A photo made small enough to keep in the database: `max` px on the long side, JPEG. */
async function shrink(file: File, max: number) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}

/** The same photo with the ID numbers blacked out for good, and a little around them in case the box is slightly off. */
async function hide(url: string, boxes: Card["boxes"], max: number) {
  const img = new Image(); img.src = url; await img.decode();
  const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas"), x = c.getContext("2d")!;
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  x.drawImage(img, 0, 0, c.width, c.height);
  for (const [top, left, bottom, right] of boxes) {
    const pad = (bottom - top) * 0.2;
    x.fillRect((left - pad) / 1000 * c.width, (top - pad) / 1000 * c.height, (right - left + pad * 2) / 1000 * c.width, (bottom - top + pad * 2) / 1000 * c.height);
  }
  return c.toDataURL("image/jpeg", 0.8);
}

/** A small labelled amount on a person: still to pay (amber), advance (blue), or settled (grey). */
function Owed({ kind, n }: { kind: Key; n: number }) {
  const { t } = useLang();
  const tone = kind === "toPay" ? "bg-amber-50 text-amber-900" : kind === "settled" ? "bg-stone-100 text-stone-600" : "bg-sky-50 text-sky-900";
  return <span className={`rounded-xl px-2.5 py-1 text-right ${tone}`}><span className="block text-xs font-semibold">{t(kind)}</span>{n !== 0 && <b className="text-lg leading-tight">{inr(Math.abs(n))}</b>}</span>;
}

function Face({ s, className = "size-14" }: { s: Pick<Staff, "photo" | "name">; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return s.photo ? <img src={s.photo} alt="" className={`${className} shrink-0 rounded-full object-cover bg-stone-100`} />
    : <span className={`${className} shrink-0 rounded-full bg-tint text-brand grid place-items-center text-xl font-bold`} aria-hidden>{s.name.trim()[0]?.toUpperCase() ?? <UserRound />}</span>;
}

export default function StaffPage() {
  const { t } = useLang();
  const { lock } = useShopApp();
  const today = localDay();
  const [day, setDay] = useState(today);
  const [staff, setStaff] = useState<Staff[] | null>(null);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [pays, setPays] = useState<Expense[]>([]);
  const [err, setErr] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<{ kind: "details" | "pay" | "advance"; s: Staff } | { kind: "new" } | null>(null);
  // One person's own page. Opening it adds a browser history step, so the phone's back button returns to the list.
  const [person, setPerson] = useState<number | null>(null);
  useEffect(() => { const back = () => setPerson(null); addEventListener("popstate", back); return () => removeEventListener("popstate", back); }, []);
  // Closes at once, so a double tap cannot go back twice; and only ever undoes the step openPerson added, so it cannot leave Staff.
  const closePerson = () => { setPerson(null); if (history.state?.person) history.back(); };
  const openPerson = (id: number) => { history.pushState({ person: id }, ""); setPerson(id); scrollTo(0, 0); };

  const load = useCallback(async () => {
    try {
      const people = await all<Staff>((n) => supabase.from("staff").select(COLS).order("id").range(n, n + 999));
      const items = people.map((p) => p.item_id);
      const [m, e] = await Promise.all([
        all<Mark>((n) => supabase.from("attendance").select("staff_id, day, status, extra, in_time, out_time").order("day").range(n, n + 999)), // ponytail: every day ever; read from `since` on if years of it get slow
        items.length ? all<Expense>((n) => supabase.from("expenses").select("id, item_id, name, name_mr, kind, method, amount, day, created_at, removed, advance").in("item_id", items).order("day").range(n, n + 999)) : Promise.resolve([]),
      ]);
      setStaff(people); setMarks(m); setPays(merge(e, pendingExpenses().filter((x) => items.includes(x.item_id)))); setErr("");
    } catch (e) {
      setErr(/fetch|network/i.test((e as Error).message) ? t("needOnline") : (e as Error).message);
    }
  }, [t]);
  useEffect(() => { Promise.resolve().then(load); }, [load]);

  const markOf = (id: number, d: string) => marks.find((m) => m.staff_id === id && m.day === d);
  /** Changes a day's mark (null = clear the day). A time alone marks the day present. Shows at once; put back if the database says no. */
  async function setMark(id: number, d: string, change: Partial<Mark> | null) {
    const before = marks, old = markOf(id, d);
    const next: Mark | null = change && { staff_id: id, day: d, status: "P", extra: 0, in_time: null, out_time: null, ...old, ...change };
    setMarks([...marks.filter((m) => !(m.staff_id === id && m.day === d)), ...(next ? [next] : [])]);
    const { error } = next ? await supabase.from("attendance").upsert(next) : await supabase.from("attendance").delete().eq("staff_id", id).eq("day", d);
    if (error) { setMarks(before); setErr(t("notSaved") + (/fetch|network/i.test(error.message) ? t("noNet") : error.message)); }
  }
  function pay(s: Staff, amount: number, method: Method, d: string, advance: boolean) {
    const row: Expense = { id: crypto.randomUUID(), item_id: s.item_id, ...wageName(s), kind: "buy", method, amount, day: d, created_at: new Date().toISOString(), removed: false, advance };
    saveExpenses([row]); // the same queue as Expenses: kept on this phone until the database has it
    setPays([...pays, row]);
  }

  const q = query.trim().toLowerCase(), found = (s: Staff) => !q || [s.name, s.phone, roleName(s.role, t)].some((x) => x?.toLowerCase().includes(q));
  const shown = staff?.filter((s) => s.active && found(s)) ?? [];
  const working = staff?.filter((s) => s.active) ?? [], left = staff?.filter((s) => !s.active) ?? [];
  const p = person === null ? undefined : staff?.find((x) => x.id === person);
  const here = working.filter((s) => ["P", "H", "L"].includes(markOf(s.id, day)?.status ?? "")).length;
  return (
    <main className={`flex-1 overflow-y-auto p-3 sm:p-5 space-y-3 w-full mx-auto ${p ? "max-w-6xl" : "max-w-3xl"}`}>
      {err && p && <Alert kind="error">{err}</Alert>}
      {p ? <PersonPage s={p} marks={marks.filter((m) => m.staff_id === p.id)} pays={pays.filter((e) => e.item_id === p.item_id && !e.removed)} due={balance(p, marks, pays)} adv={openAdvance(p, pays)} start={day}
        onMark={(d, change) => setMark(p.id, d, change)} onEdit={() => setOpen({ kind: "details", s: p })} onPay={(advance) => setOpen({ kind: advance ? "advance" : "pay", s: p })} onBack={closePerson} /> : <>
      <section className="card p-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-bold">{t("attendanceFor")}</h1>
          <button className="btn btn-primary min-h-11 flex items-center gap-1.5" onClick={() => setOpen({ kind: "new" })}><Plus className="size-5" aria-hidden />{t("staffAdd")}</button>
        </div>
        <div className="flex items-center gap-2">
          <button className="btn min-h-12 px-3" aria-label="‹" onClick={() => setDay(shift(day, -1))}><ChevronLeft className="size-5" aria-hidden /></button>
          <input type="date" className="inp text-center font-semibold" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label={t("onDay")} />
          <button className="btn min-h-12 px-3" aria-label="›" disabled={day >= today} onClick={() => setDay(shift(day, 1))}><ChevronRight className="size-5" aria-hidden /></button>
        </div>
        {staff && working.length > 0 && <p className="text-stone-600">{t("stP")}: <b className="text-stone-900">{here} / {working.length}</b>{day === today && ` · ${t("today")}`}</p>}
      </section>
      {!lock && <Alert kind="error">{t("staffLockHint")} <Link href="/settings" className="underline font-semibold">{t("navSettings")}</Link></Alert>}
      {err && <Alert kind="error">{err}</Alert>}
      {!staff && !err && <p className="p-4 text-stone-500">{t("loading")}</p>}
      {staff && working.length === 0 && <p className="card p-6 text-center text-lg text-stone-600">{t("staffNone")}</p>}
      {working.length > 0 && <input type="search" className="inp" placeholder={t("searchStaff")} aria-label={t("searchStaff")} value={query} onChange={(e) => setQuery(e.target.value)} />}
      {working.length > 0 && shown.length === 0 && <p className="card p-6 text-center text-lg text-stone-600">{t("noStaffFound")} “{query}”</p>}

      {shown.map((s) => {
        const m = markOf(s.id, day), due = balance(s, marks, pays), adv = openAdvance(s, pays);
        return (
          <section key={s.id} className="card p-3 space-y-3">
            <div className="flex items-center gap-3">
              <button className="flex flex-1 min-w-0 items-center gap-3 text-left" onClick={() => openPerson(s.id)}>
                <Face s={s} />
                <span className="min-w-0"><b className="block text-lg leading-tight truncate">{s.name}</b>
                  <span className="text-sm text-stone-600">{s.role && `${roleName(s.role, t)} · `}{inr(dayRate(s))} {t("perDay")} · {inr(monthRate(s))} {t("perMonth")}</span></span>
              </button>
              <span className="shrink-0 flex flex-col items-end gap-1">
                {adv > 0 && <Owed kind="advanceTaken" n={adv} />}
                <Owed kind={due > 0 ? "toPay" : due < 0 ? "extraAdvance" : "settled"} n={due} />
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={t("attendanceFor")}>
              {STATUSES.map((st) => (
                <button key={st} aria-pressed={m?.status === st} onClick={() => setMark(s.id, day, m?.status === st ? null : { status: st })}
                  className={`min-h-12 rounded-xl border-2 text-sm font-bold leading-tight px-1 transition active:scale-95 ${m?.status === st ? STATUS_ON[st] : "border-stone-200 bg-white text-stone-700"}`}>{t(STATUS_KEY[st])}</button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(["in_time", "out_time"] as const).map((k) => m?.[k] ? (
                <label key={k} className="flex items-center gap-2 rounded-xl border border-stone-200 px-3 min-h-12 font-semibold">{t(k === "in_time" ? "inTime" : "outTime")}
                  <input type="time" className="flex-1 min-w-0 bg-transparent text-lg" defaultValue={m[k]!.slice(0, 5)} onBlur={(e) => e.target.value && e.target.value !== m[k]!.slice(0, 5) && setMark(s.id, day, { [k]: e.target.value })} /></label>
              ) : (
                <button key={k} className="btn min-h-12 px-2" disabled={day !== today || (k === "out_time" && !m?.in_time)} onClick={() => setMark(s.id, day, { [k]: new Date().toTimeString().slice(0, 5) })}>{t(k === "in_time" ? "inNow" : "outNow")}</button>
              ))}
            </div>
            <div className="grid grid-cols-[1fr_1fr_auto] gap-1.5">
              <button className="btn min-h-12 px-2" onClick={() => setOpen({ kind: "pay", s })}>{t("payWage")}</button>
              <button className="btn min-h-12 px-2" onClick={() => setOpen({ kind: "advance", s })}>{t("giveAdvance")}</button>
              <button className="btn min-h-12 px-3" aria-label={t("details")} title={t("details")} onClick={() => setOpen({ kind: "details", s })}><Pencil className="size-5" aria-hidden /></button>
            </div>
          </section>
        );
      })}

      {left.length > 0 && (
        <details className="card p-3">
          <summary className="min-h-10 font-semibold text-stone-600 cursor-pointer">{t("leftJob")} ({left.length})</summary>
          <ul className="divide-y divide-stone-200">{left.map((s) => (
            <li key={s.id}><button className="w-full min-h-14 flex items-center gap-3 text-left" onClick={() => openPerson(s.id)}><Face s={s} className="size-10" /><span className="flex-1">{s.name}</span>
              {balance(s, marks, pays) !== 0 && <span className="text-sm">{inr(balance(s, marks, pays))}</span>}</button></li>
          ))}</ul>
        </details>
      )}

      </>}

      {open?.kind === "new" && <DetailsSheet onClose={() => setOpen(null)} onSaved={() => { setOpen(null); load(); }} />}
      {open?.kind === "details" && <DetailsSheet s={open.s} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); load(); }} />}
      {(open?.kind === "pay" || open?.kind === "advance") && <PaySheet s={open.s} advance={open.kind === "advance"} due={balance(open.s, marks, pays)} day={day} onClose={() => setOpen(null)}
        adv={openAdvance(open.s, pays)} onPay={(a, m, d) => { pay(open.s, a, m, d, open.kind === "advance"); setOpen(null); }} />}
    </main>
  );
}

/** Money to a person: their wage, or an advance taken off later wages. Either way an expense on their wage item. */
function PaySheet({ s, advance, due, adv, day: startDay, onClose, onPay }: { s: Staff; advance: boolean; due: number; adv: number; day: string; onClose: () => void; onPay: (amount: number, m: Method, day: string) => void }) {
  const { t } = useLang();
  const [amount, setAmount] = useState(advance || due <= 0 ? "" : String(due));
  const [method, setMethod] = useState<Method>("cash");
  const [day, setDay] = useState(startDay);
  const n = Math.round(+amount);
  return (
    <Modal title={`${t(advance ? "giveAdvance" : "payWage")} · ${s.name}`} onClose={onClose} pic={<Face s={s} className="size-11" />}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (n > 0) onPay(n, method, day); }}>
        <dl className="rounded-xl bg-stone-50 px-3 py-2 space-y-1">
          {adv > 0 && <><div className="flex justify-between"><dt>{t("earnedUnpaid")}</dt><dd className="font-semibold">{inr(due + adv)}</dd></div>
            <div className="flex justify-between text-sky-800"><dt>{t("advanceTaken")}</dt><dd className="font-semibold">− {inr(adv)}</dd></div></>}
          <div className={`flex justify-between text-lg font-bold ${due > 0 ? "text-amber-900" : due < 0 ? "text-sky-900" : ""}`}><dt>{t(due > 0 ? "toPay" : due < 0 ? "extraAdvance" : "settled")}</dt><dd>{due !== 0 && inr(Math.abs(due))}</dd></div>
        </dl>
        <label className="block"><span className="font-bold">{t("amountPaid")}</span>
          <input className="inp text-2xl font-bold" inputMode="numeric" autoFocus value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} /></label>
        {!advance && due > 0 && String(due) !== amount && <button type="button" className="btn w-full" onClick={() => setAmount(String(due))}>{t("payAll")} · {inr(due)}</button>}
        <div className="grid grid-cols-2 gap-2">
          {(["cash", "phonepe"] as Method[]).map((m) => (
            <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)} className={`min-h-12 rounded-xl border-2 font-semibold ${method === m ? "border-brand bg-tint" : "border-stone-300"}`}>{m === "cash" ? t("cash") : "UPI"}</button>
          ))}
        </div>
        <label className="flex items-center gap-3 font-semibold">{t("onDay")}<input type="date" className="inp" value={day} max={localDay()} onChange={(e) => e.target.value && setDay(e.target.value)} /></label>
        <button className="btn btn-primary w-full" disabled={n <= 0}>{t(advance ? "giveAdvance" : "payWage")}{n > 0 && ` · ${inr(n)}`}</button>
      </form>
    </Modal>
  );
}

type Form = Omit<Staff, "id" | "item_id" | "aadhaar_photo" | "pan_photo">;
type Docs = { aadhaar_photo: string | null; pan_photo: string | null };
const EMPTY: Form = { name: "", phone: null, role: null, photo: null, pay_type: "day", rate: 0, joined: null, since: "", aadhaar_last4: null, pan: null, bank: null, emergency: null, notes: null, dob: null, gender: null, address: null, active: true };

/** A person's details. New, or opened from the list (the Aadhaar photo is read only now). */
function DetailsSheet({ s, onClose, onSaved }: { s?: Staff; onClose: () => void; onSaved: () => void }) {
  const { t } = useLang();
  // Only the columns a person can change: never the id or their wage item, which the database keeps.
  const [f, setF] = useState<Form>(() => { const x = { ...EMPTY, since: localDay() }; for (const k of Object.keys(EMPTY) as (keyof Form)[]) if (s && s[k] !== undefined) (x as Record<string, unknown>)[k] = s[k]; return x; });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [docs, setDocs] = useState<Docs | undefined>(s ? undefined : { aadhaar_photo: null, pan_photo: null }); // undefined: not read yet
  const [changed, setChanged] = useState<Partial<Docs>>({});
  useEffect(() => {
    if (!s) return;
    supabase.from("staff").select("aadhaar_photo, pan_photo").eq("id", s.id).single().then(({ data }) => setDocs({ aadhaar_photo: null, pan_photo: null, ...(data as Partial<Docs> | null) }));
  }, [s]);
  const doc = (k: keyof Docs) => (k in changed ? changed[k] : docs?.[k]) ?? null;
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value || null });
  const text = (k: keyof Form, label: Key, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block"><span className="font-bold">{t(label)}</span><input className="inp" value={(f[k] as string | null) ?? ""} onChange={set(k)} {...more} /></label>
  );
  const pick = (max: number, then: (url: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) shrink(file, max).then((url) => { setErr(""); then(url); }, () => setErr(t("photoBad")));
  };
  const [card, setCard] = useState<"reading" | Key | null>(null); // how reading the Aadhaar photo went
  /** Reads the card, fills in the form and keeps the photo with its number hidden. Nothing is saved until Save. */
  async function readCard(url: string) {
    setCard("reading");
    try {
      const { data } = await supabase.auth.getSession();
      const r = await fetch("/api/read-aadhaar", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${data.session?.access_token}` }, body: JSON.stringify({ image: url }) });
      if (r.status === 422) return setCard("cardNot");
      if (!r.ok) return setCard("cardFail");
      const c = (await r.json()) as Card;
      // The card is right about the card's own facts; the name and mobile the shop already uses stay.
      setF((f) => ({ ...f, name: f.name.trim() ? f.name : c.name ?? "", phone: f.phone || c.phone, dob: c.dob ?? f.dob, gender: c.gender ?? f.gender, address: c.address ?? f.address, aadhaar_last4: c.last4 ?? f.aadhaar_last4 }));
      if (c.open && !c.boxes.length) return setCard("cardHide");
      const safe = await hide(url, c.boxes, 1000);
      setChanged((x) => (c.side === "back" && (x.aadhaar_photo ?? docs?.aadhaar_photo) ? x : { ...x, aadhaar_photo: safe })); // the back only adds the address
      setCard(c.side === "front" && !c.address ? "cardBack" : "cardDone");
    } catch { setCard("cardFail"); }
  }
  const docPhoto = (k: keyof Docs, label: Key, hint?: Key) => (
    <div><span className="font-bold">{t(label)}</span>
      {hint && <p className="text-sm text-stone-600">{t(hint)}</p>}
      {docs === undefined ? <p className="text-stone-500">{t("loading")}</p> : (
        <div className="flex items-center gap-3 pt-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {doc(k) && <img src={doc(k)!} alt={t(label)} className="h-24 rounded-lg border border-stone-200" />}
          <label className={`btn flex items-center cursor-pointer ${card === "reading" ? "opacity-50" : ""}`}>{t(doc(k) ? "changePhoto" : "takePhoto")}
            <input type="file" accept="image/*" className="sr-only" disabled={card === "reading"} onChange={k === "aadhaar_photo" ? pick(1600, readCard) : pick(1000, (url) => setChanged((x) => ({ ...x, [k]: url })))} /></label>
        </div>
      )}
      {k === "aadhaar_photo" && card && <p role="status" className={`mt-2 rounded-xl px-3 py-2 font-semibold ${card === "reading" ? "bg-stone-100 animate-pulse" : card === "cardDone" || card === "cardBack" ? "bg-green-50 text-green-900" : "bg-amber-50 text-amber-900"}`}>
        {card === "cardBack" && <>{t("cardDone")} </>}{t(card === "reading" ? "cardReading" : card)}</p>}
    </div>
  );
  const custom = !!f.role && !(f.role in ROLES);
  const [other, setOther] = useState(custom);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const pan = f.pan?.toUpperCase().replace(/\s/g, "") || null;
    if (pan && !panOk(pan)) return setErr(t("panBad"));
    if (f.aadhaar_last4 && !/^\d{4}$/.test(f.aadhaar_last4)) return setErr(t("aadhaarBad"));
    setBusy(true); setErr("");
    const row = { ...f, name: f.name.trim(), role: f.role?.trim() || null, pan, ...changed };
    const { error } = s ? await supabase.from("staff").update(row).eq("id", s.id) : await supabase.from("staff").insert(row);
    setBusy(false);
    if (error) return setErr(t("notSaved") + (/fetch|network/i.test(error.message) ? t("noNet") : error.message));
    onSaved();
  }
  return (
    <Modal title={s ? s.name : t("staffAdd")} onClose={onClose} pic={s && <Face s={f} className="size-11" />}>
      <form className="space-y-3" onSubmit={save}>
        <div className="flex items-center gap-3">
          <Face s={{ ...f, name: f.name || "?" }} className="size-20" />
          <label className="btn flex items-center cursor-pointer">{t(f.photo ? "changePhoto" : "takePhoto")}
            <input type="file" accept="image/*" className="sr-only" onChange={pick(320, (photo) => setF({ ...f, photo }))} /></label>
        </div>
        {!s && docPhoto("aadhaar_photo", "aadhaarPhoto", "aadhaarHint")}
        {text("name", "staffName", { required: true })}
        {text("phone", "staffPhone", { inputMode: "tel", autoComplete: "off" })}
        <label className="block"><span className="font-bold">{t("staffRole")}</span>
          <select className="inp" value={other ? "_other" : f.role ?? ""} onChange={(e) => { const v = e.target.value; setOther(v === "_other"); setF({ ...f, role: v === "_other" || !v ? null : v }); }}>
            <option value="">{t("choose")}</option>
            {Object.entries(ROLES).map(([k, label]) => <option key={k} value={k}>{t(label)}</option>)}
            <option value="_other">{t("roleOther")}</option>
          </select></label>
        {other && <input className="inp" aria-label={t("staffRole")} value={f.role ?? ""} autoFocus={!custom} onChange={(e) => setF({ ...f, role: e.target.value || null })} />}
        <div className="grid grid-cols-2 gap-2">
          {(["day", "month"] as const).map((p) => (
            <button key={p} type="button" aria-pressed={f.pay_type === p} onClick={() => setF({ ...f, pay_type: p, rate: p === "day" ? dayRate(f) : monthRate(f) })} className={`min-h-12 rounded-xl border-2 font-semibold ${f.pay_type === p ? "border-brand bg-tint" : "border-stone-300"}`}>{t(p === "day" ? "payByDay" : "payByMonth")}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {(["day", "month"] as const).map((p) => (
            <label key={p} className="block"><span className="font-bold">{t("wageRate")} {t(p === "day" ? "perDay" : "perMonth")}</span>
              <input className={`inp text-xl font-bold ${f.pay_type === p ? "" : "text-stone-500"}`} inputMode="numeric" required={f.pay_type === p} value={(p === "day" ? dayRate(f) : monthRate(f)) || ""}
                onChange={(e) => { const v = +e.target.value.replace(/\D/g, ""); setF({ ...f, rate: p === f.pay_type ? v : p === "day" ? v * 30 : Math.round(v / 30) }); }} /></label>
          ))}
        </div>
        <p className="text-sm text-stone-600">{t("monthIs30")}</p>
        <div className="grid grid-cols-2 gap-2">
          {text("joined", "joined", { type: "date" })}
          <label className="block"><span className="font-bold">{t("since")}</span><input type="date" className="inp" required value={f.since} onChange={(e) => e.target.value && setF({ ...f, since: e.target.value })} /></label>
        </div>
        <p className="text-sm text-stone-600">{t("sinceHint")}</p>

        <fieldset className="rounded-2xl border border-stone-300 p-3 space-y-3">
          <legend className="px-1 font-bold">{t("idCards")}</legend>
          {text("aadhaar_last4", "aadhaarLast4", { inputMode: "numeric", maxLength: 4, autoComplete: "off" })}
          {s && docPhoto("aadhaar_photo", "aadhaarPhoto", "aadhaarHint")}
          <div className="grid grid-cols-2 gap-2">
            {text("dob", "dob", { type: "date" })}
            <label className="block"><span className="font-bold">{t("gender")}</span>
              <select className="inp" value={f.gender ?? ""} onChange={(e) => setF({ ...f, gender: (e.target.value || null) as Form["gender"] })}>
                <option value="">{t("choose")}</option><option value="F">{t("genderF")}</option><option value="M">{t("genderM")}</option><option value="O">{t("genderO")}</option>
              </select></label>
          </div>
          <label className="block"><span className="font-bold">{t("homeAddress")}</span><textarea className="inp py-2" rows={3} value={f.address ?? ""} onChange={set("address")} /></label>
          {text("pan", "pan", { autoCapitalize: "characters", maxLength: 10, autoComplete: "off" })}
          {docPhoto("pan_photo", "panPhoto")}
          {text("bank", "bank", { autoComplete: "off" })}
        </fieldset>
        {text("emergency", "emergency")}
        <label className="block"><span className="font-bold">{t("notes")}</span><textarea className="inp py-2" rows={2} value={f.notes ?? ""} onChange={set("notes")} /></label>
        {s && <button type="button" role="switch" aria-checked={f.active} onClick={() => setF({ ...f, active: !f.active })} className="w-full min-h-14 rounded-xl border border-stone-300 px-3 flex items-center gap-3 text-left font-semibold">
          <span className="flex-1">{t("stillWorks")}</span><Switch on={f.active} /></button>}
        {err && <Alert kind="error">{err}</Alert>}
        <button className="btn btn-primary w-full" disabled={busy || card === "reading" || !f.name.trim()}>{t("save")}</button>
      </form>
    </Modal>
  );
}

/** One person's own page: who they are, their papers, this month and last month side by side, the total since pay was counted, a calendar to mark any day, and every payment. */
function PersonPage({ s, marks, pays, due, adv, start, onMark, onEdit, onPay, onBack }: { s: Staff; marks: Mark[]; pays: Expense[]; due: number; adv: number; start: string; onMark: (day: string, change: Partial<Mark> | null) => void; onEdit: () => void; onPay: (advance: boolean) => void; onBack: () => void }) {
  const { lang, t } = useLang();
  const today = localDay(), loc = lang === "mr" ? "mr-IN" : "en-IN";
  const [month, setMonth] = useState(start.slice(0, 7));
  const [picked, setPicked] = useState(start);
  const [docs, setDocs] = useState<{ aadhaar_photo?: string | null; pan_photo?: string | null }>({});
  const [big, setBig] = useState<string | null>(null);
  useEffect(() => { supabase.from("staff").select("aadhaar_photo, pan_photo").eq("id", s.id).single().then(({ data }) => setDocs({ aadhaar_photo: null, pan_photo: null, ...data })); }, [s]);
  const span = (ym: string) => { const d = new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate(); return [`${ym}-01`, `${ym}-${String(d).padStart(2, "0")}`, d] as const; };
  const monthOf = (k: number, from = today.slice(0, 7)) => { const d = new Date(from + "-01T12:00"); d.setMonth(d.getMonth() + k); return localDay(d).slice(0, 7); };
  const nameOf = (ym: string) => new Date(ym + "-01T12:00").toLocaleDateString(loc, { month: "long", year: "numeric" });
  const date = (d: string | null) => (d ? new Date(d + "T12:00").toLocaleDateString(loc, { day: "numeric", month: "short", year: "numeric" }) : "–");
  const hm = (min: number) => `${Math.floor(min / 60)} ${t("hrs")}${min % 60 ? ` ${min % 60} ${t("mins")}` : ""}`;
  /** One period's figures. */
  const sum = (a: string, b: string) => {
    const ms = marks.filter((m) => m.day >= a && m.day <= b);
    return { n: count(ms), min: ms.reduce((x, m) => x + minutes(m), 0), got: earned(s, ms), gave: paid(s, pays, a, b, false), lent: paid(s, pays, a, b, true) };
  };
  const cur = span(monthOf(0)), prev = span(monthOf(-1));
  const cols = [[t("thisMonth"), sum(cur[0], cur[1])], [t("lastMonth"), sum(prev[0], prev[1])]] as const;
  const total = sum(s.since, today);
  const [a, b, days] = span(month), shown = sum(a, b), label = nameOf(month);
  const pm = marks.find((m) => m.day === picked);
  const lines = [`*${t("paySlip")}* · ${label}`, s.name, `${t("wageRate")} ${inr(dayRate(s))} ${t("perDay")} · ${inr(monthRate(s))} ${t("perMonth")}`,
    `${t("stP")} ${shown.n.P} · ${t("stH")} ${shown.n.H} · ${t("stL")} ${shown.n.L} · ${t("stA")} ${shown.n.A}`, ...(shown.min ? [`${t("hoursWord")}: ${hm(shown.min)}`] : []),
    `${t("earnedMonth")}: ${inr(shown.got)}`, `${t("paidMonth")}: ${inr(shown.gave)}`, ...(shown.lent ? [`${t("advanceMonth")}: ${inr(shown.lent)}`] : []), ...(adv ? [`${t("advanceTaken")}: ${inr(adv)}`] : []),
    `${t(due > 0 ? "toPay" : due < 0 ? "extraAdvance" : "settled")}${due !== 0 ? `: ${inr(Math.abs(due))}` : ""}`];
  function print() {
    const title = `${t("paySlip")} ${s.name} ${label}`;
    const html = `<pre style="font:16px/1.6 sans-serif;white-space:pre-wrap">${lines.join("\n").replace(/\*/g, "").replace(/[<&]/g, (c) => (c === "<" ? "&lt;" : "&amp;"))}</pre>`;
    if (native()) return native()!.paper(title, html);
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.title = title;
    w.document.body.innerHTML = html;
    w.print();
  }
  const rows: [Key, (x: ReturnType<typeof sum>) => React.ReactNode][] = [
    ["stP", (x) => x.n.P], ["stH", (x) => x.n.H], ["stL", (x) => x.n.L], ["stA", (x) => x.n.A], ["hoursWord", (x) => (x.min ? hm(x.min) : "–")],
    ["earnedWord", (x) => <b>{inr(x.got)}</b>], ["wagesPaid", (x) => inr(x.gave)], ["advanceWord", (x) => inr(x.lent)]];
  const lead = (new Date(a + "T12:00").getDay() + 6) % 7; // Monday first
  const time = (k: "in_time" | "out_time") => (
    <label className="flex-1 block text-sm font-semibold">{t(k === "in_time" ? "inTime" : "outTime")}
      <input key={picked + k} type="time" className="inp min-h-11" defaultValue={pm?.[k]?.slice(0, 5) ?? ""} onBlur={(e) => { const v = e.target.value || null; if (v !== (pm?.[k]?.slice(0, 5) ?? null)) onMark(picked, { [k]: v }); }} />
    </label>
  );
  const tel = (n: string | null) => n && /\d{6}/.test(n.replace(/\D/g, "")) ? <a className="text-brand underline" href={`tel:${n.replace(/[^\d+]/g, "")}`}>{n}</a> : n || "–";
  const facts: [Key, React.ReactNode][] = [
    ["staffPhone", tel(s.phone)], ["staffRole", roleName(s.role, t) || "–"],
    ["wageRate", `${inr(dayRate(s))} ${t("perDay")} · ${inr(monthRate(s))} ${t("perMonth")}`], ["countPayBy", t(s.pay_type === "day" ? "payByDay" : "payByMonth")],
    ["joined", date(s.joined)], ["since", date(s.since)],
    ["dob", date(s.dob)], ["gender", s.gender ? t(({ M: "genderM", F: "genderF", O: "genderO" } as const)[s.gender]) : "–"], ["homeAddress", s.address || "–"],
    ["aadhaarLast4", s.aadhaar_last4 ? `XXXX XXXX ${s.aadhaar_last4}` : "–"], ["pan", s.pan || "–"], ["bank", s.bank || "–"],
    ["emergency", tel(s.emergency)], ["notes", s.notes || "–"]];
  const card = "card p-3 sm:p-4 space-y-3";
  return (
    <div className="space-y-3">
      <button className="btn min-h-12 px-4 flex items-center gap-2 font-semibold" onClick={onBack}><ArrowLeft className="size-5" aria-hidden />{t("back")}</button>
      <div className="grid gap-3 lg:grid-cols-[22rem_1fr] items-start">
        <section className={card}>
          <div className="flex flex-col items-center text-center gap-2">
            <Face s={s} className="size-28 text-4xl" />
            <h1 className="text-2xl font-bold">{s.name}</h1>
            {!s.active && <span className="rounded-full bg-stone-200 px-3 py-0.5 text-sm font-semibold">{t("leftJob")}</span>}
            <div className="flex flex-wrap justify-center gap-2">
              {adv > 0 && <Owed kind="advanceTaken" n={adv} />}
              <Owed kind={due > 0 ? "toPay" : due < 0 ? "extraAdvance" : "settled"} n={due} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button className="btn min-h-12 px-2" onClick={() => onPay(false)}>{t("payWage")}</button>
            <button className="btn min-h-12 px-2" onClick={() => onPay(true)}>{t("giveAdvance")}</button>
            {s.phone && <a className="btn min-h-12 px-2 flex items-center justify-center gap-1.5" href={`tel:${s.phone.replace(/[^\d+]/g, "")}`}><Phone className="size-4" aria-hidden />{s.phone}</a>}
            <button className={`btn min-h-12 px-2 flex items-center justify-center gap-1.5 ${s.phone ? "" : "col-span-2"}`} onClick={onEdit}><Pencil className="size-4" aria-hidden />{t("editDetails")}</button>
          </div>
          <dl className="divide-y divide-stone-200">
            {facts.map(([k, v]) => <div key={k} className="py-2 grid grid-cols-[8rem_1fr] gap-2"><dt className="text-sm text-stone-600">{t(k)}</dt><dd className="font-semibold break-words whitespace-pre-wrap">{v}</dd></div>)}
          </dl>
          <div className="grid grid-cols-2 gap-2">
            {(["aadhaar_photo", "pan_photo"] as const).map((k) => (
              <figure key={k} className="space-y-1"><figcaption className="text-sm text-stone-600">{t(k === "aadhaar_photo" ? "aadhaarPhoto" : "panPhoto")}</figcaption>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {docs[k] ? <button className="block w-full" onClick={() => setBig(docs[k]!)}><img src={docs[k]!} alt={t(k === "aadhaar_photo" ? "aadhaarPhoto" : "panPhoto")} className="w-full h-24 object-cover rounded-lg border border-stone-200" /></button>
                  : <p className="h-24 rounded-lg bg-stone-100 grid place-items-center text-stone-400">{k in docs ? "–" : t("loading")}</p>}
              </figure>
            ))}
          </div>
        </section>

        <div className="space-y-3 min-w-0">
          <section className={card}>
            <table className="w-full text-right tabular-nums">
              <thead><tr className="text-sm text-stone-600"><th /><th className="font-semibold px-1">{cols[0][0]}</th><th className="font-semibold px-1">{cols[1][0]}</th><th className="font-semibold pl-1">{t("fromStart")}</th></tr></thead>
              <tbody className="[&>tr>*]:py-2 [&>tr]:border-t [&>tr]:border-stone-200">
                {rows.map(([k, f]) => <tr key={k}><th className="text-left font-normal text-stone-700">{t(k)}</th><td className="px-1">{f(cols[0][1])}</td><td className="px-1">{f(cols[1][1])}</td><td className="pl-1 bg-stone-50">{f(total)}</td></tr>)}
              </tbody>
            </table>
          </section>

          <section className={card}>
            <div className="flex items-center justify-between gap-2">
              <button className="btn min-h-11 px-3" aria-label="‹" onClick={() => setMonth(monthOf(-1, month))}><ChevronLeft className="size-5" aria-hidden /></button>
              <b className="text-lg">{label}</b>
              <button className="btn min-h-11 px-3" aria-label="›" disabled={b >= today} onClick={() => setMonth(monthOf(1, month))}><ChevronRight className="size-5" aria-hidden /></button>
            </div>
            <p className="text-sm text-stone-600">{t("tapDay")}</p>
            <div className="grid gap-3 md:grid-cols-[1fr_16rem] items-start">
              <div className="grid grid-cols-7 gap-1 text-center">
                {Array.from({ length: 7 }, (_, i) => <span key={i} className="text-xs font-semibold text-stone-500">{new Date(2026, 0, 5 + i).toLocaleDateString(loc, { weekday: "narrow" })}</span>)}
                {Array.from({ length: lead }, (_, i) => <span key={"x" + i} />)}
                {Array.from({ length: days }, (_, i) => {
                  const d = `${month}-${String(i + 1).padStart(2, "0")}`, m = marks.find((x) => x.day === d);
                  return (
                    <button key={d} disabled={d > today} aria-pressed={picked === d} aria-label={`${i + 1} ${m ? t(STATUS_KEY[m.status]) : t("notMarked")}`} onClick={() => setPicked(d)}
                      className={`h-12 rounded-lg flex flex-col items-center justify-center text-sm font-semibold disabled:opacity-30 ${picked === d ? "ring-2 ring-brand" : ""} ${m ? STATUS_ON[m.status] : "bg-stone-100"}`}>
                      {i + 1}{m && minutes(m) > 0 ? <span className="text-[10px] leading-none">{Math.round(minutes(m) / 6) / 10}h</span> : m?.extra ? <span className="text-[10px] leading-none">{m.extra > 0 ? "+" : ""}{m.extra}</span> : null}
                    </button>
                  );
                })}
              </div>
              <div className="rounded-xl border border-stone-200 p-2 space-y-2">
                <b>{new Date(picked + "T12:00").toLocaleDateString(loc, { day: "numeric", month: "long" })}{pm && minutes(pm) > 0 && <span className="font-normal text-stone-600"> · {hm(minutes(pm))}</span>}</b>
                <div className="grid grid-cols-2 gap-1.5">
                  {STATUSES.map((st) => (
                    <button key={st} aria-pressed={pm?.status === st} onClick={() => onMark(picked, pm?.status === st ? null : { status: st })}
                      className={`min-h-11 rounded-xl border-2 text-sm font-bold leading-tight px-1 ${pm?.status === st ? STATUS_ON[st] : "border-stone-200"}`}>{t(STATUS_KEY[st])}</button>
                  ))}
                </div>
                <div className="flex gap-2">{time("in_time")}{time("out_time")}</div>
                {pm && <label className="flex items-center gap-2 text-sm font-semibold">{t("extraDay")}
                  <input key={picked} className="inp min-h-11 w-24" inputMode="numeric" defaultValue={pm.extra || ""} onBlur={(e) => { const v = Math.round(+e.target.value.replace(/[^\d-]/g, "")) || 0; if (v !== pm.extra) onMark(picked, { extra: v }); }} /></label>}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <a className="btn flex items-center justify-center text-center text-green-700" target="_blank" rel="noreferrer"
                href={`https://wa.me/${s.phone ? "91" + s.phone.replace(/\D/g, "").slice(-10) : ""}?text=${encodeURIComponent(lines.join("\n"))}`}>{t("sendSlip")}</a>
              <button className="btn flex items-center justify-center gap-1.5" onClick={print}><Printer className="size-5" aria-hidden />{t("printSlip")}</button>
            </div>
          </section>

          <section className={card}>
            <h2 className="text-lg font-bold">{t("allPayments")}</h2>
            {pays.length === 0 ? <p className="text-stone-500">{t("noPayments")}</p> : (
              <ul className="divide-y divide-stone-200">
                {pays.map((e) => (
                  <li key={e.id} className="py-2 flex items-center gap-3">
                    <span className="flex-1">{date(e.day)} <span className="text-sm text-stone-600">· {e.method === "phonepe" ? "UPI" : t("cash")}</span>
                      {e.advance && <span className="block text-sm text-sky-700">{t("advanceGiven")}</span>}</span>
                    <b className="tabular-nums">{inr(e.amount)}</b>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
      {big && (
        <div className="fixed inset-0 z-20 bg-stone-900/80 grid place-items-center p-3" onClick={() => setBig(null)} role="dialog" aria-modal="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={big} alt="" className="max-h-full max-w-full rounded-xl" />
        </div>
      )}
    </div>
  );
}
