import type { Line } from "./bill";

export type Shape = "square" | "rect" | "circle";
/** A table as set up in Settings. seats: chairs around it (any number). */
export type Table = { name: string; seats: number; shape: Shape };
/** A dine-in order still running at a table. part A, B, C… = different customers at the same table. */
export type OpenOrder = { id: string; table_name: string; part: string; name?: string | null; items: Line[]; created_at?: string };

/** The next free letter at a table: A, then B… (a paid one's letter is used again). */
export function nextPart(orders: OpenOrder[], table: string) {
  const used = new Set(orders.filter((o) => o.table_name === table).map((o) => o.part));
  for (let i = 0; ; i++) {
    const p = i < 26 ? String.fromCharCode(65 + i) : `A${i - 25}`;
    if (!used.has(p)) return p;
  }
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
  eq(chairSpots(3, "rect").map((p) => [Math.round(p.x), p.y]), [[33, 0], [67, 0], [50, 100]]);
  console.log("ok");
}
