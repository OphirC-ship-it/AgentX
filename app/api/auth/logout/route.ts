import { assertSameOrigin } from "@/lib/http-security";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { clearSessionCookieHeader } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  const limited = rateLimit(`auth:${clientIp(request)}`, 20, 60_000);
  if (!limited.allowed) {
    return Response.json({ error: "Too many requests. Try again shortly." }, { status: 429, headers: { "Retry-After": "60" } });
  }
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": clearSessionCookieHeader(),
      "Cache-Control": "no-store",
    },
  });
}
