"use client";

import { cavemanHowWeTested, buildMethodology } from "@/lib/methodology";
import type { ReportLang } from "@/lib/report-mode";
import type { ScanRecord, TeaserScan } from "@/lib/types";

type ReportScan = (TeaserScan & { locked: true }) | (ScanRecord & { locked: false });

export function HowWeTested({
  scan,
  lang,
  variant,
}: {
  scan: ReportScan;
  lang: ReportLang;
  variant: "agent" | "caveman";
}) {
  const dir = lang === "he" ? "rtl" : "ltr";

  if (variant === "caveman") {
    const panel = cavemanHowWeTested(lang);
    return (
      <details className="how-tested glass-panel p-5 sm:p-6" dir={dir} lang={lang}>
        <summary className="flex cursor-pointer items-center justify-between gap-3 text-lg font-semibold text-white">
          <span>{panel.title}</span>
          <span className="how-tested-toggle" aria-hidden="true" />
        </summary>
        <div className="mt-4 space-y-3">
          {panel.lines.map((line) => (
            <p key={line} className="text-base leading-7 text-[#d5deea]">
              {line}
            </p>
          ))}
        </div>
      </details>
    );
  }

  const panel = buildMethodology(lang, scan);
  return (
    <details className="how-tested glass-panel mt-4 p-5 sm:p-6" dir={dir} lang={lang}>
      <summary className="flex cursor-pointer items-center justify-between gap-3 text-lg font-semibold text-white">
        <span>{panel.title}</span>
        <span className="how-tested-toggle" aria-hidden="true" />
      </summary>
      <p className="mt-3 text-sm leading-6 text-[#94A3B8]">{panel.lead}</p>
      <div className="mt-4 space-y-3">
        {panel.sections.map((section) => (
          <details key={section.id} className="how-tested-section rounded-2xl border border-[#1E293B] bg-[#111C33] p-4">
            <summary className="flex cursor-pointer items-center justify-between gap-3 text-sm font-semibold text-[#22D3EE]">
              <span>{section.title}</span>
              <span className="how-tested-toggle" aria-hidden="true" />
            </summary>
            <div className="mt-3 space-y-2">
              {section.lines.map((line) => (
                <p key={line} className="text-sm leading-6 text-[#d5deea]">
                  {line}
                </p>
              ))}
              {section.items.length ? (
                <ul className="mt-3 space-y-2">
                  {section.items.map((item) => (
                    <li key={`${item.label}-${item.value}`} className="rounded-xl border border-[#1E293B] p-3">
                      <p className="text-xs font-semibold text-white">{item.label}</p>
                      <p className="how-tested-tech mt-1 text-xs leading-5 text-[#d5deea]">{item.value}</p>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </details>
        ))}
      </div>
    </details>
  );
}
