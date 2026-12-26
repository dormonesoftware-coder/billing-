/** Prints straight to an 80 mm receipt printer (ESC/POS) over the shop's Wi-Fi or Bluetooth, with no print screen.
 *  Chrome and Edge only. The bill goes as a picture, because these printers have no Marathi letters. */
import { APP_FILE, base64, native, nativePrint } from "./native.ts";

type Port = { open(o: { baudRate: number }): Promise<void>; close(): Promise<void>; forget(): Promise<void>; readonly writable: WritableStream<Uint8Array> | null };
type Serial = { getPorts(): Promise<Port[]>; requestPort(): Promise<Port> };
const serial = () => (typeof navigator === "undefined" ? undefined : (navigator as Navigator & { serial?: Serial }).serial);

export const DOTS = 576; // 72 mm printable on 80 mm paper, 8 dots a mm (58 mm paper: 384)
export const canPrintDirect = () => !!serial();
export const savedPrinter = async () => (await serial()?.getPorts().catch(() => []))?.[0];

/** The printer's address as typed, or "" when it is not one on a home or shop network. Bills must never go to the internet. */
export function wifiAddress(typed: string) {
  const ip = typed.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const n = ip.split(".").map(Number);
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) || n.some((x) => x > 255)) return "";
  return n[0] === 10 || (n[0] === 192 && n[1] === 168) || (n[0] === 172 && n[1] >= 16 && n[1] <= 31) ? n.join(".") : "";
}
/** From Chrome 142 a secure page may reach a device on the same Wi-Fi, after the person taps Allow once. Other browsers block it. */
export const canWifi = () => typeof navigator !== "undefined" && Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1]) >= 142;
export type Trouble = "helper" | "off" | "paper" | "cover" | "unsure";
/** Hands the bill to the print helper (print-helper/helper.mjs) on the shop computer, which answers once the printer has finished.
 *  helper = that computer's address, for phones. Returns the address it has now. Throws a Trouble.
 *  The printer's own web page also takes print data, but it loses part of it and still says OK: do not use it. */
async function sendWifi(ip: string, helper: string, bytes: Uint8Array<ArrayBuffer>) {
  const at = [...(/Windows/.test(navigator.userAgent) ? ["127.0.0.1"] : []), ...(wifiAddress(helper) ? [wifiAddress(helper)] : [])];
  for (const host of at) {
    // Knock first, with nothing to print: an address on another Wi-Fi never answers, and that must not look like "maybe printed".
    if (!await fetch(`http://${host}:9123/`, { signal: AbortSignal.timeout(15_000), ...(host === "127.0.0.1" ? {} : { targetAddressSpace: "local" }) } as RequestInit).catch(() => null)) continue;
    const r = await fetch(`http://${host}:9123/print?to=${ip}`, {
      method: "POST", body: bytes, headers: { "Content-Type": "application/octet-stream" }, signal: AbortSignal.timeout(40_000),
      ...(host === "127.0.0.1" ? {} : { targetAddressSpace: "local" }),
    } as RequestInit).catch((e) => { if (e.name === "TimeoutError") throw new Error("unsure"); return null; }); // null: no helper there, try the next
    if (!r?.ok) continue;
    const { result, lan } = await r.json() as { result: "ok" | Trouble; lan: string };
    if (result !== "ok") throw new Error(result);
    return lan;
  }
  throw new Error("helper");
}

/** Android only: our own printer app (printer-app/) prints by Bluetooth or Wi-Fi with no computer, where Chrome cannot.
 *  Chosen on each device. Chrome downloads the app when it is missing. */
export const viaApp = () => typeof localStorage !== "undefined" && localStorage.getItem("printApp") === "1";
export const setViaApp = (on: boolean) => { if (on) localStorage.setItem("printApp", "1"); else localStorage.removeItem("printApp"); };
export const appLink = (bytes: Uint8Array) =>
  `intent:base64,${base64(bytes)}#Intent;scheme=billprint;package=shop.billing.printer;S.browser_fallback_url=${encodeURIComponent((typeof location === "undefined" ? "" : location.origin) + APP_FILE)};end;`;

/** Asks which printer to use (needs a tap). The browser remembers it; any older choice is dropped.
 *  "none" = the list was closed without choosing. "nolist" = this window cannot show the list (it refuses at once, faster than any person). */
export async function choosePrinter(): Promise<"ok" | "none" | "nolist"> {
  const asked = performance.now();
  const port = await serial()!.requestPort().catch((e) => { if (e?.name === "NotFoundError") return null; throw e; });
  if (!port) return performance.now() - asked < 250 ? "nolist" : "none";
  for (const p of await serial()!.getPorts()) if (p !== port) await p.forget();
  return "ok";
}
export const forgetPrinter = async () => { for (const p of (await serial()?.getPorts()) ?? []) await p.forget(); };

/** Picture (RGBA) to printer bytes: black dots in strips with no empty paper above or below, then a cut. */
export function escpos(rgba: ArrayLike<number>, width: number, height: number) {
  const row = Math.ceil(width / 8);
  const dark = (p: number) => rgba[p] * 0.3 + rgba[p + 1] * 0.59 + rgba[p + 2] * 0.11 < 160;
  const blank = (y: number) => { for (let x = 0; x < width; x++) if (dark((y * width + x) * 4)) return false; return true; };
  let top = 0;
  while (top < height && blank(top)) top++;
  while (height > top && blank(height - 1)) height--;
  const out = [0x1b, 0x40]; // start fresh
  for (let y = top; y < height; y += 96) { // short strips: cheap printers have little memory
    const h = Math.min(96, height - y);
    const bits = new Uint8Array(row * h);
    for (let i = 0; i < width * h; i++) {
      if (dark((y * width + i) * 4)) bits[Math.floor(i / width) * row + ((i % width) >> 3)] |= 0x80 >> (i % width) % 8;
    }
    out.push(0x1d, 0x76, 0x30, 0, row & 255, row >> 8, h & 255, h >> 8, ...bits);
  }
  out.push(0x1d, 0x56, 66, 0); // roll only as far as the knife, then cut
  return new Uint8Array(out);
}

const within = <T>(ms: number, p: Promise<T>) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error("printer did not answer")), ms))]);

/** Sends bytes to the chosen printer. The connection stays open so the next bill starts at once; a dead one is reopened once. */
async function send(port: Port, bytes: Uint8Array) {
  const write = async () => {
    if (!port.writable) await within(15_000, port.open({ baudRate: 9600 })); // Bluetooth ignores the speed
    const w = port.writable!.getWriter();
    try { await within(20_000, w.write(bytes)); } finally { w.releaseLock(); }
  };
  const wasOpen = !!port.writable;
  try { await write(); } catch (e) {
    await within(3000, port.close()).catch(() => {});
    if (!wasOpen) throw e; // just opened and failed: printer is off or far
    await write();
  }
}

/** The receipt on the page as a picture as wide as the paper. */
async function picture(receipt: HTMLElement) {
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;left:-10000px;top:0";
  const copy = receipt.cloneNode(true) as HTMLElement;
  copy.id = "";
  Object.assign(copy.style, { display: "block", width: `${DOTS / 2}px`, color: "#000", background: "#fff" });
  box.append(copy);
  document.body.append(box);
  try {
    const { toCanvas } = await import("html-to-image");
    await document.fonts.ready;
    const c = await toCanvas(copy, { pixelRatio: 2, backgroundColor: "#fff" });
    return c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
  } finally { box.remove(); }
}

let queue: Promise<unknown> = Promise.resolve(); // one bill at a time
/** True (or the helper's address) = printed on the Wi-Fi printer, or sent to the Bluetooth one. False = no printer set, so the normal print screen opened. Throws when it did not print. */
export async function printReceipt(receipt: HTMLElement, wifi?: string, helper = ""): Promise<string | boolean> {
  if (native()) {
    const p = await picture(receipt), r = await nativePrint(escpos(p.data, p.width, p.height));
    if (r !== "ok") throw new Error(r);
    return true;
  }
  const app = !wifi && viaApp();
  const ip = canWifi() && wifiAddress(wifi ?? "");
  const port = ip ? undefined : await savedPrinter();
  if (!app && !ip && !port) { window.print(); return false; }
  const job = queue.then(async () => {
    const p = await picture(receipt), bytes = escpos(p.data, p.width, p.height);
    if (app) { location.href = appLink(bytes); return true; } // ponytail: the app shows its own errors on screen, the page hears nothing
    return ip ? await sendWifi(ip, helper, bytes) || true : (await send(port!, bytes), true);
  });
  queue = job.catch(() => {});
  return job;
}

/** Run: node --experimental-strip-types lib/printer.ts */
export function selfCheck() {
  const ok = (c: boolean, m: string) => { if (!c) throw new Error(m); };
  const w = 16, h = 120, px = new Uint8ClampedArray(w * h * 4).fill(255);
  px.set([0, 0, 0], 5 * w * 4); px.set([0, 0, 0], (104 * w + 9) * 4); // black dots: row 5 first dot, row 104 column 9; empty rows around them
  const b = escpos(px, w, h);
  ok([...b.slice(0, 11)].join() === "27,64,29,118,48,0,2,0,96,0,128", "start, header and first dot");
  const two = 2 + 8 + 2 * 96;
  ok([...b.slice(two, two + 8)].join() === "29,118,48,0,2,0,4,0", "second strip header");
  ok(b[two + 8 + 3 * 2] === 0 && b[two + 8 + 3 * 2 + 1] === 0x40, "dot in the second strip");
  ok([...b.slice(two + 8 + 8)].join() === "29,86,66,0", "no empty paper, ends with a cut");
  ok(appLink(new Uint8Array([27, 64, 255])) === "intent:base64,G0D/#Intent;scheme=billprint;package=shop.billing.printer;S.browser_fallback_url=%2Fbilling.apk;end;", "link for the print app");
  ok(wifiAddress(" http://192.168.1.50/ ") === "192.168.1.50" && wifiAddress("10.0.0.7") === "10.0.0.7", "shop addresses");
  ok(["8.8.8.8", "172.32.0.1", "192.168.1.999", "192.168.1", "evil.com", ""].every((x) => !wifiAddress(x)), "anything else is refused");
  console.log("printer selfCheck ok");
}
if (typeof process !== "undefined" && process.argv?.[1]?.endsWith("printer.ts")) selfCheck();
