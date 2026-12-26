import { normalizeDomain } from "@/lib/domain";
import type { NormalizedLogRow } from "@/lib/cdn-logs/types";

const CF_API = "https://api.cloudflare.com/client/v4";
const ZONE_ID = /^[a-f0-9]{32}$/i;

export function isCloudflareZoneId(value: string): boolean {
  return ZONE_ID.test(value.trim());
}

export async function verifyCloudflareZone(token: string, zoneId: string): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  if (!isCloudflareZoneId(zoneId)) return { ok: false, error: "Zone ID should be the 32-character Cloudflare zone identifier." };
  if (!token.trim()) return { ok: false, error: "An API token is required." };
  try {
    const response = await fetch(`${CF_API}/zones/${zoneId.trim()}`, {
      headers: { Authorization: `Bearer ${token.trim()}`, Accept: "application/json" },
    });
    const payload = (await response.json()) as { success?: boolean; result?: { name?: string }; errors?: Array<{ message?: string }> };
    if (!response.ok || !payload.success || !payload.result?.name) {
      return { ok: false, error: payload.errors?.[0]?.message || "Cloudflare rejected this token or zone." };
    }
    return { ok: true, name: payload.result.name };
  } catch {
    return { ok: false, error: "Could not reach Cloudflare to verify the token." };
  }
}

export async function pullCloudflareLogs(input: {
  token: string;
  zoneId: string;
  domain: string;
  limit?: number;
}): Promise<{ ok: true; rows: NormalizedLogRow[] } | { ok: false; error: string }> {
  const limit = Math.min(input.limit ?? 2000, 5000);
  const until = new Date();
  const since = new Date(until.getTime() - 24 * 60 * 60 * 1000);
  const query = `
    query RecentRequests($zoneTag: string!, $since: Time!, $until: Time!, $limit: uint64!) {
      viewer {
        zones(filter: { zoneTag: $zoneTag }) {
          httpRequestsAdaptive(
            filter: { datetime_geq: $since, datetime_leq: $until }
            limit: $limit
            orderBy: [datetime_DESC]
          ) {
            datetime
            clientRequestHTTPHost
            clientRequestPath
            clientRequestHTTPMethodName
            edgeResponseStatus
            cacheStatus
            userAgent
            clientCountryName
            securityAction
            clientRequestReferer
            originResponseStatus
          }
        }
      }
    }
  `;
  try {
    const response = await fetch(`${CF_API}/graphql`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        query,
        variables: {
          zoneTag: input.zoneId,
          since: since.toISOString(),
          until: until.toISOString(),
          limit,
        },
      }),
    });
    const payload = (await response.json()) as {
      errors?: Array<{ message?: string }>;
      data?: {
        viewer?: {
          zones?: Array<{
            httpRequestsAdaptive?: Array<Record<string, unknown>>;
          }>;
        };
      };
    };
    if (!response.ok || payload.errors?.length) {
      return {
        ok: false,
        error:
          payload.errors?.[0]?.message ||
          "Cloudflare GraphQL Analytics did not return request logs. Check that the token can read Analytics and Logs.",
      };
    }
    const raw = payload.data?.viewer?.zones?.[0]?.httpRequestsAdaptive ?? [];
    const domain = normalizeDomain(input.domain);
    const rows = raw
      .map(fromGraphql)
      .filter((row) => !row.host || normalizeDomain(row.host) === domain || row.host.endsWith(`.${domain}`));
    if (!rows.length) {
      return { ok: false, error: "Cloudflare returned no recent requests for this site. Try a dashboard export instead." };
    }
    return { ok: true, rows };
  } catch {
    return { ok: false, error: "Could not pull recent requests from Cloudflare." };
  }
}

function fromGraphql(raw: Record<string, unknown>): NormalizedLogRow {
  return {
    datetime: raw.datetime ? String(raw.datetime) : null,
    referer: String(raw.clientRequestReferer ?? ""),
    securityAction: String(raw.securityAction ?? "unknown"),
    userAgent: String(raw.userAgent ?? ""),
    method: String(raw.clientRequestHTTPMethodName ?? "GET"),
    host: String(raw.clientRequestHTTPHost ?? ""),
    path: String(raw.clientRequestPath ?? "/"),
    status: toNum(raw.edgeResponseStatus),
    cacheStatus: String(raw.cacheStatus ?? ""),
    country: String(raw.clientCountryName ?? ""),
    originStatus: toNum(raw.originResponseStatus),
  };
}

function toNum(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
