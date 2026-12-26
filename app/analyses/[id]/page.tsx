import { LogAnalysisView } from "@/components/LogAnalysisView";

export default async function AnalysisPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-5 sm:py-10">
      <LogAnalysisView analysisId={id} />
    </main>
  );
}
