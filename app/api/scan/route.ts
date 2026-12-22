import { analyzeUrl } from "@/lib/analyzer";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { sealScan } from "@/lib/scan-token";
import { toTeaser } from "@/lib/scoring";
import { SsrfError, normalizeTargetUrl } from "@/lib/ssrf";
import { saveScan } from "@/lib/store";

export const maxDuration = 30;

export async function POST(request: Request) {
  const ip = clientIp(request);
  const limit = Number(process.env.SCAN_RATE_LIMIT_PER_MIN || 10);
  const limited = rateLimit(`scan:${ip}`, limit, 60_000);
  if (!limited.allowed) {
    return Response.json(
      { error: "Scan rate limit exceeded. Try again shortly." },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }

  let body: { url?: string };
  try {
    body = (await request.json()) as { url?: string };
  } catch {
    return Response.json({ error: "JSON body with a url field is required." }, { status: 400 });
  }

  if (!body.url || typeof body.url !== "string") {
    return Response.json({ error: "A public website URL is required." }, { status: 400 });
  }

  try {
    normalizeTargetUrl(body.url);
  } catch (error) {
    const message = error instanceof SsrfError ? error.message : "URL is invalid.";
    return Response.json({ error: message }, { status: 400 });
  }

  const scan = await analyzeUrl(body.url, ip);
  if (scan.status === "error" && scan.error && /not allowed|blocked|Only http|credentials|ports|Numeric|resolved/i.test(scan.error)) {
    return Response.json({ error: scan.error }, { status: 400 });
  }

  try {
    await saveScan(scan);
  } catch {
    // Serverless instances do not share /tmp. The encrypted token below is the durable handoff.
  }

  return Response.json({
    ...toTeaser(scan),
    scanToken: sealScan(scan),
  });
}
