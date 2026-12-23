import { getAnalysisForUser, getSiteForUser, getUploadForUser } from "@/lib/account-store";
import { NO_STORE_HEADERS } from "@/lib/http-security";
import { isUser, requireUser } from "@/lib/require-user";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = requireUser(request);
  if (!isUser(user)) return user;
  const { id } = await context.params;
  const analysis = await getAnalysisForUser(id, user.sub);
  if (!analysis) return Response.json({ error: "Analysis not found." }, { status: 404, headers: NO_STORE_HEADERS });
  const site = await getSiteForUser(analysis.siteId, user.sub);
  const upload = await getUploadForUser(analysis.uploadId, user.sub);
  return Response.json(
    {
      analysis,
      site: site ? { id: site.id, domain: site.domain } : null,
      screening: upload?.screening ?? null,
    },
    { headers: NO_STORE_HEADERS },
  );
}
