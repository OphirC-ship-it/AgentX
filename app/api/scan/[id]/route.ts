import { auth } from "@/auth";
import { toTeaser } from "@/lib/scoring";
import { getScan } from "@/lib/store";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const scan = await getScan(id);
  if (!scan) {
    return Response.json({ error: "Scan not found." }, { status: 404 });
  }

  const session = await auth();
  if (!session?.user) {
    return Response.json(toTeaser(scan));
  }

  return Response.json({ ...scan, locked: false });
}
