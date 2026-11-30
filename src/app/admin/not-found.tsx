import Link from "next/link";

export default function AdminNotFound() {
  return (
    <main className="mx-auto max-w-3xl px-4 pt-16 pb-[calc(2rem+env(safe-area-inset-bottom))] text-center">
      <h1 className="text-2xl text-balance">Không tìm thấy yêu cầu.</h1>
      <Link
        href="/admin"
        className="mt-6 inline-flex min-h-12 items-center justify-center rounded-full border-2 border-line bg-white px-6 font-bold text-brand-dark transition duration-150 hover:border-brand active:scale-[.98]"
      >
        Về danh sách
      </Link>
    </main>
  );
}
