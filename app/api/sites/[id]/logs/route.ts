import { getSiteForUser } from "@/lib/account-store";
import { processLogUpload } from "@/lib/cdn-logs/process";
import { MAX_UPLOAD_BYTES } from "@/lib/cdn-logs/screen";
import { assertSameOrigin, jsonError, NO_STORE_HEADERS } from "@/lib/http-security";
import { isUser, requireUser } from "@/lib/require-user";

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

  const declared = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(declared) && declared > MAX_UPLOAD_BYTES + 64_000) {
    return jsonError("The file is too large.", 413);
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return jsonError("Choose a CSV, JSON, or NDJSON log file.", 400);
  if (file.size > MAX_UPLOAD_BYTES) return jsonError("The file is too large.", 413);

  const bytes = Buffer.from(await file.arrayBuffer());
  const result = await processLogUpload({
    ownerId: user.sub,
    domain: site.domain,
    filename: file.name || "upload.csv",
    bytes,
    declaredType: file.type,
  });
  bytes.fill(0);

  if (!result.ok) {
    return Response.json({ error: "The file did not pass security screening.", screening: result.screening }, { status: 400, headers: NO_STORE_HEADERS });
  }
  return Response.json(
    {
      screening: result.upload.screening,
      analysisId: result.analysis.id,
      siteId: site.id,
    },
    { headers: NO_STORE_HEADERS },
  );
}
