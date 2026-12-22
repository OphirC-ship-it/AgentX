"use client";

import { FormEvent, useMemo, useState } from "react";
import { missionReportText } from "@/lib/mission-report";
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
    <section className="glass-panel p-6">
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
              className="rounded-full border border-white/10 px-3 py-1.5 text-sm text-[#d5deea]"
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
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm text-[#9aa8bb]">Mission verdict</p>
              <p className="text-2xl font-semibold tracking-tight">{humanVerdict(result.verdict)}</p>
              <p className="mt-2 text-sm text-[#d5deea]" dir={rtl ? "rtl" : "ltr"}>
                {result.plan.prompt}
              </p>
            </div>
            <button className="btn btn-ghost" type="button" onClick={() => void copyReport()}>
              {copied ? "Copied" : "Copy Mission Report for IT"}
            </button>
          </div>
          <ol className="mission-rail">
            {result.steps.map((step) => (
              <li key={step.index} className="mission-rail-step">
                <span className={`status-dot ${step.status === "succeeded" ? "status-good" : step.status === "friction" ? "status-watch" : "status-bad"}`} />
                <div>
                  <p className="font-semibold text-white">
                    {step.index}. {step.goal}
                  </p>
                  <p className="mt-1 text-sm text-[#d5deea]">{humanStep(step.status)}</p>
                  {step.itFix ? <p className="mt-1 text-sm text-[#f58220]">{plainFix(step.itFix)}</p> : null}
                </div>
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
