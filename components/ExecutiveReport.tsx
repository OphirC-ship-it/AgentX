"use client";

import { useMemo, useState, type ReactNode } from "react";
import { DownloadPdfButton } from "@/components/DownloadPdfButton";
import { E2EPanel } from "@/components/E2EPanel";
import { MissionBox } from "@/components/MissionBox";
import { ScoreGauge } from "@/components/ScoreGauge";
import { DeepDiagnosticsReport } from "@/components/DeepDiagnosticsReport";
import {
  buildAgentMatrix,
  filterAgentMatrix,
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
import { executiveAuditDepth, pillarTone, resolveAuditDepth } from "@/lib/audit-depth";
import type { AgentJourney, AuditDepthReport, ScanRecord, TeaserScan } from "@/lib/types";

type ReportScan = (TeaserScan & { locked: true }) | (ScanRecord & { locked: false });

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "journey", label: "Live Journey" },
  { id: "it", label: "For Your IT Team" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function ExecutiveReport({ scan }: { scan: ReportScan }) {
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
        <div className="grid items-center gap-8 lg:grid-cols-[168px_1fr]">
          <ScoreGauge score={scan.overallScore} />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#29d4e8]">Agent readiness</p>
            <h2 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-white sm:text-[2.35rem] sm:leading-tight">
              {verdict}
            </h2>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              {!scan.locked ? <DownloadPdfButton scan={full} label="Download Executive PDF" /> : null}
              <button className="btn btn-ghost" type="button" onClick={() => void copyText(buildCopyItBrief(full), "IT brief copied.")}>
                Copy 1-Click Brief for IT
              </button>
            </div>
          </div>
        </div>

        <div className="mt-8 grid gap-3 md:grid-cols-3">
          {capabilities.map((card) => (
            <article key={card.id} className="glass-panel p-5">
              <div className="flex items-start justify-between gap-3">
                <CapabilityIcon id={card.id} />
                <span className={`status-dot mt-2 ${card.tone === "good" ? "status-good" : card.tone === "watch" ? "status-watch" : "status-bad"}`} />
              </div>
              <p className="mt-4 text-sm text-[#9aa8bb]">{card.question}</p>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-white">{card.label}</p>
              <p className="mt-2 text-sm text-[#d5deea]">
                {card.status} · {card.takeaway}
              </p>
            </article>
          ))}
        </div>

        {auditExecutive ? <AuditDepthStrip strip={auditExecutive.strip} /> : null}
      </section>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Report sections">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === item.id ? "bg-white text-black" : "border border-white/10 text-[#d5deea]"}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <div className="space-y-6" role="tabpanel">
          <section className="glass-panel p-6">
            <h3 className="text-xl font-semibold tracking-tight">What to do next</h3>
            <ol className="mt-5 space-y-3">
              {actions.map((action, index) => (
                <li key={action.id} className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-semibold">
                      {index + 1}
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
            <section className="glass-panel p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-xl font-semibold tracking-tight">Test Reliability & Consistency</h3>
                {markdownOrMcpDetected ? <span className="badge badge-good">AI-ready Markdown / MCP detected</span> : null}
              </div>
              <p className="mt-3 text-sm leading-6 text-[#d5deea]">{reliabilitySummary}</p>
            </section>
          ) : null}

          <p className="rounded-full border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-[#b7c2d4]">{safeStrip}</p>

          <section className="glass-panel p-6">
            <h3 className="text-xl font-semibold tracking-tight">AI assistants at a glance</h3>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {assistants.map((card) => (
                <article key={card.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="text-lg font-semibold tracking-tight">{card.name}</p>
                  <span className={`badge mt-3 ${card.status === "Can browse" ? "badge-good" : card.status === "Friction" ? "badge-partial" : "badge-blocked"}`}>
                    {card.status}
                  </span>
                </article>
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
                      <article key={ticket.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                        <div className="flex flex-wrap gap-2">
                          <span className="badge badge-partial">{ticket.owner}</span>
                          <span className="badge badge-unknown">Est. {ticket.effort}</span>
                        </div>
                        <h4 className="mt-3 font-semibold">{ticket.title}</h4>
                        <p className="mt-2 text-sm leading-6 text-[#d5deea]">{ticket.businessImpact}</p>
                        <button className="btn btn-ghost mt-4" type="button" onClick={() => void copyText(ticket.ticket, "Ticket copied.")}>
                          Copy Ticket
                        </button>
                      </article>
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
                          className={`rounded-full px-3 py-1.5 text-sm ${filter === item ? "bg-[#29d4e8] text-[#031016]" : "border border-white/10"}`}
                          onClick={() => setFilter(item)}
                        >
                          {item === "gap" ? "Enforcement Gap" : item[0].toUpperCase() + item.slice(1)}
                        </button>
                      ))}
                    </div>
                    <div className="mt-4 space-y-3">
                      {filterAgentMatrix(matrix, filter).map((row) => (
                        <article key={row.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm text-[#d5deea]">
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
                    <pre className="overflow-x-auto rounded-xl border border-white/10 bg-black/40 p-3 text-xs leading-5 text-[#d5deea]">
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
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#29d4e8] px-4 py-2 text-sm font-semibold text-[#031016]">
          {toast}
        </div>
      ) : null}
    </div>
  );
}

function CapabilityIcon({ id }: { id: "discovery" | "navigation" | "conversion" }) {
  const paths: Record<typeof id, ReactNode> = {
    discovery: (
      <>
        <circle cx="11" cy="11" r="6.5" />
        <path d="M16 16.5 21 21.5" />
      </>
    ),
    navigation: (
      <>
        <path d="M5 12h14" />
        <path d="M13 6l6 6-6 6" />
      </>
    ),
    conversion: (
      <>
        <rect x="4.5" y="6" width="15" height="12" rx="2" />
        <path d="M8 12h8M8 15h5" />
      </>
    ),
  };
  return (
    <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-[#29d4e8]">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {paths[id]}
      </svg>
    </span>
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
    <section className="glass-panel p-6">
      <h3 className="text-xl font-semibold tracking-tight">Live agent journey</h3>
      <ol className="journey-pipeline mt-8">
        {journey.steps.map((step) => {
          const status = journeyHumanStatus(step);
          return (
            <li key={`${step.url}-${step.index}`} className="journey-node">
              <button
                type="button"
                className={`journey-card ${openStep === step.index ? "journey-card-active" : ""}`}
                onClick={() => onToggle(openStep === step.index ? null : step.index)}
              >
                <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9aa8bb]">Step {step.index}</span>
                <span className="mt-2 block text-base font-semibold tracking-tight text-white">{cleanPageName(step.label)}</span>
                <span className={`badge mt-3 ${status === "Smooth" ? "badge-good" : status === "Dead end" ? "badge-partial" : "badge-blocked"}`}>
                  {status}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {open && check ? (
        <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <p className="text-lg font-semibold tracking-tight">{cleanPageName(open.label)}</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <CheckPill label="Readable by AI" yes={check.readable} />
            <CheckPill label="Clear next button" yes={check.nextButton} />
            <CheckPill label="Can complete action" yes={check.canComplete} />
          </div>
          <p className="mt-4 text-sm leading-6 text-[#d5deea]">{check.summary}</p>
        </div>
      ) : null}
    </section>
  );
}

function AuditDepthStrip({ strip }: { strip: AuditDepthReport["strip"] }) {
  const items = [
    { label: "Live checks", value: String(strip.liveChecks) },
    { label: "Identities", value: String(strip.identitiesSimulated) },
    { label: "Repeat visits", value: String(strip.repeatVisits) },
    { label: "Internal pages", value: String(strip.internalPagesWalked) },
    { label: "Secure nodes", value: String(strip.dnsSslNodesVerified) },
    { label: "Scan time", value: `${(strip.scanDurationMs / 1000).toFixed(1)}s` },
  ];
  return (
    <div className="mt-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {items.map((item) => (
        <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9aa8bb]">{item.label}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-white">{item.value}</p>
        </div>
      ))}
    </div>
  );
}

function WhatWeTested({ pillars }: { pillars: AuditDepthReport["pillars"] }) {
  return (
    <section className="glass-panel p-6">
      <h3 className="text-xl font-semibold tracking-tight">What We Tested & What We Found</h3>
      <div className="mt-5 space-y-3">
        {pillars.map((pillar) => {
          const tone = pillarTone(pillar.status);
          return (
            <article key={pillar.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-semibold text-white">{pillar.label}</p>
                <span className={`badge ${tone === "good" ? "badge-good" : tone === "bad" ? "badge-blocked" : tone === "optional" ? "badge-unknown" : "badge-partial"}`}>
                  {pillar.status}
                </span>
              </div>
              <p className="mt-3 text-sm leading-6 text-[#d5deea]">
                <span className="text-[#9aa8bb]">What we tested. </span>
                {pillar.tested}
              </p>
              <p className="mt-1 text-sm leading-6 text-[#d5deea]">
                <span className="text-[#9aa8bb]">What we found. </span>
                {pillar.found}
              </p>
            </article>
          );
        })}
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
              <tr key={`${row.layer}-${row.target}-${index}`} className="border-t border-white/10 align-top">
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
                <tr key={probe!.id} className="border-t border-white/10 align-top">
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
            <article key={repeat.identity} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm text-[#d5deea]">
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

function CheckPill({ label, yes }: { label: string; yes: boolean }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
      <p className="text-xs text-[#9aa8bb]">{label}</p>
      <p className={`mt-1 text-sm font-semibold ${yes ? "text-[#34d399]" : "text-[#fb7185]"}`}>{yes ? "Yes" : "No"}</p>
    </div>
  );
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
