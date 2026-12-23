import type { ReportLang, ReportMode } from "@/lib/report-mode";

export function scanPath(
  id: string,
  url?: string | null,
  extras?: { mode?: ReportMode | null; lang?: ReportLang | null },
): string {
  const params = new URLSearchParams();
  if (url) params.set("url", url);
  if (extras?.mode === "caveman") params.set("mode", "caveman");
  if (extras?.lang === "he" || extras?.lang === "en") params.set("lang", extras.lang);
  const query = params.toString();
  return query ? `/scan/${id}?${query}` : `/scan/${id}`;
}

export function recoveryPlan(input: {
  status: number;
  hasToken: boolean;
  urlParam: string | null;
}): "ok" | "token" | "rescan" | "expired" {
  if (input.status !== 404) return "ok";
  if (input.hasToken) return "token";
  if (input.urlParam) return "rescan";
  return "expired";
}
