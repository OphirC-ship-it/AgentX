"use client";

import { useMemo, useState } from "react";
import { DownloadPdfButton } from "@/components/DownloadPdfButton";
import { MissionBox } from "@/components/MissionBox";
import { ScoreGauge } from "@/components/ScoreGauge";
import { DeepDiagnosticsReport } from "@/components/DeepDiagnosticsReport";
import {
  buildAgentMatrix,
  filterAgentMatrix,
  type MatrixFilter,
} from "@/lib/audit-report";
import {
  buildAssistantGrid,
  buildBottomLine,
  buildCheckedBadges,
  buildCopyItBrief,
  buildDoDont,
  buildItTickets,
  buildPillars,
  journeyHeadline,
} from "@/lib/executive-report";
import type { AgentJourney, ScanRecord, TeaserScan } from "@/lib/types";

type ReportScan = (TeaserScan & { locked: true }) | (ScanRecord & { locked: false });

const TABS = [
  { id: "overview", label: "Bottom Line", hint: "Executive Overview" },
  { id: "it", label: "Hand Off to IT", hint: "IT & Agency Action Plan" },
  { id: "journey", label: "Agent Journey", hint: "What We Tested" },
  { id: "evidence", label: "Technical Evidence", hint: "For IT / DevOps" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function ExecutiveReport({ scan }: { scan: ReportScan }) {
  const full = asFullScan(scan);
  const [tab, setTab] = useState<TabId>("overview");
  const [toast, setToast] = useState<string | null>(null);
  const [openStep, setOpenStep] = useState<number | null>(1);
  const [filter, setFilter] = useState<MatrixFilter>("all");
  const preview = scan.locked ? scan.diagnosticsPreview : null;
  const bottom = useMemo(() => buildBottomLine(full, preview), [full, preview]);
  const decision = useMemo(() => buildDoDont(full), [full]);
  const pillars = useMemo(() => buildPillars(full), [full]);
  const assistants = useMemo(() => buildAssistantGrid(full), [full]);
  const tickets = useMemo(() => buildItTickets(full), [full]);
  const badges = useMemo(() => buildCheckedBadges(full), [full]);
  const matrix = useMemo(() => (scan.locked ? [] : buildAgentMatrix(full)), [full, scan.locked]);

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
    <div className="space-y-6">
      <section className="card grid gap-6 p-6 md:grid-cols-[180px_1fr] md:items-center">
        <ScoreGauge score={scan.overallScore} label="AgentX Readiness Score" />
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-[#f58220]">McCann Digital · The Agent & The Caveman</p>
          <h2 className="mt-2 text-2xl font-semibold">Executive score</h2>
          <p className="mt-3 text-sm leading-6 text-[#d5deea]">{scan.highlights[0] || "Scan complete."}</p>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(
              [
                ["Access", scan.subScores.access],
                ["Readability", scan.subScores.readability],
                ["Metadata", scan.subScores.metadata],
                ["Policy", scan.subScores.policy],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="rounded-xl border border-white/10 bg-black/20 p-3">
                <p className="text-xs text-[#b7c2d4]">{label}</p>
                <p className="mt-1 text-lg font-semibold">{value}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="grid gap-3 lg:grid-cols-3">
        <article className="exec-card exec-card-good p-5">
          <p className="text-xs uppercase tracking-[0.14em] text-[#34d399]">What&apos;s Working</p>
          <ul className="mt-3 space-y-2 text-sm leading-6 text-[#e8fff6]">
            {bottom.working.map((item) => (
              <li key={item} className="flex gap-2">
                <span className="mt-1 text-[#34d399]">●</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </article>
        <article className="exec-card exec-card-risk p-5">
          <p className="text-xs uppercase tracking-[0.14em] text-[#fb7185]">What&apos;s Blocking Business</p>
          <ul className="mt-3 space-y-2 text-sm leading-6 text-[#ffe8ec]">
            {bottom.blocking.map((item) => (
              <li key={item} className="flex gap-2">
                <span className="mt-1 text-[#f58220]">●</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </article>
        <article className="exec-card exec-card-priority p-5">
          <p className="text-xs uppercase tracking-[0.14em] text-[#f58220]">Top Priority for IT</p>
          <h3 className="mt-3 text-lg font-semibold">{bottom.topPriority}</h3>
          <p className="mt-2 text-sm leading-6 text-[#d5deea]">{bottom.topPriorityDetail}</p>
          <div className="mt-4 flex flex-col gap-2">
            <button className="btn btn-primary" type="button" onClick={() => void copyText(buildCopyItBrief(full), "IT brief copied.")}>
              Copy IT Brief
            </button>
            {!scan.locked ? <DownloadPdfButton scan={full} label="Download Executive PDF" /> : null}
          </div>
        </article>
      </section>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Report sections">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`rounded-2xl px-4 py-2 text-left text-sm ${tab === item.id ? "bg-[#29d4e8] text-[#031016]" : "border border-white/10 text-[#d5deea]"}`}
            onClick={() => setTab(item.id)}
          >
            <span className="block font-semibold">{item.label}</span>
            <span className={`block text-[11px] ${tab === item.id ? "text-[#03404a]" : "text-[#b7c2d4]"}`}>{item.hint}</span>
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <div className="space-y-6">
          <section className="grid items-start gap-4 lg:grid-cols-2">
            <article className="exec-card exec-card-good p-6">
              <h3 className="text-lg font-semibold">What TO Fix</h3>
              <p className="mt-1 text-xs uppercase tracking-[0.12em] text-[#34d399]">High business impact only</p>
              <ul className="mt-4 space-y-2 text-sm leading-6 text-[#e8fff6]">
                {decision.fix.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </article>
            <article className="exec-card exec-card-priority p-6">
              <h3 className="text-lg font-semibold">What NOT to Waste Time On</h3>
              <p className="mt-1 text-xs uppercase tracking-[0.12em] text-[#f58220]">Safe to leave with IT as-is</p>
              <ul className="mt-4 space-y-2 text-sm leading-6 text-[#d5deea]">
                {decision.leave.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </article>
          </section>
          <section className="card p-6">
            <h3 className="text-lg font-semibold">AI Readiness Pillars</h3>
            <div className="mt-5 space-y-4">
              {pillars.map((pillar) => (
                <div key={pillar.id}>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span>{pillar.label}</span>
                    <span className={pillar.status === "Strong" ? "text-[#34d399]" : pillar.status === "Watch" ? "text-[#f58220]" : "text-[#fb7185]"}>
                      {pillar.score} · {pillar.status}
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full ${pillar.status === "Strong" ? "bg-[#29d4e8]" : pillar.status === "Watch" ? "bg-[#f58220]" : "bg-[#fb7185]"}`}
                      style={{ width: `${pillar.score}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
          <section className="card p-6">
            <h3 className="text-lg font-semibold">AI Assistants Compatibility</h3>
            <p className="mt-1 text-sm text-[#b7c2d4]">Search, shopping, and personal agents at a glance.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {assistants.map((card) => (
                <article key={card.id} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                  <p className="text-xs text-[#b7c2d4]">{card.group}</p>
                  <p className="mt-1 font-semibold">{card.name}</p>
                  <span className={`badge mt-3 ${card.status === "Works" ? "badge-works" : card.status === "Friction" ? "badge-partial" : "badge-blocked"}`}>
                    {card.status}
                  </span>
                </article>
              ))}
            </div>
          </section>
        </div>
      ) : null}

      {tab === "it" ? (
        <section className="space-y-4">
          {(["Fix This Week", "Next Sprint", "Optional"] as const).map((bucket) => (
            <div key={bucket} className="card p-6">
              <h3 className="text-lg font-semibold">{bucket}</h3>
              <div className="mt-4 space-y-3">
                {tickets.filter((ticket) => ticket.bucket === bucket).length ? (
                  tickets
                    .filter((ticket) => ticket.bucket === bucket)
                    .map((ticket) => (
                      <article key={ticket.id} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                        <div className="flex flex-wrap gap-2">
                          <span className="badge badge-partial">{ticket.owner}</span>
                          <span className="badge badge-unknown">{ticket.effort}</span>
                        </div>
                        <h4 className="mt-3 font-semibold">{ticket.title}</h4>
                        <p className="mt-2 text-sm leading-6 text-[#d5deea]">
                          <span className="font-semibold text-white">Business impact: </span>
                          {ticket.businessImpact}
                        </p>
                        <p className="mt-3 text-sm font-semibold text-[#29d4e8]">What to do</p>
                        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm leading-6 text-[#d5deea]">
                          {ticket.whatToDo.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ol>
                        <button
                          className="btn btn-ghost mt-4"
                          type="button"
                          onClick={() => void copyText(ticket.ticket, "IT ticket copied.")}
                        >
                          Copy IT Ticket
                        </button>
                      </article>
                    ))
                ) : (
                  <p className="text-sm text-[#b7c2d4]">No items in this group.</p>
                )}
              </div>
            </div>
          ))}
        </section>
      ) : null}

      {tab === "journey" ? (
        <div className="space-y-6">
          <JourneyMap journey={scan.journey} openStep={openStep} onToggle={setOpenStep} />
          <section className="card p-6">
            <h3 className="text-lg font-semibold">What We Checked</h3>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {badges.map((badge) => (
                <article key={badge.id} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h4 className="font-semibold">{badge.label}</h4>
                    <span className={`badge ${badge.status === "Pass" ? "badge-works" : badge.status === "Warning" ? "badge-partial" : "badge-unknown"}`}>
                      {badge.status}
                    </span>
                  </div>
                  <p className="mt-3 text-sm leading-6 text-[#d5deea]">{badge.detail}</p>
                </article>
              ))}
            </div>
          </section>
        </div>
      ) : null}

      {tab === "evidence" ? (
        scan.locked ? (
          <section className="card p-6">
            <h3 className="text-lg font-semibold">Technical evidence unlocks after sign-in</h3>
            <p className="mt-3 text-sm leading-6 text-[#b7c2d4]">
              IT can then see the per-IP TLS table, User-Agent HTTP matrix, robots.txt snippets, and verification commands.
            </p>
          </section>
        ) : (
          <div className="space-y-6">
            <DeepDiagnosticsReport diagnostics={full.diagnostics} />
            <details className="card p-6" open>
              <summary className="cursor-pointer text-lg font-semibold">User-Agent HTTP matrix</summary>
              <div className="mt-4 flex flex-wrap gap-2">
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
                  <article key={row.id} className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-[#d5deea]">
                    <p className="font-semibold text-white">
                      {row.name} · {row.vendor} · {row.role}
                    </p>
                    <p className="mt-2">Declared Policy: {row.declaredPolicy}</p>
                    <p>Observed HTTP Probe: {row.observedProbe}</p>
                    <p>Nature: {row.nature}</p>
                  </article>
                ))}
              </div>
            </details>
            {full.signals?.robots.rawPreview ? (
              <details className="card p-6">
                <summary className="cursor-pointer text-lg font-semibold">robots.txt snippet</summary>
                <pre className="mt-3 overflow-x-auto rounded-xl border border-white/10 bg-black/40 p-3 text-xs leading-5 text-[#d5deea]">
                  {full.signals.robots.rawPreview}
                </pre>
              </details>
            ) : null}
          </div>
        )
      ) : null}

      <MissionBox scanId={scan.id} url={scan.url} />

      {toast ? (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#29d4e8] px-4 py-2 text-sm font-semibold text-[#031016]">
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
      <section className="card p-6">
        <h3 className="text-lg font-semibold">Agent Journey</h3>
        <p className="mt-3 text-sm text-[#b7c2d4]">This scan does not include a browsing emulation yet. Run a fresh scan to generate one.</p>
      </section>
    );
  }
  return (
    <section className="card p-6">
      <h3 className="text-lg font-semibold">Agent Journey & What We Tested</h3>
      <p className="mt-2 text-sm leading-6 text-[#b7c2d4]">{journeyHeadline(journey)}</p>
      <ol className="mt-5 grid gap-3 lg:grid-cols-4">
        {journey.steps.map((step, index) => (
          <li key={`${step.url}-${step.index}`} className="relative">
            {index > 0 ? <span className="mb-2 hidden text-[#29d4e8] lg:block">→</span> : null}
            <button
              type="button"
              className={`w-full rounded-2xl border p-4 text-left ${
                step.progression === "ok"
                  ? "border-[#29d4e8]/40 bg-[#29d4e8]/8"
                  : step.progression === "friction"
                    ? "border-[#f58220]/40 bg-[#f58220]/8"
                    : "border-[#fb7185]/40 bg-[#fb7185]/8"
              }`}
              onClick={() => onToggle(openStep === step.index ? null : step.index)}
            >
              <p className="text-xs uppercase tracking-[0.12em] text-[#b7c2d4]">Step {step.index}</p>
              <p className="mt-1 break-words font-semibold [overflow-wrap:anywhere]">
                {step.label} ({step.status || "ERR"} {step.progression === "ok" ? "OK" : step.progression === "friction" ? "Friction" : "Blocked"})
              </p>
              <span className={`badge mt-3 ${step.progression === "ok" ? "badge-works" : step.progression === "friction" ? "badge-partial" : "badge-blocked"}`}>
                {step.summary}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {journey.steps
        .filter((step) => step.index === openStep)
        .map((step) => (
          <div key={`detail-${step.index}`} className="mt-4 rounded-2xl border border-white/10 bg-black/30 p-4 text-sm leading-6 text-[#d5deea]">
            <p className="font-semibold text-white">
              {step.label} · {step.path}
            </p>
            <p className="mt-2 break-all">URL: {step.url}</p>
            <p>Title: {step.title || "n/a"}</p>
            <p>Readable text: {step.textLength} characters · JS shell: {step.jsShell ? "yes" : "no"}</p>
            <p>Buttons: {step.buttons.join(", ") || "none"}</p>
            <p>CTAs: {step.ctas.join(", ") || "none"}</p>
            <p>
              Forms:{" "}
              {step.forms.length
                ? step.forms.map((form) => `${form.method.toUpperCase()} ${form.action || "(same page)"} · ${form.fields.join(", ") || "no fields"}`).join(" | ")
                : "none"}
            </p>
            <p>Agent can progress: {step.agentCanProgress ? "yes" : "no"}</p>
          </div>
        ))}
    </section>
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
