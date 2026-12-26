"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import type { ReportLang } from "@/lib/report-mode";

export function LogFollowup({
  scanId,
  url,
  locked,
  lang,
}: {
  scanId: string;
  url: string;
  locked: boolean;
  lang: ReportLang;
}) {
  const { status, googleOAuthConfigured, demoAuthEnabled } = useAuth();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const he = lang === "he";

  async function openSite() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/sites/ensure", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = (await response.json()) as { site?: { id: string }; error?: string };
      if (!response.ok || !data.site) throw new Error(data.error || "Could not open this site.");
      router.push(`/sites/${data.site.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open this site.");
      setPending(false);
    }
  }

  return (
    <section className="glass-panel p-5 sm:p-6" dir={he ? "rtl" : "ltr"}>
      <h2 className="text-xl font-semibold tracking-tight">
        {he ? "רוצים לראות מה באמת קרה באתר? 📜" : "Want to see what really happened on the site?"}
      </h2>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-[#b7c2d4]">
        {he
          ? "אחרי כניסה אפשר לשמור את הדוח המלא, להעלות את רשימת האורחים מהשומר של האתר, ולהשוות אותה לבדיקה."
          : "Sign in to keep the full report, upload the gatekeeper guest list, and compare it with this scan."}
      </p>
      {status === "authenticated" && !locked ? (
        <button className="btn btn-primary mt-5" type="button" disabled={pending} onClick={() => void openSite()}>
          {pending ? (he ? "פותחים…" : "Opening…") : he ? "להעלות יומן ולהשוות" : "Upload logs and compare"}
        </button>
      ) : (
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
          <GoogleSignInButton returnTo={`/scan/${scanId}`} configured={googleOAuthConfigured} />
          {demoAuthEnabled ? (
            <Link href={`/sign-in?returnTo=${encodeURIComponent(`/scan/${scanId}`)}`} className="btn btn-ghost">
              {he ? "כניסת דמו" : "Demo Sign-In"}
            </Link>
          ) : null}
        </div>
      )}
      {error ? <p className="mt-3 text-sm text-[#fb7185]">{error}</p> : null}
    </section>
  );
}
