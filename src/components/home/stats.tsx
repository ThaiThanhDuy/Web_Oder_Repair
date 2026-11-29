import { CountUp } from "../count-up";
import { SampleBadge, Section } from "../ui";
import { homeStats } from "@/content/home";

const ACCENTS = ["bg-elec", "bg-water", "bg-brand", "bg-call"];

export function Stats() {
  return (
    <Section tone="surface">
      <div className="reveal">
        <h2 className="sr-only">Thông tin nhanh về dịch vụ</h2>
        <ul className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
          {homeStats.map((stat, index) => (
            <li
              key={stat.label}
              className="flex flex-col items-center rounded-card border border-line bg-white px-3 py-6 text-center shadow-sm"
            >
              <span
                aria-hidden="true"
                className={`mb-3 h-1.5 w-10 rounded-full ${ACCENTS[index % ACCENTS.length]}`}
              />
              <p className="text-4xl leading-tight font-extrabold tracking-tight text-brand-dark md:text-5xl md:leading-tight">
                <CountUp value={stat.value} suffix={stat.suffix} />
              </p>
              <p className="mt-1 text-sm text-balance text-muted md:text-base">
                {stat.label}
              </p>
              {stat.sample && (
                <p className="mt-2">
                  <SampleBadge />
                </p>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
