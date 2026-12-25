// Bill print helper. Runs on the shop computer and passes bills from the app to the receipt printer (port 9100),
// which a web page cannot reach itself. It answers "ok" only after the printer says the job is finished.
// Test it: node print-helper/helper.mjs test
import http from "node:http";
import net from "node:net";
import os from "node:os";
import { fileURLToPath } from "node:url";

const PORT = 9123;
const SITES = ["https://billing-teal-sigma.vercel.app", "http://localhost:3123", "http://localhost:3124"];
const LOCAL = /^(10\.\d{1,3}|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}$/; // shop network only

/** Prints and resolves to "ok", or why not: "off", "paper", "cover", or "unsure" (sent, but the printer never said it finished). */
export function print(ip, bill, port = 9100, wait = 20_000) {
  return new Promise((done) => {
    const id = String(Math.floor(1000 + Math.random() * 9000)); // the printer sends this back when it gets there
    let heard = Buffer.alloc(0), stage = "connect";
    const c = net.connect(port, ip);
    const end = (r) => { clearTimeout(timer); c.destroy(); done(r); };
    let timer = setTimeout(() => end("off"), 4000);
    c.on("error", () => end(stage === "sent" ? "unsure" : "off"));
    c.on("close", () => end(stage === "sent" ? "unsure" : "off"));
    c.on("connect", () => { stage = "status"; c.write(Buffer.from([0x10, 4, 2, 0x10, 4, 4])); }); // cover? paper?
    c.on("data", (d) => {
      heard = Buffer.concat([heard, d]);
      if (stage === "status" && heard.length >= 2) {
        if (heard[1] & 0x60) return end("paper");
        if (heard[0] & 0x04) return end("cover");
        stage = "sent"; heard = Buffer.alloc(0);
        clearTimeout(timer); timer = setTimeout(() => end("unsure"), wait);
        c.write(Buffer.concat([bill, Buffer.from([0x1d, 0x28, 0x48, 6, 0, 48, 48]), Buffer.from(id)]));
      } else if (stage === "sent" && heard.includes(id)) end("ok");
    });
  });
}

/** Every address on this computer's own shop network(s). */
const neighbours = () => [...new Set(Object.values(os.networkInterfaces()).flat().filter((a) => a.family === "IPv4" && !a.internal && LOCAL.test(a.address)).map((a) => a.address.split(".").slice(0, 3).join(".")))]
  .flatMap((net) => Array.from({ length: 254 }, (_, i) => `${net}.${i + 1}`));

/** Does a receipt printer answer here? Asks for its status only; nothing is printed. */
const isPrinter = (ip, port) => new Promise((done) => {
  const c = net.connect(port, ip), end = (r) => { clearTimeout(timer); c.destroy(); done(r); };
  const timer = setTimeout(() => end(false), 2500);
  c.on("error", () => end(false)); c.on("close", () => end(false));
  c.on("connect", () => c.write(Buffer.from([0x10, 4, 2])));
  c.on("data", (d) => end((d[0] & 0x93) === 0x12)); // these bits are the same in every receipt printer's answer
});

const moved = new Map(); // address the app knows -> where the printer is now
/** Prints; when the printer is not at its address (the router gave it a new one), looks for it on the shop network.
 *  "off" always means nothing was sent, so trying again cannot print a bill twice. */
export async function deliver(to, bill, hosts = neighbours, port = 9100, wait) {
  const at = moved.get(to) ?? to;
  const result = await print(at, bill, port, wait);
  if (result !== "off") return result;
  const list = hosts(), found = (await Promise.all(list.map((ip) => isPrinter(ip, port)))).flatMap((yes, i) => yes ? [list[i]] : []);
  if (found.length !== 1) { // ponytail: with two receipt printers it does not guess; tell them apart by hardware address if a shop has two
    moved.delete(to);
    console.log("printer not at", at, "- found:", found.join(", ") || "none");
    return "off";
  }
  console.log("printer moved:", to, "->", found[0]);
  moved.set(to, found[0]);
  return print(found[0], bill, port, wait);
}

/** This computer's own address on the shop network, for the phones. */
const lan = (to) => Object.values(os.networkInterfaces()).flat().find((a) => a.family === "IPv4" && !a.internal && a.address.split(".").slice(0, 3).join() === to.split(".").slice(0, 3).join())?.address ?? "";

let queue = Promise.resolve(); // one bill at a time, whoever sends it
export const server = http.createServer((q, r) => {
  const site = q.headers.origin;
  if (!SITES.includes(site)) return r.writeHead(403).end();
  r.setHeader("Access-Control-Allow-Origin", site);
  r.setHeader("Access-Control-Allow-Headers", "Content-Type");
  r.setHeader("Vary", "Origin");
  if (q.method === "OPTIONS") return r.writeHead(204).end();
  const url = new URL(q.url, "http://x"), to = url.searchParams.get("to") ?? "";
  if (q.method !== "POST" || url.pathname !== "/print" || !LOCAL.test(to)) return r.writeHead(400).end();
  const parts = []; let size = 0;
  q.on("data", (d) => { size += d.length; if (size > 4e6) q.destroy(); else parts.push(d); });
  q.on("end", () => {
    queue = queue.then(async () => {
      const result = await deliver(to, Buffer.concat(parts));
      console.log(new Date().toLocaleString("en-IN"), size, "bytes:", result);
      r.setHeader("Content-Type", "application/json");
      r.end(JSON.stringify({ result, lan: lan(to) }));
    });
  });
});

async function test() { // a pretend printer
  const fake = (status, answers, host = "127.0.0.1", port = 0) => new Promise((ok) => { const s = net.createServer((c) => { let n = 0; c.on("error", () => {}); c.on("data", (d) => { if (!n++) c.write(Buffer.from(status)); else if (answers) c.write(Buffer.concat([Buffer.from([0x37, 0x22]), d.subarray(-4), Buffer.from([0])])); }); }).listen(port, host, () => ok(s)); });
  for (const [status, answers, want] of [[[0x12, 0x12], true, "ok"], [[0x12, 0x72], true, "paper"], [[0x16, 0x12], true, "cover"], [[0x12, 0x12], false, "unsure"]]) {
    const s = await fake(status, answers), got = await print("127.0.0.1", Buffer.from("x"), s.address().port, 300);
    if (got !== want) throw new Error(`wanted ${want}, got ${got}`);
    s.close();
  }
  if (await print("127.0.0.1", Buffer.from("x"), 1) !== "off") throw new Error("off");
  // the printer moved from .9 to .2, then to .3; then a second one makes it unclear which is right
  const hosts = () => ["127.0.0.2", "127.0.0.3", "127.0.0.4"], go = (p) => deliver("127.0.0.9", Buffer.from("x"), hosts, p, 300);
  const a = await fake([0x12, 0x12], true, "127.0.0.2"), port = a.address().port;
  if (await go(port) !== "ok" || moved.get("127.0.0.9") !== "127.0.0.2") throw new Error("did not find the moved printer");
  a.close(); const b = await fake([0x12, 0x12], true, "127.0.0.3", port);
  if (await go(port) !== "ok" || moved.get("127.0.0.9") !== "127.0.0.3") throw new Error("did not find it after a second move");
  b.close();
  const c = await fake([0x48, 0x54], true, "127.0.0.4", port); // something else on that port
  if (await go(port) !== "off") throw new Error("used something that is not a receipt printer");
  const d = await fake([0x12, 0x12], true, "127.0.0.2", port), e = await fake([0x12, 0x12], true, "127.0.0.3", port);
  if (await go(port) !== "off") throw new Error("guessed between two printers");
  c.close(); d.close(); e.close();
  if (LOCAL.test("8.8.8.8") || !LOCAL.test("192.168.1.42")) throw new Error("address");
  console.log("print helper test ok"); process.exit();
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "test") test();
  else server.on("error", (e) => { console.log(e.code === "EADDRINUSE" ? "Already running." : e.message); process.exit(1); }).listen(PORT, () => console.log("Bill print helper is running. Keep this computer on."));
}
