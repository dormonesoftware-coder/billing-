/** Prints straight to an 80 mm receipt printer (ESC/POS) over the shop's Wi-Fi or Bluetooth, with no print screen.
 *  Chrome and Edge only. The bill goes as a picture, because these printers have no Marathi letters. */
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
/** The printer's own web page takes print data (POSiFLOW KP307 and others with the same board). It says OK to anything, and whole bills in one go did not come out, so the bill goes in small pieces, one after another. Never retried: that could print it twice.
 *  ponytail: "sent" means it arrived, not that there was paper (the answer cannot be read); two devices printing in the same second could mix their strips. */
async function sendWifi(ip: string, pieces: Uint8Array[]) {
  const start = performance.now();
  for (const piece of pieces) await fetch(`http://${ip}/write.html`, {
    method: "POST", mode: "no-cors", targetAddressSpace: "local", signal: AbortSignal.timeout(20_000),
    headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "data_hex=" + Array.from(piece, (b) => b.toString(16).padStart(2, "0")).join(""),
  } as RequestInit).catch((e) => {
    // ponytail: the browser does not say why. A refusal by the browser itself is instant; a printer that is off takes a second or more.
    if (piece === pieces[0] && performance.now() - start < 100) throw new Error("blocked");
    throw e;
  });
}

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

const STRIP = 24; // dot rows a piece, under 2 KB: bigger ones may be dropped over Wi-Fi
/** Picture (RGBA) to printer bytes, in pieces that each stand alone: black dots in strips with no empty paper above or below, then a cut. */
export function escpos(rgba: ArrayLike<number>, width: number, height: number): Uint8Array[] {
  const row = Math.ceil(width / 8);
  const dark = (p: number) => rgba[p] * 0.3 + rgba[p + 1] * 0.59 + rgba[p + 2] * 0.11 < 160;
  const blank = (y: number) => { for (let x = 0; x < width; x++) if (dark((y * width + x) * 4)) return false; return true; };
  let top = 0;
  while (top < height && blank(top)) top++;
  while (height > top && blank(height - 1)) height--;
  const out = [new Uint8Array([0x1b, 0x40])]; // start fresh
  for (let y = top; y < height; y += STRIP) {
    const h = Math.min(STRIP, height - y);
    const bits = new Uint8Array(row * h);
    for (let i = 0; i < width * h; i++) {
      if (dark((y * width + i) * 4)) bits[Math.floor(i / width) * row + ((i % width) >> 3)] |= 0x80 >> (i % width) % 8;
    }
    out.push(new Uint8Array([0x1d, 0x76, 0x30, 0, row & 255, row >> 8, h & 255, h >> 8, ...bits]));
  }
  out.push(new Uint8Array([0x1d, 0x56, 66, 0])); // roll only as far as the knife, then cut
  return out;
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
/** True = sent to the printer (wifi = its address, else the Bluetooth one). False = no printer set, so the normal print screen opened. Throws when the printer cannot be reached. */
export async function printReceipt(receipt: HTMLElement, wifi?: string) {
  const ip = canWifi() && wifiAddress(wifi ?? "");
  const port = ip ? undefined : await savedPrinter();
  if (!ip && !port) { window.print(); return false; }
  const job = queue.then(async () => {
    const p = await picture(receipt), pieces = escpos(p.data, p.width, p.height);
    await (ip ? sendWifi(ip, pieces) : send(port!, new Uint8Array(pieces.flatMap((x) => [...x]))));
  });
  queue = job.catch(() => {});
  await job;
  return true;
}

/** Run: node --experimental-strip-types lib/printer.ts */
export function selfCheck() {
  const ok = (c: boolean, m: string) => { if (!c) throw new Error(m); };
  const w = 16, h = 120, px = new Uint8ClampedArray(w * h * 4).fill(255);
  px.set([0, 0, 0], 5 * w * 4); px.set([0, 0, 0], (104 * w + 9) * 4); // black dots: row 5 first dot, row 104 column 9; empty rows around them
  const b = escpos(px, w, h);
  ok(b.length === 7 && b[0].join() === "27,64" && b[6].join() === "29,86,66,0", "starts fresh, 5 strips with no empty paper, ends with a cut");
  ok(b[1].length === 8 + 2 * 24 && b[1].slice(0, 9).join() === "29,118,48,0,2,0,24,0,128", "first strip and first dot");
  ok(b[5].join() === "29,118,48,0,2,0,4,0,0,0,0,0,0,0,0,64", "short last strip with its dot");
  ok(escpos(new Uint8ClampedArray(DOTS * 48 * 4), DOTS, 48).every((x) => x.length < 2000), "every piece is small");
  ok(wifiAddress(" http://192.168.1.50/ ") === "192.168.1.50" && wifiAddress("10.0.0.7") === "10.0.0.7", "shop addresses");
  ok(["8.8.8.8", "172.32.0.1", "192.168.1.999", "192.168.1", "evil.com", ""].every((x) => !wifiAddress(x)), "anything else is refused");
  console.log("printer selfCheck ok");
}
if (typeof process !== "undefined" && process.argv?.[1]?.endsWith("printer.ts")) selfCheck();
