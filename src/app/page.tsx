import { siteConfig } from "@/config/site";

export default function Home() {
  return (
    <div className="p-4">
      <h1 className="text-2xl font-bold">{siteConfig.name}</h1>
      <p className="mt-2">{siteConfig.description}</p>
    </div>
  );
}
