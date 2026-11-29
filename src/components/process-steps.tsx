import { Section } from "./ui";
import { processSteps } from "@/content/home";

// Mobile: vertical timeline. md+: three columns joined by a horizontal line.
export function ProcessSteps({
  tone = "white",
}: {
  tone?: "white" | "surface";
}) {
  return (
    <Section tone={tone}>
      <div className="reveal text-center">
        <h2>Quy trình 3 bước</h2>
        <p className="mt-2 text-muted">Rõ ràng từ lúc gọi đến khi sửa xong.</p>
      </div>
      <ol className="mx-auto mt-8 grid max-w-md gap-6 md:max-w-none md:grid-cols-3">
        {processSteps.map((step, index) => (
          <li
            key={step.title}
            className="reveal relative flex gap-4 md:flex-col md:items-center md:text-center"
          >
            {index < processSteps.length - 1 && (
              <span
                aria-hidden="true"
                className="absolute top-14 -bottom-4 left-6 w-0.5 -translate-x-1/2 rounded-full bg-linear-to-b from-brand/50 to-water/30 md:top-6 md:bottom-auto md:left-[calc(50%+2.25rem)] md:h-0.5 md:w-[calc(100%-3rem)] md:translate-x-0 md:-translate-y-1/2 md:bg-linear-to-r"
              />
            )}
            {/* The <ol> already conveys the order. */}
            <span
              aria-hidden="true"
              className="flex size-12 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-brand to-brand-deep text-lg font-extrabold text-white shadow-lg ring-4 shadow-sky-900/25 ring-sky-100"
            >
              {index + 1}
            </span>
            <div>
              <h3>{step.title}</h3>
              <p className="mt-1 text-muted md:mx-auto md:max-w-xs">
                {step.description}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}
