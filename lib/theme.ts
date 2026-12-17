// A theme is a set of colours, each with one job:
//   deep   the frame: side menu, phone top bar, sign-in panel
//   brand  what is picked or tappable: section, item, tab, link
//   tint   light backgrounds: icons, total box, picked payment
//   action the one button that finishes the job (Save, Print, Add): another hue and clearly lighter or darker than brand
//   accent small highlights (quantity badge, UPI bar): a light shade of brand, so a screen has two hues, not three
//   greys  text and lines, with a trace of the theme's hue
// Worked out in OKLCH, where equal steps look equal for every hue. The pairs were picked by measuring them: how often the
// two hues meet in 992 best-loved ColourLovers palettes and Sanzo Wada's 348 combinations, how far apart they stay for
// red-green colour-blind eyes, and how far the button stays from the red of Cancel and Delete. selfCheck keeps it so.
const MINT = "#34cf8f", GOLD = "#fbbf24";
/** Ready-made themes: [brand, English, मराठी, action]. The first is the app's own look (globals.css). */
export const THEMES: [string, string, string, string][] = [
  ["#b2360f", "Brick red", "विटकरी", MINT], ["#8c1d40", "Maroon", "मरून", "#f5b02e"], ["#c2255c", "Rose", "गुलाबी", "#581c5c"], ["#7a3fc0", "Purple", "जांभळा", GOLD], ["#315ddb", "Royal blue", "निळा", "#ff9f2e"],
  ["#0b6f8a", "Ocean", "समुद्री", "#facc15"], ["#0c7a64", "Teal", "मोरपंखी", "#ff9a76"], ["#3a7d22", "Green", "हिरवा", GOLD], ["#b45309", "Saffron", "केशरी", "#1e3a8a"], ["#33414f", "Charcoal", "राखाडी", "#2563eb"],
];
const DANGER = "#dc2626", INK = "#1c1917";
/** Tailwind's own greys: step and lightness. */
const GREYS: [number, number][] = [[50, 0.985], [100, 0.968], [200, 0.923], [300, 0.869], [400, 0.709], [500, 0.54], [600, 0.444], [700, 0.374], [800, 0.268], [900, 0.216]];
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

const apart = (a: LCH, b: LCH) => Math.hypot(a[0] - b[0], a[1] * Math.cos(a[2]) - b[1] * Math.cos(b[2]), a[1] * Math.sin(a[2]) - b[1] * Math.sin(b[2]));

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
  const brand = hex([L, C, h]);
  // For a colour of the owner's own: green beside reds and oranges, gold beside everything else.
  const warm = ((h * 180) / Math.PI + 360) % 360, action = THEMES.find((x) => x[0] === colour)?.[3] ?? (C > 0.03 && (warm < 110 || warm > 330) ? MINT : GOLD);
  const [al, ac, ah] = lch(action);
  // Shadows lean towards blue-violet, as in painting: red darkens to wine and green to bottle green, not to brown and olive. Blues are there already.
  const lean = ((((285 - warm) % 360) + 540) % 360) - 180, dusk = h + (Math.abs(lean) > 70 ? (Math.sign(lean) * 18 * Math.PI) / 180 : 0);
  return {
    brand, dark: hex([L - 0.1, C, h]), deep: hex([Math.min(0.3, L * 0.57), Math.min(C, 0.085), dusk]), tint, canvas: soft(0.97, 0.006),
    action, press: hex([al - 0.06, ac, ah]), ink: contrast(action, "#ffffff") >= 4.5 ? "#ffffff" : INK,
    gold: soft(0.82, 0.12), cream: soft(0.988, 0.008), line: soft(0.9, 0.05), moved: Math.abs(L - l) > 0.04,
    greys: GREYS.map(([n, g]) => [n, soft(g, 0.012)] as const),
  };
}
const VARS = { brand: "--color-brand", dark: "--color-brand-dark", deep: "--color-deep", action: "--color-action", press: "--color-action-dark", ink: "--color-on-action", gold: "--color-accent", tint: "--color-tint", canvas: "--color-canvas" } as const;
const PDF = ["brand", "dark", "tint", "gold", "cream", "line"] as const;
/** Paints the app (and the PDF bill) in this theme; nothing, or the first theme, gives the app's own look back. */
export function applyTheme(colour?: string) {
  const css = document.documentElement.style;
  const own = !colour || !/^#[0-9a-f]{6}$/i.test(colour) || colour === THEMES[0][0];
  const s = own ? null : shades(colour);
  const set = (name: string, v?: string) => (v ? css.setProperty(name, v) : css.removeProperty(name));
  for (const k of Object.keys(VARS) as (keyof typeof VARS)[]) set(VARS[k], s?.[k]);
  for (const [i, [n]] of GREYS.entries()) set(`--color-stone-${n}`, s?.greys[i][1]);
  for (const k of PDF) set(`--pdf-${k}`, s?.[k]);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", (s ?? shades(THEMES[0][0])).deep); // the phone's own status bar
}

/** Run: node --experimental-strip-types lib/theme.ts */
export function selfCheck() {
  const ok = (c: boolean, m: string) => { if (!c) throw new Error(m); };
  // Red-blind and green-blind sight (Machado, Oliveira, Fernandes 2009), on linear light.
  const BLIND = [[[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]], [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]]];
  const seen = (c: string, m: number[][] | null) => (m ? "#" + m.map((r) => Math.min(1, Math.max(0, r.reduce((t, x, i) => t + x * rgb(c)[i], 0)))).map((v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, "0")).join("") : c);
  const gap = (a: string, b: string, m: number[][] | null) => apart(lch(seen(a, m)), lch(seen(b, m)));
  const all = ["#ffff00", "#ffffff", "#000000", "#00ff00", "#00ffff", "#ff00ff", "#0000ff", "#ff0000", ...THEMES.map((t) => t[0])];
  for (let i = 0; i < 4000; i++) all.push("#" + ((i * 4194301) % 16777216).toString(16).padStart(6, "0"));
  for (const c of all) {
    const s = shades(c);
    for (const v of [...Object.values(s), ...s.greys.map((g) => g[1])]) ok(typeof v !== "string" || /^#[0-9a-f]{6}$/.test(v), `${c} gives ${v}`);
    ok(contrast(s.brand, "#ffffff") >= 4.5 && contrast(s.brand, s.tint) >= 4.5 && contrast(s.brand, s.canvas) >= 4.5, `${c}: ${s.brand} is hard to read`);
    ok(contrast(s.action, s.ink) >= 4.5 && contrast(s.press, s.ink) >= 4.5 && contrast(s.gold, s.greys[9][1]) >= 4.5, `${c}: button ${s.action} is hard to read`);
    ok(contrast(s.deep, "#ffffff") >= 9, `${c}: menu ${s.deep} is not dark`);
    ok(contrast(s.greys[5][1], s.canvas) >= 4.5, `${c}: grey text ${s.greys[5][1]} is hard to read`);
    for (const eye of [null, ...BLIND]) {
      ok(gap(s.action, s.brand, eye) > 0.12, `${c}: button ${s.action} looks like ${s.brand}`);
      ok(gap(s.action, DANGER, eye) > 0.14, `${c}: button ${s.action} looks like Cancel`);
    }
    ok(contrast(s.dark, "#ffffff") >= contrast(s.brand, "#ffffff"), `${c}: pressed shade is not darker`);
  }
  for (const [c] of THEMES) ok(!shades(c).moved, `${c} is a theme, so it must be used as it is`);
  console.log("theme selfCheck ok", all.length, "colours");
}
if (typeof process !== "undefined" && process.argv?.[1]?.endsWith("theme.ts")) selfCheck();
