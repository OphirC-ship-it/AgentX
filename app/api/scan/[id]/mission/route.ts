import { executeMission } from "@/lib/mission-planner";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { resolveScan } from "@/lib/scan-response";
import { SsrfError, normalizeTargetUrl } from "@/lib/ssrf";

export const maxDuration = 60;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const ip = clientIp(request);
  const limited = rateLimit(`mission:${ip}`, 8, 60_000);
  if (!limited.allowed) {
    return Response.json({ error: "Mission rate limit exceeded. Try again shortly." }, { status: 429 });
  }

  let body: { prompt?: string; url?: string; scanToken?: string } = {};
  try {
    body = (await request.json()) as { prompt?: string; url?: string; scanToken?: string };
  } catch {
    return Response.json({ error: "JSON body with a prompt is required." }, { status: 400 });
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt) {
    return Response.json({ error: "A mission prompt is required." }, { status: 400 });
  }
  if (prompt.length > 400) {
    return Response.json({ error: "Mission prompt is too long." }, { status: 400 });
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
    const message = error instanceof SsrfError ? error.message : error instanceof Error ? error.message : "Mission failed.";
    return Response.json({ error: message }, { status: 400 });
  }
}
