import { getScanLog, scanLogStorageMode } from "@/lib/scan-log-store";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const log = await getScanLog(id);
  if (!log) {
    return Response.json({ error: "Scan log not found." }, { status: 404 });
  }
  return Response.json({ storageMode: scanLogStorageMode(), log });
}
