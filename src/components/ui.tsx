import Link from "next/link";
import type { ReactNode } from "react";
import { siteConfig } from "@/config/site";
import { telHref, zaloHref } from "@/lib/contact";
import { PhoneIcon, ZaloIcon } from "./icons";

type ButtonVariant = "call" | "zalo" | "primary" | "outline" | "outline-light";
type ButtonSize = "md" | "lg";

const BUTTON_BASE =
  "inline-flex items-center justify-center gap-2 rounded-full text-center font-bold transition duration-150 active:scale-[.98]";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  call: "bg-call text-white hover:bg-call-hover",
  zalo: "bg-zalo text-white hover:brightness-90",
  primary: "bg-brand text-white hover:bg-brand-dark",
  outline:
    "border-2 border-line bg-white text-brand-dark hover:border-brand hover:bg-surface",
  "outline-light": "border-2 border-white/70 text-white hover:bg-white/10",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  md: "min-h-12 px-6 text-base",
  lg: "min-h-14 px-8 text-lg",
};

export function ButtonLink({
  href,
  variant,
  size = "md",
  pulse = false,
  className,
  children,
  "aria-label": ariaLabel,
}: {
  href: string;
  variant: ButtonVariant;
  size?: ButtonSize;
  pulse?: boolean;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
}) {
  const classes = [
    BUTTON_BASE,
    BUTTON_VARIANTS[variant],
    BUTTON_SIZES[size],
    pulse && "call-pulse relative",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  const isInternal = href.startsWith("/") && !href.startsWith("//");

  if (isInternal) {
    return (
      <Link href={href} className={classes} aria-label={ariaLabel}>
        {children}
      </Link>
    );
  }

  return (
    <a href={href} className={classes} aria-label={ariaLabel}>
      {children}
    </a>
  );
}

export function CallButton({
  size,
  pulse,
  label = `Gọi ngay ${siteConfig.phoneDisplay}`,
  className,
}: {
  size?: ButtonSize;
  pulse?: boolean;
  label?: string;
  className?: string;
}) {
  return (
    <ButtonLink
      href={telHref(siteConfig.phoneE164)}
      variant="call"
      size={size}
      pulse={pulse}
      className={className}
      aria-label={`Gọi ${siteConfig.phoneDisplay}`}
    >
      <PhoneIcon className="size-5 shrink-0" />
      {label}
    </ButtonLink>
  );
}

export function ZaloButton({
  size,
  label = "Nhắn Zalo",
  className,
}: {
  size?: ButtonSize;
  label?: string;
  className?: string;
}) {
  return (
    <ButtonLink
      href={zaloHref(siteConfig.zaloPhone)}
      variant="zalo"
      size={size}
      className={className}
    >
      <ZaloIcon className="size-5 shrink-0" />
      {label}
    </ButtonLink>
  );
}

const SECTION_TONES = {
  white: "bg-white",
  surface: "bg-surface",
  deep: "on-dark bg-brand-deep text-white",
} as const;

export function Section({
  id,
  tone = "white",
  className,
  children,
}: {
  id?: string;
  tone?: keyof typeof SECTION_TONES;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={[SECTION_TONES[tone], className].filter(Boolean).join(" ")}
    >
      <div className="mx-auto max-w-6xl px-4 py-12 md:px-6 md:py-16">
        {children}
      </div>
    </section>
  );
}

export function SampleBadge({ label = "Mẫu" }: { label?: string }) {
  return (
    <span className="inline-flex items-center rounded-full bg-sample-bg px-2 py-0.5 text-xs font-semibold text-sample-ink">
      {label}
    </span>
  );
}
