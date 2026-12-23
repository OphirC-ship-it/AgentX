import { SiteWorkspace } from "@/components/SiteWorkspace";

export default async function SitePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-5 sm:py-10">
      <SiteWorkspace siteId={id} />
    </main>
  );
}
