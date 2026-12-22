import {
  clampLimit,
  filterScanLogs,
  redactScanLogForViewer,
  scanLogsToCsv,
  type ScanLogEntry,
} from "@/lib/scan-log";
import { listScanLogs, scanLogStorageMode } from "@/lib/scan-log-store";
import { getSessionFromRequest } from "@/lib/session";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const format = url.searchParams.get("format");
  const includeResult = url.searchParams.get("includeResult") === "true" || format === "json";
  const limitParam = url.searchParams.get("limit");
  const session = getSessionFromRequest(request);
  const logs = filterScanLogs(await listScanLogs(), {
    q: url.searchParams.get("q"),
    status: url.searchParams.get("status") || "all",
    limit: limitParam ? Number(limitParam) : format ? 500 : 100,
    includeResult,
  }).map((entry) => redactScanLogForViewer(entry, { signedIn: Boolean(session?.email), email: session?.email ?? null }));
  const storageMode = scanLogStorageMode();

  if (format === "csv") {
    return new Response(scanLogsToCsv(logs), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="agentx-scan-logs.csv"',
      },
    });
  }

  if (format === "json") {
    return new Response(JSON.stringify({ storageMode, logs }, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="agentx-scan-logs.json"',
      },
    });
  }

  return Response.json({
    storageMode,
    total: logs.length,
    limit: clampLimit(limitParam ? Number(limitParam) : 100),
    logs: logs satisfies ScanLogEntry[],
  });
}
