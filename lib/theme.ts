// A theme is a set of colours, each with one job:
//   deep   the frame: side menu, phone top bar, sign-in panel
//   brand  what is picked or tappable: section, item, tab, link
//   tint   light backgrounds: icons, total box, picked payment
//   action the one button that finishes the job (Save, Print, Add), in a colour that stands apart from brand
// The amber highlight (globals.css --color-accent) is the same in every theme.
// All are worked out in OKLCH, where equal steps look equal for every hue.
const GREEN = "#15803d", ORANGE = "#b84d08", INDIGO = "#4a44b8";
/** Ready-made themes: [brand, English, मराठी, action]. The first is the app's own look (globals.css). */
export const THEMES: [string, string, string, string][] = [
  ["#b2360f", "Brick red", "विटकरी", GREEN], ["#8c1d40", "Maroon", "मरून", "#0f766e"], ["#c2255c", "Rose", "गुलाबी", INDIGO], ["#7a3fc0", "Purple", "जांभळा", GREEN], ["#2f5be0", "Royal blue", "निळा", ORANGE],
  ["#0b6f8a", "Ocean", "समुद्री", ORANGE], ["#0c7a64", "Teal", "मोरपंखी", INDIGO], ["#3a7d22", "Green", "हिरवा", ORANGE], ["#a85b00", "Saffron", "केशरी", GREEN], ["#33414f", "Charcoal", "राखाडी", "#1f64c8"],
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
  const brand = hex([L, C, h]), me = lch(brand);
  // Green is the colour people expect on Save; a theme too close to it gets orange, or else indigo.
  const action = THEMES.find((x) => x[0] === colour)?.[3] ?? [GREEN, ORANGE].find((x) => apart(me, lch(x)) > 0.15) ?? INDIGO;
  const [al, ac, ah] = lch(action);
  return { brand, dark: hex([L - 0.1, C, h]), deep: hex([Math.min(0.3, L - 0.08), Math.min(C, 0.085), h]), action, press: hex([al - 0.08, ac, ah]), tint, canvas: soft(0.97, 0.006), gold: soft(0.82, 0.12), cream: soft(0.988, 0.008), line: soft(0.9, 0.05), moved: Math.abs(L - l) > 0.04 };
}
const VARS = { brand: "--color-brand", dark: "--color-brand-dark", deep: "--color-deep", action: "--color-action", press: "--color-action-dark", tint: "--color-tint", canvas: "--color-canvas" } as const;
const PDF = ["brand", "dark", "tint", "gold", "cream", "line"] as const;
/** Paints the app (and the PDF bill) in this theme; nothing, or the first theme, gives the app's own look back. */
export function applyTheme(colour?: string) {
  const css = document.documentElement.style;
  const own = !colour || !/^#[0-9a-f]{6}$/i.test(colour) || colour === THEMES[0][0];
  const s = own ? null : shades(colour);
  const set = (name: string, v?: string) => (v ? css.setProperty(name, v) : css.removeProperty(name));
  for (const k of Object.keys(VARS) as (keyof typeof VARS)[]) set(VARS[k], s?.[k]);
  for (const k of PDF) set(`--pdf-${k}`, s?.[k]);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", (s ?? shades(THEMES[0][0])).deep); // the phone's own status bar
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
    ok(contrast(s.action, "#ffffff") >= 4.5 && contrast(s.press, "#ffffff") >= 4.5, `${c}: button ${s.action} is hard to read`);
    ok(contrast(s.deep, "#ffffff") >= 9, `${c}: menu ${s.deep} is not dark`);
    ok(apart(lch(s.action), lch(s.brand)) > 0.12, `${c}: button ${s.action} looks like ${s.brand}`);
    ok(contrast(s.dark, "#ffffff") >= contrast(s.brand, "#ffffff"), `${c}: pressed shade is not darker`);
  }
  for (const [c] of THEMES) ok(!shades(c).moved, `${c} is a theme, so it must be used as it is`);
  console.log("theme selfCheck ok", all.length, "colours");
}
if (typeof process !== "undefined" && process.argv?.[1]?.endsWith("theme.ts")) selfCheck();
