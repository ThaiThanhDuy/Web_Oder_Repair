"use client";

import Link from "next/link";

// The error itself is deliberately neither shown nor logged: its message could
// contain personal data. `retry` re-fetches before re-rendering.
export default function AdminError({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto max-w-3xl px-4 pt-16 pb-[calc(2rem+env(safe-area-inset-bottom))] text-center">
      <h1 className="text-2xl text-balance">Không tải được dữ liệu.</h1>
      <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-brand px-6 font-bold text-white transition duration-150 hover:bg-brand-dark active:scale-[.98]"
        >
          Thử lại
        </button>
        <Link
          href="/admin"
          className="inline-flex min-h-12 items-center justify-center rounded-full border-2 border-line bg-white px-6 font-bold text-brand-dark transition duration-150 hover:border-brand active:scale-[.98]"
        >
          Về danh sách
        </Link>
      </div>
    </main>
  );
}
