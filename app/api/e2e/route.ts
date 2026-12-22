import { getSessionFromRequest } from "@/lib/session";
import { runE2EFlow } from "@/lib/e2e";
import { assertSameOrigin, hasControlChars, MAX_PROMPT_CHARS, MAX_URL_CHARS, readJsonBody } from "@/lib/http-security";
import { SsrfError, normalizeTargetUrl } from "@/lib/ssrf";
import { consumeQuota, getScan, saveE2E } from "@/lib/store";
import type { FlowId } from "@/lib/types";

export const maxDuration = 60;

const FLOWS = new Set<FlowId>(["ecommerce", "pricing", "search", "custom"]);

export async function POST(request: Request) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;

  const session = getSessionFromRequest(request);
  if (!session?.sub) {
    return Response.json({ error: "Sign in to run an E2E agent flow." }, { status: 401 });
  }

  const parsed = await readJsonBody<{ url?: string; scanId?: string; flowId?: FlowId; goal?: string }>(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  if (typeof body.goal === "string" && (body.goal.length > MAX_PROMPT_CHARS || hasControlChars(body.goal))) {
    return Response.json({ error: "Custom goal is invalid." }, { status: 400 });
  }
  if (typeof body.url === "string" && (body.url.length > MAX_URL_CHARS || hasControlChars(body.url))) {
    return Response.json({ error: "URL is invalid." }, { status: 400 });
  }

  const flowId = body.flowId && FLOWS.has(body.flowId) ? body.flowId : "pricing";
  let url = body.url;
  if (body.scanId) {
    const scan = await getScan(body.scanId);
    if (scan) url = scan.url;
  }
  if (!url) {
    return Response.json({ error: "A URL or scanId is required." }, { status: 400 });
  }

  try {
    normalizeTargetUrl(url);
  } catch (error) {
    const message = error instanceof SsrfError ? error.message : "URL is invalid.";
    return Response.json({ error: message }, { status: 400 });
  }

  const quotaLimit = Number(process.env.E2E_QUOTA_PER_HOUR || 5);
  const quota = await consumeQuota(session.sub, quotaLimit, 60 * 60 * 1000);
  if (!quota.allowed) {
    return Response.json(
      { error: "E2E quota exceeded for this hour.", remaining: 0, resetAt: quota.resetAt },
      { status: 429 },
    );
  }

  try {
    const run = await runE2EFlow({
      url,
      flowId,
      goal: body.goal ?? null,
      userId: session.sub,
      userEmail: session.email ?? null,
      scanId: body.scanId ?? null,
    });
    try {
      await saveE2E(run);
    } catch {
      // The run result is returned to the client even if this instance cannot persist it.
    }
    return Response.json({ ...run, quota });
  } catch {
    return Response.json(
      {
        error:
          "The E2E flow tester could not start in this environment. The scan report is still available. Try again locally if Chromium is installed.",
      },
      { status: 503 },
    );
  }
}
