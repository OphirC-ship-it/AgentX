import {
  assertSameOrigin,
  hasControlChars,
  MAX_PROMPT_CHARS,
  MAX_URL_CHARS,
  publicErrorMessage,
  MAX_SCAN_TOKEN_BODY_BYTES,
  readJsonBody,
} from "@/lib/http-security";
import { executeMission } from "@/lib/mission-planner";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { resolveScan } from "@/lib/scan-response";
import { SsrfError, normalizeTargetUrl } from "@/lib/ssrf";

export const maxDuration = 60;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;

  const { id } = await context.params;
  const ip = clientIp(request);
  const limited = rateLimit(`mission:${ip}`, 8, 60_000);
  if (!limited.allowed) {
    return Response.json(
      { error: "Mission rate limit exceeded. Try again shortly." },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }

  const parsed = await readJsonBody<{ prompt?: string; url?: string; scanToken?: string }>(
    request,
    MAX_SCAN_TOKEN_BODY_BYTES,
  );
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt) {
    return Response.json({ error: "A mission prompt is required." }, { status: 400 });
  }
  if (prompt.length > MAX_PROMPT_CHARS || hasControlChars(prompt)) {
    return Response.json({ error: "Mission prompt is invalid." }, { status: 400 });
  }
  if (typeof body.url === "string" && (body.url.length > MAX_URL_CHARS || hasControlChars(body.url))) {
    return Response.json({ error: "URL is invalid." }, { status: 400 });
  }

  const scan = await resolveScan(id, body.scanToken);
  const target = body.url || scan?.url;
  if (!target) {
    return Response.json({ error: "Scan not found." }, { status: 404 });
  }

  try {
    const safe = normalizeTargetUrl(target);
    if (scan && new URL(scan.url).hostname !== safe.hostname) {
      return Response.json({ error: "Mission URL must match the scanned site." }, { status: 400 });
    }
    const result = await executeMission({ prompt, url: safe.toString() });
    return Response.json(result);
  } catch (error) {
    const message = error instanceof SsrfError ? error.message : publicErrorMessage(error, "Mission failed.");
    return Response.json({ error: message }, { status: 400 });
  }
}
