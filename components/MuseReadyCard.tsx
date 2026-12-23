"use client";

import { localizeMuseReport, museTechBrief } from "@/lib/muse-ready";
import type { ReportLang } from "@/lib/report-mode";
import type { ScanRecord, TeaserScan } from "@/lib/types";

type ReportScan = (TeaserScan & { locked: true }) | (ScanRecord & { locked: false });

export function MuseReadyCard({
  scan,
  lang,
  variant,
}: {
  scan: ReportScan;
  lang: ReportLang;
  variant: "agent" | "caveman";
}) {
  if (!scan.museReady) return null;
  const report = localizeMuseReport(scan.museReady, lang);
  const title = lang === "he" ? "מוכן למיוז" : "Ready for Muse";
  const lead =
    lang === "he"
      ? "סוכנים חתומים, כמו מיוז, צריכים שההגנה תזהה אותם ולא תעצור אותם במסך בדיקה."
      : "Signed agents such as Muse need the site defense to recognize them and not stop them with a challenge.";

  return (
    <section className="muse-ready glass-panel p-5 sm:p-6" dir={lang === "he" ? "rtl" : "ltr"} lang={lang}>
      <p className="text-sm font-semibold text-[#22D3EE]">{title}</p>
      <h3 className="mt-2 text-xl font-semibold tracking-tight text-white">{report.verdict}</h3>
      <p className="mt-3 text-base leading-7 text-[#d5deea]">{lead}</p>
      <p className="mt-3 text-base leading-7 text-white">{report.shortInstruction}</p>
      <p className="mt-3 text-sm leading-6 text-[#94A3B8]">{report.honesty}</p>
      {variant === "agent" && !scan.locked ? (
        <details className="mt-4 rounded-2xl border border-[#1E293B] bg-[#111C33] p-4">
          <summary className="cursor-pointer text-sm font-semibold text-[#22D3EE]">
            {lang === "he" ? "הוראות מלאות לצוות" : "Full steps for the technical team"}
          </summary>
          <pre className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#d5deea]">{museTechBrief(report)}</pre>
        </details>
      ) : null}
    </section>
  );
}
