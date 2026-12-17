// One colour in, the whole app's shades out. Worked out in OKLCH, where equal steps look equal for every hue.
/** Ready-made themes: [colour, English, मराठी]. The first is the app's own look (globals.css). */
export const THEMES: [string, string, string][] = [
  ["#b2360f", "Brick red", "विटकरी"], ["#8c1d40", "Maroon", "मरून"], ["#c2255c", "Rose", "गुलाबी"], ["#7a3fc0", "Purple", "जांभळा"], ["#2f5be0", "Royal blue", "निळा"],
  ["#0b6f8a", "Ocean", "समुद्री"], ["#0c7a64", "Teal", "मोरपंखी"], ["#3a7d22", "Green", "हिरवा"], ["#a85b00", "Saffron", "केशरी"], ["#33414f", "Charcoal", "राखाडी"],
];
type LCH = [number, number, number];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
function lch(hex: string): LCH {
  const [r, g, b] = rgb(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)];
}
/** Back to #rrggbb; colour strength is lowered until a screen can show it. */
function hex([L, C, h]: LCH): string {
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const v = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  if (C > 0.002 && v.some((c) => c < -0.001 || c > 1.001)) return hex([L, C * 0.97, h]);
  return "#" + v.map((c) => Math.min(1, Math.max(0, c))).map((c) => Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)).toString(16).padStart(2, "0")).join("");
}
export function contrast(x: string, y: string) {
  const [a, b] = [x, y].map((c) => { const [r, g, bl] = rgb(c); return 0.2126 * r + 0.7152 * g + 0.0722 * bl + 0.05; });
  return Math.max(a, b) / Math.min(a, b);
}

/** `brand` carries white text and is itself text on `tint`, so it is darkened until both read well (4.5 : 1).
 *  Yellow only goes muddy olive that way, so as it darkens it also turns towards amber. */
export function shades(colour: string) {
  const [l, c, h0] = lch(colour);
  const C = Math.min(c, 0.2), deg = (h0 * 180) / Math.PI;
  const amber = deg > 60 && deg < 125 ? 60 + Math.max(0, deg - 110) * (65 / 15) : deg;
  let L = Math.min(0.62, Math.max(0.3, l)), h = h0;
  const soft = (L: number, k: number) => hex([L, Math.min(C, k), h]);
  const turn = () => { h = ((deg + (amber - deg) * Math.min(1, Math.max(0, (l - L) / 0.2))) * Math.PI) / 180; };
  turn();
  while (contrast(hex([L, C, h]), soft(0.962, 0.018)) < 4.5) { L -= 0.005; turn(); }
  const tint = soft(0.962, 0.018);
  return { brand: hex([L, C, h]), dark: hex([L - 0.1, C, h]), tint, canvas: soft(0.97, 0.004), gold: soft(0.82, 0.12), cream: soft(0.988, 0.008), line: soft(0.9, 0.05), moved: Math.abs(L - l) > 0.04 };
}
/** Paints the app (and the PDF bill) in this colour; nothing, or the first theme, gives the app's own look back. */
export function applyTheme(colour?: string) {
  const css = document.documentElement.style;
  const own = !colour || !/^#[0-9a-f]{6}$/i.test(colour) || colour === THEMES[0][0];
  const s = own ? null : shades(colour);
  for (const k of ["brand", "dark", "tint", "canvas", "gold", "cream", "line"] as const) {
    const name = { brand: "--color-brand", dark: "--color-brand-dark", tint: "--color-tint", canvas: "--color-canvas" }[k as string] ?? `--pdf-${k}`;
    for (const n of [name, `--pdf-${k}`]) { if (s) css.setProperty(n, s[k]); else css.removeProperty(n); }
  }
}

/** Run: node --experimental-strip-types lib/theme.ts */
export function selfCheck() {
  const ok = (c: boolean, m: string) => { if (!c) throw new Error(m); };
  const all = ["#ffff00", "#ffffff", "#000000", "#00ff00", "#00ffff", "#ff00ff", "#0000ff", "#ff0000", ...THEMES.map((t) => t[0])];
  for (let i = 0; i < 4000; i++) all.push("#" + ((i * 4194301) % 16777216).toString(16).padStart(6, "0"));
  for (const c of all) {
    const s = shades(c);
    for (const v of Object.values(s)) ok(typeof v === "boolean" || /^#[0-9a-f]{6}$/.test(v), `${c} gives ${v}`);
    ok(contrast(s.brand, "#ffffff") >= 4.5 && contrast(s.brand, s.tint) >= 4.5 && contrast(s.brand, s.canvas) >= 4.5, `${c}: ${s.brand} is hard to read`);
    ok(contrast(s.dark, "#ffffff") >= contrast(s.brand, "#ffffff"), `${c}: pressed shade is not darker`);
  }
  for (const [c] of THEMES) ok(!shades(c).moved, `${c} is a theme, so it must be used as it is`);
  console.log("theme selfCheck ok", all.length, "colours");
}
if (typeof process !== "undefined" && process.argv?.[1]?.endsWith("theme.ts")) selfCheck();
