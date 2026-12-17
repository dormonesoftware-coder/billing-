import type { Metadata, Viewport } from "next";
import { Noto_Sans_Devanagari, Poppins, Rozha_One } from "next/font/google";
import "./globals.css";
import { Shell } from "./ui";

const font = Poppins({ subsets: ["devanagari", "latin"], weight: ["400", "500", "600", "700"] });
const noto = Noto_Sans_Devanagari({ subsets: ["devanagari", "latin"], weight: ["400", "700"], variable: "--font-noto", preload: false }); // printed and PDF bills
const display = Rozha_One({ subsets: ["devanagari", "latin"], weight: "400", variable: "--font-display" });

export const metadata: Metadata = {
  title: "Sweet Shop Billing",
  description: "Sweet shop billing",
  manifest: "/manifest.webmanifest",
};
// viewportFit "cover" lets the app use the full phone screen; safe-area padding keeps it clear of the notch and home bar.
export const viewport: Viewport = { themeColor: "#ffffff", viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${font.className} ${display.variable} ${noto.variable} h-dvh antialiased`}>
      <body className="h-dvh flex flex-col overflow-hidden bg-canvas text-stone-900">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
