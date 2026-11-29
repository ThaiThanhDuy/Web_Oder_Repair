import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { StickyCallBar } from "@/components/call-bar";
import { LocalBusinessJsonLd } from "@/components/local-business-jsonld";
import { SiteFooter } from "@/components/site-footer";
import { SampleBanner, SiteHeader } from "@/components/site-header";
import { siteConfig } from "@/config/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: siteConfig.name,
    template: "%s | " + siteConfig.name,
  },
  description: siteConfig.description,
  openGraph: {
    type: "website",
    locale: siteConfig.locale,
    siteName: siteConfig.name,
    // No url here: pages inherit openGraph, so it would point them all home.
  },
  alternates: { canonical: "/" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0369a1",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="vi">
      <body className="min-h-dvh bg-white pb-[calc(4.5rem+env(safe-area-inset-bottom))] font-sans text-ink antialiased md:pb-0">
        <a
          href="#main"
          className="fixed top-2 left-2 z-50 flex min-h-11 -translate-y-[200%] items-center rounded-full bg-white px-4 font-bold text-brand shadow-lg focus:translate-y-0"
        >
          Bỏ qua đến nội dung
        </a>
        <SampleBanner />
        <SiteHeader />
        <main id="main">{children}</main>
        <SiteFooter />
        <StickyCallBar />
        <LocalBusinessJsonLd />
      </body>
    </html>
  );
}
