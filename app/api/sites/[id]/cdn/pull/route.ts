import { getSiteForUser, saveCdnConnection } from "@/lib/account-store";
import { pullCloudflareLogs } from "@/lib/cloudflare-cdn";
import { processScreenedRows } from "@/lib/cdn-logs/process";
import { screenLogUpload } from "@/lib/cdn-logs/screen";
import { assertSameOrigin, jsonError, NO_STORE_HEADERS } from "@/lib/http-security";
import { isUser, requireUser } from "@/lib/require-user";
import { openSecret } from "@/lib/secret-box";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  const user = requireUser(request);
  if (!isUser(user)) return user;
  const { id } = await context.params;
  const site = await getSiteForUser(id, user.sub);
  if (!site?.cdn) return jsonError("Connect Cloudflare first.", 400);
  const token = openSecret(site.cdn.tokenCipher);
  if (!token) return jsonError("The stored Cloudflare token could not be read. Connect again.", 400);

  const pulled = await pullCloudflareLogs({ token, zoneId: site.cdn.zoneId, domain: site.domain });
  if (!pulled.ok) {
    await saveCdnConnection(site.id, user.sub, { ...site.cdn, lastError: pulled.error });
    return jsonError(pulled.error, 400);
  }

  const screened = screenLogUpload({
    filename: "cloudflare-graphql.json",
    bytes: Buffer.from(JSON.stringify(pulled.rows), "utf8"),
    declaredType: "application/json",
  });
  if (screened.screening.verdict === "rejected") {
    return Response.json({ error: "Pulled logs did not pass screening.", screening: screened.screening }, { status: 400 });
  }
  const processed = await processScreenedRows({
    ownerId: user.sub,
    domain: site.domain,
    rows: screened.rows,
    screening: screened.screening,
    source: "cloudflare_api",
  });
  await saveCdnConnection(site.id, user.sub, {
    ...site.cdn,
    lastPullAt: new Date().toISOString(),
    lastError: null,
  });
  return Response.json(
    { screening: processed.upload.screening, analysisId: processed.analysis.id, siteId: site.id },
    { headers: NO_STORE_HEADERS },
  );
}
