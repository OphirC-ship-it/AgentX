import { listAnalysesForSite, listScansForSite, listSitesForUser, publicCdn } from "@/lib/account-store";
import { NO_STORE_HEADERS } from "@/lib/http-security";
import { isUser, requireUser } from "@/lib/require-user";
import { accountsPersistenceMode } from "@/lib/account-store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = requireUser(request);
  if (!isUser(user)) return user;
  const sites = await listSitesForUser(user.sub);
  const payload = await Promise.all(
    sites.map(async (site) => {
      const scans = await listScansForSite(site.id, user.sub);
      const analyses = await listAnalysesForSite(site.id, user.sub);
      return {
        id: site.id,
        domain: site.domain,
        updatedAt: site.updatedAt,
        latestScan: scans[0]
          ? { id: scans[0].id, createdAt: scans[0].createdAt, score: scans[0].scan.overallScore, status: scans[0].scan.status }
          : null,
        latestAnalysis: analyses[0]
          ? {
              id: analyses[0].id,
              createdAt: analyses[0].createdAt,
              score: analyses[0].analysis.score,
              trust: analyses[0].comparison?.trustVerdict ?? null,
            }
          : null,
        scanCount: scans.length,
        analysisCount: analyses.length,
        cdn: publicCdn(site),
      };
    }),
  );
  return Response.json(
    { storageMode: accountsPersistenceMode(), sites: payload },
    { headers: NO_STORE_HEADERS },
  );
}
