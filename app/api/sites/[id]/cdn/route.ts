import { getSiteForUser, publicCdn, saveCdnConnection } from "@/lib/account-store";
import { isCloudflareZoneId, verifyCloudflareZone } from "@/lib/cloudflare-cdn";
import { normalizeDomain } from "@/lib/domain";
import { assertSameOrigin, jsonError, NO_STORE_HEADERS, readJsonBody } from "@/lib/http-security";
import { isUser, requireUser } from "@/lib/require-user";
import { sealSecret } from "@/lib/secret-box";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  const user = requireUser(request);
  if (!isUser(user)) return user;
  const { id } = await context.params;
  const site = await getSiteForUser(id, user.sub);
  if (!site) return jsonError("Site not found.", 404);

  const parsed = await readJsonBody<{ token?: string; zoneId?: string }>(request);
  if (!parsed.ok) return parsed.response;
  const token = typeof parsed.body.token === "string" ? parsed.body.token.trim() : "";
  const zoneId = typeof parsed.body.zoneId === "string" ? parsed.body.zoneId.trim() : "";
  if (!token || !isCloudflareZoneId(zoneId)) {
    return jsonError("A read-only Cloudflare API token and zone ID are required.", 400);
  }

  const verified = await verifyCloudflareZone(token, zoneId);
  if (!verified.ok) return jsonError(verified.error, 400);
  if (normalizeDomain(verified.name) !== site.domain && !verified.name.endsWith(`.${site.domain}`)) {
    return jsonError("That Cloudflare zone does not match this site.", 400);
  }

  const saved = await saveCdnConnection(site.id, user.sub, {
    provider: "cloudflare",
    zoneId,
    tokenCipher: sealSecret(token),
    connectedAt: new Date().toISOString(),
    lastPullAt: null,
    lastError: null,
  });
  return Response.json({ cdn: saved ? publicCdn(saved) : null }, { headers: NO_STORE_HEADERS });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  const user = requireUser(request);
  if (!isUser(user)) return user;
  const { id } = await context.params;
  const site = await getSiteForUser(id, user.sub);
  if (!site) return jsonError("Site not found.", 404);
  const saved = await saveCdnConnection(site.id, user.sub, null);
  return Response.json({ cdn: saved ? publicCdn(saved) : null }, { headers: NO_STORE_HEADERS });
}
