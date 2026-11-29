import { siteConfig } from "@/config/site";

const EVERY_DAY = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

// Structured data is published only for real business info. Facts only: never
// add prices, offers or ratings.
export function LocalBusinessJsonLd() {
  if (siteConfig.isSample) return null;

  const data = {
    "@context": "https://schema.org",
    "@type": ["Electrician", "Plumber"],
    name: siteConfig.name,
    url: siteConfig.url,
    telephone: siteConfig.phoneE164,
    areaServed: siteConfig.serviceArea,
    // Open 24/7. 00:00-23:59 is the usual way to say "all day".
    openingHoursSpecification: {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: EVERY_DAY,
      opens: "00:00",
      closes: "23:59",
    },
  };

  return (
    <script
      type="application/ld+json"
      // Escaping "<" keeps any value from closing the script element.
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  );
}
