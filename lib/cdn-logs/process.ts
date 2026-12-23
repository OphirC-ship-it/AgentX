import { analyzeLogRows } from "@/lib/cdn-logs/analyze";
import { compareScanToLogs } from "@/lib/cdn-logs/compare";
import { screenLogUpload } from "@/lib/cdn-logs/screen";
import type { NormalizedLogRow, ScreeningResult } from "@/lib/cdn-logs/types";
import {
  getOrCreateSite,
  latestScanForSite,
  saveAnalysis,
  saveUpload,
} from "@/lib/account-store";
import { normalizeDomain } from "@/lib/domain";
import type { LogAnalysisRecord, LogUploadRecord } from "@/lib/account-types";

export async function processScreenedRows(input: {
  ownerId: string;
  domain: string;
  rows: NormalizedLogRow[];
  screening: ScreeningResult;
  source: "upload" | "cloudflare_api";
}): Promise<{ upload: LogUploadRecord; analysis: LogAnalysisRecord }> {
  const site = await getOrCreateSite(input.ownerId, input.domain);
  const upload: LogUploadRecord = {
    id: crypto.randomUUID(),
    ownerId: input.ownerId,
    siteId: site.id,
    createdAt: new Date().toISOString(),
    source: input.source,
    screening: input.screening,
  };
  await saveUpload(upload);

  const analysisResult = analyzeLogRows(input.rows);
  const latest = await latestScanForSite(site.id, input.ownerId);
  const analysisId = crypto.randomUUID();
  const comparison = latest ? compareScanToLogs(latest, analysisResult, analysisId) : null;
  const analysis: LogAnalysisRecord = {
    id: analysisId,
    ownerId: input.ownerId,
    siteId: site.id,
    uploadId: upload.id,
    scanId: latest?.id ?? null,
    createdAt: new Date().toISOString(),
    analysis: analysisResult,
    comparison,
  };
  await saveAnalysis(analysis);
  return { upload, analysis };
}

export async function processLogUpload(input: {
  ownerId: string;
  domain: string;
  filename: string;
  bytes: Buffer;
  declaredType?: string | null;
}): Promise<
  | { ok: true; upload: LogUploadRecord; analysis: LogAnalysisRecord }
  | { ok: false; screening: ScreeningResult }
> {
  const screened = screenLogUpload({
    filename: input.filename,
    bytes: input.bytes,
    declaredType: input.declaredType,
  });
  if (screened.screening.verdict === "rejected") {
    return { ok: false, screening: screened.screening };
  }
  const host = screened.rows.find((row) => row.host)?.host;
  const domain = normalizeDomain(host || input.domain);
  const processed = await processScreenedRows({
    ownerId: input.ownerId,
    domain: domain || input.domain,
    rows: screened.rows,
    screening: screened.screening,
    source: "upload",
  });
  return { ok: true, ...processed };
}
