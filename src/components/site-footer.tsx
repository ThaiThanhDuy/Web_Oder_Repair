import Link from "next/link";
import { siteConfig } from "@/config/site";
import { NAV_LINKS } from "./site-header";
import { CallButton, ZaloButton } from "./ui";

const FOOTER_LINKS = [
  ...NAV_LINKS,
  { href: "/chinh-sach-bao-mat", label: "Chính sách bảo mật" },
];

export function SiteFooter() {
  return (
    <footer className="bg-brand-deep text-white">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-2 md:px-6">
        <div>
          <p className="text-lg font-extrabold">{siteConfig.name}</p>
          <p className="mt-2">Khu vực phục vụ: {siteConfig.serviceArea}</p>
          <p>Giờ làm việc: {siteConfig.hours}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <CallButton label={`Hotline ${siteConfig.phoneDisplay}`} />
            <ZaloButton />
          </div>
        </div>
        <nav aria-label="Liên kết cuối trang">
          <ul className="grid grid-cols-2 gap-x-4">
            {FOOTER_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {siteConfig.isSample && (
          <p className="border-t border-white/20 pt-4 text-sm md:col-span-2">
            Số điện thoại, khu vực phục vụ và nội dung trên trang là thông tin
            MẪU.
          </p>
        )}
      </div>
    </footer>
  );
}
