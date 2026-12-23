"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ModeToggle } from "@/components/ModeToggle";
import { ResultCard } from "@/components/ResultCard";
import {
  rememberReportLang,
  rememberReportMode,
  resolveReportLang,
  useStoredReportLang,
  useStoredReportMode,
  type ReportLang,
  type ReportMode,
} from "@/lib/report-mode";
import { sitesCopy, sitesDir } from "@/lib/sites-copy";

type SiteCard = {
  id: string;
  domain: string;
  updatedAt: string;
  latestScan: { id: string; createdAt: string; score: number; status: string } | null;
  latestAnalysis: { id: string; createdAt: string; score: number; trust: string | null } | null;
  scanCount: number;
  analysisCount: number;
};

export function SitesDashboard() {
  const router = useRouter();
  const storedMode = useStoredReportMode();
  const storedLang = useStoredReportLang();
  const [modeOverride, setModeOverride] = useState<ReportMode | null>(null);
  const [langOverride, setLangOverride] = useState<ReportLang | null>(null);
  const mode = modeOverride ?? storedMode ?? "caveman";
  const lang = langOverride ?? resolveReportLang(null, storedLang, "he");
  const [sites, setSites] = useState<SiteCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/sites", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          router.push("/sign-in?returnTo=/sites");
          return;
        }
        const data = (await response.json()) as { sites?: SiteCard[]; error?: string };
        if (!response.ok) throw new Error(data.error || "Could not load sites.");
        setSites(data.sites ?? []);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load sites."));
  }, [router]);

  const copy = sitesCopy(lang, mode);

  return (
    <div className="space-y-5" dir={sitesDir(lang)} lang={lang}>
      <ModeToggle
        mode={mode}
        lang={lang}
        onChange={(next) => {
          rememberReportMode(next);
          setModeOverride(next);
        }}
      />
      <div className="flex justify-end">
        <LangSwitch
          lang={lang}
          onChange={(next) => {
            rememberReportLang(next);
            setLangOverride(next);
          }}
        />
      </div>
      <section className="glass-hero p-5 sm:p-7">
        <h1 className="text-3xl font-semibold text-white">{copy.dashboardTitle}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-[#d5deea]">{copy.dashboardLead}</p>
      </section>
      {error ? <p className="text-[#fb7185]">{error}</p> : null}
      {!sites ? <p className="text-[#b7c2d4]">{lang === "he" ? "טוען…" : "Loading…"}</p> : null}
      {sites && !sites.length ? <p className="text-[#b7c2d4]">{copy.empty}</p> : null}
      <div className="grid gap-4">
        {sites?.map((site) => (
          <ResultCard
            key={site.id}
            title={site.domain}
            tested={lang === "he" ? "שמרנו את הסריקות וניתוחי היומן של האתר הזה." : "We kept this site's scans and log analyses."}
            expected={lang === "he" ? "לראות היסטוריה ברורה לכל אתר." : "A clear history for each site."}
            why={lang === "he" ? "כדי להשוות מה הבדיקה חזתה למה שקרה באמת." : "So you can compare the scan with real traffic."}
            found={
              lang === "he"
                ? `${site.scanCount} סריקות · ${site.analysisCount} ניתוחי יומן`
                : `${site.scanCount} scans · ${site.analysisCount} log analyses`
            }
            lang={lang}
            score={site.latestScan?.score ?? site.latestAnalysis?.score ?? 50}
            details={
              <div className="space-y-2">
                {site.latestScan ? (
                  <p>
                    {lang === "he" ? "סריקה אחרונה: " : "Latest scan: "}
                    <Link className="text-[#22D3EE]" href={`/scan/${site.latestScan.id}`}>
                      {site.latestScan.score}/100
                    </Link>
                  </p>
                ) : null}
                {site.latestAnalysis ? (
                  <p>
                    {lang === "he" ? "ניתוח יומן אחרון: " : "Latest log analysis: "}
                    <Link className="text-[#22D3EE]" href={`/analyses/${site.latestAnalysis.id}`}>
                      {site.latestAnalysis.score}/100
                    </Link>
                  </p>
                ) : null}
                <Link href={`/sites/${site.id}`} className="btn btn-primary mt-2 inline-flex">
                  {copy.openSite}
                </Link>
              </div>
            }
          />
        ))}
      </div>
    </div>
  );
}

export function LangSwitch({ lang, onChange }: { lang: ReportLang; onChange: (lang: ReportLang) => void }) {
  return (
    <div className="caveman-lang" role="group" aria-label={lang === "he" ? "שפה" : "Language"}>
      <button type="button" className={lang === "he" ? "is-active" : ""} onClick={() => onChange("he")}>
        עברית
      </button>
      <button type="button" className={lang === "en" ? "is-active" : ""} onClick={() => onChange("en")}>
        English
      </button>
    </div>
  );
}
