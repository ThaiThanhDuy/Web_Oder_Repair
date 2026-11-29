# Spec: site-content — public site + repair request booking

Status: done
Owner: architect · Approved by: user on 2026-11-29
Branch: `feat/site-content` · Merges roadmap items 001 (site content) and 002 (booking form) from 000-foundation.

## Goal
A visitor on a phone can read the home page, the electrical and plumbing service pages and the price list,
tap Call or Zalo from anywhere, and send a repair request that is validated on the server, protected against
basic spam and saved in PostgreSQL. All business info is SAMPLE data, visibly labelled. The UI is
"prominent and lively" (hero effects, page-enter transition, scroll reveals, count-up) without hurting
the hotline or no-JS rendering. No admin (the owner checks requests with `psql`, see T9).

## Decisions

### General
- Merge 001 + 002 in one spec, UI tasks first — the user wants to see UI/UX early, backend in parallel.
- Vietnamese URL slugs: `/`, `/sua-dien`, `/sua-nuoc`, `/bang-gia`, `/dat-lich`, `/dat-lich/thanh-cong`, `/chinh-sach-bao-mat` — SEO for Vietnamese queries.
- **No new npm dependencies** (runtime or dev). Implementers must not run `npm install <pkg>`; `package.json`/lock stay unchanged — see Animation and Icons.
- Icons: hand-written inline SVG components (`src/components/icons.tsx`), `aria-hidden` — ~8 icons don't justify an icon library.
- No photos/stock images; visuals are CSS gradients + SVG. Favicon = `src/app/icon.svg` (Next file convention).

### Animation (CSS-first, zero animation library)
- Rejected `motion` (Framer Motion): even `LazyMotion` adds ~15–35 KB gz to every page, needs client components around animated content, and hides content until hydration if misused. Everything requested is achievable with CSS + one 60-line client island.
- Effects (all keyframes in `globals.css`, ALL inside `@media (prefers-reduced-motion: no-preference)` so reduced-motion users and the default get static UI):
  1. Hero: 3 blurred gradient blobs drifting (`blob`, 14–20 s, alternate, infinite), dot-grid overlay, 3 floating icon tiles (bolt/droplet/wrench, `float` 4–6 s), "live" green dot with a `ping` ring. All decorative, `aria-hidden`.
  2. Hero subtitle + trust chips: `rise` (opacity 0→1, translateY 12px→0, 500 ms, delays ≤ 300 ms, `both`). The `<h1>` and the call/booking buttons are NEVER animated in (LCP + hotline).
  3. Call buttons: `call-pulse` ring on an `::after` pseudo-element (scale 1→1.35, opacity .6→0, 2 s infinite). The button itself is static and clickable from first paint.
  4. Page transition: `src/app/template.tsx` wraps page content in `.page-enter` (opacity .6→1, translateY 6px→0, 280 ms). Header, footer and call bar live in `layout.tsx`, outside the template, so they never animate. This wrapper is the ONLY allowed motion affecting a page's `<h1>` and in-page call/booking buttons (they stay visible and clickable throughout, since it starts at opacity .6); the "never animated in" rules refer to element-level animations.
  5. Scroll reveal `.reveal`: only inside `@supports (animation-timeline: view())` — `animation: reveal linear both; animation-timeline: view(); animation-range: entry 0% entry 90%` (opacity 0→1, translateY 24px→0). Unsupported browsers show content statically. Never put `.reveal` on anything in the first viewport (hero) or on call/booking buttons.
  6. Hover/active micro-interactions (transitions, allowed in all modes as they are ≤150 ms and non-moving except `translateY(-2px)` on cards, which is removed under reduce): cards lift + shadow, buttons `active:scale-[.98]`, service icon `wiggle` on card hover.
  7. Success page: SVG check mark stroke draw (`stroke-dashoffset`, 600 ms).
  8. Count-up (JS, `CountUp` component): see Shared interfaces.
- No-JS guarantee: server HTML contains all text, final numbers and working `tel:`/`zalo.me`/form links. CSS animations finish on their own without JS; nothing starts at `opacity:0` waiting for JS.
- JS budget: only these files may contain `"use client"`: `src/components/count-up.tsx`, `src/components/booking/booking-form.tsx`, `src/app/error.tsx`. Own client code ≤ ~8 KB gz total; no third-party client code beyond `next`/`react`. Header, footer, call bar, menus are server components (mobile nav = horizontally scrollable link row, no toggle).

### Visual design
- Mobile-first, designed at 360–414 px, then `md` (768) and `lg` (1024); content max width `max-w-6xl`, side padding `px-4 md:px-6`.
- Tokens (`@theme` in `globals.css`; Tailwind v4 generates `bg-*`, `text-*` etc.):
  ```css
  --color-ink: #0f172a;        /* body text */
  --color-muted: #475569;      /* secondary text, 7.5:1 on white */
  --color-surface: #f8fafc;    /* alt section bg */
  --color-line: #e2e8f0;       /* borders */
  --color-brand: #0369a1;      /* links, primary accents (= themeColor) */
  --color-brand-dark: #0c4a6e; /* headings on light, hover */
  --color-brand-deep: #082f49; /* hero / CTA band background */
  --color-call: #047857;       /* Call buttons, white text 5.5:1 */
  --color-call-hover: #065f46;
  --color-zalo: #0068ff;       /* Zalo buttons, white text 4.7:1 */
  --color-elec: #f59e0b;       /* electrical accent: decorative / on dark only */
  --color-elec-ink: #92400e;   /* electrical accent text on light */
  --color-water: #06b6d4;      /* plumbing accent: decorative / on dark only */
  --color-water-ink: #155e75;  /* plumbing accent text on light */
  --color-danger: #b91c1c;     /* errors */
  --color-sample-bg: #fef3c7;  --color-sample-ink: #78350f; /* SAMPLE labels */
  --radius-card: 1rem;
  ```
- Type scale (system font stack kept): body 16px/1.6; small 14px/1.5; h3 18→20px; h2 24→32px (`md`); h1 32→48px; headings line-height ≥ 1.2 (Vietnamese diacritics), `font-extrabold tracking-tight` for h1/h2. Inputs ≥ 16px (no iOS zoom).
- Components: primary button = `bg-call` white bold, `min-h-12 rounded-full px-6`, icon left; Zalo button = `bg-zalo`; secondary = white/outline. Cards: white, `rounded-[--radius-card]`, `border-line`, `shadow-sm`, hover `shadow-lg`.
- Chrome:
  - `SampleBanner` (top, only when `siteConfig.isSample`): `bg-sample-bg text-sample-ink text-sm`, icon + "Bản xem thử: số điện thoại, giá và nội dung trên trang là thông tin MẪU, chưa phải thông tin thật."
  - Header: brand (bolt+droplet logo SVG + name) left; `md+`: nav links + Call button (sticky top, white/90 + backdrop-blur, bottom border); mobile: not sticky, row 1 brand + compact Call button, row 2 horizontally scrollable nav chips (Trang chủ, Sửa điện, Sửa nước, Bảng giá, Đặt lịch).
  - Mobile sticky call bar (`md:hidden`, fixed bottom, `pb-[env(safe-area-inset-bottom)]`, white with top shadow): 2 equal buttons "Gọi ngay" (bg-call, pulse) and "Zalo" (bg-zalo), each ≥ 56 px tall. Body gets `pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0`; `html { scroll-padding-bottom: 5rem }`.
  - Footer (`bg-brand-deep text-white`): name, hotline, Zalo, service area, hours "24/7", links (all pages + privacy), sample note if `isSample`.
- Page layouts:
  - Home: Hero (bg-brand-deep, effects above; pill "Nhận yêu cầu 24/7" with live dot; h1 "Sửa điện nước tại nhà 24/7"; subtitle; buttons: "Gọi ngay {phoneDisplay}" (call, pulse), "Đặt lịch sửa" (outline white → `/dat-lich`), text link "Nhắn Zalo"; trust chips from `content/home.ts`) → Service cards (2 cards: Điện amber, Nước cyan; icon, 3 sample problems, "Xem dịch vụ" link) → Stats band (4 `CountUp` items) → Process (3 numbered steps) → Price preview (first 3 items of each category + "Xem bảng giá đầy đủ") → FAQ (`<details>` accordion) → Final CTA band (bg-brand-deep, call + booking buttons).
  - Service page (`/sua-dien`, `/sua-nuoc`, shared `ServicePage`): compact hero tinted with the category accent (h1, intro, call + booking buttons) → "Chúng tôi xử lý" grid of 6 problem cards → category price table → process → CTA band.
  - Price list: h1, intro + notes ("Giá tham khảo, chưa gồm vật tư…", surcharge), anchor chips `#dien` / `#nuoc`, two sections each with `PriceTable`; caption shows `SampleBadge` "Giá mẫu" when `priceList.isSample`. One semantic `<table>` at all sizes, 2 columns: name (+ unit in muted small text below) left, price right-aligned bold; zebra rows.
  - Booking `/dat-lich`: h1 "Đặt lịch sửa chữa"; urgent box FIRST ("Cần gấp? Gọi ngay sẽ nhanh hơn" + Call + Zalo); then the form card; single column; `md+`: form left (2/3), hotline/what-happens-next aside right (1/3).
  - Success: animated check, "Đã nhận yêu cầu của bạn", "Chúng tôi sẽ gọi lại để xác nhận.", Call + Zalo + "Về trang chủ". `robots: { index: false }`.
  - Privacy: plain prose, `max-w-3xl`, sample notice at top.
  - `not-found.tsx`: Vietnamese 404, links home + Call. `error.tsx` (client): "Đã có lỗi xảy ra", "Thử lại" (the `retry` prop: re-fetches and re-renders), Call + Zalo buttons.
- States: form pending = submit disabled, `aria-busy`, label "Đang gửi…" (+ spinner only under no-preference); field errors = red text under field, `aria-invalid`, `aria-describedby`; error summary box `role="alert"` at form top listing errors as `#field-<name>` links (works without JS); retry / rate-limited / server-error = alert box with message + Call + Zalo buttons, user's input preserved. No route `loading.tsx` (pages are static or fast).
- Accessibility: skip link "Bỏ qua đến nội dung" → `#main`; landmarks; one h1 per page; visible `focus-visible` ring (3 px, `brand` on light, `elec` on dark); contrast ≥ 4.5:1 for text (tokens above); touch targets ≥ 48 px for Call/Zalo/submit, ≥ 44 px otherwise; icons `aria-hidden`; Call links have accessible name incl. number ("Gọi {phoneDisplay}"); required fields say "(bắt buộc)" in text.

### Placeholder / sample data
- `siteConfig` gains `isSample: true`, `serviceArea`, `hours`. Content files start with `// SAMPLE DATA — replace before launch.` and export their own `isSample` where shown in UI.
- No testimonials, ratings, reviews, certifications, years in business or customer counts anywhere.
- Stats only show service facts (24 giờ, 7 ngày, number of price items computed from data) or items flagged `sample: true`, which render a visible `SampleBadge` ("Mẫu").
- JSON-LD (`LocalBusinessJsonLd`) renders `null` while `siteConfig.isSample` is true; when real it contains name, url, telephone, areaServed, 24/7 opening hours only — never prices, offers, ratings.

### Booking backend
- Server Action via `useActionState`; works without JS (React progressive enhancement), success = `redirect("/dat-lich/thanh-cong")` — no PII in URLs; static success page.
- Logic lives in `src/server/booking/*` (testable, `server-only`); `src/app/dat-lich/actions.ts` is a thin `"use server"` wrapper. The form receives the action as a prop (testable without mocking modules).
- Validation: Zod in `src/server/booking/schema.ts` (server only); the client imports only constants/types from `src/lib/booking.ts` (no Zod in the client bundle). HTML attributes (`required`, `maxLength`, `type="tel"`) mirror limits for UX only.
- VN phone: strip spaces `.` `-` `(` `)`; accept `0…`, `+84…`, `84…` (11 digits); national part must be mobile `^[35789]\d{8}$` or landline `^2\d{9}$`; store E.164 `+84…`.
- Anti-spam, in this order (cheap first, PII-free first):
  1. Honeypot `website` (off-screen wrapper `aria-hidden`, `tabIndex={-1}`, `autoComplete="off"`; NOT `display:none`). Non-empty → behave exactly like success (redirect), save nothing, count nothing; the only trace is `console.warn("booking: honeypot")` with no other argument.
  2. Form token = `"<issuedAtMs>.<base64url HMAC-SHA256(FORM_TOKEN_SECRET, 'form:v1:'+issuedAtMs)>"` issued per request by `/dat-lich` (page is dynamic via `await connection()`). Age < 3 s → `retry/too_fast`; age > 2 h, bad/missing signature, or issuedAt > now+60 s → `retry/expired`. The replacement token follows the `checkFormToken` result, not the UI reason: `too_fast` keeps the original issue time (the wait does not restart); `expired` (valid signature) is dated `now − FORM_MIN_AGE_MS` (an immediate resend works); `invalid` is dated now, never backdated. A real user just presses "Gửi lại"; input is preserved.
  3. Zod → `invalid` with field errors (does not consume rate limit).
  4. Rate limits (in-memory fixed window, single instance — matches 000): per client IP 5 / 10 min (skipped when IP unknown), per normalised phone 3 / 60 min, global 50 / 10 min. Check all, record all only if all pass. Keys are SHA-256 hex of the value (no raw IP/phone in limiter maps). Max 10 000 keys per limiter; on overflow prune expired, and if still full, allow without recording.
  5. Insert (transaction: `repair_requests` + initial `request_status_events` row `null → new`).
- Hotline rule: every non-success state (retry, rate_limited, server_error) and the error boundary show Call + Zalo buttons; the sticky bar and header Call button are static server HTML, never affected by form state.
- Client IP: the app only sees the reverse proxy, and App Router exposes no socket address, so IP comes from `X-Forwarded-For` **only** when `TRUSTED_PROXY_HOPS` ≥ 1: take entry `list[list.length - hops]` (proxy appends the peer address; Caddy/Nginx `proxy_add_x_forwarded_for` → 1; Cloudflare + local proxy → 2). Default 0 (today: no proxy) → IP is unknown → per-IP limit skipped, phone + global limits still apply. Missing/short/invalid (`net.isIP` = 0) header → unknown. IPs are never stored or logged.
- New env vars: `FORM_TOKEN_SECRET` (required, ≥ 32 chars, secret) and `TRUSTED_PROXY_HOPS` (optional int 0–5, default 0). Both parsed lazily in `env.ts`; build/tests need neither (no top-level env reads; `/dat-lich` is dynamic, not prerendered).
- Personal data: never in logs, URLs, error messages or thrown errors. DB failures log only `console.error("booking: insert failed", code)` where `code` is the pg error `code` string or `"unknown"` (pg messages can contain values). Action return state may echo the user's own input back to them (not logged).
- Consent checkbox required (`consent_at` stored); label links to `/chinh-sach-bao-mat`. Privacy page = sample policy text marked for owner/legal review (data collected, purpose, retention 24 months after completion, no selling, access/correction/deletion via hotline, contact).
- No admin: owner/dev checks rows with `psql` (T9 documents it in `docs/DEPLOY.md`).

## Shared interfaces

### `src/config/site.ts` (T1) — add fields, keep existing ones
```ts
isSample: true,                       // PLACEHOLDER flag: true until real info is filled in
serviceArea: "Hà Nội và vùng lân cận", // PLACEHOLDER
hours: "24/7",
```

### `src/lib/contact.ts` (T1)
```ts
export function telHref(e164: string): string;        // "tel:+84900000000"
export function zaloHref(zaloPhone: string): string;  // "https://zalo.me/0900000000"
```

### `src/components/ui.tsx` (T1, server-safe, no "use client")
```tsx
export function ButtonLink(p: { href: string; variant: "call" | "zalo" | "primary" | "outline" | "outline-light"; size?: "md" | "lg"; pulse?: boolean; className?: string; children: ReactNode; "aria-label"?: string }): JSX.Element; // renders next/link for internal hrefs, <a> for tel:/https:
export function CallButton(p: { size?: "md" | "lg"; pulse?: boolean; label?: string; className?: string }): JSX.Element; // text default "Gọi ngay {phoneDisplay}", aria-label "Gọi {phoneDisplay}"
export function ZaloButton(p: { size?: "md" | "lg"; label?: string; className?: string }): JSX.Element; // default "Nhắn Zalo"
export function Section(p: { id?: string; tone?: "white" | "surface" | "deep"; className?: string; children: ReactNode }): JSX.Element;
export function SampleBadge(p: { label?: string }): JSX.Element; // default "Mẫu"; bg-sample-bg text-sample-ink, small pill
```
`src/components/icons.tsx` (T1): `BoltIcon, DropletIcon, WrenchIcon, PhoneIcon, ZaloIcon, CheckIcon, ClockIcon, AlertIcon` — `(p: SVGProps<SVGSVGElement>)`, 24×24 viewBox, `aria-hidden="true"` default, `currentColor`.

### `src/lib/format.ts` (T3)
```ts
export function formatVnd(n: number): string; // 150000 -> "150.000đ" (Intl.NumberFormat("vi-VN") + "đ")
export function formatPrice(item: PriceItem): string; // "60.000đ" | "150.000đ – 300.000đ" | "Từ 350.000đ"
```

### Content (T3) — `src/content/`
```ts
// prices.ts
export type ContentCategory = "electrical" | "plumbing";
export interface PriceItem { id: string; category: ContentCategory; name: string; priceFrom: number; priceTo?: number; isFrom?: boolean; unit: string; }
export const priceList: { isSample: boolean; items: readonly PriceItem[]; notes: readonly string[] };
export function pricesFor(category: ContentCategory): PriceItem[];
// services.ts
export interface ServiceContent { category: ContentCategory; path: "/sua-dien" | "/sua-nuoc"; navLabel: string; title: string; h1: string; metaDescription: string; intro: string; problems: readonly { title: string; description: string }[]; }
export const services: Record<ContentCategory, ServiceContent>;
// home.ts
export interface Stat { value: number; suffix?: string; label: string; sample?: boolean }
export const homeStats: readonly Stat[];   // [24 "giờ mỗi ngày"], [7 "ngày mỗi tuần"], [priceList.items.length "hạng mục có giá niêm yết"], [30, " phút", "thời gian thợ đến dự kiến", sample: true]
export const trustChips: readonly string[]; // ["Làm cả đêm & ngày lễ", "Báo giá trước khi làm", "Thợ đến tận nhà"]
export const processSteps: readonly { title: string; description: string }[]; // Gọi hoặc đặt lịch → Thợ đến kiểm tra, báo giá → Sửa xong mới thanh toán
export const faq: readonly { q: string; a: string }[]; // 4 items: làm đêm/lễ?, bao lâu đến?, giá có đổi sau báo giá?, có bảo hành? (answers generic, no numbers presented as fact)
```
Price items (exact, all sample; `priceList.isSample = true`):

| id | cat | name | price | unit |
|----|-----|------|-------|------|
| e-check | electrical | Kiểm tra, xác định lỗi điện | 100.000 | lần |
| e-short | electrical | Sửa chập điện, mất điện cục bộ | 150.000–300.000 | lần |
| e-socket | electrical | Thay ổ cắm, công tắc | 60.000 | cái |
| e-light | electrical | Lắp đèn trần, đèn LED | 80.000–150.000 | bộ |
| e-breaker | electrical | Thay aptomat (CB), cầu dao | 150.000 | cái |
| e-fan | electrical | Lắp quạt trần | 250.000 | cái |
| e-heater | electrical | Lắp bình nóng lạnh | 300.000 | bộ |
| e-wire | electrical | Đi lại dây điện nổi | từ 25.000 | mét |
| p-faucet | plumbing | Sửa, thay vòi nước rò rỉ | 100.000 | cái |
| p-shower | plumbing | Thay vòi sen, sen tắm | 150.000 | bộ |
| p-toilet | plumbing | Thông tắc bồn cầu | 300.000–600.000 | lần |
| p-drain | plumbing | Thông tắc cống, ống thoát sàn | từ 350.000 | lần |
| p-leak | plumbing | Dò và sửa rò rỉ ống âm tường | từ 500.000 | lần |
| p-pump | plumbing | Sửa, lắp máy bơm nước | 250.000 | lần |
| p-sink | plumbing | Lắp chậu rửa (lavabo, bồn rửa bát) | 250.000 | bộ |
| p-tank | plumbing | Vệ sinh bồn chứa nước | 400.000 | bồn |

Notes: "Giá tham khảo, chưa gồm vật tư. Thợ báo giá chính xác sau khi kiểm tra.", "Phụ phí ngoài giờ (22h–6h): +50.000đ/lần.". Problems per service: 6 short titles + one-sentence description each (electrical: chập/mất điện, nhảy aptomat, ổ cắm/công tắc hỏng, đèn/quạt, bình nóng lạnh, rò điện; plumbing: rò rỉ vòi/ống, tắc bồn cầu/cống, máy bơm, nước yếu, bồn chứa, lắp thiết bị vệ sinh).

### `src/components/count-up.tsx` (T4, "use client")
```tsx
export function CountUp(p: { value: number; suffix?: string; durationMs?: number /* 1200 */ }): JSX.Element;
```
Renders `<span><span className="sr-only">{value}{suffix}</span><span aria-hidden="true">{display}{suffix}</span></span>`; initial `display = value` (server HTML shows the final number). In `useEffect`: return early if `matchMedia("(prefers-reduced-motion: reduce)").matches`, if `IntersectionObserver` is undefined, or if the element is already within the viewport; otherwise set display 0, observe (threshold 0.5), on first intersect animate with `requestAnimationFrame` (easeOutCubic, integer values) to `value`, then disconnect. Cleanup cancels rAF + observer. Uses `font-variant-numeric: tabular-nums`.

### Booking shared types — `src/lib/booking.ts` (T8, isomorphic, no Zod, no server-only)
```ts
export const SERVICE_CATEGORIES = ["electrical", "plumbing", "other"] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];
export const URGENCIES = ["urgent", "scheduled"] as const;
export type Urgency = (typeof URGENCIES)[number];
export const REQUEST_STATUSES = ["new", "contacted", "scheduled", "in_progress", "done", "cancelled"] as const;
export const CATEGORY_LABELS: Record<ServiceCategory, string> = { electrical: "Điện", plumbing: "Nước", other: "Khác" };
export const URGENCY_LABELS: Record<Urgency, string> = { urgent: "Gấp — càng sớm càng tốt", scheduled: "Hẹn giờ" };
export const BOOKING_LIMITS = { nameMax: 80, phoneMax: 20, addressMax: 200, preferredTimeMax: 100, descriptionMax: 1000 } as const;
export type BookingField = "customerName" | "phone" | "address" | "serviceCategory" | "urgency" | "preferredTime" | "description" | "consent";
export type BookingValues = { customerName?: string; phone?: string; address?: string; serviceCategory?: string; urgency?: string; preferredTime?: string; description?: string; consent?: boolean };
export type BookingFormState =
  | { status: "idle" }
  | { status: "invalid"; fieldErrors: Partial<Record<BookingField, string>>; values: BookingValues }
  | { status: "retry"; reason: "too_fast" | "expired"; formToken: string; values: BookingValues }
  | { status: "rate_limited"; values: BookingValues }
  | { status: "server_error"; values: BookingValues };
export const BOOKING_INITIAL_STATE: BookingFormState = { status: "idle" };
```
Form field `name`s = `BookingField` names + `formToken` + `website` (honeypot). Field element ids: `field-<name>`. Consent checkbox value `"on"`.

### `src/lib/phone.ts` (T8)
```ts
export function normalizeVnPhone(input: string): string | null; // "0912 345 678" -> "+84912345678"; "+84 912.345.678", "84912345678" ok; "02438123456" -> "+842438123456"; "091234567", "0112345678", "abc", "" -> null
```

### DB schema — `src/server/db/schema.ts` (T8)
Keep the "no server-only" comment; import enums with a **relative** path (`../../lib/booking`) — drizzle-kit does not resolve `@/`.
```ts
export const serviceCategoryEnum = pgEnum("service_category", SERVICE_CATEGORIES);
export const urgencyEnum = pgEnum("urgency", URGENCIES);
export const requestStatusEnum = pgEnum("request_status", REQUEST_STATUSES);
export const repairRequests = pgTable("repair_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  customerName: varchar("customer_name", { length: 80 }).notNull(),
  phone: varchar("phone", { length: 16 }).notNull(),           // E.164 +84…
  address: varchar("address", { length: 200 }).notNull(),
  serviceCategory: serviceCategoryEnum("service_category").notNull(),
  urgency: urgencyEnum("urgency").notNull(),
  preferredTime: varchar("preferred_time", { length: 100 }),
  description: varchar("description", { length: 1000 }),
  status: requestStatusEnum("status").notNull().default("new"),
  adminNote: text("admin_note"),
  consentAt: timestamp("consent_at", { withTimezone: true }).notNull(),
}, (t) => [index("repair_requests_created_at_idx").on(t.createdAt), index("repair_requests_status_idx").on(t.status)]);
export const requestStatusEvents = pgTable("request_status_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  requestId: uuid("request_id").notNull().references(() => repairRequests.id, { onDelete: "cascade" }),
  fromStatus: requestStatusEnum("from_status"),
  toStatus: requestStatusEnum("to_status").notNull(),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("request_status_events_request_id_idx").on(t.requestId)]);
```
Migration: `npx drizzle-kit generate --name=repair_requests` (commit output in `drizzle/`; never `push`).

### `src/server/env.ts` (T9) — extend schema
```ts
FORM_TOKEN_SECRET: z.string().min(32),
TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
```
(empty string for `TRUSTED_PROXY_HOPS` must parse as 0 — preprocess `"" → undefined`.)
When `NODE_ENV` is `production`, `parseServerEnv` also rejects the public sample `FORM_TOKEN_SECRET` values committed in `env.example` and `vitest.integration.config.mts` (SC-04), naming only the variable. Development and test accept them. Parsing stays lazy, so the build needs no env.

### Anti-spam primitives (T10, all `import "server-only"`)
```ts
// src/server/form-token.ts
export const FORM_MIN_AGE_MS = 3_000; export const FORM_MAX_AGE_MS = 2 * 60 * 60 * 1000;
export function createFormToken(issuedAtMs: number, secret: string): string;
export function checkFormToken(token: string | null, nowMs: number, secret: string): "ok" | "too_fast" | "expired" | "invalid"; // timingSafeEqual; future > 60 s => "invalid"
export function issueFormToken(): string; // createFormToken(Date.now(), getServerEnv().FORM_TOKEN_SECRET)
// src/server/rate-limit.ts
export interface RateLimiter { isAllowed(key: string, nowMs: number): boolean; record(key: string, nowMs: number): void; reset(): void }
export function createRateLimiter(opts: { limit: number; windowMs: number; maxKeys?: number /* 10_000 */ }): RateLimiter;
// src/server/client-ip.ts
export function getClientIp(headers: { get(name: string): string | null }, trustedHops: number): string | null;
```

### Booking server core (T11, `import "server-only"`)
```ts
// src/server/booking/schema.ts
export const bookingInputSchema; // z.object over BookingValues: trims; name 2–80, address 5–200, phone via normalizeVnPhone (transform + custom issue), enums, preferredTime/description optional ("" -> null), consent literal true
export type BookingInput = z.output<typeof bookingInputSchema>; // must equal: { customerName: string; phone: string /* E.164 */; address: string; serviceCategory: ServiceCategory; urgency: Urgency; preferredTime: string | null; description: string | null; consent: true };
export function readBookingForm(fd: FormData): { raw: BookingValues; formToken: string | null; honeypot: string }; // non-string entries -> ""
// src/server/booking/repository.ts
export async function insertRepairRequest(input: BookingInput, now: Date): Promise<{ id: string }>; // one transaction: request (consentAt = now) + event {fromStatus: null, toStatus: "new"}
// src/server/booking/submit.ts
export type SubmitResult = { ok: true; saved: boolean } | { ok: false; state: Exclude<BookingFormState, { status: "idle" }> };
export interface SubmitDeps { insert: typeof insertRepairRequest; secret: string; limiters: { ip: RateLimiter; phone: RateLimiter; global: RateLimiter } }
export async function processBookingSubmission(fd: FormData, ctx: { nowMs: number; clientIp: string | null }, deps: SubmitDeps): Promise<SubmitResult>;
export const bookingLimiters: SubmitDeps["limiters"]; // module singletons: ip 5/10min, phone 3/60min, global 50/10min
```
Vietnamese messages (exact): name "Vui lòng nhập họ tên (2–80 ký tự)"; phone "Số điện thoại chưa đúng (VD: 0912 345 678)"; address "Vui lòng nhập địa chỉ (5–200 ký tự)"; category "Vui lòng chọn loại dịch vụ"; urgency "Vui lòng chọn mức độ"; preferredTime/description "Nội dung quá dài"; consent "Vui lòng đồng ý để chúng tôi liên hệ". UI alerts: too_fast "Bạn gửi hơi nhanh. Vui lòng bấm Gửi lại."; expired "Phiên biểu mẫu đã hết hạn. Vui lòng bấm Gửi lại."; rate_limited "Bạn đã gửi nhiều yêu cầu. Để được hỗ trợ ngay, vui lòng gọi {phoneDisplay}."; server_error "Hệ thống đang bận. Vui lòng gọi {phoneDisplay} để được hỗ trợ ngay."

### Server Action — `src/app/dat-lich/actions.ts` (T12)
```ts
"use server";
export async function submitBooking(prev: BookingFormState, fd: FormData): Promise<BookingFormState>;
```
Inside `try`: `getServerEnv()`, `getClientIp(await headers(), env.TRUSTED_PROXY_HOPS)`, `processBookingSubmission(fd, { nowMs: Date.now(), clientIp }, { insert: insertRepairRequest, secret: env.FORM_TOKEN_SECRET, limiters: bookingLimiters })`; any throw → `{ status: "server_error", values: readBookingForm(fd).raw }` + log fixed string only. After the `try`: if `ok` → `redirect("/dat-lich/thanh-cong")` (outside try/catch — redirect throws).
`BookingForm` (`"use client"`): `(p: { action: typeof submitBooking; initialToken: string })`, `useActionState(p.action, BOOKING_INITIAL_STATE)`; hidden `formToken` = the latest `retry` result's `state.formToken` if there has been one, else `p.initialToken` (kept in component state, updated during render; later `invalid`/`rate_limited`/`server_error` results keep it. Without JS each post re-renders the page with empty component state: a `retry` render holds `state.formToken`, any other holds the newly issued `p.initialToken`); inputs use `defaultValue`/`defaultChecked` from `state.values` (React resets forms after actions; defaults re-apply). Category + urgency are radio cards (default urgency `urgent`).

### Env / ops
`env.example` adds:
```
# Signs booking-form tokens (min 32 chars). Dev value below; production: openssl rand -hex 32
FORM_TOKEN_SECRET=dev-only-form-token-secret-change-me-0000
# Reverse proxies in front of the app that append X-Forwarded-For (0 = none / do not trust)
# TRUSTED_PROXY_HOPS=0
```
`compose.yaml` `app.environment`: `FORM_TOKEN_SECRET: ${FORM_TOKEN_SECRET:?FORM_TOKEN_SECRET is required}`, `TRUSTED_PROXY_HOPS: ${TRUSTED_PROXY_HOPS:-0}` (not on `migrate`). `vitest.integration.config.mts` `test.env` adds `FORM_TOKEN_SECRET: process.env.FORM_TOKEN_SECRET ?? "integration-test-form-token-secret-000000"`.

### Routes & metadata
Each page exports `metadata` with `title`, `description`, `alternates.canonical` = its path. Sitemap (T6): `/`, `/sua-dien`, `/sua-nuoc`, `/bang-gia`, `/dat-lich`, `/chinh-sach-bao-mat` (not `/dat-lich/thanh-cong`). `/dat-lich` calls `await connection()` (from `next/server`) before `issueFormToken()`.

## Tasks
Each task: lint, typecheck, `npm test`, `npm run build` pass with no `.env` and no DB. UI track T1–T7 (user can preview after T4); backend track T8–T11 can run in parallel with T2–T7.

| ID | Task | Files | Depends on |
|----|------|-------|------------|
| T1 | Design tokens, animations, primitives | `src/app/globals.css`, `src/config/site.ts`, `src/lib/contact.ts`, `src/lib/contact.test.ts`, `src/components/icons.tsx`, `src/components/ui.tsx` | — |
| T2 | Site shell | `src/app/layout.tsx`, `src/app/template.tsx`, `src/components/site-header.tsx` (incl. `SampleBanner`), `src/components/site-footer.tsx`, `src/components/call-bar.tsx`, `src/components/shell.test.tsx` | T1 |
| T3 | Sample content + formatting | `src/content/{prices,services,home}.ts`, `src/lib/format.ts`, `src/content/content.test.ts` | — |
| T4 | Home: hero + stats + count-up | `src/components/count-up.tsx`, `src/components/count-up.test.tsx`, `src/components/home/hero.tsx`, `src/components/home/stats.tsx`, `src/app/page.tsx`, `src/app/page.test.tsx` | T2, T3 |
| T5 | Home: remaining sections | `src/components/service-cards.tsx`, `src/components/process-steps.tsx`, `src/components/faq-list.tsx`, `src/components/price-table.tsx`, `src/components/cta-band.tsx`, `src/app/page.tsx` | T4 |
| T6 | Service pages, price list, sitemap | `src/components/service-page.tsx`, `src/app/sua-dien/page.tsx`, `src/app/sua-nuoc/page.tsx`, `src/app/bang-gia/page.tsx`, `src/app/sitemap.ts`, `src/app/seo.test.ts`, `src/components/pages.test.tsx` | T5 |
| T7 | Privacy, 404, error, favicon, JSON-LD | `src/app/chinh-sach-bao-mat/page.tsx`, `src/app/not-found.tsx`, `src/app/error.tsx`, `src/app/icon.svg`, `src/components/local-business-jsonld.tsx` (+ `.test.tsx`), `src/app/layout.tsx` (render JSON-LD) | T2 |
| T8 | Booking types, phone, DB schema + migration | `src/lib/booking.ts`, `src/lib/phone.ts`, `src/lib/phone.test.ts`, `src/server/db/schema.ts`, `drizzle/**` (generated) | — |
| T9 | Env + ops docs | `src/server/env.ts`, `src/server/env.test.ts`, `env.example`, `compose.yaml`, `vitest.integration.config.mts`, `docs/DEPLOY.md` | — |
| T10 | Anti-spam primitives | `src/server/{form-token,rate-limit,client-ip}.ts` + `.test.ts` each | T9 |
| T11 | Booking server core | `src/server/booking/{schema,repository,submit}.ts`, `src/server/booking/submit.test.ts`, `src/server/booking/repository.integration.test.ts` | T8, T10 |
| T12 | Booking UI + action + success | `src/app/dat-lich/page.tsx`, `src/app/dat-lich/actions.ts`, `src/components/booking/booking-form.tsx`, `src/components/booking/booking-form.test.tsx`, `src/app/dat-lich/thanh-cong/page.tsx` | T2, T7, T11 |

### T1 — Tokens, animations, primitives
1. `globals.css`: keep `@import "tailwindcss"` + font stack; add tokens, base styles (`html { scroll-padding-bottom: 5rem }` below md, focus-visible ring, `.sr-only` is Tailwind's), keyframes `blob, float, ping, rise, call-pulse, page-enter, reveal, wiggle, draw` and classes `.anim-blob, .anim-float, .anim-ping, .anim-rise, .call-pulse, .page-enter, .reveal, .hp-field` per Decisions. Every `animation` declaration sits inside `@media (prefers-reduced-motion: no-preference)` (`.reveal` additionally in `@supports`). `.hp-field { position:absolute; left:-10000px; width:1px; height:1px; overflow:hidden }`.
2. `site.ts`: add fields from Shared interfaces (keep PLACEHOLDER comments).
3. `contact.ts` + test; `icons.tsx`; `ui.tsx` per interfaces (pulse adds `call-pulse` + `relative`).

### T2 — Site shell
1. `layout.tsx`: body classes (tokens, mobile bottom padding), skip link, `SampleBanner`, `SiteHeader`, `<main id="main">{children}</main>`, `SiteFooter`, `StickyCallBar`. Keep existing metadata/viewport.
2. `template.tsx`: `<div className="page-enter">{children}</div>`.
3. `shell.test.tsx` (jsdom): header + call bar contain `a[href="tel:+84900000000"]` and `a[href="https://zalo.me/0900000000"]`; banner text shown when `isSample`; footer links to `/chinh-sach-bao-mat`; no element with class `page-enter`/`anim-*` inside the call bar.

### T3 — Content
Exact price table + notes from Shared interfaces; services/home copy in Vietnamese per Decisions (no testimonials/ratings/counts). `content.test.ts`: ids unique; every item has `priceFrom > 0` and `priceTo > priceFrom` when set; each category has ≥ 6 items; `formatPrice` cases (single, range, "Từ"); `homeStats` contains `priceList.items.length`; every stat is either one of the facts or `sample: true`; no content string contains "đánh giá", "khách hàng hài lòng", "năm kinh nghiệm", "★".

### T4 — Home hero + stats
Hero and stats per Design. `page.tsx` renders Hero + Stats + CTA placeholder section (T5 completes). Tests: `count-up.test.tsx` (jsdom) — initial render shows final value text; with `matchMedia` reduce → value unchanged after effects; no `IntersectionObserver` → unchanged. `page.test.tsx`: h1 present, call link `tel:` in hero, sample stat shows "Mẫu".

### T5 — Home sections
Components per Design; `PriceTable(p: { items: PriceItem[]; caption: string; showSampleBadge: boolean })` uses a semantic `<table>`; FAQ uses `<details>/<summary>`. Add `.reveal` to sections below the hero only. Extend `page.test.tsx` lightly if needed (≤ file list).

### T6 — Service pages, price list, sitemap
`ServicePage(p: { category: ContentCategory })`; both routes static with metadata from `services`. `bang-gia` per Design with `id="dien"` / `id="nuoc"`. Sitemap entries per Routes. Tests: sitemap lists the 6 URLs and not `/dat-lich/thanh-cong`; `pages.test.tsx` renders `ServicePage` for each category (h1 + its price rows) and the price page shows "Giá mẫu".

### T7 — Privacy, 404, error, favicon, JSON-LD
Privacy text per Decisions with a `SampleBadge`-style notice "Bản mẫu — chủ doanh nghiệp cần rà soát theo quy định pháp luật về bảo vệ dữ liệu cá nhân." JSON-LD: `<script type="application/ld+json">` with `JSON.stringify(data).replace(/</g, "\\u003c")`, `@type: ["Electrician", "Plumber"]`. Test: returns nothing when `isSample` true; with a mocked non-sample config (`vi.mock("@/config/site")`) output has `telephone` and no `offers`/`priceRange`/`aggregateRating`.

### T8 — Types, phone, schema
Files per interfaces; generate migration; `phone.test.ts` covers all examples in the interface. Verify with dev DB: `npm run db:up && DATABASE_URL=postgres://app:app_dev_password@localhost:5433/app_dev npm run db:migrate` (twice = no-op).

### T9 — Env + ops
1. `env.ts` per interfaces; update `env.test.ts`: valid input now includes the secret; missing/short `FORM_TOKEN_SECRET` → error naming it without its value; `TRUSTED_PROXY_HOPS` default 0, `""` → 0, `"1"` → 1, `"9"` → error; each committed sample secret → error in production, accepted in development/test.
2. `env.example`, `compose.yaml`, `vitest.integration.config.mts` per Env / ops.
3. `docs/DEPLOY.md` (stay ≤ ~60 lines): Configure — `FORM_TOKEN_SECRET` (`openssl rand -hex 32`, required; rotating it only makes open forms ask "Gửi lại"; production rejects the committed sample values); `TRUSTED_PROXY_HOPS` (keep 0 until a reverse proxy appends `X-Forwarded-For`; then 1; 2 if Cloudflare is also in front; the proxy must pass the original `Host` header or Server Actions are rejected). Local dev — add the two lines from `env.example` to an existing `.env`. New section "Checking repair requests (until admin ships)":
   ```
   # dev
   docker compose -f compose.dev.yaml exec db psql -U app -d app_dev -c "select created_at, customer_name, phone, service_category, urgency, status from repair_requests order by created_at desc limit 20;"
   # production
   docker compose exec db psql -U app -d app -c "select created_at, customer_name, phone, service_category, urgency, status from repair_requests order by created_at desc limit 20;"
   ```
   with the warning: output is personal data — do not paste it into chats, tickets or logs.

### T10 — Anti-spam primitives
Per interfaces. Tests: token ok at 3 s, too_fast at 1 s, expired at 2 h + 1 ms, tampered signature/garbage/null → invalid, future → invalid; limiter allows `limit` then blocks, resets after window, `isAllowed` does not consume, overflow behaviour; client IP: hops 0 → null even with header; hops 1 → last entry; hops 2 → second-to-last; too few entries / invalid / missing → null; IPv6 accepted.

### T11 — Booking server core
Per interfaces and the anti-spam order. `submit.test.ts` (fake `insert`, fresh limiters per test, fixed secret): honeypot → `{ok:true, saved:false}`, insert not called, `console.warn` called only with `"booking: honeypot"`; too_fast / expired / invalid token → `retry` with the replacement token (Decisions, anti-spam 2) and values echoed; invalid fields → `invalid` with exact messages, limiters not recorded; valid → insert called with E.164 phone, `{ok:true, saved:true}`; 4th submit same phone within hour → `rate_limited`; `clientIp: null` → per-IP limiter untouched; insert throws → `server_error`, and `console.error` spy called only with `"booking: insert failed"` and a code (assert no argument contains the name/phone). `repository.integration.test.ts`: insert, read back row + one event `null → new`, delete row (cascade), `afterAll(closeDb)`.

### T12 — Booking UI
Page, form, action, success per Design + interfaces; urgent hotline box above the form; consent label links to privacy; error summary links. `booking-form.test.tsx` (jsdom, pass a `vi.fn()` action): renders all named fields with `required` on name/phone/address/consent; honeypot is inside `.hp-field` with `tabIndex=-1` and `aria-hidden` wrapper; hidden `formToken` equals `initialToken`; consent link `href="/chinh-sach-bao-mat"`. Rendering the `invalid`/`rate_limited` state is covered by exporting a pure `BookingAlerts({ state })` from the same file and testing that rate_limited/server_error show `tel:` + Zalo links and invalid shows `#field-phone` link. Manual check (record in Notes): with JS disabled in the browser, a valid submit lands on the success page and the row appears via the T9 psql command; an invalid submit shows errors with values kept.

## Acceptance criteria
- [ ] `package.json` / `package-lock.json` dependency lists unchanged.
- [ ] `npm run lint`, `typecheck`, `npm test`, `npm run build` pass with no `.env` and no DB; `next build` lists `/`, `/sua-dien`, `/sua-nuoc`, `/bang-gia`, `/chinh-sach-bao-mat`, `/dat-lich/thanh-cong` as static and `/dat-lich` as dynamic.
- [ ] `npm run db:up`, migrate (twice), `npm run test:integration` pass; tables `repair_requests`, `request_status_events` exist.
- [ ] Only the 3 allowed files contain `"use client"`.
- [ ] Every `animation`/`animation-name` in `globals.css` is inside `@media (prefers-reduced-motion: no-preference)`; header, footer and sticky bar have no entrance animation; no call/booking button or `<h1>` has an element-level entrance animation (the shared `.page-enter` wrapper is the only exception).
- [ ] Server HTML (curl) of every page contains its full text, final stat numbers, `tel:+84…` and `https://zalo.me/…` links; mobile sticky bar present on every page.
- [ ] Visible sample labels: top banner, "Giá mẫu" on price tables, "Mẫu" on sample stats, privacy sample notice. No testimonials/ratings/certifications/customer counts. No JSON-LD in HTML while `isSample` is true.
- [ ] Booking without JS: valid submit → `/dat-lich/thanh-cong` and row saved with phone `+84…`, `status=new`, `consent_at` set, 1 status event; invalid submit → field errors, input preserved.
- [ ] Honeypot submit → success page, no row. Submit < 3 s after load → "Gửi lại" message, input kept. 4th request for the same phone within an hour → rate-limited message with Call + Zalo buttons.
- [ ] No name/phone/address/IP in logs, URLs or error messages (unit-tested for the DB-failure path).
- [ ] `FORM_TOKEN_SECRET`/`TRUSTED_PROXY_HOPS` present in `env.ts`, `env.example`, `compose.yaml`, `docs/DEPLOY.md`; `docker compose config` without `FORM_TOKEN_SECRET` fails with "FORM_TOKEN_SECRET is required".
- [ ] `docs/DEPLOY.md` documents the psql check for dev and production.
- [ ] Lighthouse mobile (manual, record in Notes): Accessibility ≥ 95, no layout shift from animations (CLS < 0.1).

## Out of scope
- Admin area, login, status updates UI (003); notifications to owner (004).
- Real business info, real photos/logo, OG images, real legal review of the privacy text.
- Reverse proxy/TLS, CSP, DB-backed or multi-instance rate limiting, CAPTCHA/Turnstile, PII retention purge (005).
- Any new npm dependency (animation, icon, form or UI libraries); React `<ViewTransition>` / `experimental.viewTransition`.
- Client-side (JS) validation beyond HTML attributes; analytics; i18n; PWA; dark mode.
- Editing `HUONG-DAN.md`, `CLAUDE.md`, `.claude/**`.

## Notes from implementation / review
<!-- agents append here: blockers, diagnoses, follow-ups -->
- T7 (og:url fix): the root layout's `openGraph.url: "/"` was inherited by pages without their own `openGraph`; rendered `/sua-dien`, `/sua-nuoc` and `/bang-gia` had `og:url` = home. Removed `url` from the root `openGraph` (pages, home included, now emit no `og:url`; canonical is unchanged). Guarded by `seo.test.ts`. A page that adds its own `openGraph` replaces the root object (shallow merge).
- T7: `not-found.tsx` sets `alternates: {}` so the 404 page does not inherit the root canonical `/`. T12 pages must set their own `alternates.canonical`.
- T7 follow-up (fixed after final review): `error.tsx` uses the `retry` prop, stable in the installed Next 16.4.6. `reset` re-renders without re-fetching, so it may not recover from a Server Component error (relevant to the dynamic `/dat-lich`).
- T7 follow-up for T10/T11 and 005: the sample privacy text says phone/IP may be kept hashed in memory for spam protection, the IP is not stored with the request, and requests are kept 24 months after completion. Nothing purges data automatically yet (005).
- T12 manual no-JS check (2026-11-29): PASS. Production build (`next start`, env passed inline, `TRUSTED_PROXY_HOPS=0`) and dev DB; headless Chrome at 360x780 driven over the DevTools protocol with script execution disabled (no hydration confirmed).
  - Invalid phone: stays on `/dat-lich`, summary links `#field-phone`, all values kept (radios, checkbox, textarea included), summary scrolled into view and focused (`autofocus`), no row.
  - Valid: `/dat-lich/thanh-cong` (no query string); one row with `+84…` phone, `status=new`, `consent_at` set, one `null → new` event; row listed by the T9 `psql` command (output filtered to the test run).
  - Submit < 3 s: "Gửi lại" message, input kept, no row; resubmit after 3 s saved it. Honeypot: success page, no row. Bad token: "expired" message. 4th request for one phone: rate-limited message with Call + Zalo, no row.
  - With JS: values survive React's post-action form reset (also after editing radios), fresh token used on "Gửi lại", pending state shown, client-side redirect, no console errors; no horizontal overflow at 360/768/1280.
  - Unreachable DB: `server_error` with input kept; the only app log line was `booking: insert failed ECONNREFUSED`. No test name/phone/address in server logs. Test rows deleted afterwards. Lighthouse not run.
- T12 (PII in dev logs): `next dev` logs Server Function arguments by default, and `submitBooking`'s `prev` echoes the user's values (Next's formatter printed name and address for a sample state). Set `logging.serverFunctions: false` in `next.config.ts`; a dev run with two submits then logged no call lines or test values.
- T12 follow-up (fixed): the hidden `formToken` fell back to `initialToken` for every non-`retry` state, so with JS an `invalid`/`rate_limited`/`server_error` result after an `expired` retry restored the expired token. `BookingForm` now keeps the latest retry token (see Booking UI interface).
- T12 files beyond the task list: `booking-fields.tsx` (form controls, keeps files < 300 lines; no directive), `actions.test.ts`, `thanh-cong/page.test.tsx`.

## Test plan
U = unit, J = jsdom, DB = integration, M = manual. "+" = added by test-designer; the rest already existed.
- AC deps / lint, build / `"use client"` files / compose fails without secret: static checks (verifier, review), no new tests.
- AC DB migrate + tables: DB `repository.integration`, `client.integration`.
- AC animation, server HTML, sample labels, no JSON-LD: U/J `shell`, `page`, `pages`, `count-up`, `seo`, `jsonld`; CSS gating by review, curl M.
- AC booking valid/invalid: U `submit`; + `submit.edge` exact min/max lengths (Vietnamese, trimmed), 20-char phone, below-min.
- + U `phone.edge`: pasted Unicode spaces, full-width digits, two numbers, `0084`, very long input, idempotence.
- + U `actions.pipeline` (real action, pipeline, repository; fake DB client): row + event in one tx, no-query redirect, honeypot, shared limiters, hops 0/1.
- AC honeypot / too fast / 4th request: U `submit` order and limits; + 8 parallel submits save 3; IP/global block and invalid/expired keep quota.
- + J `booking-form.journey` (real form + pipeline, JS-on): too_fast/expired/invalid then resend, cleared values stay cleared, alert replacement.
- + J `booking-form.journey`: after `expired`, a later invalid/rate_limited/server_error keeps the latest retry token (also after a second expiry).
- + U `booking-form.ssr` (server render after a no-JS post): `retry` holds its token, other results hold the new page token.
- + J `dat-lich/page`: token issued only after `await connection()`; secret not in HTML; Call + Zalo before the form.
- AC no PII in logs: U `submit`, `actions`; + `actions.pipeline` every console method with `DrizzleQueryError` params; success/invalid log nothing.
- + U `next-config`: `logging.serverFunctions: false` stays (dev log would print form values).
- AC env vars: U `env`. AC DEPLOY.md psql, Lighthouse, no-JS: M (T12 Notes; Lighthouse not run).

### Final review (2026-11-29)
- reviewer: approved, no blockers/majors. Minor findings. Fixed: (1) `error.tsx` uses `retry` instead of `reset`; (2) replacement form tokens are dated by the token check result, avoiding a spurious `too_fast`; (4) data-free warning on honeypot hits. Deferred: (3) refund rate-limit quota when the insert fails.
- security-auditor: 0 critical, 0 high, 2 medium (SC-01, SC-02), 6 low. See `docs/security/audit-2026-11-29-site-content.md`. SC-04 fixed; SC-01 and SC-02 deferred; the other findings are not fixed.
- Not verified: build with no `.env` file on disk; Lighthouse mobile; no-JS check in a real browser after the form-token fix; production Docker stack with this feature; card hover with a real mouse.
