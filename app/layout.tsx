import type { Metadata, Viewport } from "next";
import { Noto_Sans_Devanagari, Poppins } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { Shell } from "./ui";

const font = Poppins({ subsets: ["devanagari", "latin"], weight: ["400", "500", "600", "700"], variable: "--font-app" });
const noto = Noto_Sans_Devanagari({ subsets: ["devanagari", "latin"], weight: ["400", "700"], variable: "--font-noto", preload: false }); // printed and PDF bills
// Poppins draws a poor ₹, so that one character comes from Figtree (OFL), everywhere in the app.
const rupee = localFont({ src: "./rupee.woff2", weight: "400 700", variable: "--font-rupee", adjustFontFallback: false, declarations: [{ prop: "unicode-range", value: "U+20B9" }] });

export const metadata: Metadata = {
  title: "Sweet Shop Billing",
  description: "Sweet shop billing",
  manifest: "/manifest.webmanifest",
};
// viewportFit "cover" lets the app use the full phone screen; safe-area padding keeps it clear of the notch and home bar.
export const viewport: Viewport = { themeColor: "#163832", viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning /* theme colours are set on it before React starts */ className={`${font.variable} ${rupee.variable} ${noto.variable} h-dvh antialiased`}>
      <body className="h-dvh flex flex-col overflow-hidden bg-canvas text-stone-900">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
