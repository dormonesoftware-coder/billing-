/** Our own Android app (printer-app/) opens this website and adds what a browser cannot do: printing by Bluetooth or Wi-Fi with no other app. */
type Answer = "ok" | "off" | "paper" | "cover" | "unsure";
type BillingApp = {
  version(): number; printer(): string; print(id: string, base64: string): void; choosePrinter(id: string): void;
  share(name: string, type: string, base64: string): boolean; paper(title: string, html: string): void; startLogin(): string;
};
export const APP_FILE = "/billing.apk";
export const APP_VERSION = 2; // the newest one, same as VERSION in printer-app/…/App.java
/** The app around this page, or undefined in a browser. */
export const native = () => (typeof window === "undefined" ? undefined : (window as Window & { BillingApp?: BillingApp }).BillingApp);
/** Tablets often call themselves plain Linux. */
export const isAndroid = () => typeof navigator !== "undefined" && /Linux/.test(navigator.userAgent);

const waiting = new Map<string, (a: Answer) => void>();
if (native()) {
  Object.assign(window, { billingAnswer: (id: string, a: Answer) => { waiting.get(id)?.(a); waiting.delete(id); }, print: () => native()!.paper(document.title, "") });
}
const ask = (start: (id: string) => void) => new Promise<Answer>((done) => { const id = crypto.randomUUID(); waiting.set(id, done); start(id); });

export function base64(bytes: Uint8Array) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
/** Prints and waits until the printer says it finished. */
export const nativePrint = (bytes: Uint8Array) => ask((id) => native()!.print(id, base64(bytes)));
/** Opens the app's printer screen: Bluetooth or Wi-Fi. "ok" = a test line was printed. */
export const nativeChoose = () => ask((id) => native()!.choosePrinter(id));
export const nativePrinter = () => (JSON.parse(native()!.printer()) as { name?: string }).name ?? "";
