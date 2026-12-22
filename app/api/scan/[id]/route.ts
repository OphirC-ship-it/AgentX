import { assertSameOrigin, readJsonBody } from "@/lib/http-security";
import { resolveScan, scanPayload } from "@/lib/scan-response";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const token = new URL(request.url).searchParams.get("scanToken");
  const scan = await resolveScan(id, token);
  if (!scan) {
    return Response.json({ error: "Scan not found." }, { status: 404 });
  }
  return Response.json(await scanPayload(scan, request));
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  const { id } = await context.params;
  const parsed = await readJsonBody<{ scanToken?: string }>(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  const scan = await resolveScan(id, body.scanToken);
  if (!scan) {
    return Response.json({ error: "Scan not found." }, { status: 404 });
  }
  return Response.json(await scanPayload(scan, request));
}
