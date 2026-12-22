import { SCAN_LOG_LIMIT, SCAN_LOG_STORAGE_KEY, mergeScanLogs, type ScanLogEntry } from "@/lib/scan-log";

export function readLocalScanLogs(): ScanLogEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(SCAN_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ScanLogEntry[];
    return Array.isArray(parsed) ? mergeScanLogs(parsed).slice(0, SCAN_LOG_LIMIT) : [];
  } catch {
    return [];
  }
}

export function readLocalScanLog(id: string): ScanLogEntry | null {
  return readLocalScanLogs().find((entry) => entry.id === id) ?? null;
}

export function saveLocalScanLog(entry: ScanLogEntry): void {
  if (typeof window === "undefined") return;
  const next = mergeScanLogs([entry], readLocalScanLogs()).slice(0, SCAN_LOG_LIMIT);
  try {
    localStorage.setItem(SCAN_LOG_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Private mode or quota limits should not block the scan itself.
  }
}
