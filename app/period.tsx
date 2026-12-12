"use client";
import { useEffect, useState } from "react";
import { localDay } from "@/lib/db";
import { useLang, type Key, type Lang } from "@/lib/i18n";

export type Mode = "day" | "week" | "month" | "year" | "range";
const LEN = { day: 10, week: 10, month: 7, year: 4, range: 10 };
const NAME: Record<Mode, Key> = { day: "modeDay", week: "modeWeek", month: "modeMonth", year: "modeYear", range: "modeRange" };

/** Moves a yyyy-mm-dd / yyyy-mm / yyyy value by n days / months / years. */
export const shift = (v: string, n: number) => {
  const [y, m, d] = v.split("-").map(Number);
  return d ? localDay(new Date(y, m - 1, d + n)) : m ? localDay(new Date(y, m - 1 + n, 1)).slice(0, 7) : String(y + n);
};
/** Monday of the week a day is in: weeks run Monday to Sunday. */
const monday = (day: string) => shift(day, -((new Date(`${day}T00:00:00`).getDay() + 6) % 7));
/** "Sat, 12 Dec", "December 2026" or "2026", in the chosen language. */
export const periodLabel = (p: string, lang: Lang) => (p.length === 4 ? p
  : new Date(`${p.length === 7 ? `${p}-01` : p}T00:00:00`).toLocaleDateString(lang === "mr" ? "mr-IN-u-nu-latn" : "en-IN",
    p.length === 7 ? { month: "long", year: "numeric" } : { weekday: "short", day: "numeric", month: "short", ...(p.slice(0, 4) !== localDay().slice(0, 4) && { year: "numeric" }) }));

const weekLabel = (a: string, b: string, lang: Lang) =>
  new Intl.DateTimeFormat(lang === "mr" ? "mr-IN-u-nu-latn" : "en-IN", { day: "numeric", month: "short" }).formatRange(new Date(`${a}T00:00:00`), new Date(`${b}T00:00:00`));

/** The day, week, month, year or from–to dates a page shows. `a`–`b` are its first and last day. */
export function usePeriod() {
  const today = localDay();
  const [mode, setMode] = useState<Mode>("day");
  const [date, setDate] = useState(today); // any day inside the chosen month / year
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);
  useEffect(() => { // left open overnight: a page showing today moves on to the new day
    const timer = setInterval(() => { const d = localDay(); if (d !== today && date === today) setDate(d); }, 20_000);
    return () => clearInterval(timer);
  }, [today, date]);
  const value = mode === "week" ? monday(date) : date.slice(0, LEN[mode]);
  const step = mode === "week" ? 7 : 1;
  /** Goes to a day, week, month or year; inside the current one it stays on today. */
  const go = (v: string) => setDate(today.startsWith(v) || (mode === "week" && monday(v) === monday(today)) ? today : v + "-01-01".slice(v.length - 4));
  const open = (v: string) => { setDate(today.startsWith(v) ? today : v + "-01-01".slice(v.length - 4)); setMode(v.length === 7 ? "month" : v.length === 4 ? "year" : "day"); };
  const [a, b] = mode === "range" ? (from <= to ? [from, to] : [to, from])
    : mode === "day" ? [date, date] : mode === "week" ? [value, shift(value, 6)] : mode === "year" ? [`${value}-01-01`, `${value}-12-31`] : [`${value}-01`, shift(`${shift(value, 1)}-01`, -1)];
  return { today, mode, setMode, date, value, step, go, open, a, b, from, setFrom, to, setTo };
}

/** Day / Week / Month / Year drop-down, then ‹ the date › . Tapping the date opens the phone's own picker. */
export function PeriodPicker({ p, range = false }: { p: ReturnType<typeof usePeriod>; range?: boolean }) {
  const { lang, t } = useLang();
  const now = p.today.slice(0, 4);
  const years = Array.from({ length: 6 }, (_, i) => String(+now - i));
  const cover = "absolute inset-0 size-full opacity-0 cursor-pointer";
  return (
    <div className="space-y-2">
      <div className="flex gap-1.5 items-center">
        <span className={`relative ${p.mode === "range" ? "flex-1" : "w-27 sm:w-36"} shrink-0`}>
          <select className="inp appearance-none pl-3 pr-8 font-bold text-[#a3330f] bg-orange-50 border-orange-300 cursor-pointer" aria-label={t("period")} value={p.mode} onChange={(e) => p.setMode(e.target.value as Mode)}>
            {(["day", "week", "month", "year", ...(range ? ["range"] : [])] as Mode[]).map((m) => <option key={m} value={m}>{t(NAME[m])}</option>)}
          </select>
          <svg viewBox="0 0 24 24" className="size-5 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-[#a3330f]" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 9l6 6 6-6" /></svg>
        </span>
        {p.mode !== "range" && <>
          <button className="round w-11" aria-label={t("prevPeriod")} onClick={() => p.go(shift(p.value, -p.step))}>‹</button>
          <label className="relative flex-1 min-w-0 h-12 rounded-xl border border-stone-300 bg-white grid place-items-center px-1 text-center font-bold leading-tight focus-within:ring-2 focus-within:ring-orange-300">
            <span aria-hidden>{p.mode === "day" && p.value === p.today ? `${t("today")}, ${periodLabel(p.value, lang).split(", ").pop()}` : p.mode === "week" ? weekLabel(p.a, p.b, lang) : periodLabel(p.value, lang)}</span>
            {p.mode === "year"
              ? <select className={cover} aria-label={t("modeYear")} value={p.value} onChange={(e) => p.go(e.target.value)}>{(years.includes(p.value) ? years : [...years, p.value]).map((y) => <option key={y}>{y}</option>)}</select>
              : <input className={cover} aria-label={t(NAME[p.mode])} type={p.mode === "month" ? "month" : "date"} value={p.mode === "week" ? p.date : p.value} max={p.today.slice(0, LEN[p.mode])}
                  onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* the browser opens its own */ } }} onChange={(e) => e.target.value && p.go(e.target.value)} />}
          </label>
          <button className="round w-11" aria-label={t("nextPeriod")} disabled={shift(p.value, p.step) > p.today.slice(0, p.value.length)} onClick={() => p.go(shift(p.value, p.step))}>›</button>
        </>}
      </div>
      {p.mode === "range" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="font-semibold">{t("dateFrom")}<input className="inp px-2" type="date" value={p.from} max={p.today} onChange={(e) => e.target.value && p.setFrom(e.target.value)} /></label>
          <label className="font-semibold">{t("dateTo")}<input className="inp px-2" type="date" value={p.to} max={p.today} onChange={(e) => e.target.value && p.setTo(e.target.value)} /></label>
        </div>
      )}
    </div>
  );
}
