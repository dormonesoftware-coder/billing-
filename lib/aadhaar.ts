/** What is taken from a photo of an Aadhaar card. Never the full number: only its last 4 digits. */
export type Card = {
  side: "front" | "back" | "both"; name: string | null; dob: string | null; gender: "M" | "F" | "O" | null; phone: string | null;
  address: string | null; last4: string | null;
  /** The card shows all 12 digits (or the 16-digit VID), not a masked number. */
  open: boolean;
  /** Where those numbers are: [top, left, bottom, right], 0–1000 of the photo. */
  boxes: [number, number, number, number][];
};

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : null);
/** Long runs of digits are ID numbers; they must not slip into a text field. */
const noId = (v: string | null) => v?.replace(/\d(?:[ -]?\d){11,15}/g, "").replace(/\s+/g, " ").trim() || null;

/** "14/08/1990" → "1990-08-14". Only a real, past date; a year alone is not enough. */
export function isoDate(v: unknown) {
  const m = typeof v === "string" && v.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`, d = new Date(iso + "T00:00:00Z");
  return !isNaN(+d) && d.toISOString().slice(0, 10) === iso && +d < Date.now() && +m[3] > 1900 ? iso : null;
}

/** Checks what the reader sent back; anything odd is dropped. null = not an Aadhaar card. */
export function cleanCard(x: Record<string, unknown>): Card | null {
  if (x?.is_aadhaar !== true) return null;
  const phone = typeof x.phone === "string" ? x.phone.replace(/\D/g, "").slice(-10) : "";
  const last4 = typeof x.last4 === "string" ? x.last4.replace(/\s/g, "") : "";
  const boxes = (Array.isArray(x.number_boxes) ? x.number_boxes : []).filter((b): b is Card["boxes"][number] =>
    Array.isArray(b) && b.length === 4 && b.every((n) => typeof n === "number" && n >= 0 && n <= 1000) && b[2] > b[0] && b[3] > b[1]);
  return {
    side: x.side === "back" || x.side === "both" ? x.side : "front",
    name: noId(str(x.name, 80)), dob: isoDate(x.dob), gender: x.gender === "M" || x.gender === "F" || x.gender === "O" ? x.gender : null,
    phone: /^[6-9]\d{9}$/.test(phone) ? phone : null, address: noId(str(x.address, 300)), last4: /^\d{4}$/.test(last4) ? last4 : null,
    open: x.full_number_visible !== false, boxes,
  };
}

// Self-check: node --experimental-strip-types lib/aadhaar.ts
// @ts-expect-error -- import.meta.main exists in Node 24+; harmless in the browser bundle
if (import.meta.main) {
  console.assert(isoDate("14/08/1990") === "1990-08-14" && isoDate("31/02/1990") === null && isoDate("1990") === null && isoDate("01/01/2999") === null, "dates");
  console.assert(cleanCard({ is_aadhaar: false }) === null, "not a card");
  const c = cleanCard({ is_aadhaar: true, side: "front", name: "Test  Person", last4: "999 9", phone: "+91 98765 43210", gender: "X", address: "At Post 9999 8888 7777 Pune 411001", number_boxes: [[1, 2, 3, 4], [5, 5, 1, 9], [0, 0, 2000, 1]] })!;
  console.assert(c.name === "Test Person" && c.last4 === "9999" && c.phone === "9876543210" && c.gender === null, "fields");
  console.assert(c.address === "At Post Pune 411001", "no full number in the address");
  console.assert(c.boxes.length === 1 && c.open, "bad boxes dropped; unsure counts as showing the number");
  console.assert(cleanCard({ is_aadhaar: true, last4: "999988887777" })!.last4 === null, "a full number is refused");
  console.log("ok");
}
