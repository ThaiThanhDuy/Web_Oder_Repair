import Link from "next/link";
import { siteConfig } from "@/config/site";
import { telHref } from "@/lib/contact";
import { AlertIcon, BoltIcon, DropletIcon, PhoneIcon } from "./icons";
import { ButtonLink } from "./ui";

export const NAV_LINKS = [
  { href: "/", label: "Trang chủ" },
  { href: "/sua-dien", label: "Sửa điện" },
  { href: "/sua-nuoc", label: "Sửa nước" },
  { href: "/bang-gia", label: "Bảng giá" },
  { href: "/dat-lich", label: "Đặt lịch" },
] as const;

export function SampleBanner() {
  if (!siteConfig.isSample) return null;

  return (
    <div className="bg-sample-bg text-sm text-sample-ink">
      <p className="mx-auto flex max-w-6xl items-start gap-2 px-4 py-2 md:px-6">
        <AlertIcon className="mt-px size-4 shrink-0" />
        Bản xem thử: số điện thoại, giá và nội dung trên trang là thông tin MẪU,
        chưa phải thông tin thật.
      </p>
    </div>
  );
}

function Logo() {
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-deep"
    >
      <BoltIcon className="size-4 text-elec" />
      <DropletIcon className="size-4 text-water" />
    </span>
  );
}

// Mobile: brand + call, then a scrollable chip row. md+: one sticky row.
export function SiteHeader() {
  return (
    <header className="border-b border-line bg-white md:sticky md:top-0 md:z-40 md:bg-white/90 md:backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-2 px-4 py-2 md:flex-nowrap md:px-6">
        <Link
          href="/"
          className="flex min-h-12 min-w-0 flex-1 items-center gap-2 leading-tight font-extrabold text-brand-dark md:flex-none"
        >
          <Logo />
          {siteConfig.name}
        </Link>
        <nav
          aria-label="Điều hướng chính"
          className="order-last -mx-4 min-w-0 grow basis-full md:order-0 md:mx-0 md:flex-1 md:basis-0"
        >
          {/* Padding keeps focus rings from being clipped by the scroller. */}
          <ul className="flex gap-2 overflow-x-auto px-4 py-1.5 md:gap-0 md:px-1">
            {NAV_LINKS.map((link) => (
              <li key={link.href} className="shrink-0 md:first:ml-auto">
                <Link
                  href={link.href}
                  className="flex min-h-11 items-center rounded-full border border-line px-4 text-sm font-semibold whitespace-nowrap text-ink transition-colors duration-150 hover:bg-surface hover:text-brand md:border-transparent md:px-1.5 lg:px-3 lg:text-base"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <ButtonLink
          href={telHref(siteConfig.phoneE164)}
          variant="call"
          className="shrink-0 whitespace-nowrap md:max-lg:px-4"
          aria-label={`Gọi ${siteConfig.phoneDisplay}`}
        >
          <PhoneIcon className="size-5 shrink-0" />
          <span>Gọi ngay</span>
          <span className="hidden lg:inline">{siteConfig.phoneDisplay}</span>
        </ButtonLink>
      </div>
    </header>
  );
}
