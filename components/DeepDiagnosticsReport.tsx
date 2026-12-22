"use client";

import { useState } from "react";
import type { DeepDiagnosticIssue, ScanDiagnostics, TlsPoolReport } from "@/lib/types";

export function DeepDiagnosticsReport({ diagnostics }: { diagnostics: ScanDiagnostics | null | undefined }) {
  if (!diagnostics) return null;
  const tlsClean = diagnostics.tlsPool && diagnostics.tlsPool.brokenIps === 0 && diagnostics.tlsPool.totalIps > 0;

  return (
    <section className="card p-6">
      <p className="text-sm uppercase tracking-[0.16em] text-[#f58220]">Signed-in audit</p>
      <h2 className="mt-2 text-2xl font-semibold">Deep Technical & Root-Cause Analysis</h2>
      {tlsClean ? (
        <p className="mt-3 text-sm leading-6 text-[#34d399]">All DNS/TLS endpoints healthy</p>
      ) : diagnostics.tlsPool?.diagnosis ? (
        <p className="mt-3 text-sm leading-6 text-[#f58220]">{diagnostics.tlsPool.diagnosis.impactSummary}</p>
      ) : (
        <p className="mt-3 text-sm leading-6 text-[#b7c2d4]">
          {diagnostics.healthySummary || "TLS pool audit was not applicable for this URL."}
        </p>
      )}

      {diagnostics.tlsPool ? <TlsPoolTable pool={diagnostics.tlsPool} /> : null}
      {diagnostics.wwwTlsPool ? (
        <div className="mt-6">
          <h3 className="text-lg font-semibold">www TLS pool</h3>
          <TlsPoolTable pool={diagnostics.wwwTlsPool} />
        </div>
      ) : null}

      <div className="mt-6 space-y-4">
        {diagnostics.deepDiagnostics.length ? (
          diagnostics.deepDiagnostics.map((issue) => <IssueCard key={issue.id} issue={issue} />)
        ) : (
          <p className="text-sm leading-6 text-[#b7c2d4]">No deep infrastructure or policy issues were detected.</p>
        )}
      </div>
    </section>
  );
}

function TlsPoolTable({ pool }: { pool: TlsPoolReport }) {
  return (
    <div className="mt-5">
      <p className="mb-3 text-sm text-[#b7c2d4]">
        {pool.hostname}: {pool.healthyIps} healthy / {pool.brokenIps} broken of {pool.totalIps} IPs
        {pool.brokenIps ? ` · ~${pool.estimatedFailureRatePct}% estimated failure rate` : ""}
      </p>
      {pool.diagnosis ? (
        <p className="mb-3 max-w-3xl text-sm leading-6 text-[#d5deea]">{pool.diagnosis.whyBrowserLooksFine}</p>
      ) : null}
      <div className="space-y-3 md:hidden">
        {pool.results.map((row) => (
          <article key={`${pool.hostname}-${row.ip}-card`} className="rounded-xl border border-white/10 bg-black/20 p-3">
            <div className="flex items-start justify-between gap-3">
              <p className="break-words font-mono text-xs text-[#d5deea]">
                {row.ip}
                <span className="ml-2 text-[#b7c2d4]">{row.family}</span>
              </p>
              <span className={`badge ${row.status === "ok" ? "badge-works" : "badge-blocked"}`}>
                {row.status === "ok" ? "Healthy" : "Broken"}
              </span>
            </div>
            <p className="mt-2 text-sm text-[#d5deea]">CN {row.subjectCN || "n/a"}</p>
            <p className="mt-1 break-words text-xs text-[#b7c2d4]">SANs {row.sanList.join(", ") || "n/a"}</p>
            <p className="mt-1 break-words text-xs text-[#b7c2d4]">{row.errorDetail || "Certificate matches host"}</p>
          </article>
        ))}
      </div>
      <div className="hidden overflow-x-auto md:block">
        <table className="min-w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-[0.12em] text-[#b7c2d4]">
            <tr>
              <th className="pb-2 pr-4 font-semibold">IP</th>
              <th className="pb-2 pr-4 font-semibold">Status</th>
              <th className="pb-2 pr-4 font-semibold">Cert CN</th>
              <th className="pb-2 pr-4 font-semibold">SANs</th>
              <th className="pb-2 font-semibold">Detail</th>
            </tr>
          </thead>
          <tbody>
            {pool.results.map((row) => (
              <tr key={`${pool.hostname}-${row.ip}`} className="border-t border-white/10 align-top">
                <td className="py-2 pr-4 font-mono text-xs text-[#d5deea]">
                  {row.ip}
                  <span className="ml-2 text-[#b7c2d4]">{row.family}</span>
                </td>
                <td className="py-2 pr-4">
                  <span className={`badge ${row.status === "ok" ? "badge-works" : "badge-blocked"}`}>
                    {row.status === "ok" ? "Healthy" : "Broken"}
                  </span>
                </td>
                <td className="py-2 pr-4 text-[#d5deea]">{row.subjectCN || "n/a"}</td>
                <td className="py-2 pr-4 text-xs text-[#b7c2d4]">{row.sanList.join(", ") || "n/a"}</td>
                <td className="py-2 text-xs text-[#b7c2d4]">{row.errorDetail || "Certificate matches host"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pool.diagnosis?.verificationCommand ? <CopyCommand command={pool.diagnosis.verificationCommand} /> : null}
      {pool.diagnosis?.remediationSteps.length ? (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-6 text-[#d5deea]">
          {pool.diagnosis.remediationSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function IssueCard({ issue }: { issue: DeepDiagnosticIssue }) {
  return (
    <article className="rounded-2xl border border-white/10 bg-black/20 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="badge badge-partial">{issue.severity}</span>
        <h3 className="text-lg font-semibold">{issue.headline}</h3>
      </div>
      <dl className="mt-3 space-y-2 text-sm leading-6 text-[#d5deea]">
        <div>
          <dt className="font-semibold text-white">What we tested</dt>
          <dd>{issue.whatWeTested}</dd>
        </div>
        <div>
          <dt className="font-semibold text-white">What failed & why</dt>
          <dd>{issue.whatFailedAndWhy}</dd>
        </div>
        <div>
          <dt className="font-semibold text-white">Why you might not see it in a browser</dt>
          <dd>{issue.whyBrowserLooksFine}</dd>
        </div>
        <div>
          <dt className="font-semibold text-white">Exact fix</dt>
          <dd>{issue.exactFix}</dd>
        </div>
      </dl>
      {issue.verificationCommand ? <CopyCommand command={issue.verificationCommand} /> : null}
    </article>
  );
}

function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-3 rounded-xl border border-white/10 bg-black/30 p-3">
      <p className="text-xs uppercase tracking-[0.12em] text-[#b7c2d4]">DevOps verification</p>
      <code className="mt-2 block break-all font-mono text-xs text-[#29d4e8]">{command}</code>
      <button
        className="btn btn-ghost mt-3 px-3 py-2 text-xs"
        type="button"
        onClick={() => {
          void navigator.clipboard.writeText(command).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? "Copied" : "Copy command"}
      </button>
    </div>
  );
}
