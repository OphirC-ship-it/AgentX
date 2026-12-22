import { redactScanLogForViewer } from "@/lib/scan-log";
import { getScanLog, scanLogStorageMode } from "@/lib/scan-log-store";
import { getSessionFromRequest } from "@/lib/session";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const log = await getScanLog(id);
  if (!log) {
    return Response.json({ error: "Scan log not found." }, { status: 404 });
  }
  const session = getSessionFromRequest(request);
  return Response.json({
    storageMode: scanLogStorageMode(),
    log: redactScanLogForViewer(log, { signedIn: Boolean(session?.email), email: session?.email ?? null }),
  });
}
