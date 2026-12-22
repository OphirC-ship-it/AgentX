"use client";

import Link from "next/link";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { scanPath } from "@/lib/scan-path";
import type { DiagnosticsPreview } from "@/lib/types";

export function DiagnosticsPreviewCard({
  preview,
  scanId,
  scanUrl,
  googleOAuthConfigured,
  demoAuthEnabled,
}: {
  preview: DiagnosticsPreview;
  scanId: string;
  scanUrl: string;
  googleOAuthConfigured: boolean;
  demoAuthEnabled: boolean;
}) {
  if (!preview.hasIssues) return null;
  return (
    <section className="card border-[#f58220]/40 p-6">
      <p className="text-sm uppercase tracking-[0.16em] text-[#f58220]">Infrastructure warning</p>
      <div className="mt-3 space-y-4">
        {preview.warnings.map((warning) => (
          <div key={`${warning.issueType}-${warning.headline}`}>
            <h2 className="text-xl font-semibold text-white">{warning.headline}</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#d5deea]">{warning.explanation}</p>
          </div>
        ))}
      </div>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <GoogleSignInButton returnTo={scanPath(scanId, scanUrl)} configured={googleOAuthConfigured} />
        {demoAuthEnabled ? (
          <Link href={`/sign-in?returnTo=${encodeURIComponent(scanPath(scanId, scanUrl))}`} className="btn btn-ghost">
            Demo Sign-In
          </Link>
        ) : null}
      </div>
    </section>
  );
}
