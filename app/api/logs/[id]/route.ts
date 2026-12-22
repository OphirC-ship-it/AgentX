import { redactScanLogDiagnostics } from "@/lib/scan-log";
import { getScanLog, scanLogStorageMode } from "@/lib/scan-log-store";
import { getSessionFromRequest } from "@/lib/session";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const log = await getScanLog(id);
  if (!log) {
    return Response.json({ error: "Scan log not found." }, { status: 404 });
  }
  const signedIn = Boolean(getSessionFromRequest(request)?.email);
  return Response.json({ storageMode: scanLogStorageMode(), log: redactScanLogDiagnostics(log, signedIn) });
}
