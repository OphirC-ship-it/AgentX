import { getOrCreateSite, upsertUser } from "@/lib/account-store";
import { normalizeDomain } from "@/lib/domain";
import { assertSameOrigin, jsonError, NO_STORE_HEADERS, readJsonBody } from "@/lib/http-security";
import { isUser, requireUser } from "@/lib/require-user";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  const user = requireUser(request);
  if (!isUser(user)) return user;
  const parsed = await readJsonBody<{ url?: string; domain?: string }>(request);
  if (!parsed.ok) return parsed.response;
  const domain = normalizeDomain(parsed.body.domain || parsed.body.url || "");
  if (!domain) return jsonError("A site address is required.", 400);
  await upsertUser({ id: user.sub, email: user.email, name: user.name, picture: user.picture });
  const site = await getOrCreateSite(user.sub, domain);
  return Response.json({ site: { id: site.id, domain: site.domain } }, { headers: NO_STORE_HEADERS });
}
