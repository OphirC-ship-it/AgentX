"use client";

import { FormEvent, useState } from "react";
import { ResultCard } from "@/components/ResultCard";
import { explainE2E } from "@/lib/check-explainers";
import { scoreFromE2E, scoreFromStepStatus } from "@/lib/result-score";
import type { E2ERecord, FlowId } from "@/lib/types";

const FLOWS: Array<{ id: FlowId; label: string }> = [
  { id: "ecommerce", label: "Browse → product → cart → checkout access" },
  { id: "pricing", label: "Find pricing or contact info" },
  { id: "search", label: "Search and extract a structured item" },
  { id: "custom", label: "Custom goal" },
];

export function E2EPanel({ scanId, url }: { scanId: string; url: string }) {
  const [flowId, setFlowId] = useState<FlowId>("pricing");
  const [goal, setGoal] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<(E2ERecord & { quota?: { remaining: number } }) | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/e2e", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scanId, url, flowId, goal: flowId === "custom" ? goal : undefined }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || data.summary || "E2E run failed.");
      setRun(data);
      if (data.status === "error") {
        setError(data.summary || data.error || "E2E run failed.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "E2E run failed.");
    } finally {
      setPending(false);
    }
  }

  const mode = run?.executionMode || "Live Session Engine";
  const score = run ? scoreFromE2E(run.steps, run.verdict) : 0;

  return (
    <section className="card report-accent p-6">
      <h2 className="text-xl font-semibold">E2E agent flow tester</h2>
      <p className="mt-2 text-sm leading-6 text-[#b7c2d4]">
        Runs a live multi-step visit against this URL. Headless Chromium is used when available; otherwise the Live Session Engine keeps cookies and follows real pages. The tester stops before payment, purchase, or credential entry.
      </p>
      <form onSubmit={onSubmit} className="mt-5 space-y-4">
        <label className="block text-sm text-[#b7c2d4]">
          Preset flow
          <select
            className="input mt-2"
            value={flowId}
            onChange={(event) => setFlowId(event.target.value as FlowId)}
          >
            {FLOWS.map((flow) => (
              <option key={flow.id} value={flow.id}>
                {flow.label}
              </option>
            ))}
          </select>
        </label>
        {flowId === "custom" ? (
          <label className="block text-sm text-[#b7c2d4]">
            Custom goal
            <input
              className="input mt-2"
              value={goal}
              onChange={(event) => setGoal(event.target.value)}
              placeholder="Find pricing and contact details"
            />
          </label>
        ) : null}
        <button className="btn btn-primary" disabled={pending} type="submit">
          {pending ? "Running flow…" : "Run E2E flow"}
        </button>
      </form>
      {error ? <p className="mt-3 text-sm text-[#fb7185]">{error}</p> : null}
      {run ? (
        <div className="mt-6 space-y-3">
          <ResultCard
            {...explainE2E(run.summary, score, mode)}
            eyebrow={mode}
            details={
              <div className="space-y-1">
                <p>Execution mode: {mode}</p>
                <p>Verdict: {run.verdict}</p>
                <p>Latency: {run.latencyMs} ms</p>
                {run.error ? <p>Error: {run.error}</p> : null}
              </div>
            }
          />
          <ol className="space-y-3">
            {run.steps.map((step) => (
              <li key={step.index}>
                <ResultCard
                  title={`${step.index}. ${step.name}`}
                  tested="We ran this live step against the public site."
                  expected="The step should open the next public page or control without a blocker."
                  why="Each step shows whether an assistant can keep moving through a real customer task."
                  found={step.status === "Passed" ? "This step completed." : step.blocker || "This step did not complete."}
                  score={scoreFromStepStatus(step.status)}
                  details={
                    <div className="space-y-1">
                      <p>{step.detail}</p>
                      {step.url ? <p>URL: {step.url}</p> : null}
                      {step.blocker ? <p>Blocker: {step.blocker}</p> : null}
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
