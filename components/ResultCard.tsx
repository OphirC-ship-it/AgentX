"use client";

import type { ReactNode } from "react";
import { clampScore, tierClass, tierColor, tierFromScore, type VerdictTier } from "@/lib/result-score";

export function ResultCard({
  title,
  tested,
  expected,
  why,
  found,
  score,
  details,
  eyebrow,
  lang = "en",
}: {
  title: string;
  tested: string;
  expected: string;
  why: string;
  found: string;
  score: number;
  details?: ReactNode;
  eyebrow?: string;
  lang?: "he" | "en";
}) {
  const value = clampScore(score);
  const tier = tierFromScore(value);
  const he = lang === "he";

  return (
    <article className={`result-card result-card-${tier.toLowerCase()}`} dir={he ? "rtl" : "ltr"} lang={lang}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {eyebrow ? <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#22D3EE]">{eyebrow}</p> : null}
          <h4 className="text-lg font-semibold tracking-tight text-[#F8FAFC]" dir="auto">{title}</h4>
        </div>
        <VerdictBadge tier={tier} score={value} lang={lang} />
      </div>

      <dl className="mt-4 space-y-3 text-sm leading-6 text-[#CBD5E1]">
        <div>
          <dt className="font-semibold text-[#F8FAFC]">{he ? "מה בדקנו" : "What we tested"}</dt>
          <dd dir="auto">{tested}</dd>
        </div>
        <div>
          <dt className="font-semibold text-[#F8FAFC]">{he ? "מה אנחנו מצפים ולמה זה חשוב" : "What we expect & Why it matters"}</dt>
          <dd>
            <span className="text-[#94A3B8]">{he ? "מה מצפים: " : "What we expect: "}</span>
            <span dir="auto">{expected}</span>
          </dd>
          <dd className="mt-1">
            <span className="text-[#94A3B8]">{he ? "למה זה חשוב: " : "Why it matters: "}</span>
            <span dir="auto">{why}</span>
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-[#F8FAFC]">{he ? "מה מצאנו" : "What we found"}</dt>
          <dd dir="auto">{found}</dd>
        </div>
      </dl>

      {details ? (
        <details className="result-log mt-4">
          <summary>{he ? "לפתוח יומן ופרטים טכניים" : "Open log & technical details"}</summary>
          <div className="mt-3 text-sm leading-6 text-[#CBD5E1]">{details}</div>
        </details>
      ) : null}
    </article>
  );
}

export function VerdictBadge({ tier, score, lang = "en" }: { tier: VerdictTier; score: number; lang?: "he" | "en" }) {
  const label = lang === "he" ? (tier === "Good" ? "טוב" : tier === "Fair" ? "סביר" : "חלש") : tier;
  return (
    <span className={`badge gap-1.5 ${tierClass(tier)}`} style={{ color: tierColor(tier) }}>
      <TierIcon tier={tier} />
      {label} · {clampScore(score)}/100
    </span>
  );
}

function TierIcon({ tier }: { tier: VerdictTier }) {
  if (tier === "Good") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
        <path d="M5 12.5 9.5 17 19 7.5" />
      </svg>
    );
  }
  if (tier === "Fair") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
        <path d="M12 4.5 21 20H3L12 4.5Z" />
        <path d="M12 10v4.5" />
        <path d="M12 17.2h.01" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
      <path d="M7 7l10 10M17 7 7 17" />
    </svg>
  );
}
