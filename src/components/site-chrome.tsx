import type { ReactNode } from "react";
import { StickyCallBar } from "./call-bar";
import { LocalBusinessJsonLd } from "./local-business-jsonld";
import { SiteFooter } from "./site-footer";
import { SampleBanner, SiteHeader } from "./site-header";

// Public page shell. Used by the (site) layout and the root 404, never by admin.
// The bottom padding reserves room for the mobile sticky call bar.
export function SiteChrome({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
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
    </div>
  );
}
