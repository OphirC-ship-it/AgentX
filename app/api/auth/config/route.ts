import { demoAuthEnabled, googleConfigured } from "@/lib/auth-flags";

export async function GET() {
  return Response.json({
    google: googleConfigured(),
    demo: demoAuthEnabled(),
    googleOAuthConfigured: googleConfigured(),
  });
}
