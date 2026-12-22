"use client";

import { FormEvent, useMemo, useState } from "react";
import { ResultCard } from "@/components/ResultCard";
import { explainMission } from "@/lib/check-explainers";
import { missionReportText } from "@/lib/mission-report";
import { scoreFromStepStatus } from "@/lib/result-score";
import { readCachedScan } from "@/lib/scan-cache";
import type { MissionResult } from "@/lib/types";

const EXAMPLES = [
  "תמצא מוצר ותוסיף אותו לעגלת הקניות",
  "מצא טופס יצירת קשר והשאר ליד",
  "בדוק מחירים והשווה מסלולים",
  "Find a product and add it to the shopping cart",
];

export function MissionBox({
  scanId,
  url,
  allowUrlEdit = false,
}: {
  scanId?: string;
  url?: string;
  allowUrlEdit?: boolean;
}) {
  const [prompt, setPrompt] = useState("");
  const [targetUrl, setTargetUrl] = useState(url || "https://");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MissionResult | null>(null);
  const [copied, setCopied] = useState(false);
  const rtl = useMemo(() => /[\u0590-\u05FF]/.test(prompt), [prompt]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setResult(null);
    try {
      let id = scanId;
      let missionUrl = url || targetUrl;
      let scanToken = id ? readCachedScan(id)?.scanToken : undefined;
      if (!id) {
        const scanned = await fetch("/api/scan", {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: missionUrl }),
        });
        const payload = (await scanned.json()) as { id?: string; url?: string; scanToken?: string; error?: string };
        if (!scanned.ok || !payload.id) throw new Error(payload.error || "Could not scan that URL.");
        id = payload.id;
        missionUrl = payload.url || missionUrl;
        scanToken = payload.scanToken;
      }
      const response = await fetch(`/api/scan/${id}/mission`, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, url: missionUrl, scanToken }),
      });
      const data = (await response.json()) as MissionResult & { error?: string };
      if (!response.ok) throw new Error(data.error || "Mission failed.");
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mission failed.");
    } finally {
      setPending(false);
    }
  }

  async function copyReport() {
    if (!result) return;
    await navigator.clipboard.writeText(missionReportText(result, url || targetUrl));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="glass-panel report-accent p-6">
      <h2 className="text-xl font-semibold tracking-tight">Test a real mission</h2>
      <form onSubmit={onSubmit} className="mt-5 space-y-4">
        {allowUrlEdit ? (
          <input
            className="input"
            value={targetUrl}
            onChange={(event) => setTargetUrl(event.target.value)}
            placeholder="https://example.com"
            aria-label="Mission website URL"
          />
        ) : null}
        <div className="mission-command">
          <input
            className="mission-input"
            dir={rtl ? "rtl" : "auto"}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="Ask an AI agent to try a task on your site..."
            aria-label="Agent mission prompt"
            required
          />
          <button className="btn btn-primary shrink-0" type="submit" disabled={pending || !prompt.trim()}>
            {pending ? "Running…" : "Run"}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              className="rounded-full border border-[#1E293B] px-3 py-1.5 text-sm text-[#d5deea]"
              dir={/[\u0590-\u05FF]/.test(example) ? "rtl" : "ltr"}
              onClick={() => setPrompt(example)}
            >
              {example}
            </button>
          ))}
        </div>
      </form>
      {error ? <p className="mt-4 text-sm text-[#fb7185]">{error}</p> : null}
      {result ? (
        <div className="mt-6 space-y-4" dir="ltr">
          <ResultCard
            {...explainMission(humanVerdict(result.verdict), result.plan.prompt)}
            details={
              <div className="space-y-2">
                <p>Mission prompt: {result.plan.prompt}</p>
                <button className="btn btn-ghost" type="button" onClick={() => void copyReport()}>
                  {copied ? "Copied" : "Copy Mission Report for IT"}
                </button>
              </div>
            }
          />
          <ol className="space-y-3">
            {result.steps.map((step) => (
              <li key={step.index}>
                <ResultCard
                  title={`${step.index}. ${step.goal}`}
                  tested="We asked the assistant to complete this step on the live site."
                  expected="The assistant should finish the step using a public page, button, or form."
                  why="Each step shows whether a real customer task can continue."
                  found={humanStep(step.status)}
                  score={scoreFromStepStatus(step.status)}
                  details={
                    <div className="space-y-1">
                      <p>Step status: {step.status}</p>
                      {step.itFix ? <p>{plainFix(step.itFix)}</p> : <p>No IT fix was needed for this step.</p>}
                    </div>
                  }
                />
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}

function humanVerdict(verdict: MissionResult["verdict"]): string {
  if (verdict === "Mission Accomplished") return "The agent completed the mission.";
  if (verdict === "Blocked") return "The agent could not complete the mission.";
  return "The agent got partway and needs an IT fix.";
}

function humanStep(status: MissionResult["steps"][number]["status"]): string {
  if (status === "succeeded") return "Done";
  if (status === "friction") return "Stuck";
  return "Blocked";
}

function plainFix(fix: string): string {
  return fix
    .replace(/through the WAF and return HTTP 200 HTML for this step/gi, "so the assistant can open this page")
    .replace(/server-rendered HTML/gi, "the page itself")
    .replace(/without executing JavaScript/gi, "on the first load")
    .replace(/JavaScript/gi, "scripts")
    .replace(/HTTP 200 HTML/gi, "a readable public page")
    .replace(/\bWAF\b/g, "security wall")
    .replace(/\bHTML\b/g, "page");
}
