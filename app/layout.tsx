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
export const viewport: Viewport = { themeColor: "#c2410c" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${font.className} h-full antialiased`}>
      <body className="h-full flex flex-col bg-orange-50 text-neutral-900">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
