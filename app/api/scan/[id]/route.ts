import { assertSameOrigin, MAX_SCAN_TOKEN_BODY_BYTES, NO_STORE_HEADERS, readJsonBody } from "@/lib/http-security";
import { resolveScan, scanPayload } from "@/lib/scan-response";

export const dynamic = "force-dynamic";

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: NO_STORE_HEADERS });
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const token = new URL(request.url).searchParams.get("scanToken");
  const scan = await resolveScan(id, token);
  if (!scan) {
    return json({ error: "Scan not found." }, 404);
  }
  return json(await scanPayload(scan, request));
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  const { id } = await context.params;
  const parsed = await readJsonBody<{ scanToken?: string }>(request, MAX_SCAN_TOKEN_BODY_BYTES);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  const scan = await resolveScan(id, body.scanToken);
  if (!scan) {
    return json({ error: "Scan not found." }, 404);
  }
  return json(await scanPayload(scan, request));
}
