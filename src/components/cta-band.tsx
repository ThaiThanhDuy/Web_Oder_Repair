import { ClockIcon } from "./icons";
import { ButtonLink, CallButton, Section } from "./ui";

// Closing hotline band. Only the text reveals on scroll: the call and booking
// buttons are never animated in. overflow-clip contains the pulse ring.
export function CtaBand({
  title = "Cần thợ sửa điện nước?",
  description = "Gọi điện để trao đổi ngay, hoặc gửi yêu cầu đặt lịch.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <Section tone="deep" className="relative isolate overflow-clip text-center">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
      >
        <div className="absolute -top-32 -left-24 size-80 rounded-full bg-water/25 blur-3xl" />
        <div className="absolute -right-24 -bottom-32 size-80 rounded-full bg-elec/20 blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(rgb(255_255_255/0.14)_1px,transparent_1.5px)] bg-size-[1.5rem_1.5rem]" />
      </div>
      <div className="reveal">
        <h2 className="text-balance">{title}</h2>
        <p className="mx-auto mt-3 max-w-xl text-balance text-sky-100">
          {description}
        </p>
      </div>
      <div className="mt-8 flex flex-col justify-center gap-4 sm:flex-row">
        <CallButton
          size="lg"
          pulse
          className="shadow-lg ring-1 shadow-emerald-950/50 ring-white/25 motion-safe:after:border-emerald-400"
        />
        <ButtonLink href="/dat-lich" variant="outline-light" size="lg">
          <ClockIcon className="size-5 shrink-0" />
          Đặt lịch sửa
        </ButtonLink>
      </div>
    </Section>
  );
}
