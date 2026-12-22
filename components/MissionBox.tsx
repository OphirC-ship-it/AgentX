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
    <section className="card p-6">
      <p className="text-xs uppercase tracking-[0.16em] text-[#f58220]">Advanced mode</p>
      <h2 className="mt-2 text-2xl font-semibold">Test a Real Agent Mission</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-[#b7c2d4]">
        Describe a customer goal in Hebrew or English. AgentX plans the steps and checks the live site without submitting payments or forms.
      </p>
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
        <textarea
          className="input min-h-24"
          dir={rtl ? "rtl" : "auto"}
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Find a product and add it to the shopping cart"
          aria-label="Agent mission prompt"
          required
        />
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
        <button className="btn btn-primary" type="submit" disabled={pending || !prompt.trim()}>
          {pending ? "Running mission…" : "Run mission"}
        </button>
      </form>
      {error ? <p className="mt-4 text-sm text-[#fb7185]">{error}</p> : null}
      {result ? (
        <div className="mt-6 space-y-4" dir="ltr">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm text-[#b7c2d4]">Mission verdict</p>
              <p className="text-xl font-semibold">{result.verdict}</p>
              <p className="mt-1 text-sm text-[#d5deea]">{result.summary}</p>
              <p className="mt-2 text-sm text-[#b7c2d4]">Prompt</p>
              <p className="text-sm text-[#d5deea]" dir={rtl ? "rtl" : "ltr"}>
                {result.plan.prompt}
              </p>
            </div>
            <button className="btn btn-ghost" type="button" onClick={() => void copyReport()}>
              {copied ? "Copied" : "Copy Mission Report for IT"}
            </button>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
            <p className="text-sm font-semibold text-[#29d4e8]">Generated plan</p>
            <ol className="mt-2 list-decimal space-y-1 ps-5 text-sm leading-6 text-[#d5deea]">
              {result.plan.steps.map((step) => (
                <li key={step.index}>{step.goal}</li>
              ))}
            </ol>
          </div>
          <ol className="space-y-3">
            {result.steps.map((step) => (
              <li key={step.index} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    {step.index}. {step.goal}
                  </p>
                  <span className={`badge ${step.status === "succeeded" ? "badge-works" : step.status === "friction" ? "badge-partial" : "badge-blocked"}`}>
                    {step.status === "succeeded" ? "✅ Succeeded" : step.status === "friction" ? "⚠️ Friction" : "❌ Blocked"}
                  </span>
                </div>
                <p className="mt-2 break-all text-sm text-[#d5deea]">Page visited: {step.pageVisited || "n/a"}</p>
                <p className="mt-1 break-words text-sm text-[#d5deea]">What the agent found: {step.found}</p>
                {step.itFix ? <p className="mt-2 text-sm text-[#f58220]">IT fix: {step.itFix}</p> : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}
