import type { Metadata, Viewport } from "next";
import { Noto_Sans_Devanagari } from "next/font/google";
import "./globals.css";
import { Shell } from "./ui";

const font = Noto_Sans_Devanagari({ subsets: ["devanagari", "latin"], weight: ["400", "700"] });

export const metadata: Metadata = {
  title: "Sweet Shop Billing",
  description: "Sweet shop billing",
  manifest: "/manifest.webmanifest",
};
// viewportFit "cover" lets the app use the full phone screen; safe-area padding keeps it clear of the notch and home bar.
export const viewport: Viewport = { themeColor: "#c2410c", viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${font.className} h-dvh antialiased`}>
      <body className="h-dvh flex flex-col overflow-hidden bg-linear-to-b from-orange-50 via-amber-50 to-orange-100 text-neutral-900">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
