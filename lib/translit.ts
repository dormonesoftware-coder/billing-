// Writes an item name in the other script: "kaju katli" <-> "काजू कतली". Sound-alike spelling, not translation.
// Uses Google's free typing/romanising endpoints (no key); only the item name is sent.

/** English letters -> Marathi spellings, best first. [] when offline. */
export async function toMarathi(text: string): Promise<string[]> {
  try {
    const r = await fetch(`https://inputtools.google.com/request?itc=mr-t-i0-und&num=5&text=${encodeURIComponent(text.trim())}`);
    const j = await r.json();
    return j[0] === "SUCCESS" ? (j[1]?.[0]?.[1] ?? []) : [];
  } catch { return []; }
}

/** Marathi -> English letters, word by word; falls back to the rules below when offline or unknown. */
export async function toEnglish(text: string): Promise<string> {
  const words = await Promise.all(text.trim().split(/\s+/).map(async (w) => {
    try {
      const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=mr&tl=en&dt=rm&q=${encodeURIComponent(w)}`);
      return (await r.json())?.[0]?.[0]?.[3] || roman(w);
    } catch { return roman(w); }
  }));
  return words.map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

const C: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n", च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n", ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n",
  त: "t", थ: "th", द: "d", ध: "dh", न: "n", प: "p", फ: "f", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l", ळ: "l", व: "v",
  श: "sh", ष: "sh", स: "s", ह: "h",
};
const V: Record<string, string> = { अ: "a", आ: "a", इ: "i", ई: "i", उ: "u", ऊ: "u", ऋ: "ru", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऑ: "o" };
const M: Record<string, string> = { "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "ृ": "ru", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e" };

/** Rule-based Marathi word -> English letters. ponytail: simple schwa rules; the online result wins when there is one. */
export function roman(w: string) {
  const s: { c: string; v: string; schwa: boolean }[] = [];
  for (const ch of w) {
    const last = s[s.length - 1];
    if (C[ch]) s.push({ c: C[ch], v: "a", schwa: true });
    else if (M[ch] && last) { last.v = M[ch]; last.schwa = false; }
    else if (ch === "्" && last) { last.v = ""; last.schwa = false; }
    else if ((ch === "ं" || ch === "ँ") && last) { last.v += "n"; last.schwa = false; }
    else if (ch === "ः" && last) last.v += "h";
    else if (V[ch]) s.push({ c: "", v: V[ch], schwa: false });
    else if (ch !== "़") s.push({ c: ch, v: "", schwa: false });
  }
  const n = s.length;
  if (n > 1 && s[n - 1].schwa) s[n - 1].v = "";                                   // मिसळ -> misal
  // A schwa right after the first schwa of a run, before a full vowel, is silent: कतली -> katli, शंकरपाळी -> shankarpali
  for (let i = 1; i < n - 1; i++)
    if (s[i].schwa && s[i - 1].schwa && (i < 2 || !s[i - 2].schwa) && s[i + 1].c && !s[i + 1].schwa) s[i].v = "";
  return s.map((x) => x.c + x.v).join("");
}

/** One typed name is enough: the other language is filled in. */
export const bothNames = async (n: string) => (/[ऀ-ॿ]/.test(n) ? { name_mr: n, name_en: await toEnglish(n) } : { name_en: n, name_mr: (await toMarathi(n))[0] ?? null });

/** Run: node --experimental-strip-types lib/translit.ts */
export function selfCheck() {
  const eq = (a: string, b: string) => { if (a !== b) throw new Error(`${a} !== ${b}`); };
  eq(roman("कतली"), "katli"); eq(roman("मिसळ"), "misal"); eq(roman("फरसाण"), "farsan"); eq(roman("पेढा"), "pedha");
  eq(roman("बर्फी"), "barfi"); eq(roman("काजू"), "kaju"); eq(roman("शंकरपाळी"), "shankarpali"); eq(roman("मलई"), "malai");
  eq(roman("भाकरवडी"), "bhakaravadi"); eq(roman("खीर"), "khir");
  console.log("translit selfCheck ok");
}
if (typeof process !== "undefined" && process.argv?.[1]?.endsWith("translit.ts")) selfCheck();
