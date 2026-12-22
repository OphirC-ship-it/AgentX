import type { ScanRecord, TeaserScan } from "@/lib/types";

export type CachedScan = {
  id: string;
  scanToken: string;
  teaser: TeaserScan;
  full?: ScanRecord & { locked: false };
};

const PREFIX = "agentx.scan.";
const memory = new Map<string, CachedScan>();

export function cacheScan(entry: CachedScan): void {
  memory.set(entry.id, entry);
  if (typeof window === "undefined") return;
  const raw = JSON.stringify(entry);
  try {
    sessionStorage.setItem(`${PREFIX}${entry.id}`, raw);
  } catch {
    // Ignore quota errors; the token can still be resent from memory during this navigation.
  }
  try {
    localStorage.setItem(`${PREFIX}${entry.id}`, raw);
  } catch {
    // Private mode can block localStorage.
  }
}

export function readCachedScan(id: string): CachedScan | null {
  const cached = memory.get(id);
  if (cached?.id === id && cached.scanToken && cached.teaser) return cached;
  if (typeof window === "undefined") return null;
  for (const kind of ["session", "local"] as const) {
    try {
      const store = kind === "session" ? window.sessionStorage : window.localStorage;
      const raw = store.getItem(`${PREFIX}${id}`);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as CachedScan;
      if (parsed?.id === id && parsed.scanToken && parsed.teaser) {
        memory.set(id, parsed);
        return parsed;
      }
    } catch {
      // Private browsing and some mobile WebViews block Web Storage entirely.
    }
  }
  return null;
}

export function cacheFullScan(id: string, full: ScanRecord & { locked: false }): void {
  const current = readCachedScan(id);
  if (!current) return;
  cacheScan({ ...current, full });
}
