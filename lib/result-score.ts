export type VerdictTier = "Good" | "Fair" | "Poor";

export function clampScore(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function tierFromScore(score: number): VerdictTier {
  const value = clampScore(score);
  if (value >= 75) return "Good";
  if (value >= 50) return "Fair";
  return "Poor";
}

export function scoreFromTone(tone: "good" | "watch" | "bad" | "optional"): number {
  if (tone === "good") return 92;
  if (tone === "watch") return 64;
  if (tone === "optional") return 70;
  return 28;
}

export function scoreFromPillarStatus(status: string): number {
  if (status === "Verified" || status === "Strong" || status === "Smooth" || status === "Ready") return 92;
  if (status === "Optional") return 70;
  if (status === "Attention" || status === "Watch" || status === "Limited" || status === "Uneven") return 62;
  return 28;
}

export function scoreFromStepStatus(status: string): number {
  if (status === "Passed" || status === "succeeded" || status === "Smooth" || status === "Works") return 94;
  if (status === "Partial" || status === "friction" || status === "Dead end" || status === "Blocked") {
    return status === "Blocked" ? 28 : 58;
  }
  if (status === "Failed") return 30;
  return 50;
}

export function scoreFromE2E(steps: Array<{ status: string }>, verdict: string): number {
  if (!steps.length) return verdict === "achievable" ? 90 : 24;
  const passed = steps.filter((step) => step.status === "Passed").length;
  return clampScore((passed / steps.length) * 100);
}

export function tierClass(tier: VerdictTier): string {
  if (tier === "Good") return "badge-good";
  if (tier === "Fair") return "badge-fair";
  return "badge-blocked";
}

export function tierColor(tier: VerdictTier): string {
  if (tier === "Good") return "#34d399";
  if (tier === "Fair") return "#f5b942";
  return "#fb7185";
}
