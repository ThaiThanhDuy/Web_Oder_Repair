"use client";

import { AlertIcon } from "@/components/icons";
import { CallButton, ZaloButton } from "@/components/ui";

// The error itself is deliberately neither shown nor logged: its message could
// contain personal data. Call + Zalo keep the hotline reachable.
// `retry` re-fetches before re-rendering, so it can recover from a Server
// Component error; `reset` would only re-render.
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 text-center md:px-6 md:py-24">
      <AlertIcon className="mx-auto size-12 text-danger" />
      <h1 className="mt-4 text-balance">Đã có lỗi xảy ra</h1>
      <p className="mt-3 text-lg text-muted">
        Bạn có thể thử lại. Nếu đang cần thợ, hãy gọi hoặc nhắn Zalo cho chúng
        tôi.
      </p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex min-h-14 cursor-pointer items-center justify-center rounded-full bg-brand px-8 text-lg font-bold text-white transition duration-150 hover:bg-brand-dark active:scale-[.98]"
        >
          Thử lại
        </button>
        <CallButton size="lg" />
        <ZaloButton size="lg" />
      </div>
    </div>
  );
}
