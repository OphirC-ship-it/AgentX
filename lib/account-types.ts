import type { ScreeningResult, LogAnalysis, ScanLogComparison } from "@/lib/cdn-logs/types";
import type { ScanRecord } from "@/lib/types";

export type AccountUser = {
  id: string;
  email: string;
  name: string;
  picture: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CdnConnectionPublic = {
  provider: "cloudflare";
  zoneId: string;
  connectedAt: string;
  lastPullAt: string | null;
  lastError: string | null;
};

export type CdnConnectionRecord = CdnConnectionPublic & {
  tokenCipher: string;
};

export type SiteRecord = {
  id: string;
  ownerId: string;
  domain: string;
  createdAt: string;
  updatedAt: string;
  latestScanId: string | null;
  latestAnalysisId: string | null;
  cdn: CdnConnectionRecord | null;
};

export type OwnedScanRecord = {
  id: string;
  ownerId: string | null;
  siteId: string | null;
  domain: string;
  createdAt: string;
  scan: ScanRecord;
};

export type LogUploadRecord = {
  id: string;
  ownerId: string;
  siteId: string;
  createdAt: string;
  source: "upload" | "cloudflare_api";
  screening: ScreeningResult;
};

export type LogAnalysisRecord = {
  id: string;
  ownerId: string;
  siteId: string;
  uploadId: string;
  scanId: string | null;
  createdAt: string;
  analysis: LogAnalysis;
  comparison: ScanLogComparison | null;
};

export type AccountStoreShape = {
  users: AccountUser[];
  sites: SiteRecord[];
  scans: OwnedScanRecord[];
  uploads: LogUploadRecord[];
  analyses: LogAnalysisRecord[];
};
