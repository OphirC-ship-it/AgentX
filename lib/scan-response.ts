import { getScanLog, attachScanLogUser } from "@/lib/scan-log-store";
import { openScan } from "@/lib/scan-token";
import { toTeaser } from "@/lib/scoring";
import { getSession, getSessionFromRequest } from "@/lib/session";
import { getScan } from "@/lib/store";
import type { ScanRecord } from "@/lib/types";

export async function resolveScan(id: string, scanToken?: string | null): Promise<ScanRecord | null> {
  const fromStore = await getScan(id);
  if (fromStore) return fromStore;
  const fromToken = openScan(scanToken);
  if (fromToken?.id === id) return fromToken;
  const logged = await getScanLog(id);
  if (logged?.result?.id === id) return logged.result;
  const fromLoggedToken = openScan(logged?.scanToken);
  if (fromLoggedToken?.id === id) return fromLoggedToken;
  return null;
}

export async function scanPayload(scan: ScanRecord, request?: Request) {
  const session = request ? getSessionFromRequest(request) : await getSession();
  if (session?.email) {
    await attachScanLogUser(scan.id, session.email).catch(() => undefined);
  }
  if (!session) return toTeaser(scan);
  return { ...scan, locked: false as const };
}
