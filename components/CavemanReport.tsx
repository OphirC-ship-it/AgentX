"use client";

import Image from "next/image";
import { FormEvent, useMemo, useState } from "react";
import { DownloadPdfButton } from "@/components/DownloadPdfButton";
import { WhoVisited } from "@/components/WhoVisited";
import { ReadinessHero } from "@/components/ReadinessHero";
import { HowWeTested } from "@/components/HowWeTested";
import { MuseReadyCard } from "@/components/MuseReadyCard";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import {
  buildCavemanActions,
  buildCavemanTechBrief,
  buildFixWithAiPrompt,
  cavemanCopy,
  moodFromScore,
  neighborSentence,
  visibleCavemanStory,
  type CavemanScan,
} from "@/lib/caveman-report";
import { hostnameOf } from "@/lib/audit-report";
import type { ReportLang } from "@/lib/report-mode";
import { cacheScan } from "@/lib/scan-cache";
import { scanPath } from "@/lib/scan-path";
import { SCAN_FETCH_INIT } from "@/lib/scan-view-load";
import { visitorTechBrief, visitorsFromScan } from "@/lib/visitors";
import { museTechBrief } from "@/lib/muse-ready";
import { methodologyText } from "@/lib/methodology";
import type { ScanRecord, TeaserScan } from "@/lib/types";
import Link from "next/link";

type ReportScan = (TeaserScan & { locked: true }) | (ScanRecord & { locked: false });

export function CavemanReport({
  scan,
  lang,
  googleOAuthConfigured,
  demoAuthEnabled,
  onLangChange,
}: {
  scan: ReportScan;
  lang: ReportLang;
  googleOAuthConfigured: boolean;
  demoAuthEnabled: boolean;
  onLangChange: (lang: ReportLang) => void;
}) {
  const copy = cavemanCopy(lang);
  const story = useMemo(() => visibleCavemanStory(scan, lang), [scan, lang]);
  const actions = useMemo(() => buildCavemanActions(scan, lang), [scan, lang]);
  const locked = scan.locked;

  return (
    <div className="caveman-report space-y-5" dir={copy.dir} lang={lang}>
      <div className="flex justify-end">
        <div className="caveman-lang" role="group" aria-label={lang === "he" ? "שפה" : "Language"}>
          <button type="button" className={lang === "he" ? "is-active" : ""} onClick={() => onLangChange("he")}>
            עברית
          </button>
          <button type="button" className={lang === "en" ? "is-active" : ""} onClick={() => onLangChange("en")}>
            English
          </button>
        </div>
      </div>

      <section className="caveman-hero glass-hero p-5 sm:p-7">
        <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:items-center sm:text-start">
          <Image
            src="/brand/cavemen-campfire.png"
            alt=""
            width={934}
            height={764}
            className="brand-melt caveman-hero-art h-28 w-auto sm:h-32"
            unoptimized
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[#f58220]">{copy.chromeLead}</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">{copy.storyTitle}</h2>
            <p className="mt-3 text-base leading-7 text-[#d5deea]">{copy.storyLead}</p>
            <p className="mt-2 text-sm text-[#94A3B8]">{hostnameOf(scan.url)}</p>
          </div>
        </div>
      </section>

      <ReadinessHero scan={scan} lang={lang} variant="caveman" />

      <HowWeTested scan={scan} lang={lang} variant="caveman" />

      <MuseReadyCard scan={scan} lang={lang} variant="caveman" />

      <WhoVisited scan={scan} lang={lang} variant="caveman" />

      <section className="glass-panel p-5 sm:p-6">
        <h3 className="text-xl font-semibold tracking-tight">{copy.visitTitle}</h3>
        <ol className="caveman-timeline mt-5">
          {story.map((stop, index) => (
            <li key={stop.id} className="caveman-stop" style={{ animationDelay: `${index * 80}ms` }}>
              <div className="caveman-stop-emoji" aria-hidden="true">
                {stop.emoji}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-white">{stop.title}</p>
                  <span className={`caveman-mark caveman-mark-${stop.status}`}>{stop.mark}</span>
                </div>
                <p className="mt-2 text-base leading-7 text-[#d5deea]">{stop.sentence}</p>
              </div>
            </li>
          ))}
        </ol>
        {locked ? <p className="mt-4 text-sm text-[#94A3B8]">{copy.teaserNote}</p> : null}
      </section>

      {locked ? (
        <section className="glass-panel p-6">
          <h3 className="text-xl font-semibold tracking-tight">{copy.unlockTitle}</h3>
          <p className="mt-3 text-sm leading-6 text-[#d5deea]">{copy.unlockLead}</p>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            <GoogleSignInButton
              returnTo={scanPath(scan.id, scan.url, { mode: "caveman", lang })}
              configured={googleOAuthConfigured}
            />
            {demoAuthEnabled ? (
              <Link
                href={`/sign-in?returnTo=${encodeURIComponent(scanPath(scan.id, scan.url, { mode: "caveman", lang }))}`}
                className="btn btn-ghost"
              >
                {copy.demoSignIn}
              </Link>
            ) : null}
          </div>
        </section>
      ) : (
        <>
          <section className="glass-panel p-5 sm:p-6">
            <h3 className="text-xl font-semibold tracking-tight">{copy.actionsTitle}</h3>
            <ol className="mt-5 space-y-3">
              {actions.map((action) => (
                <li key={action.id} className="caveman-action">
                  <span className="caveman-action-emoji" aria-hidden="true">
                    {action.emoji}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-white">{action.title}</p>
                      <span className="caveman-ease">{action.easeLabel}</span>
                    </div>
                    <p className="mt-2 text-sm leading-6 text-[#d5deea]">{action.why}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <NeighborCard scan={scan} lang={lang} />
        </>
      )}

      <CloserCard scan={scan} lang={lang} locked={locked} />
    </div>
  );
}

function NeighborCard({ scan, lang }: { scan: ReportScan; lang: ReportLang }) {
  const copy = cavemanCopy(lang);
  const [value, setValue] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [neighbor, setNeighbor] = useState<CavemanScan | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const url = normalizeNeighbor(value);
      const response = await fetch("/api/scan", {
        ...SCAN_FETCH_INIT,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = (await response.json()) as (TeaserScan | (ScanRecord & { locked: false })) & {
        id?: string;
        error?: string;
        scanToken?: string;
      };
      if (!response.ok || !data.id || !data.scanToken) {
        throw new Error(data.error || copy.neighborError);
      }
      cacheScan({
        id: data.id,
        scanToken: data.scanToken,
        teaser: {
          id: data.id,
          url: data.url,
          createdAt: data.createdAt,
          latencyMs: data.latencyMs,
          status: data.status,
          error: data.error,
          errorDetails: data.errorDetails ?? null,
          diagnosticsPreview: "diagnosticsPreview" in data ? data.diagnosticsPreview ?? null : null,
          overallScore: data.overallScore,
          subScores: data.subScores,
          highlights: data.highlights,
          agents: data.agents.map((agent) => ({
            id: agent.id,
            name: agent.name,
            status: agent.status,
            summary: agent.summary,
          })),
          cloudflare: data.cloudflare,
          actionability: data.actionability ?? null,
          journey: data.journey ?? null,
          locked: true,
        },
        full: data.locked === false ? data : undefined,
      });
      setNeighbor({
        id: data.id,
        url: data.url,
        locked: true,
        status: data.status,
        error: data.error,
        overallScore: data.overallScore,
        subScores: data.subScores,
        agents: data.agents,
        actionability: data.actionability ?? null,
        journey: data.journey ?? null,
      });
    } catch (err) {
      setNeighbor(null);
      setError(err instanceof Error ? err.message : copy.neighborError);
    } finally {
      setPending(false);
    }
  }

  const mine = moodFromScore(scan.overallScore, lang);
  const theirs = neighbor ? moodFromScore(neighbor.overallScore, lang) : null;

  return (
    <section className="glass-panel p-5 sm:p-6">
      <h3 className="text-xl font-semibold tracking-tight">{copy.neighborTitle}</h3>
      <p className="mt-2 text-sm leading-6 text-[#d5deea]">{copy.neighborLead}</p>
      <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-3 sm:flex-row">
        <input
          className="input"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={copy.neighborPlaceholder}
          aria-label={copy.neighborPlaceholder}
          required
        />
        <button className="btn btn-primary min-w-28" disabled={pending} type="submit">
          {pending ? copy.neighborPending : copy.neighborButton}
        </button>
      </form>
      {error ? <p className="mt-3 text-sm text-[#fb7185]">{error}</p> : null}
      {neighbor && theirs ? (
        <div className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FaceScore label={copy.you} host={hostnameOf(scan.url)} face={mine.face} line={mine.line} score={mine.score} />
            <FaceScore label={copy.neighbor} host={hostnameOf(neighbor.url)} face={theirs.face} line={theirs.line} score={theirs.score} />
          </div>
          <p className="rounded-2xl border border-[#1E293B] bg-[#111C33] p-4 text-base leading-7 text-white">
            {neighborSentence(scan, neighbor, lang)}
          </p>
        </div>
      ) : null}
    </section>
  );
}

function FaceScore({
  label,
  host,
  face,
  line,
  score,
}: {
  label: string;
  host: string;
  face: string;
  line: string;
  score: number;
}) {
  return (
    <article className="rounded-2xl border border-[#1E293B] bg-[#111C33] p-4 text-center">
      <p className="text-xs font-semibold text-[#f58220]">{label}</p>
      <p className="mt-1 truncate text-sm text-[#94A3B8]">{host}</p>
      <p className="caveman-face mt-3 text-5xl">{face}</p>
      <p className="mt-2 font-semibold text-white">{line}</p>
      <p className="caveman-score mt-1">{score}</p>
    </article>
  );
}

function CloserCard({ scan, lang, locked }: { scan: ReportScan; lang: ReportLang; locked: boolean }) {
  const copy = cavemanCopy(lang);
  const [toast, setToast] = useState<string | null>(null);

  async function copyText(value: string, done = copy.copied) {
    try {
      await navigator.clipboard.writeText(value);
      setToast(done);
      window.setTimeout(() => setToast(null), 1800);
    } catch {
      setToast(copy.copyFailed);
    }
  }

  async function shareStory() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: copy.storyTitle, text: copy.closer, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await copyText(url, copy.shared);
  }

  function sendToTech() {
    document.getElementById("caveman-tech-note")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <>
      <section className="caveman-closer glass-panel p-5 text-center sm:p-6">
        <p className="text-2xl font-semibold leading-8 text-white">{copy.closer}</p>
        <p className="mt-3 text-base leading-7 text-[#d5deea]">{copy.closerLead}</p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <button className="btn btn-primary" type="button" onClick={() => void shareStory()}>
            {copy.share}
          </button>
          {locked ? null : (
            <button className="btn btn-ghost" type="button" onClick={sendToTech}>
              {copy.sendTech}
            </button>
          )}
        </div>
        {toast ? <p className="mt-3 text-sm text-[#f58220]">{toast}</p> : null}
      </section>
      {locked ? null : <TechExport scan={scan as ScanRecord & { locked: false }} lang={lang} onCopy={copyText} toast={toast} />}
    </>
  );
}

function TechExport({
  scan,
  lang,
  onCopy,
  toast,
}: {
  scan: ScanRecord & { locked: false };
  lang: ReportLang;
  onCopy: (value: string) => Promise<void>;
  toast: string | null;
}) {
  const copy = cavemanCopy(lang);

  return (
    <section id="caveman-tech-note" className="glass-panel p-5 sm:p-6">
      <h3 className="text-xl font-semibold tracking-tight">{copy.techTitle}</h3>
      <p className="mt-2 text-sm leading-6 text-[#d5deea]">{copy.techLead}</p>
      <div className="mt-5 flex flex-col gap-3">
        <DownloadPdfButton scan={scan} label={copy.downloadPdf} />
        <button className="btn btn-ghost" type="button" onClick={() => void onCopy(window.location.href)}>
          {copy.copyLink}
        </button>
        <button
          className="btn btn-ghost"
          type="button"
          onClick={() =>
            void onCopy(
              `${buildCavemanTechBrief(scan)}\n\nWho visited you\n${visitorTechBrief(visitorsFromScan(scan, "en"))}${
                scan.museReady ? `\n\n${museTechBrief(scan.museReady)}` : ""
              }\n\n${methodologyText("en", scan)}`,
            )
          }
        >
          {copy.copyBrief}
        </button>
        <button className="btn btn-ghost" type="button" onClick={() => void onCopy(buildFixWithAiPrompt(scan))}>
          {copy.copyPrompt}
        </button>
      </div>
      {toast ? <p className="mt-3 text-sm text-[#f58220]">{toast}</p> : null}
    </section>
  );
}

function normalizeNeighbor(value: string): string {
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}
