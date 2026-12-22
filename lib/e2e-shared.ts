import type { E2EExecutionMode, E2ERecord, FlowId, FlowStep, StepStatus } from "@/lib/types";

export const PAYMENT_PATTERN =
  /\b(pay now|place order|complete purchase|buy now|confirm payment|submit payment|checkout and pay|purchase)\b/i;
export const LOGIN_PATTERN = /\b(sign in|log in|login|password)\b/i;
export const CAPTCHA_PATTERN =
  /verify you are human|cf-challenge|just a moment|attention required|checking your browser|complete the captcha|please complete the security check/i;

export const HEADLESS_CHROMIUM_MODE: E2EExecutionMode = "Headless Chromium";
export const LIVE_SESSION_MODE: E2EExecutionMode = "Live Session Engine";

export type E2EInput = {
  url: string;
  flowId: FlowId;
  goal?: string | null;
  userId: string;
  userEmail: string | null;
  scanId?: string | null;
};

export type StepOutcome = { status: StepStatus; detail: string; blocker: string | null; url?: string | null };

export async function recordStep(steps: FlowStep[], name: string, fn: () => Promise<StepOutcome>): Promise<void> {
  const index = steps.length + 1;
  try {
    const result = await fn();
    steps.push({
      index,
      name,
      status: result.status,
      detail: result.detail,
      blocker: result.blocker,
      url: result.url ?? null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Step failed.";
    const timeout = /timeout/i.test(message);
    steps.push({
      index,
      name,
      status: timeout ? "Blocked" : "Failed",
      detail: message,
      blocker: timeout ? "Timeout" : message,
      url: null,
    });
  }
}

export function lastFailed(steps: FlowStep[]): boolean {
  const last = steps[steps.length - 1];
  return Boolean(last && last.status !== "Passed");
}

export function diagnoseBlocker(status: number, body: string, url: string): string | null {
  if (status === 403 || status === 429 || status === 503) return `HTTP ${status} bot wall`;
  if (CAPTCHA_PATTERN.test(body.slice(0, 3000))) return "CAPTCHA or bot challenge";
  if (/\/(login|signin|sign-in)(\/|$|\?)/i.test(url) && LOGIN_PATTERN.test(body.slice(0, 2000))) return "Login wall";
  return null;
}

export function finishE2E(
  id: string,
  input: E2EInput,
  started: number,
  steps: FlowStep[],
  status: "ok" | "error",
  verdict: E2ERecord["verdict"],
  summary: string,
  error: string | null,
  executionMode: E2EExecutionMode,
): E2ERecord {
  return {
    id,
    scanId: input.scanId ?? null,
    url: input.url,
    userId: input.userId,
    userEmail: input.userEmail,
    flowId: input.flowId,
    goal: input.goal ?? null,
    createdAt: new Date().toISOString(),
    latencyMs: Date.now() - started,
    status,
    verdict,
    summary,
    steps,
    error,
    executionMode,
  };
}

export function summarizeFlow(steps: FlowStep[], executionMode: E2EExecutionMode): { broken: boolean; summary: string } {
  const failed = steps.find((item) => item.status !== "Passed");
  if (!failed) {
    return {
      broken: false,
      summary: `The flow completed in ${executionMode} without hitting a payment, CAPTCHA, or hard blocker.`,
    };
  }
  return {
    broken: true,
    summary: `The flow broke at step ${failed.index}: ${failed.blocker || failed.detail}`,
  };
}
