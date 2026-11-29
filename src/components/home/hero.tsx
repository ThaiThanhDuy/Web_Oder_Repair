import type { ComponentType, SVGProps } from "react";
import {
  BoltIcon,
  CheckIcon,
  ClockIcon,
  DropletIcon,
  WrenchIcon,
  ZaloIcon,
} from "../icons";
import { ButtonLink, CallButton } from "../ui";
import { siteConfig } from "@/config/site";
import { trustChips } from "@/content/home";
import { zaloHref } from "@/lib/contact";

// Literal class names so Tailwind can see them. Delays stay <= 300 ms.
const CHIP_DELAYS = [
  "[animation-delay:150ms]",
  "[animation-delay:225ms]",
  "[animation-delay:300ms]",
];

// mobile: a centred row under the text; lg: scattered around the rings.
const TILES: readonly {
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  className: string;
}[] = [
  {
    Icon: BoltIcon,
    className:
      "border-elec/50 from-elec/35 to-elec/5 text-elec rotate-[-8deg] [animation-duration:4s] lg:top-[6%] lg:left-[8%]",
  },
  {
    Icon: DropletIcon,
    className:
      "border-water/50 from-water/35 to-water/5 text-water rotate-6 [animation-duration:5s] [animation-delay:-2s] lg:top-[34%] lg:right-0",
  },
  {
    Icon: WrenchIcon,
    className:
      "border-white/30 from-white/20 to-white/5 text-white rotate-[-4deg] [animation-duration:6s] [animation-delay:-4s] lg:bottom-[5%] lg:left-[16%]",
  },
];

function HeroBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10"
    >
      <div className="anim-blob absolute -top-24 -left-20 size-72 rounded-full bg-linear-to-br from-water to-brand opacity-40 blur-3xl [animation-duration:14s] md:size-96" />
      <div className="anim-blob absolute top-1/4 -right-32 size-72 rounded-full bg-linear-to-tr from-elec to-orange-600 opacity-25 blur-3xl [animation-delay:-6s] [animation-duration:17s] md:size-96 lg:-top-16 lg:-right-16" />
      <div className="anim-blob absolute -bottom-32 left-1/4 size-80 rounded-full bg-linear-to-r from-brand to-emerald-500 opacity-30 blur-3xl [animation-delay:-11s] [animation-duration:20s]" />
      {/* Dot grid, fading out towards the bottom. */}
      <div className="absolute inset-0 bg-[radial-gradient(rgb(255_255_255/0.18)_1px,transparent_1.5px)] mask-b-from-30% bg-size-[1.5rem_1.5rem]" />
    </div>
  );
}

function HeroArt() {
  return (
    <div
      aria-hidden="true"
      className="mt-8 flex justify-center gap-6 lg:relative lg:mt-0 lg:block lg:aspect-square lg:w-full lg:max-w-md lg:justify-self-end"
    >
      <div className="hidden lg:contents">
        <div className="absolute inset-[6%] rounded-full border border-white/10" />
        <div className="absolute inset-[19%] rounded-full border border-dashed border-white/25" />
        <div className="absolute inset-[31%] flex items-center justify-center rounded-full border border-white/15 bg-white/10 text-4xl font-extrabold shadow-2xl shadow-sky-950 backdrop-blur-sm">
          24/7
        </div>
      </div>
      {TILES.map(({ Icon, className }, index) => (
        <div
          key={index}
          className={`anim-float flex size-14 items-center justify-center rounded-2xl border bg-linear-to-br shadow-xl shadow-slate-950/30 backdrop-blur-sm lg:absolute lg:size-24 lg:rounded-3xl ${className}`}
        >
          <Icon className="size-7 lg:size-12" />
        </div>
      ))}
    </div>
  );
}

// The <h1> and the call/booking buttons are never animated in (LCP + hotline).
// overflow-clip contains the blobs and the pulse ring without a scroll box.
export function Hero() {
  return (
    <section
      aria-labelledby="hero-title"
      className="on-dark relative isolate overflow-clip bg-brand-deep text-white"
    >
      <HeroBackdrop />
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-6 md:py-16 lg:grid lg:grid-cols-[1.5fr_1fr] lg:items-center lg:gap-10 lg:py-20">
        <div>
          <p className="inline-flex items-center gap-2.5 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-sm font-semibold backdrop-blur-sm">
            <span aria-hidden="true" className="relative flex size-2.5">
              <span className="anim-ping absolute inset-0 rounded-full bg-emerald-400" />
              <span className="relative size-2.5 rounded-full bg-emerald-400" />
            </span>
            Nhận yêu cầu 24/7
          </p>
          <h1 id="hero-title" className="mt-4 max-w-xl text-balance">
            Sửa điện nước tại nhà{" "}
            <span className="whitespace-nowrap text-elec">24/7</span>
          </h1>
          <p className="anim-rise mt-3 max-w-xl text-lg text-sky-100 [animation-delay:80ms]">
            {siteConfig.description}
          </p>

          <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center">
            <CallButton
              size="lg"
              pulse
              className="w-full shadow-lg ring-1 shadow-emerald-950/50 ring-white/25 motion-safe:after:border-emerald-400 sm:w-auto"
            />
            <ButtonLink
              href="/dat-lich"
              variant="outline-light"
              size="lg"
              className="w-full sm:w-auto"
            >
              <ClockIcon className="size-5 shrink-0" />
              Đặt lịch sửa
            </ButtonLink>
            <p className="flex justify-center sm:basis-full sm:justify-start">
              <a
                href={zaloHref(siteConfig.zaloPhone)}
                className="inline-flex min-h-12 items-center gap-2 rounded-full px-2 font-bold underline decoration-white/50 underline-offset-4 transition duration-150 hover:decoration-white sm:-ml-2"
              >
                <ZaloIcon className="size-5 shrink-0" />
                Nhắn Zalo
              </a>
            </p>
          </div>

          <ul className="mt-4 flex flex-wrap gap-2">
            {trustChips.map((chip, index) => (
              <li
                key={chip}
                className={`anim-rise flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-sm font-medium ${CHIP_DELAYS[index] ?? CHIP_DELAYS.at(-1)}`}
              >
                <CheckIcon className="size-4 shrink-0 text-emerald-300" />
                {chip}
              </li>
            ))}
          </ul>
        </div>
        <HeroArt />
      </div>
    </section>
  );
}
