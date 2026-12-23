"use client";

import { cavemanCopy, cavemanVisitorLine } from "@/lib/caveman-report";
import { visitorsFromScan, type VisitorCard } from "@/lib/visitors";
import type { ReportLang } from "@/lib/report-mode";
import type { ScanRecord, TeaserScan } from "@/lib/types";

type ReportScan = (TeaserScan & { locked: true }) | (ScanRecord & { locked: false });

export function WhoVisited({
  scan,
  lang,
  variant,
}: {
  scan: ReportScan;
  lang: ReportLang;
  variant: "agent" | "caveman";
}) {
  const report = visitorsFromScan(scan, lang);
  const leading = report.cards.filter((card) => card.group === "leading");
  const also = report.cards.filter((card) => card.group === "also");
  const caveman = variant === "caveman";
  const copy = cavemanCopy(lang);
  const title = caveman ? copy.whoTitle : lang === "he" ? "מי ביקר אצלכם" : "Who visited you";
  const lead = caveman
    ? copy.whoLead
    : lang === "he"
      ? "כל כרטיס מראה איך הסוכן חווה את האתר, לפי בדיקה אמיתית של הזהות שלו."
      : "Each card shows how that agent experienced the site, from a real check of its identity.";
  const alsoTitle = lang === "he" ? "וגם מי שכבר בדקנו" : "And the identities we already check";
  const detailsLabel = lang === "he" ? "פתיחת הפרטים" : "Open details";

  return (
    <section className={`who-visited ${caveman ? "who-visited-caveman" : ""}`} dir={lang === "he" ? "rtl" : "ltr"} lang={lang}>
      <div className="glass-panel p-5 sm:p-6">
        <h3 className="text-xl font-semibold tracking-tight text-white">{title}</h3>
        <p className="mt-2 text-sm leading-6 text-[#d5deea]">{lead}</p>
        <div className="who-visited-grid mt-5">
          {leading.map((card) => (
            <VisitorCardView
              key={card.id}
              card={card}
              lang={lang}
              caveman={caveman}
              detailsLabel={detailsLabel}
              showDetails={!scan.locked && !caveman}
            />
          ))}
        </div>
        {caveman ? (
          <p className="mt-5 text-sm leading-6 text-[#d5deea]">{copy.whoMore}</p>
        ) : (
          <>
            <h4 className="mt-6 text-base font-semibold text-white">{alsoTitle}</h4>
            <div className="who-visited-grid mt-3">
              {also.map((card) => (
                <VisitorCardView
                  key={card.id}
                  card={card}
                  lang={lang}
                  caveman={false}
                  detailsLabel={detailsLabel}
                  showDetails={!scan.locked}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function VisitorCardView({
  card,
  lang,
  caveman,
  detailsLabel,
  showDetails,
}: {
  card: VisitorCard;
  lang: ReportLang;
  caveman: boolean;
  detailsLabel: string;
  showDetails: boolean;
}) {
  const line = caveman ? cavemanVisitorLine(card, lang) : null;
  return (
    <article className={`who-card who-card-${card.mood}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="who-mark" aria-hidden="true">
            {card.mark}
          </span>
          <div className="min-w-0">
            <p className="truncate font-semibold text-white">{card.name}</p>
            {caveman ? null : <p className="truncate text-xs text-[#94A3B8]">{card.vendor}</p>}
          </div>
        </div>
        <span className="who-face" aria-hidden="true">
          {card.face}
        </span>
      </div>
      <p className="mt-3 text-base leading-7 text-white">{line?.sentence ?? card.sentence}</p>
      {caveman ? (
        line?.note ? <p className="mt-2 text-sm leading-6 text-[#d5deea]">{line.note}</p> : null
      ) : (
        <>
          <p className="mt-2 text-sm leading-6 text-[#d5deea]">{card.sameAsHumanLabel}</p>
          {card.identityNote ? <p className="mt-2 text-xs leading-5 text-[#94A3B8]">{card.identityNote}</p> : null}
        </>
      )}
      {showDetails && card.tech ? (
        <details className="who-visited-tech mt-3">
          <summary>{detailsLabel}</summary>
          <TechBlock card={card} />
        </details>
      ) : null}
    </article>
  );
}

function TechBlock({ card }: { card: VisitorCard }) {
  const tech = card.tech;
  if (!tech) return null;
  return (
    <dl className="who-tech">
      <div>
        <dt>Checked via</dt>
        <dd>{tech.checkedVia}</dd>
      </div>
      <div>
        <dt>User-Agent sent</dt>
        <dd>{tech.userAgentSent ?? "No vendor user-agent was sent"}</dd>
      </div>
      <div>
        <dt>robots.txt token</dt>
        <dd>{tech.robotsToken ?? "No documented token"}</dd>
      </div>
      <div>
        <dt>robots.txt</dt>
        <dd>
          {tech.robotsAllowed == null ? "Unknown" : tech.robotsAllowed ? "Allowed" : "Disallowed"}
          {tech.robotsRule ? ` · ${tech.robotsRule}` : ""}
        </dd>
      </div>
      <div>
        <dt>HTTP status</dt>
        <dd>{tech.httpStatus ?? "Unknown"}</dd>
      </div>
      <div>
        <dt>Challenge</dt>
        <dd>{tech.challenge == null ? "Unknown" : tech.challenge ? "Yes" : "No"}</dd>
      </div>
      <div>
        <dt>Cloudflare</dt>
        <dd>
          {tech.cloudflareDetected ? "Detected" : "Not detected"}
          {tech.cloudflareNote ? ` · ${tech.cloudflareNote}` : ""}
        </dd>
      </div>
      <div>
        <dt>Source</dt>
        <dd>{tech.identitySource}</dd>
      </div>
    </dl>
  );
}
