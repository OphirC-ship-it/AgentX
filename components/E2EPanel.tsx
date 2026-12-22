"use client";

import { FormEvent, useState } from "react";
import { StatusBadge } from "@/components/ScoreGauge";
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

  return (
    <section className="card p-6">
      <h2 className="text-xl font-semibold">E2E agent flow tester</h2>
      <p className="mt-2 text-sm leading-6 text-[#93a0b5]">
        Runs a real headless browser against this URL. The tester stops before payment, purchase, or credential entry.
      </p>
      <form onSubmit={onSubmit} className="mt-5 space-y-4">
        <label className="block text-sm text-[#93a0b5]">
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
          <label className="block text-sm text-[#93a0b5]">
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
          <div className="flex items-center gap-3">
            <StatusBadge status={run.verdict} />
            <p className="text-sm text-[#c5d0e0]">{run.summary}</p>
          </div>
          <ol className="space-y-2">
            {run.steps.map((step) => (
              <li key={step.index} className="rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-medium">
                    {step.index}. {step.name}
                  </p>
                  <StatusBadge status={step.status} />
                </div>
                <p className="mt-2 text-sm text-[#93a0b5]">{step.detail}</p>
                {step.blocker ? <p className="mt-1 text-sm text-[#fb7185]">Blocker: {step.blocker}</p> : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}
