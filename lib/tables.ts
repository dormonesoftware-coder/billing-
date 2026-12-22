import type { Line } from "./bill";

export type Shape = "square" | "rect" | "circle";
/** A table as set up in Settings. seats: most people it takes; 0 = no limit. */
export type Table = { name: string; seats: number; shape: Shape };
/** A dine-in order still running at a table. part A, B, C… = different customers at the same table. */
export type OpenOrder = { id: string; table_name: string; part: string; name?: string | null; guests?: number; items: Line[]; created_at?: string };

/** One shirt colour per party at a table: A blue, B yellow, C green, D purple, E red, F teal, G pink, H orange, then again. */
export const COLOURS = 8;
export const partyColour = (part: string) => (part ? (part.charCodeAt(0) - 65) % COLOURS : 0);
const here = (orders: OpenOrder[], table: string) => orders.filter((o) => o.table_name === table);
export const peopleAt = (orders: OpenOrder[], table: string) => here(orders, table).reduce((n, o) => n + Math.max(1, o.guests ?? 1), 0);
/** Places still free at a table; Infinity when it has no limit. */
export const placesLeft = (t: Table, orders: OpenOrder[]) => (t.seats > 0 ? Math.max(0, t.seats - peopleAt(orders, t.name)) : Infinity);
/** Who sits where, seat by seat: the party's colour, or -1 for an empty place. Families sit together.
 *  No limit: at least 4 places are drawn, more as people come. At most `max` drawn; the rest are `extra`. */
export function seating(t: Table, orders: OpenOrder[], max = 12) {
  const people = here(orders, t.name).flatMap((o) => Array<number>(Math.max(1, o.guests ?? 1)).fill(partyColour(o.part)));
  const n = Math.min(max, t.seats > 0 ? Math.max(t.seats, people.length) : Math.max(4, people.length));
  return { seats: Array.from({ length: n }, (_, i) => people[i] ?? -1), extra: Math.max(0, people.length - n) };
}

/** The next free letter at a table: A, then B… (a paid one's letter is used again). */
export function nextPart(orders: OpenOrder[], table: string) {
  const used = new Set(orders.filter((o) => o.table_name === table).map((o) => o.part));
  for (let i = 0; ; i++) {
    const p = i < 26 ? String.fromCharCode(65 + i) : `A${i - 25}`;
    if (!used.has(p)) return p;
  }
}

/** What was added to a table order since it was opened: per item, how much more, and whether it is a new item. */
export function addedSince(before: Line[], now: Line[]) {
  const sum = (ls: Line[]) => ls.reduce((m, l) => m.set(l.product_id, (m.get(l.product_id) ?? 0) + Number(l.qty)), new Map<number, number>());
  const was = sum(before), out: { line: Line; qty: number; fresh: boolean }[] = [];
  for (const [id, q] of sum(now)) {
    const old = was.get(id) ?? 0;
    if (q > old) out.push({ line: [...now].reverse().find((l) => l.product_id === id)!, qty: q - old, fresh: !was.has(id) });
  }
  return out;
}

/** What the bill and screens say: "4-B · Ramesh" (no letter in pay-first mode). */
export const tableLabel = (table: string, part?: string, name?: string | null) =>
  `${table}${part ? `-${part}` : ""}${name ? ` · ${name.trim().slice(0, 14)}` : ""}`;

/** Where each chair goes around a table drawn in a w × h box, as % of the box. At most `max` drawn. */
export function chairSpots(seats: number, shape: Shape, max = 12): { x: number; y: number }[] {
  const n = Math.min(Math.max(0, Math.floor(seats)), max);
  if (shape === "rect") { // along the two long sides
    const top = Math.ceil(n / 2), row = (k: number, y: number) => Array.from({ length: k }, (_, i) => ({ x: ((i + 1) * 100) / (k + 1), y }));
    return [...row(top, 0), ...row(n - top, 100)];
  }
  return Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n - Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
    const k = shape === "circle" ? 1 : 1 / Math.max(Math.abs(c), Math.abs(s)); // out to the square's edge
    return { x: 50 + 50 * Math.min(1, Math.abs(c * k)) * Math.sign(c), y: 50 + 50 * Math.min(1, Math.abs(s * k)) * Math.sign(s) };
  });
}

// Self-check: node --experimental-strip-types lib/tables.ts
if (typeof process !== "undefined" && process.argv[1]?.endsWith("tables.ts")) {
  const o = (table_name: string, part: string): OpenOrder => ({ id: part, table_name, part, items: [] });
  const eq = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} != ${JSON.stringify(b)}`); };
  eq(nextPart([], "4"), "A");
  eq(nextPart([o("4", "A"), o("5", "B")], "4"), "B");
  eq(nextPart([o("4", "B")], "4"), "A");
  eq(tableLabel("4", "B", "  Ramesh "), "4-B · Ramesh");
  eq(tableLabel("4"), "4");
  eq(chairSpots(4, "square").map((p) => [Math.round(p.x), Math.round(p.y)]), [[50, 0], [100, 50], [50, 100], [0, 50]]);
  eq(chairSpots(100, "circle").length, 12);
  eq(chairSpots(0, "rect").length, 0);
  const T: Table = { name: "4", seats: 4, shape: "square" }, g = (part: string, guests: number): OpenOrder => ({ ...o("4", part), guests });
  eq(seating(T, [g("A", 2), g("B", 1)]).seats, [0, 0, 1, -1]);
  eq(placesLeft(T, [g("A", 2), g("B", 1)]), 1);
  eq(placesLeft({ ...T, seats: 0 }, [g("A", 30)]), Infinity);
  eq(seating({ ...T, seats: 0 }, []).seats.length, 4);
  eq(seating({ ...T, seats: 0 }, [g("A", 20)]), { seats: Array(12).fill(0), extra: 8 });
  eq(partyColour("I"), 0);
  const L = (product_id: number, qty: number) => ({ product_id, name: String(product_id), unit: "plate" as const, qty, rate: 10, amount: 10 * qty });
  eq(addedSince([L(1, 2)], [L(1, 3), L(2, 1)]).map((a) => [a.line.product_id, a.qty, a.fresh]), [[1, 1, false], [2, 1, true]]);
  eq(addedSince([L(1, 2), L(2, 1)], [L(1, 1)]), []);
  eq(chairSpots(3, "rect").map((p) => [Math.round(p.x), p.y]), [[33, 0], [67, 0], [50, 100]]);
  console.log("ok");
}
