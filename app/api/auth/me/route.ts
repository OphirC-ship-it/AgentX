import { demoAuthEnabled, googleConfigured } from "@/lib/auth-flags";
import { NO_STORE_HEADERS } from "@/lib/http-security";
import { getSessionFromRequest } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = getSessionFromRequest(request);
  return Response.json(
    {
      user: session
        ? {
            email: session.email,
            name: session.name,
            picture: session.picture,
            sub: session.sub,
          }
        : null,
      googleOAuthConfigured: googleConfigured(),
      demoAuthEnabled: demoAuthEnabled(),
    },
    { headers: NO_STORE_HEADERS },
  );
}
