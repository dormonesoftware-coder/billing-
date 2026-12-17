// A theme is one colour walked from very dark to very light, each step with one job (palettes from the owner's own picks):
//   top, end  the frame: side menu, phone top bar and sign-in panel fade from one to the other
//   brand     what can be tapped: chosen section, + button, link
//   action    the one button that finishes the job (Save, Print, Add): brand itself, or the palette's second colour
//   pick      soft fill: the circle behind a chosen food, quantity badge, UPI bar
//   tint      pale boxes: total, icons, chosen payment
//   canvas    the page
// Greys get a trace of the theme's hue. Shades are worked out in OKLCH, where equal steps look equal for every hue.
/** Ready-made themes. `id` is what is saved (some are the main colour an older version used). The first is the app's own look (globals.css). */
export const THEMES: { id: string; en: string; mr: string; top: string; end: string; brand: string; action?: string; pick: string; tint: string; canvas: string }[] = [
  { id: "#3a7d22", en: "Evergreen", mr: "सदाहरित", top: "#163832", end: "#051f20", brand: "#235347", pick: "#8eb69b", tint: "#e0f0e3", canvas: "#f3f8f4" },
  { id: "#0c7a64", en: "Cyprus & Sand", mr: "सागर वाळू", top: "#004643", end: "#002625", brand: "#00605a", pick: "#9cc4bc", tint: "#ebe7db", canvas: "#f8f6f0" },
  { id: "#5a764e", en: "Matcha", mr: "माचा", top: "#33503a", end: "#1b3125", brand: "#52703f", pick: "#bccb9c", tint: "#ebeedb", canvas: "#f8f7f0" },
  { id: "#0b6f8a", en: "Ocean", mr: "समुद्री", top: "#0a4174", end: "#001d39", brand: "#1d5c8f", pick: "#8dc5ea", tint: "#deebf5", canvas: "#f3f7fb" },
  { id: "#315ddb", en: "Indigo", mr: "नीळ", top: "#28257a", end: "#0f0d38", brand: "#4640b8", pick: "#b0adf0", tint: "#e8e8fa", canvas: "#f6f6fc" },
  { id: "#33414f", en: "Slate", mr: "पाटी", top: "#2c4250", end: "#131f28", brand: "#41586a", pick: "#b4c5d8", tint: "#e5ebf1", canvas: "#f5f7f9" },
  { id: "#7a3fc0", en: "Amethyst", mr: "जांभळा", top: "#502464", end: "#26102f", brand: "#733984", pick: "#d3b0e0", tint: "#f2e7f5", canvas: "#faf6fb" },
  { id: "#5e4a6c", en: "Prune & Gold", mr: "मनुका सोनेरी", top: "#3a2945", end: "#1c1121", brand: "#5e4a6c", action: "#cdb779", pick: "#e0cf9f", tint: "#f1ebde", canvas: "#f9f7f3" },
  { id: "#c2255c", en: "Plum & Blush", mr: "गुलाबी", top: "#4b2754", end: "#200d33", brand: "#84466a", pick: "#e2b6b1", tint: "#f8e8e2", canvas: "#fcf7f4" },
  { id: "#8c1d40", en: "Wine & Cream", mr: "मरून", top: "#5a1a2b", end: "#2a0b14", brand: "#7a2338", pick: "#dcc4a6", tint: "#f3e9da", canvas: "#fbf8f2" },
  { id: "#b2360f", en: "Brick & Forest", mr: "विटकरी", top: "#5a1c1f", end: "#310e0f", brand: "#a83a20", action: "#163832", pick: "#ebb9a0", tint: "#fbebdd", canvas: "#fcf8f2" },
  { id: "#b45309", en: "Caramel & Pine", mr: "कॅरॅमल", top: "#4d2d15", end: "#251408", brand: "#995819", action: "#24463c", pick: "#e8c795", tint: "#f8ecd8", canvas: "#fcf8f1" },
];
const FOREST = "#163832", DANGER = "#dc2626", INK = "#1c1917";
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

/** A palette around any colour, stepped like the ready-made ones. `brand` carries white text and is itself text on `tint`,
 *  so it is darkened until both read well (4.5 : 1). Yellow only goes muddy olive that way, so as it darkens it also turns towards amber. */
function ladder(colour: string) {
  const [l, c, h0] = lch(colour);
  const C = Math.min(c, 0.15), deg = ((h0 * 180) / Math.PI + 360) % 360;
  const amber = deg > 60 && deg < 125 ? 60 + Math.max(0, deg - 110) * (65 / 15) : deg;
  let L = Math.min(0.52, Math.max(0.36, l)), h = h0;
  const soft = (L: number, k: number) => hex([L, Math.min(C, k), h]);
  const turn = () => { h = ((deg + (amber - deg) * Math.min(1, Math.max(0, (l - L) / 0.2))) * Math.PI) / 180; };
  turn();
  while (contrast(hex([L, C, h]), soft(0.945, 0.025)) < 4.5) { L -= 0.005; turn(); }
  // Shadows lean towards blue-violet, as in painting: red darkens to wine and green to bottle green, not to brown and olive.
  const now = (h * 180) / Math.PI, lean = ((((285 - now) % 360) + 540) % 360) - 180, dusk = h + (Math.abs(lean) > 70 ? (Math.sign(lean) * 18 * Math.PI) / 180 : 0);
  const brand = hex([L, C, h]), reddish = C > 0.05 && apart(lch(brand), lch(DANGER)) < 0.2;
  return { top: hex([0.32, Math.min(C, 0.07), dusk]), end: hex([0.2, Math.min(C, 0.045), dusk]), brand, action: reddish ? FOREST : undefined, pick: soft(0.82, 0.08), tint: soft(0.945, 0.025), canvas: soft(0.977, 0.007), moved: Math.abs(L - l) > 0.08 };
}
/** Every colour of a theme, from its id (a ready-made one) or any #rrggbb. */
export function shades(id: string) {
  const { action: second, ...t } = { moved: false, ...(THEMES.find((x) => x.id === id) ?? ladder(id)) };
  const action = second ?? t.brand, [al, ac, ah] = lch(action), [bl, bc, bh] = lch(t.brand), [, tc, th] = lch(t.tint);
  return {
    ...t, action, dark: hex([bl - 0.07, bc, bh]), press: hex([al - 0.06, ac, ah]), ink: contrast(action, "#ffffff") >= 4.5 ? "#ffffff" : INK,
    line: hex([0.9, Math.min(0.05, tc * 2), th]), greys: GREYS.map(([n, g]) => [n, hex([g, Math.min(tc, 0.01), th])] as const),
  };
}
const VARS = { brand: "--color-brand", dark: "--color-brand-dark", top: "--color-deep", end: "--color-deep-end", action: "--color-action", press: "--color-action-dark", ink: "--color-on-action", pick: "--color-accent", tint: "--color-tint", canvas: "--color-canvas", line: "--color-line" } as const;
/** Paints the app (and the PDF bill) in this theme; nothing gives the app's own look. */
export function applyTheme(id?: string) {
  const s = shades(id && /^#[0-9a-f]{6}$/i.test(id) ? id : THEMES[0].id), css = document.documentElement.style;
  for (const k of Object.keys(VARS) as (keyof typeof VARS)[]) css.setProperty(VARS[k], s[k]);
  for (const [n, g] of s.greys) css.setProperty(`--color-stone-${n}`, g);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", s.top); // the phone's own status bar
}

/** Run: node --experimental-strip-types lib/theme.ts */
export function selfCheck() {
  const ok = (c: boolean, m: string) => { if (!c) throw new Error(m); };
  // Red-blind and green-blind sight (Machado, Oliveira, Fernandes 2009), on linear light.
  const BLIND = [[[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]], [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]]];
  const seen = (c: string, m: number[][] | null) => (m ? "#" + m.map((r) => Math.min(1, Math.max(0, r.reduce((t, x, i) => t + x * rgb(c)[i], 0)))).map((v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, "0")).join("") : c);
  const gap = (a: string, b: string, m: number[][] | null) => apart(lch(seen(a, m)), lch(seen(b, m)));
  const all = ["#ffff00", "#ffffff", "#000000", "#00ff00", "#00ffff", "#ff00ff", "#0000ff", "#ff0000", ...THEMES.map((t) => t.id)];
  for (let i = 0; i < 4000; i++) all.push("#" + ((i * 4194301) % 16777216).toString(16).padStart(6, "0"));
  for (const c of all) {
    const s = shades(c), text = s.greys[9][1];
    const reads = (a: string, b: string, min: number, what: string) => ok(contrast(a, b) >= min, `${c}: ${what} ${a} on ${b} is ${contrast(a, b).toFixed(2)}`);
    for (const v of [...Object.keys(VARS).map((k) => s[k as keyof typeof VARS]), ...s.greys.map((g) => g[1])]) ok(/^#[0-9a-f]{6}$/.test(v), `${c} gives ${v}`);
    for (const bg of ["#ffffff", s.tint, s.canvas]) reads(s.brand, bg, 4.5, "brand");
    for (const bg of [s.tint, s.canvas]) reads(s.greys[6][1], bg, 4.5, "grey text");
    reads(s.greys[5][1], s.canvas, 4.5, "light grey text");
    reads(s.ink, s.action, 4.5, "button"); reads(s.ink, s.press, 4.5, "pressed button");
    reads(text, s.pick, 7, "badge"); reads("#ffffff", s.top, 8, "menu"); reads("#ffffff", s.end, 12, "menu end");
    ok(gap(s.action, DANGER, null) > 0.15, `${c}: button ${s.action} looks like Cancel ${gap(s.action, DANGER, null).toFixed(3)}`);
    for (const eye of [null, ...BLIND]) {
      if (s.action !== s.brand) ok(gap(s.action, s.brand, eye) > 0.1, `${c}: button ${s.action} looks like ${s.brand} ${gap(s.action, s.brand, eye).toFixed(3)}`);
    }
  }
  console.log("theme selfCheck ok", all.length, "colours");
}
if (typeof process !== "undefined" && process.argv?.[1]?.endsWith("theme.ts")) selfCheck();
