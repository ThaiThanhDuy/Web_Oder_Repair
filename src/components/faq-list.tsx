import { Section } from "./ui";
import { faq } from "@/content/home";

// Native <details>: works without JS and with the keyboard.
export function FaqList() {
  return (
    <Section>
      <div className="mx-auto max-w-3xl">
        <h2 className="reveal text-center">Câu hỏi thường gặp</h2>
        <ul className="mt-8 space-y-3">
          {faq.map((item) => (
            <li key={item.q} className="reveal">
              <details className="group rounded-card border border-line bg-white shadow-sm transition-colors duration-150 open:border-brand/40 open:bg-surface hover:border-brand/40">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-card px-4 py-3 font-bold text-brand-dark md:px-5 [&::-webkit-details-marker]:hidden">
                  {item.q}
                  {/* Plus sign that becomes a minus when open. */}
                  <span
                    aria-hidden="true"
                    className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-sky-100 text-brand group-open:bg-brand group-open:text-white"
                  >
                    <span className="absolute h-0.5 w-3.5 rounded-full bg-current" />
                    <span className="absolute h-3.5 w-0.5 rounded-full bg-current group-open:rotate-90 motion-safe:transition-transform motion-safe:duration-150" />
                  </span>
                </summary>
                <p className="px-4 pb-4 text-muted md:px-5">{item.a}</p>
              </details>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
