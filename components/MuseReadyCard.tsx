"use client";

import { cavemanMuseCopy } from "@/lib/caveman-report";
import { localizeMuseReport } from "@/lib/muse-ready";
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

  if (variant === "caveman") {
    const copy = cavemanMuseCopy(scan.museReady, lang);
    if (!copy) return null;
    return (
      <section className="muse-ready glass-panel p-5 sm:p-6" dir={lang === "he" ? "rtl" : "ltr"} lang={lang}>
        <p className="text-sm font-semibold text-[#f58220]">{copy.title}</p>
        <p className="mt-3 text-base leading-7 text-white">{copy.what}</p>
        <p className="mt-3 text-base leading-7 text-[#d5deea]">{copy.gotIn}</p>
        <p className="mt-3 text-base leading-7 text-white">{copy.next}</p>
      </section>
    );
  }

  const report = localizeMuseReport(scan.museReady, lang);
  const playbook = report.playbook;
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
      {!scan.locked ? (
        <details className="mt-4 rounded-2xl border border-[#1E293B] bg-[#111C33] p-4">
          <summary className="cursor-pointer text-sm font-semibold text-[#22D3EE]">
            {lang === "he" ? "הוראות מלאות לצוות" : "Full steps for the technical team"}
          </summary>
          <div className="mt-3 space-y-4 text-left text-sm leading-6 text-[#d5deea]" dir="ltr" lang="en">
            <p>
              {playbook.menuCertain
                ? "The menu path below is taken from the vendor's current public docs."
                : "The vendor's public docs do not publish one fixed click-path for every account. Follow the setting named below and the linked docs."}
            </p>
            <div>
              <p className="font-semibold text-white">What to do</p>
              <ol className="mt-2 list-decimal space-y-2 pl-5">
                {playbook.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
            <div>
              <p className="font-semibold text-white">What not to turn off</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {playbook.keepOn.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="font-semibold text-white">How to verify</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {playbook.verify.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="font-semibold text-white">Docs</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {playbook.docs.map((doc) => (
                  <li key={doc.url}>
                    <a className="text-[#22D3EE] underline" href={doc.url} target="_blank" rel="noreferrer">
                      {doc.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </details>
      ) : null}
    </section>
  );
}
