import type { Metadata } from "next";
import { ServicePage } from "@/components/service-page";
import { services } from "@/content/services";

const { title, metaDescription, path } = services.electrical;

export const metadata: Metadata = {
  title,
  description: metaDescription,
  alternates: { canonical: path },
};

export default function ElectricalServicePage() {
  return <ServicePage category="electrical" />;
}
