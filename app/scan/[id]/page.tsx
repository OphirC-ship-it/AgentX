import { ScanView } from "@/components/ScanView";

export default async function ScanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-10">
      <ScanView id={id} />
    </main>
  );
}
