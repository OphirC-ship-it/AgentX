import { auth } from "@/auth";
import { getE2E } from "@/lib/store";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Sign in to view E2E traces." }, { status: 401 });
  }
  const { id } = await context.params;
  const run = await getE2E(id);
  if (!run) return Response.json({ error: "E2E run not found." }, { status: 404 });
  if (run.userId !== session.user.id) {
    return Response.json({ error: "You can only view your own E2E runs." }, { status: 403 });
  }
  return Response.json(run);
}
