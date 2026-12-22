import Image from "next/image";
import { ScanView } from "@/components/ScanView";

export default async function ScanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="relative mx-auto w-full max-w-6xl px-5 py-10">
      <Image
        src="/brand/cavemen-campfire.png"
        alt=""
        width={934}
        height={764}
        className="scan-atmosphere brand-melt"
        aria-hidden="true"
        unoptimized
      />
      <div className="relative z-10">
        <ScanView id={id} />
      </div>
    </main>
  );
}
