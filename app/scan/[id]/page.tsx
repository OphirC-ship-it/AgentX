import Image from "next/image";
import { Suspense } from "react";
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
        <Suspense fallback={<p className="py-10 text-center text-[#b7c2d4]">Loading scan…</p>}>
          <ScanView id={id} />
        </Suspense>
      </div>
    </main>
  );
}
