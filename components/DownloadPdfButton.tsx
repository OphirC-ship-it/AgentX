"use client";

import { useState } from "react";
import { buildAuditPdf, pdfFileName } from "@/lib/pdf-report";
import { loadPdfFonts } from "@/lib/pdf-fonts";
import type { ScanRecord } from "@/lib/types";

export function DownloadPdfButton({ scan, label = "Download PDF Report" }: { scan: ScanRecord; label?: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setPending(true);
    setError(null);
    try {
      const [logoDataUrl, campfireDataUrl, heroDataUrl, fonts] = await Promise.all([
        loadImage("/brand/mccann-digital-logo.png"),
        loadImage("/brand/cavemen-campfire.png"),
        loadImage("/brand/hero-banner.png"),
        loadPdfFonts(),
      ]);
      const bytes = await buildAuditPdf(scan, { logoDataUrl, campfireDataUrl, heroDataUrl, fonts });
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy], { type: "application/pdf" });
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = pdfFileName(scan.url, scan.createdAt);
      link.click();
      URL.revokeObjectURL(href);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not build the PDF report.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <button className="btn btn-primary" type="button" disabled={pending} onClick={() => void download()}>
        {pending ? "Preparing PDF…" : label}
      </button>
      {error ? <p className="mt-2 text-sm text-[#fb7185]">{error}</p> : null}
    </div>
  );
}

async function loadImage(src: string): Promise<string | null> {
  try {
    const response = await fetch(src);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
