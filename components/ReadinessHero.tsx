"use client";

import { HowWeTested } from "@/components/HowWeTested";
import { actionSentence, readinessFromScan } from "@/lib/readiness";
import { cavemanMetrics } from "@/lib/caveman-report";
import type { ReportLang } from "@/lib/report-mode";
import type { ScanRecord, TeaserScan } from "@/lib/types";

type ReportScan = (TeaserScan & { locked: true }) | (ScanRecord & { locked: false });

export function ReadinessHero({
  scan,
  lang,
  variant,
}: {
  scan: ReportScan;
  lang: ReportLang;
  variant: "agent" | "caveman";
}) {
  const readiness = readinessFromScan(scan);
  const oneLiner = lang === "he" ? readiness.oneLinerHe : readiness.oneLinerEn;
  const getInLabel = lang === "he" ? "נכנסים בקלות" : "Agents can get in";
  const actionLabel = lang === "he" ? "יכולים לעשות אצלך דברים" : "Agents can get things done";
  const getInSentence =
    lang === "he"
      ? readiness.getIn >= 70
        ? "סוכנים נכנסים ורואים את מה שאדם רואה."
        : readiness.getIn >= 40
          ? "סוכנים נכנסים, אבל לא תמיד רואים את אותו דבר."
          : "סוכנים נתקעים בדלת."
      : readiness.getIn >= 70
        ? "Agents get in and see what a person sees."
        : readiness.getIn >= 40
          ? "Agents get in, but they do not always see the same page."
          : "Agents get stuck at the door.";
  const actionCopy = actionSentence(scan, lang);

  if (variant === "caveman") {
    const metrics = cavemanMetrics(scan, lang);
    return (
      <section className="readiness-hero glass-panel p-5 sm:p-6" dir={lang === "he" ? "rtl" : "ltr"}>
        <div className="grid gap-4 sm:grid-cols-2">
          <FaceMetric metric={metrics.getIn} />
          <FaceMetric metric={metrics.action} />
        </div>
        <div className="mt-4">
          <HowWeTested scan={scan} lang={lang} variant="caveman" />
        </div>
        <p className="mt-5 text-center text-lg font-semibold leading-7 text-white">{metrics.oneLiner}</p>
      </section>
    );
  }

  return (
    <section className="readiness-hero mt-6" dir={lang === "he" ? "rtl" : "ltr"}>
      <div className="grid gap-3 md:grid-cols-2">
        <MetricCard emoji="😍" label={getInLabel} score={readiness.getIn} sentence={getInSentence} />
        <MetricCard emoji="🤝" label={actionLabel} score={readiness.action} sentence={actionCopy} />
      </div>
      <HowWeTested scan={scan} lang={lang} variant="agent" />
      <p className="mt-4 text-lg font-semibold leading-7 text-white">{oneLiner}</p>
      <p className="mt-1 text-sm text-[#94A3B8]">
        Combined score {readiness.overall}/100. The two scores above are the headline.
      </p>
      {readiness.checks.length ? (
        <details className="mt-4 rounded-2xl border border-[#1E293B] bg-[#111C33] p-4">
          <summary className="cursor-pointer text-sm font-semibold text-[#22D3EE]">How the action score is weighted</summary>
          <p className="mt-3 text-sm leading-6 text-[#d5deea]">{readiness.weighting}</p>
          <div className="mt-4 space-y-3">
            {readiness.checks.map((check) => (
              <article key={check.id} className="rounded-xl border border-[#1E293B] p-3">
                <p className="font-semibold text-white">
                  {check.id} · {check.score}/100 · weight {Math.round(check.weight * 100)}%
                </p>
                <p className="mt-2 text-sm text-[#d5deea]">Tested: {check.tested}</p>
                <p className="mt-1 text-sm text-[#d5deea]">Expected: {check.expected}</p>
                <p className="mt-1 text-sm text-[#d5deea]">Why it matters: {check.why}</p>
                <p className="mt-1 text-sm text-white">Found: {check.found}</p>
              </article>
            ))}
          </div>
        </details>
      ) : null}
    </section>
  );
}

function MetricCard({ emoji, label, score, sentence }: { emoji: string; label: string; score: number; sentence: string }) {
  return (
    <article className="rounded-2xl border border-[#1E293B] bg-[#111C33] p-4">
      <p className="text-sm font-semibold text-[#22D3EE]">
        {emoji} {label}
      </p>
      <p className="mt-2 text-4xl font-semibold tracking-tight text-white">{score}</p>
      <p className="mt-2 text-sm leading-6 text-[#d5deea]">{sentence}</p>
    </article>
  );
}

function FaceMetric({ metric }: { metric: { label: string; face: string; sentence: string; score: number } }) {
  return (
    <article className="rounded-2xl border border-[#1E293B] bg-[#111C33] p-4 text-center">
      <p className="text-sm font-semibold text-[#f58220]">{metric.label}</p>
      <p className="caveman-face mt-3" aria-hidden="true">
        {metric.face}
      </p>
      <p className="mt-3 text-base leading-7 text-white">{metric.sentence}</p>
      <p className="caveman-score mt-2">{metric.score}</p>
    </article>
  );
}
