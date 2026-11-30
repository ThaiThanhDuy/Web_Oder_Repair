import { CallButton, ZaloButton } from "./ui";

// Mobile hotline bar. Static server HTML, never animated in.
// overflow-x-clip contains the pulse ring, which scales past the button.
export function StickyCallBar() {
  return (
    <aside
      aria-label="Liên hệ nhanh"
      className="fixed inset-x-0 bottom-0 z-40 overflow-x-clip bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgb(15_23_42/0.15)] md:hidden"
    >
      {/* 3.5rem row + 2 x 0.5rem padding = the 4.5rem reserved by SiteChrome. */}
      <div className="grid auto-rows-[minmax(3.5rem,auto)] grid-cols-2 gap-2 p-2">
        <CallButton pulse label="Gọi ngay" />
        <ZaloButton label="Zalo" />
      </div>
    </aside>
  );
}
