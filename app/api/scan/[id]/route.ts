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
  const { id } = await context.params;
  let body: { scanToken?: string } = {};
  try {
    body = (await request.json()) as { scanToken?: string };
  } catch {
    return Response.json({ error: "JSON body with a scanToken is required." }, { status: 400 });
  }
  const scan = await resolveScan(id, body.scanToken);
  if (!scan) {
    return Response.json({ error: "Scan not found." }, { status: 404 });
  }
  return Response.json(await scanPayload(scan, request));
}
