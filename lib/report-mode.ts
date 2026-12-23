import { useSyncExternalStore } from "react";

export type ReportMode = "agent" | "caveman";
export type ReportLang = "he" | "en";

export const REPORT_MODE_KEY = "agentx.reportMode";
export const REPORT_LANG_KEY = "agentx.reportLang";

export function parseReportMode(value: string | null | undefined): ReportMode | null {
  if (value === "caveman" || value === "agent") return value;
  return null;
}

export function parseReportLang(value: string | null | undefined): ReportLang | null {
  if (value === "he" || value === "en") return value;
  return null;
}

export function resolveReportMode(urlMode: string | null | undefined, storedMode: string | null | undefined): ReportMode {
  return parseReportMode(urlMode) ?? parseReportMode(storedMode) ?? "agent";
}

export function resolveReportLang(
  urlLang: string | null | undefined,
  storedLang: string | null | undefined,
  browserLang?: string | null,
): ReportLang {
  return parseReportLang(urlLang) ?? parseReportLang(storedLang) ?? (browserLang?.toLowerCase().startsWith("he") ? "he" : "en");
}

export function readStoredReportMode(): ReportMode | null {
  if (typeof window === "undefined") return null;
  try {
    return parseReportMode(window.localStorage.getItem(REPORT_MODE_KEY));
  } catch {
    return null;
  }
}

export function writeStoredReportMode(mode: ReportMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(REPORT_MODE_KEY, mode);
  } catch {
    // Private mode can block localStorage; the URL param still carries the choice.
  }
}

export function readStoredReportLang(): ReportLang | null {
  if (typeof window === "undefined") return null;
  try {
    return parseReportLang(window.localStorage.getItem(REPORT_LANG_KEY));
  } catch {
    return null;
  }
}

export function writeStoredReportLang(lang: ReportLang): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(REPORT_LANG_KEY, lang);
  } catch {
    // Private mode can block localStorage.
  }
}

function subscribeReportPrefs(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("agentx-report-prefs", onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("agentx-report-prefs", onStoreChange);
  };
}

function notifyReportPrefs(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("agentx-report-prefs"));
}

export function useStoredReportMode(): ReportMode | null {
  return useSyncExternalStore(subscribeReportPrefs, readStoredReportMode, () => null);
}

export function useStoredReportLang(): ReportLang | null {
  return useSyncExternalStore(subscribeReportPrefs, readStoredReportLang, () => null);
}

export function rememberReportMode(mode: ReportMode): void {
  writeStoredReportMode(mode);
  notifyReportPrefs();
}

export function rememberReportLang(lang: ReportLang): void {
  writeStoredReportLang(lang);
  notifyReportPrefs();
}
