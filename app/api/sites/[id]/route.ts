import {
  getSiteForUser,
  listAnalysesForSite,
  listScansForSite,
  publicCdn,
} from "@/lib/account-store";
import { NO_STORE_HEADERS } from "@/lib/http-security";
import { isUser, requireUser } from "@/lib/require-user";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = requireUser(request);
  if (!isUser(user)) return user;
  const { id } = await context.params;
  const site = await getSiteForUser(id, user.sub);
  if (!site) return Response.json({ error: "Site not found." }, { status: 404, headers: NO_STORE_HEADERS });
  const scans = await listScansForSite(site.id, user.sub);
  const analyses = await listAnalysesForSite(site.id, user.sub);
  return Response.json(
    {
      site: {
        id: site.id,
        domain: site.domain,
        createdAt: site.createdAt,
        updatedAt: site.updatedAt,
        cdn: publicCdn(site),
      },
      scans: scans.map((item) => ({
        id: item.id,
        createdAt: item.createdAt,
        score: item.scan.overallScore,
        status: item.scan.status,
        url: item.scan.url,
      })),
      analyses: analyses.map((item) => ({
        id: item.id,
        createdAt: item.createdAt,
        score: item.analysis.score,
        sampleSize: item.analysis.sampleSize,
        trust: item.comparison?.trustVerdict ?? null,
        scanId: item.scanId,
      })),
    },
    { headers: NO_STORE_HEADERS },
  );
}
