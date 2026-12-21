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
      const result = await print(to, Buffer.concat(parts));
      console.log(new Date().toLocaleString("en-IN"), size, "bytes:", result);
      r.setHeader("Content-Type", "application/json");
      r.end(JSON.stringify({ result, lan: lan(to) }));
    });
  });
});

async function test() { // a pretend printer
  const fake = (status, answers) => new Promise((ok) => { const s = net.createServer((c) => { let n = 0; c.on("error", () => {}); c.on("data", (d) => { if (!n++) c.write(Buffer.from(status)); else if (answers) c.write(Buffer.concat([Buffer.from([0x37, 0x22]), d.subarray(-4), Buffer.from([0])])); }); }).listen(0, "127.0.0.1", () => ok(s)); });
  for (const [status, answers, want] of [[[0x12, 0x12], true, "ok"], [[0x12, 0x72], true, "paper"], [[0x16, 0x12], true, "cover"], [[0x12, 0x12], false, "unsure"]]) {
    const s = await fake(status, answers), got = await print("127.0.0.1", Buffer.from("x"), s.address().port, 300);
    if (got !== want) throw new Error(`wanted ${want}, got ${got}`);
    s.close();
  }
  if (await print("127.0.0.1", Buffer.from("x"), 1) !== "off") throw new Error("off");
  if (LOCAL.test("8.8.8.8") || !LOCAL.test("192.168.1.42")) throw new Error("address");
  console.log("print helper test ok"); process.exit();
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "test") test();
  else server.on("error", (e) => { console.log(e.code === "EADDRINUSE" ? "Already running." : e.message); process.exit(1); }).listen(PORT, () => console.log("Bill print helper is running. Keep this computer on."));
}
