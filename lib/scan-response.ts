import { auth } from "@/auth";
import { getScanLog } from "@/lib/scan-log-store";
import { openScan } from "@/lib/scan-token";
import { toTeaser } from "@/lib/scoring";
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

export async function scanPayload(scan: ScanRecord) {
  const session = await auth();
  if (!session?.user) return toTeaser(scan);
  return { ...scan, locked: false as const };
}
