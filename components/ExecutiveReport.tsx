"use client";

import Image from "next/image";
import { useMemo, useState } from "react";
import { DownloadPdfButton } from "@/components/DownloadPdfButton";
import { WhoVisited } from "@/components/WhoVisited";
import { ReadinessHero } from "@/components/ReadinessHero";
import { HowWeTested } from "@/components/HowWeTested";
import { MuseReadyCard } from "@/components/MuseReadyCard";
import { E2EPanel } from "@/components/E2EPanel";
import { MissionBox } from "@/components/MissionBox";
import { ResultCard, VerdictBadge } from "@/components/ResultCard";
import { ScoreGauge } from "@/components/ScoreGauge";
import { DeepDiagnosticsReport } from "@/components/DeepDiagnosticsReport";
import {
  buildAgentMatrix,
  filterAgentMatrix,
  hostnameOf,
  type MatrixFilter,
} from "@/lib/audit-report";
import {
  buildAssistantGlance,
  buildCapabilityCards,
  buildCopyItBrief,
  buildExecutiveVerdict,
  buildItTickets,
  buildJourneyCheck,
  buildSafeToIgnore,
  buildSpotlightActions,
  cleanPageName,
  journeyHumanStatus,
} from "@/lib/executive-report";
import { executiveAuditDepth, resolveAuditDepth } from "@/lib/audit-depth";
import {
  explainAssistant,
  explainCapability,
  explainJourneyStep,
  explainOverall,
  explainPillar,
  explainTicket,
} from "@/lib/check-explainers";
import { tierColor, tierFromScore, type VerdictTier } from "@/lib/result-score";
import type { AgentJourney, AuditDepthReport, ScanRecord, TeaserScan } from "@/lib/types";

type ReportScan = (TeaserScan & { locked: true }) | (ScanRecord & { locked: false });

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "journey", label: "Live Journey" },
  { id: "it", label: "For Your IT Team" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function ExecutiveReport({ scan, lang = "en" }: { scan: ReportScan; lang?: "he" | "en" }) {
  const full = useMemo(() => asFullScan(scan), [scan]);
  const [tab, setTab] = useState<TabId>("overview");
  const [toast, setToast] = useState<string | null>(null);
  const [openStep, setOpenStep] = useState<number | null>(1);
  const [filter, setFilter] = useState<MatrixFilter>("all");
  const preview = scan.locked ? scan.diagnosticsPreview : null;
  const verdict = useMemo(() => buildExecutiveVerdict(full, preview), [full, preview]);
  const capabilities = useMemo(() => buildCapabilityCards(full, preview), [full, preview]);
  const actions = useMemo(() => buildSpotlightActions(full), [full]);
  const safeStrip = useMemo(() => buildSafeToIgnore(full), [full]);
  const assistants = useMemo(() => buildAssistantGlance(full), [full]);
  const tickets = useMemo(() => buildItTickets(full), [full]);
  const matrix = useMemo(() => (scan.locked ? [] : buildAgentMatrix(full)), [full, scan.locked]);
  const reliabilitySummary = scan.locked
    ? scan.reliabilitySummary
    : scan.reliability?.executiveSummary ?? scan.signals?.reliability?.executiveSummary ?? null;
  const markdownOrMcpDetected = scan.locked
    ? Boolean(scan.markdownOrMcpDetected)
    : Boolean(scan.reliability?.markdownOrMcpDetected ?? scan.signals?.reliability?.markdownOrMcpDetected);
  const reliability = scan.locked ? null : scan.reliability ?? scan.signals?.reliability ?? null;
  const auditExecutive = useMemo(() => executiveAuditDepth(scan.locked ? scan : full), [scan, full]);
  const auditLedger = scan.locked ? null : resolveAuditDepth(full);

  async function copyText(value: string, success: string) {
    try {
      await navigator.clipboard.writeText(value);
      setToast(success);
      window.setTimeout(() => setToast(null), 2200);
    } catch {
      setToast("Could not copy to the clipboard.");
    }
  }

  return (
    <div className="space-y-8">
      <section className="glass-hero p-6 sm:p-8">
        <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_168px_150px]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#22D3EE]">Target domain</p>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-[#F8FAFC]">{hostnameOf(scan.url)}</p>
            <h2 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-white sm:text-[2.35rem] sm:leading-tight">
              {verdict}
            </h2>
            <div className="mt-4">
              <VerdictBadge tier={tierFromScore(scan.overallScore)} score={scan.overallScore} />
            </div>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              {!scan.locked ? <DownloadPdfButton scan={full} label="Download Executive PDF" /> : null}
              <button className="btn btn-ghost" type="button" onClick={() => void copyText(buildCopyItBrief(full), "IT brief copied.")}>
                Copy 1-Click Brief for IT
              </button>
            </div>
          </div>
          <ScoreGauge score={scan.overallScore} />
          <div className="hidden overflow-hidden rounded-2xl border border-[#164E63] bg-[#111C33] lg:block">
            <Image
              src="/brand/cavemen-campfire.png"
              alt=""
              width={934}
              height={764}
              className="brand-melt mx-auto h-[118px] w-auto object-contain px-2 pt-3"
              unoptimized
            />
            <p className="px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-[0.16em] text-[#22D3EE]">McCann Digital</p>
          </div>
        </div>

        {auditExecutive ? <AuditDepthStrip strip={auditExecutive.strip} /> : null}

        <ReadinessHero scan={scan} lang={lang} variant="agent" />

        <HowWeTested scan={scan} lang={lang} variant="agent" />

        <div className="mt-6">
          <MuseReadyCard scan={scan} lang={lang} variant="agent" />
        </div>

        <div className="mt-8">
          <WhoVisited scan={scan} lang={lang} variant="agent" />
        </div>

        <div className="mt-8">
          <ResultCard
            {...explainOverall(scan.overallScore, verdict)}
            details={<p>Readiness score {scan.overallScore}/100. Access {full.subScores.access}, readability {full.subScores.readability}, metadata {full.subScores.metadata}, discovery {full.subScores.discovery}, policy {full.subScores.policy}.</p>}
          />
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {capabilities.map((card) => {
            const explained = explainCapability(card);
            return (
              <ResultCard
                key={card.id}
                {...explained}
                details={<p>{card.status} · {card.takeaway}</p>}
              />
            );
          })}
        </div>
      </section>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Report sections">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === item.id ? "bg-[#22D3EE] text-[#060913]" : "border border-[#1E293B] text-[#CBD5E1]"}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <div className="space-y-6" role="tabpanel">
          <section className="glass-panel report-accent p-6">
            <h3 className="text-xl font-semibold tracking-tight">What to do next</h3>
            <ol className="mt-5 space-y-3">
              {actions.map((action, index) => (
                <li key={action.id} className="flex flex-col gap-3 rounded-2xl border border-[#1E293B] bg-[#111C33] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#22D3EE]/40 bg-[#0F172A] text-sm font-semibold text-[#22D3EE]">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div>
                      <p className="font-semibold text-white">{action.title}</p>
                      <span className={`badge mt-2 ${action.impact === "High impact" ? "badge-partial" : "badge-good"}`}>{action.impact}</span>
                    </div>
                  </div>
                  <button className="btn btn-ghost" type="button" onClick={() => void copyText(action.ticket, "Ticket copied for IT.")}>
                    Send to IT
                  </button>
                </li>
              ))}
            </ol>
          </section>

          {auditExecutive ? <WhatWeTested pillars={auditExecutive.pillars} /> : null}

          {reliabilitySummary ? (
            <ResultCard
              title="Test reliability and consistency"
              tested="We repeated assistant visits and compared what each identity could read."
              expected="A second visit should stay as open and complete as the first."
              why="Unstable access makes assistants give different answers from one customer question to the next."
              found={reliabilitySummary}
              score={markdownOrMcpDetected ? 88 : 70}
              details={<p>{markdownOrMcpDetected ? "An AI-ready Markdown or MCP path was detected." : "No Markdown or MCP path was detected."}</p>}
            />
          ) : null}

          <p className="rounded-full border border-[#1E293B] bg-[#0B1120] px-4 py-3 text-sm text-[#94A3B8]">{safeStrip}</p>

          <section className="glass-panel report-accent p-6">
            <h3 className="text-xl font-semibold tracking-tight">AI identity and content parity</h3>
            <ParityBars scan={full} assistants={assistants} />
            <div className="mt-5 grid gap-3 lg:grid-cols-2">
              {assistants.map((card) => (
                <ResultCard key={card.id} {...explainAssistant(card)} details={<p>Assistant status: {card.status}</p>} />
              ))}
            </div>
          </section>
        </div>
      ) : null}

      {tab === "journey" ? (
        <div className="space-y-6" role="tabpanel">
          <JourneyMap journey={scan.journey} openStep={openStep} onToggle={setOpenStep} />
          <MissionBox scanId={scan.id} url={scan.url} />
        </div>
      ) : null}

      {tab === "it" ? (
        <div className="space-y-6" role="tabpanel">
          {(["Fix This Week", "Next Sprint", "Optional"] as const).map((bucket) => (
            <section key={bucket} className="glass-panel p-6">
              <h3 className="text-lg font-semibold">{bucket}</h3>
              <div className="mt-4 space-y-3">
                {tickets.some((ticket) => ticket.bucket === bucket) ? (
                  tickets
                    .filter((ticket) => ticket.bucket === bucket)
                    .map((ticket) => (
                      <ResultCard
                        key={ticket.id}
                        {...explainTicket(ticket)}
                        details={
                          <div className="space-y-3">
                            <p>
                              Owner: {ticket.owner}. Effort: {ticket.effort}.
                            </p>
                            <ul className="list-disc space-y-1 pl-5">
                              {ticket.whatToDo.map((item) => (
                                <li key={item}>{item}</li>
                              ))}
                            </ul>
                            <button className="btn btn-ghost" type="button" onClick={() => void copyText(ticket.ticket, "Ticket copied.")}>
                              Copy Ticket
                            </button>
                          </div>
                        }
                      />
                    ))
                ) : (
                  <p className="text-sm text-[#b7c2d4]">No items in this group.</p>
                )}
              </div>
            </section>
          ))}

          {scan.locked ? (
            <section className="glass-panel p-6">
              <h3 className="text-lg font-semibold">Technical evidence unlocks after sign-in</h3>
              <p className="mt-2 text-sm text-[#b7c2d4]">IT can then open server, policy, and verification details.</p>
            </section>
          ) : (
            <>
              <details className="glass-panel p-6">
                <summary className="cursor-pointer text-lg font-semibold">Technical Evidence</summary>
                <div className="mt-5 space-y-6">
                  <DeepDiagnosticsReport diagnostics={full.diagnostics} />
                  {auditLedger ? <AuditLedger ledger={auditLedger.ledger} /> : null}
                  <div>
                    <div className="flex flex-wrap gap-2">
                      {(["all", "open", "blocked", "gap"] as const).map((item) => (
                        <button
                          key={item}
                          type="button"
                          className={`rounded-full px-3 py-1.5 text-sm ${filter === item ? "bg-[#22D3EE] text-[#060913]" : "border border-[#1E293B]"}`}
                          onClick={() => setFilter(item)}
                        >
                          {item === "gap" ? "Enforcement Gap" : item[0].toUpperCase() + item.slice(1)}
                        </button>
                      ))}
                    </div>
                    <div className="mt-4 space-y-3">
                      {filterAgentMatrix(matrix, filter).map((row) => (
                        <article key={row.id} className="rounded-2xl border border-[#1E293B] bg-[#111C33] p-4 text-sm text-[#d5deea]">
                          <p className="font-semibold text-white">
                            {row.name} · {row.vendor} · {row.role}
                          </p>
                          <p className="mt-2">Declared Policy: {row.declaredPolicy}</p>
                          <p>Observed HTTP Probe: {row.observedProbe}</p>
                          <p>Nature: {row.nature}</p>
                        </article>
                      ))}
                    </div>
                  </div>
                  {reliability ? <ReliabilityEvidence reliability={reliability} /> : null}
                  {full.signals?.robots.rawPreview ? (
                    <pre className="overflow-x-auto rounded-xl border border-[#1E293B] bg-[#0B1120] p-3 text-xs leading-5 text-[#d5deea]">
                      {full.signals.robots.rawPreview}
                    </pre>
                  ) : null}
                  {full.actionability ? (
                    <p className="text-sm text-[#d5deea]">
                      Forms: {full.actionability.formCount}. Email links: {full.actionability.mailto.length}. Phone links: {full.actionability.tel.length}.
                    </p>
                  ) : null}
                </div>
              </details>
              <E2EPanel scanId={scan.id} url={scan.url} />
            </>
          )}
        </div>
      ) : null}

      {toast ? (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#22D3EE] px-4 py-2 text-sm font-semibold text-[#060913]">
          {toast}
        </div>
      ) : null}
    </div>
  );
}

function JourneyMap({
  journey,
  openStep,
  onToggle,
}: {
  journey?: AgentJourney | null;
  openStep: number | null;
  onToggle: (index: number | null) => void;
}) {
  if (!journey?.steps.length) {
    return (
      <section className="glass-panel p-6">
        <h3 className="text-xl font-semibold tracking-tight">Live agent journey</h3>
        <p className="mt-3 text-sm text-[#b7c2d4]">Run a fresh scan to watch an assistant browse the site.</p>
      </section>
    );
  }

  const open = journey.steps.find((step) => step.index === openStep) ?? null;
  const check = open ? buildJourneyCheck(open) : null;

  return (
    <section className="glass-panel report-accent p-6">
      <h3 className="text-xl font-semibold tracking-tight">Live agent journey</h3>
      <p className="mt-2 text-sm text-[#94A3B8]">Homepage → Step 1 → Step 2 → Step 3</p>
      <ol className="journey-pipeline mt-8">
        {journey.steps.map((step) => {
          const status = journeyHumanStatus(step);
          const explained = explainJourneyStep(step, buildJourneyCheck(step).summary);
          return (
            <li key={`${step.url}-${step.index}`} className="journey-node">
              <button
                type="button"
                className={`journey-card ${openStep === step.index ? "journey-card-active" : ""}`}
                onClick={() => onToggle(openStep === step.index ? null : step.index)}
              >
                <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#22D3EE]">
                  {step.index === 1 ? "Homepage" : `Step ${step.index - 1}`}
                </span>
                <span className="mt-2 block text-base font-semibold tracking-tight text-white">{cleanPageName(step.label)}</span>
                <span className="mt-3">
                  <VerdictBadge tier={explained.tier} score={explained.score} />
                </span>
                <span className="sr-only">{status}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {open && check ? (
        <div className="mt-6">
          <ResultCard
            {...explainJourneyStep(open, check.summary)}
            title={cleanPageName(open.label)}
            details={
              <div className="space-y-2">
                <p>Readable by AI: {check.readable ? "Yes" : "No"}</p>
                <p>Clear next button: {check.nextButton ? "Yes" : "No"}</p>
                <p>Can complete action: {check.canComplete ? "Yes" : "No"}</p>
                <p>Page path: {open.path}</p>
                <p>HTTP status: {open.status}</p>
                <p>Buttons: {open.buttons.join(", ") || "none"}</p>
              </div>
            }
          />
        </div>
      ) : null}
    </section>
  );
}

function AuditDepthStrip({ strip }: { strip: AuditDepthReport["strip"] }) {
  const items = [
    { label: "Live Checks", value: String(strip.liveChecks) },
    { label: "Identities", value: String(strip.identitiesSimulated) },
    { label: "Repeat Visits", value: String(strip.repeatVisits) },
    { label: "Pages Walked", value: String(strip.internalPagesWalked) },
    { label: "SSL/DNS Nodes", value: String(strip.dnsSslNodesVerified) },
  ];
  return (
    <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {items.map((item) => (
        <div key={item.label} className="kpi-tile">
          <p className="text-2xl font-semibold tracking-tight text-white">{item.value}</p>
          <p className="mt-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#94A3B8]">{item.label}</p>
        </div>
      ))}
    </div>
  );
}

function ParityBars({
  scan,
  assistants,
}: {
  scan: ScanRecord;
  assistants: ReturnType<typeof buildAssistantGlance>;
}) {
  const probes = scan.reliability?.probes ?? scan.signals?.reliability?.probes ?? [];
  const cards = probes.length
    ? probes.map((probe) => ({
        id: probe.id,
        name: probe.name,
        detail: `${probe.declaredPolicy} · ${probe.similarityPct ?? "n/a"}% parity`,
        pct: probe.similarityPct ?? 0,
        tier: (probe.verdict === "identical" || probe.verdict === "markdown_native" ? "Good" : probe.verdict === "degraded_partial" ? "Fair" : "Poor") as VerdictTier,
      }))
    : assistants.map((card) => ({
        id: card.id,
        name: card.name,
        detail: card.status,
        pct: card.status === "Can browse" ? 100 : card.status === "Friction" ? 55 : 8,
        tier: (card.status === "Can browse" ? "Good" : card.status === "Friction" ? "Fair" : "Poor") as VerdictTier,
      }));

  return (
    <div className="mt-5 grid gap-3 md:grid-cols-2">
      {cards.map((card) => (
        <article key={card.id} className="rounded-xl border border-[#1E293B] bg-[#0F172A] p-4">
          <div className="flex items-start justify-between gap-3">
            <p className="font-semibold text-[#F8FAFC]">{card.name}</p>
            <span className="text-xs font-semibold" style={{ color: tierColor(card.tier) }}>
              {card.tier}
            </span>
          </div>
          <p className="mt-2 text-sm text-[#94A3B8]">{card.detail}</p>
          <div className="parity-bar mt-3">
            <span style={{ width: `${Math.max(4, card.pct)}%`, background: tierColor(card.tier) }} />
          </div>
        </article>
      ))}
    </div>
  );
}

function WhatWeTested({ pillars }: { pillars: AuditDepthReport["pillars"] }) {
  return (
    <section className="glass-panel report-accent p-6">
      <h3 className="text-xl font-semibold tracking-tight">What We Tested & What We Found</h3>
      <div className="mt-5 space-y-3">
        {pillars.map((pillar) => (
          <ResultCard
            key={pillar.id}
            {...explainPillar(pillar)}
            details={<p>Recorded status: {pillar.status}</p>}
          />
        ))}
      </div>
    </section>
  );
}

function AuditLedger({ ledger }: { ledger: AuditDepthReport["ledger"] }) {
  return (
    <div>
      <h4 className="font-semibold text-white">Audit Depth & Evidence Ledger</h4>
      <div className="mt-3 overflow-x-auto">
        <table className="min-w-full text-left text-xs text-[#d5deea]">
          <thead className="text-[#9aa8bb]">
            <tr>
              <th className="py-2 pr-3">Layer</th>
              <th className="py-2 pr-3">Target</th>
              <th className="py-2 pr-3">Count</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 pr-3">Finding</th>
            </tr>
          </thead>
          <tbody>
            {ledger.map((row, index) => (
              <tr key={`${row.layer}-${row.target}-${index}`} className="border-t border-[#1E293B] align-top">
                <td className="py-2 pr-3 font-semibold text-white">{row.layer}</td>
                <td className="py-2 pr-3">{row.target}</td>
                <td className="py-2 pr-3">{row.count}</td>
                <td className="py-2 pr-3">{row.status}</td>
                <td className="py-2 pr-3">{row.finding}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ReliabilityEvidence({ reliability }: { reliability: NonNullable<ScanRecord["reliability"]> }) {
  return (
    <div className="space-y-6">
      <div>
        <h4 className="font-semibold text-white">Differential Probe Matrix</h4>
        <div className="mt-3 overflow-x-auto">
          <table className="min-w-full text-left text-xs text-[#d5deea]">
            <thead className="text-[#9aa8bb]">
              <tr>
                <th className="py-2 pr-3">Identity</th>
                <th className="py-2 pr-3">robots.txt Policy</th>
                <th className="py-2 pr-3">Cloudflare/Edge Status</th>
                <th className="py-2 pr-3">Content Parity vs. Browser</th>
                <th className="py-2 pr-3">Verdict</th>
              </tr>
            </thead>
            <tbody>
              {[...reliability.probes, reliability.markdownProbe].filter(Boolean).map((probe) => (
                <tr key={probe!.id} className="border-t border-[#1E293B] align-top">
                  <td className="py-2 pr-3 font-semibold text-white">{probe!.name}</td>
                  <td className="py-2 pr-3">{probe!.declaredPolicy}</td>
                  <td className="py-2 pr-3">
                    HTTP {probe!.fingerprint.status}
                    {probe!.edge.cfRay ? ` · cf-ray ${probe!.edge.cfRay}` : ""}
                    {probe!.edge.wafVendor ? ` · ${probe!.edge.wafVendor}` : ""}
                    {probe!.edge.challenge ? " · challenge" : ""}
                  </td>
                  <td className="py-2 pr-3">{probe!.similarityPct ?? "n/a"}%</td>
                  <td className="py-2 pr-3">{verdictLabel(probe!.verdict)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="mt-3 space-y-1 text-xs text-[#b7c2d4]">
          {reliability.probes
            .filter((probe) => probe.verdict !== "identical")
            .map((probe) => (
              <li key={`${probe.id}-summary`}>{probe.summary}</li>
            ))}
        </ul>
      </div>

      <div>
        <h4 className="font-semibold text-white">Visit #1 vs. Visit #2 Consistency</h4>
        <div className="mt-3 space-y-3">
          {reliability.repeats.map((repeat) => (
            <article key={repeat.identity} className="rounded-2xl border border-[#1E293B] bg-[#111C33] p-4 text-sm text-[#d5deea]">
              <p className="font-semibold text-white">
                {repeat.identity} · {repeat.verdict.replaceAll("_", " ")}
              </p>
              <p className="mt-2">
                Visit 1 HTTP {repeat.visit1.status} in {repeat.visit1.latencyMs} ms · Visit 2 HTTP {repeat.visit2.status} in{" "}
                {repeat.visit2.latencyMs} ms
              </p>
              <p>
                Cookie gate: {repeat.visit1.setCookie ? "set on visit 1" : "none"} · Similarity {repeat.visit1VsVisit2SimilarityPct}% ·
                Latency delta {repeat.latencyDeltaMs} ms
              </p>
              <p className="mt-1 text-[#b7c2d4]">{repeat.summary}</p>
            </article>
          ))}
        </div>
      </div>

      <div>
        <h4 className="font-semibold text-white">MCP & Markdown Discovery</h4>
        <p className="mt-2 text-sm text-[#d5deea]">
          Markdown negotiation: {reliability.discovery.markdownNegotiation.servedMarkdown ? "served Markdown" : "HTML fallback"}
          {reliability.discovery.markdownNegotiation.contentType
            ? ` · ${reliability.discovery.markdownNegotiation.contentType}`
            : ""}
          {reliability.discovery.markdownNegotiation.markdownTokens
            ? ` · x-markdown-tokens ${reliability.discovery.markdownNegotiation.markdownTokens}`
            : ""}
        </p>
        <ul className="mt-3 space-y-1 text-xs text-[#b7c2d4]">
          {reliability.discovery.markdownAlternates.map((item) => (
            <li key={`${item.source}-${item.href}`}>
              {item.source}: {item.href} · {item.present ? "present" : "not found"}
              {item.status != null ? ` · HTTP ${item.status}` : ""}
            </li>
          ))}
          {reliability.discovery.mcpEndpoints.map((item) => (
            <li key={`${item.via}-${item.url}`}>
              {item.via}: {item.url} · {item.present ? "present" : "not found"}
              {item.status != null ? ` · HTTP ${item.status}` : ""}
            </li>
          ))}
          {reliability.discovery.linkHeaders.map((item) => (
            <li key={item}>Link: {item}</li>
          ))}
          {reliability.discovery.htmlHints.map((item) => (
            <li key={item}>HTML hint: {item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function verdictLabel(verdict: string): string {
  if (verdict === "identical") return "Identical";
  if (verdict === "markdown_native") return "Markdown Native";
  if (verdict === "soft_blocked") return "Soft Blocked";
  if (verdict === "degraded_partial") return "Degraded";
  return "Blocked";
}

function asFullScan(scan: ReportScan): ScanRecord {
  if (!scan.locked) return scan;
  return {
    id: scan.id,
    url: scan.url,
    createdAt: scan.createdAt,
    latencyMs: scan.latencyMs,
    status: scan.status,
    error: scan.error,
    errorDetails: scan.errorDetails ?? null,
    diagnostics: null,
    journey: scan.journey ?? null,
    overallScore: scan.overallScore,
    subScores: scan.subScores,
    highlights: scan.highlights,
    agents: scan.agents.map((agent) => ({
      id: agent.id,
      name: agent.name,
      vendor: "",
      userAgents: [agent.name],
      status: agent.status,
      summary: agent.summary,
      works: [],
      fails: [],
      blockedAt: null,
      recommendations: [],
      robots: null,
      declaredPolicy: agent.declaredPolicy,
      observedHttp: agent.observedHttp,
      enforcementGap: agent.enforcementGap,
    })),
    cloudflare: scan.cloudflare,
    actionability: scan.actionability ?? null,
    signals: null,
    requesterIp: null,
  };
}
