import { analyzeUrl } from "@/lib/analyzer";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { buildScanLogEntry, redactScanLogDiagnostics, scanLogFromRecord, type ScanLogEntry } from "@/lib/scan-log";
import { appendScanLog } from "@/lib/scan-log-store";
import { sealScan } from "@/lib/scan-token";
import { getSessionFromRequest } from "@/lib/session";
import { toTeaser } from "@/lib/scoring";
import { SsrfError, normalizeTargetUrl } from "@/lib/ssrf";
import { saveScan } from "@/lib/store";

export const maxDuration = 30;

async function recordScanLog(entry: ScanLogEntry): Promise<ScanLogEntry> {
  try {
    await appendScanLog(entry);
  } catch {
    // Logging must never hide the scan response from the caller.
  }
  return entry;
}

export async function POST(request: Request) {
  const started = Date.now();
  const userEmail = getSessionFromRequest(request)?.email ?? null;
  const ip = clientIp(request);
  const limit = Number(process.env.SCAN_RATE_LIMIT_PER_MIN || 10);
  const limited = rateLimit(`scan:${ip}`, limit, 60_000);

  let body: { url?: string } = {};
  try {
    body = (await request.json()) as { url?: string };
  } catch {
    const log = await recordScanLog(
      buildScanLogEntry({
        targetUrl: "",
        status: "error",
        errorMessage: "JSON body with a url field is required.",
        durationMs: Date.now() - started,
        userEmail,
      }),
    );
    return Response.json({ error: log.errorMessage, log }, { status: 400 });
  }

  const targetUrl = typeof body.url === "string" ? body.url : "";

  if (!limited.allowed) {
    const log = await recordScanLog(
      buildScanLogEntry({
        targetUrl,
        status: "error",
        errorMessage: "Scan rate limit exceeded. Try again shortly.",
        durationMs: Date.now() - started,
        userEmail,
      }),
    );
    return Response.json(
      { error: log.errorMessage, log },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }

  if (!body.url || typeof body.url !== "string") {
    const log = await recordScanLog(
      buildScanLogEntry({
        targetUrl,
        status: "error",
        errorMessage: "A public website URL is required.",
        durationMs: Date.now() - started,
        userEmail,
      }),
    );
    return Response.json({ error: log.errorMessage, log }, { status: 400 });
  }

  try {
    normalizeTargetUrl(body.url);
  } catch (error) {
    const message = error instanceof SsrfError ? error.message : "URL is invalid.";
    const log = await recordScanLog(
      buildScanLogEntry({
        targetUrl: body.url,
        status: "error",
        errorMessage: message,
        durationMs: Date.now() - started,
        userEmail,
      }),
    );
    return Response.json({ error: message, log }, { status: 400 });
  }

  const scan = await analyzeUrl(body.url, ip);
  if (scan.status === "error" && scan.error && /not allowed|blocked|Only http|credentials|ports|Numeric|resolved/i.test(scan.error)) {
    const log = redactScanLogDiagnostics(
      await recordScanLog(scanLogFromRecord(scan, null, Date.now() - started, userEmail)),
      Boolean(userEmail),
    );
    return Response.json({ error: scan.error, log }, { status: 400 });
  }

  try {
    await saveScan(scan);
  } catch {
    // Serverless instances do not share /tmp. The encrypted token below is the durable handoff.
  }

  const scanToken = sealScan(scan);
  const log = redactScanLogDiagnostics(
    await recordScanLog(scanLogFromRecord(scan, scanToken, Date.now() - started, userEmail)),
    Boolean(userEmail),
  );

  return Response.json({
    ...toTeaser(scan),
    scanToken,
    log,
  });
}
