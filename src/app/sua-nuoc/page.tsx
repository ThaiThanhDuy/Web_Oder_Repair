import type { Metadata } from "next";
import { ServicePage } from "@/components/service-page";
import { services } from "@/content/services";

const { title, metaDescription, path } = services.plumbing;

export const metadata: Metadata = {
  title,
  description: metaDescription,
  alternates: { canonical: path },
};

export default function PlumbingServicePage() {
  return <ServicePage category="plumbing" />;
}
