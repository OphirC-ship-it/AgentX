import type { MissionResult } from "@/lib/types";

export function missionReportText(result: MissionResult, url: string): string {
  const lines = [
    `AgentX mission report for ${url}`,
    `Prompt: ${result.plan.prompt}`,
    `Intent: ${result.plan.intent}`,
    `Verdict: ${result.verdict}`,
    "",
  ];
  for (const step of result.steps) {
    lines.push(`${step.index}. ${step.goal}`);
    lines.push(`   Page: ${step.pageVisited || "n/a"}`);
    lines.push(`   Found: ${step.found}`);
    lines.push(`   Status: ${step.status}`);
    if (step.itFix) lines.push(`   IT fix: ${step.itFix}`);
  }
  return lines.join("\n");
}
