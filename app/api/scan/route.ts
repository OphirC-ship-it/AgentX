import { analyzeUrl } from "@/lib/analyzer";
import { assertSameOrigin, hasControlChars, MAX_URL_CHARS, readJsonBody } from "@/lib/http-security";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { buildScanLogEntry, redactScanLogForViewer, scanLogFromRecord, type ScanLogEntry } from "@/lib/scan-log";
import { appendScanLog } from "@/lib/scan-log-store";
import { sealScan } from "@/lib/scan-token";
import { getSessionFromRequest } from "@/lib/session";
import { toTeaser } from "@/lib/scoring";
import { SsrfError, normalizeTargetUrl } from "@/lib/ssrf";
import { saveScan } from "@/lib/store";

export const maxDuration = 60;

async function recordScanLog(entry: ScanLogEntry): Promise<ScanLogEntry> {
  try {
    await appendScanLog(entry);
  } catch {
    // Logging must never hide the scan response from the caller.
  }
  return entry;
}

export async function POST(request: Request) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;

  const started = Date.now();
  const session = getSessionFromRequest(request);
  const userEmail = session?.email ?? null;
  const ip = clientIp(request);
  const limit = Number(process.env.SCAN_RATE_LIMIT_PER_MIN || 10);
  const limited = rateLimit(`scan:${ip}`, limit, 60_000);

  const parsed = await readJsonBody<{ url?: string }>(request);
  if (!parsed.ok) {
    const failure = (await parsed.response.json()) as { error?: string };
    const errorMessage = failure.error || "JSON body with a url field is required.";
    const log = await recordScanLog(
      buildScanLogEntry({
        targetUrl: "",
        status: "error",
        errorMessage,
        durationMs: Date.now() - started,
        userEmail,
      }),
    );
    return Response.json({ error: log.errorMessage, log: redactScanLogForViewer(log, Boolean(session)) }, { status: parsed.response.status });
  }

  const body = parsed.body;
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
      { error: log.errorMessage, log: redactScanLogForViewer(log, Boolean(session)) },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }

  if (!body.url || typeof body.url !== "string" || body.url.length > MAX_URL_CHARS || hasControlChars(body.url)) {
    const log = await recordScanLog(
      buildScanLogEntry({
        targetUrl: "",
        status: "error",
        errorMessage: "A public website URL is required.",
        durationMs: Date.now() - started,
        userEmail,
      }),
    );
    return Response.json({ error: log.errorMessage, log: redactScanLogForViewer(log, Boolean(session)) }, { status: 400 });
  }

  try {
    normalizeTargetUrl(body.url);
  } catch (error) {
    const message = error instanceof SsrfError ? error.message : "URL is invalid.";
    const log = await recordScanLog(
      buildScanLogEntry({
        targetUrl: body.url.slice(0, MAX_URL_CHARS),
        status: "error",
        errorMessage: message,
        durationMs: Date.now() - started,
        userEmail,
      }),
    );
    return Response.json({ error: message, log: redactScanLogForViewer(log, Boolean(session)) }, { status: 400 });
  }

  const scan = await analyzeUrl(body.url, ip);
  if (scan.status === "error" && scan.error && /not allowed|blocked|Only http|credentials|ports|Numeric|resolved/i.test(scan.error)) {
    const log = redactScanLogForViewer(
      await recordScanLog(scanLogFromRecord(scan, null, Date.now() - started, userEmail)),
      Boolean(session),
    );
    return Response.json({ error: scan.error, log }, { status: 400 });
  }

  try {
    await saveScan(scan);
    if (session?.sub) {
      const { claimScanForUser, upsertUser } = await import("@/lib/account-store");
      await upsertUser({
        id: session.sub,
        email: session.email,
        name: session.name,
        picture: session.picture,
      });
      await claimScanForUser(scan, session.sub);
    }
  } catch {
    // Serverless instances do not share /tmp. The encrypted token below is the durable handoff.
  }

  const scanToken = sealScan(scan);
  const log = redactScanLogForViewer(
    await recordScanLog(scanLogFromRecord(scan, scanToken, Date.now() - started, userEmail)),
    true,
  );

  if (session?.email) {
    return Response.json({
      ...scan,
      locked: false as const,
      scanToken,
      log,
    });
  }

  return Response.json({
    ...toTeaser(scan),
    scanToken,
    log,
  });
}
