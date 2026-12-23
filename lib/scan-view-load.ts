import { cacheFullScan, cacheScan, type CachedScan } from "@/lib/scan-cache";
import type { ScanRecord, TeaserScan } from "@/lib/types";

export type ScanPayload = (TeaserScan & { locked: true }) | (ScanRecord & { locked: false });

export const SCAN_FETCH_INIT: RequestInit = {
  credentials: "same-origin",
  cache: "no-store",
};

export type ScanViewLoadResult =
  | { type: "scan"; payload: ScanPayload }
  | { type: "recovered"; payload: ScanPayload; id: string; url: string }
  | { type: "expired" }
  | { type: "error"; message: string };

type FetchLike = typeof fetch;

export async function loadScanForView(input: {
  id: string;
  authenticated: boolean;
  urlParam: string | null;
  cached: CachedScan | null;
  loggedToken?: string | null;
  loggedUrl?: string | null;
  fetchImpl?: FetchLike;
}): Promise<ScanViewLoadResult> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const token = input.cached?.scanToken || input.loggedToken || undefined;
  const recoverUrl = input.urlParam || input.cached?.teaser.url || input.loggedUrl || null;

  let response = await fetchImpl(`/api/scan/${input.id}`, SCAN_FETCH_INIT);
  if (!response.ok && token) {
    response = await postScanToken(fetchImpl, input.id, token);
  } else if (response.ok && input.authenticated && token) {
    const current = (await response.clone().json()) as ScanPayload;
    if (current.locked) {
      response = await postScanToken(fetchImpl, input.id, token);
    }
  }

  if (response.ok) {
    const payload = (await response.json()) as ScanPayload;
    if (payload.locked === false) cacheFullScan(input.id, payload);
    if (payload.locked && input.authenticated && recoverUrl) {
      return recoverUnlockedScan(fetchImpl, recoverUrl);
    }
    return { type: "scan", payload };
  }

  if (input.authenticated && input.cached?.full) {
    return { type: "scan", payload: input.cached.full };
  }

  if (input.authenticated && recoverUrl) {
    return recoverUnlockedScan(fetchImpl, recoverUrl);
  }

  if (!input.authenticated && input.cached?.teaser) {
    return { type: "scan", payload: input.cached.teaser };
  }

  if (response.status === 404 && !token && !recoverUrl) {
    return { type: "expired" };
  }

  const data = (await response.json().catch(() => ({}))) as { error?: string };
  return { type: "error", message: data.error || "Could not load scan." };
}

async function postScanToken(fetchImpl: FetchLike, id: string, scanToken: string): Promise<Response> {
  return fetchImpl(`/api/scan/${id}`, {
    ...SCAN_FETCH_INIT,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scanToken }),
  });
}

async function recoverUnlockedScan(fetchImpl: FetchLike, url: string): Promise<ScanViewLoadResult> {
  const rescanned = await fetchImpl("/api/scan", {
    ...SCAN_FETCH_INIT,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  const fresh = (await rescanned.json()) as ScanPayload & {
    id?: string;
    scanToken?: string;
    error?: string;
  };
  if (!rescanned.ok || !fresh.id || !fresh.scanToken) {
    return { type: "error", message: fresh.error || "Could not refresh this scan." };
  }

  cacheScan({
    id: fresh.id,
    scanToken: fresh.scanToken,
    teaser: fresh.locked ? fresh : { ...toTeaserFields(fresh), locked: true },
    full: fresh.locked === false ? fresh : undefined,
  });

  let payload: ScanPayload = fresh.locked === false ? fresh : { ...fresh, locked: true };
  if (fresh.locked !== false) {
    const unlocked = await postScanToken(fetchImpl, fresh.id, fresh.scanToken);
    if (unlocked.ok) {
      payload = (await unlocked.json()) as ScanPayload;
      if (payload.locked === false) cacheFullScan(fresh.id, payload);
    }
  }

  if (payload.locked) {
    return { type: "error", message: "Could not unlock this scan after sign-in." };
  }

  return { type: "recovered", payload, id: fresh.id, url: fresh.url || url };
}

function toTeaserFields(scan: ScanRecord & { locked: false }): TeaserScan {
  return {
    id: scan.id,
    url: scan.url,
    createdAt: scan.createdAt,
    latencyMs: scan.latencyMs,
    status: scan.status,
    error: scan.error,
    errorDetails: scan.errorDetails ?? null,
    diagnosticsPreview: null,
    overallScore: scan.overallScore,
    subScores: scan.subScores,
    highlights: scan.highlights,
    agents: scan.agents.map((agent) => ({
      id: agent.id,
      name: agent.name,
      status: agent.status,
      summary: agent.summary,
    })),
    cloudflare: scan.cloudflare,
    reliabilitySummary: scan.reliability?.executiveSummary ?? scan.signals?.reliability?.executiveSummary ?? null,
    markdownOrMcpDetected: Boolean(scan.reliability?.markdownOrMcpDetected ?? scan.signals?.reliability?.markdownOrMcpDetected),
    auditDepth: scan.auditDepth ? { strip: scan.auditDepth.strip, pillars: scan.auditDepth.pillars } : null,
    getInScore: scan.getInScore,
    actionScore: scan.actionScore,
    readiness: scan.readiness ?? null,
    museReady: scan.museReady ?? null,
    instinctProbe: scan.instinctProbe ?? null,
    visitors: scan.visitors ?? null,
    actionability: scan.actionability ?? null,
    journey: scan.journey ?? null,
    locked: true,
  };
}
