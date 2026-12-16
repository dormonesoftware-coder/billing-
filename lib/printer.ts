/** Prints straight to a 58 mm receipt printer (ESC/POS) over Bluetooth, with no print screen.
 *  Chrome and Edge only (Web Serial). The bill goes as a picture, because these printers have no Marathi letters. */
type Port = { open(o: { baudRate: number }): Promise<void>; close(): Promise<void>; forget(): Promise<void>; readonly writable: WritableStream<Uint8Array> | null };
type Serial = { getPorts(): Promise<Port[]>; requestPort(): Promise<Port> };
const serial = () => (typeof navigator === "undefined" ? undefined : (navigator as Navigator & { serial?: Serial }).serial);

export const DOTS = 384; // 48 mm printable on 58 mm paper, 8 dots a mm
export const canPrintDirect = () => !!serial();
export const savedPrinter = async () => (await serial()?.getPorts().catch(() => []))?.[0];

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

/** Picture (RGBA) to printer bytes: black dots in strips, then paper feed so the bill clears the tear bar. */
export function escpos(rgba: ArrayLike<number>, width: number, height: number) {
  const row = Math.ceil(width / 8);
  const out = [0x1b, 0x40]; // start fresh
  for (let y = 0; y < height; y += 96) { // short strips: cheap printers have little memory
    const h = Math.min(96, height - y);
    const bits = new Uint8Array(row * h);
    for (let i = 0; i < width * h; i++) {
      const p = (y * width + i) * 4;
      if (rgba[p] * 0.3 + rgba[p + 1] * 0.59 + rgba[p + 2] * 0.11 < 160) bits[Math.floor(i / width) * row + ((i % width) >> 3)] |= 0x80 >> (i % width) % 8;
    }
    out.push(0x1d, 0x76, 0x30, 0, row & 255, row >> 8, h & 255, h >> 8, ...bits);
  }
  out.push(0x1b, 0x64, 4);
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
  copy.style.cssText = "display:block;width:192px;padding:2px;font-size:12px;line-height:1.35;color:#000;background:#fff";
  box.append(copy);
  document.body.append(box);
  try {
    const { toCanvas } = await import("html-to-image");
    await document.fonts.ready;
    const c = await toCanvas(copy, { pixelRatio: DOTS / 192, backgroundColor: "#fff" });
    return c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
  } finally { box.remove(); }
}

let queue: Promise<unknown> = Promise.resolve(); // one bill at a time
/** True = sent to the chosen printer. False = no printer chosen here, so the normal print screen opened. Throws when the printer cannot be reached. */
export async function printReceipt(receipt: HTMLElement) {
  if (!canPrintDirect()) { window.print(); return false; }
  const port = await savedPrinter();
  if (!port) { window.print(); return false; }
  const job = queue.then(async () => { const p = await picture(receipt); await send(port, escpos(p.data, p.width, p.height)); });
  queue = job.catch(() => {});
  await job;
  return true;
}

/** Run: node --experimental-strip-types lib/printer.ts */
export function selfCheck() {
  const ok = (c: boolean, m: string) => { if (!c) throw new Error(m); };
  const w = 16, h = 100, px = new Uint8ClampedArray(w * h * 4).fill(255);
  px.set([0, 0, 0], 0); px.set([0, 0, 0], (99 * w + 9) * 4); // black dots: first dot, and row 99 column 9
  const b = escpos(px, w, h);
  ok([...b.slice(0, 11)].join() === "27,64,29,118,48,0,2,0,96,0,128", "start, header and first dot");
  const two = 2 + 8 + 2 * 96;
  ok([...b.slice(two, two + 8)].join() === "29,118,48,0,2,0,4,0", "second strip header");
  ok(b[two + 8 + 3 * 2] === 0 && b[two + 8 + 3 * 2 + 1] === 0x40, "dot in the second strip");
  ok(b.length === two + 8 + 8 + 3 && b[b.length - 1] === 4, "ends with a feed");
  console.log("printer selfCheck ok");
}
if (typeof process !== "undefined" && process.argv?.[1]?.endsWith("printer.ts")) selfCheck();
