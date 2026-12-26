export function googleClientId(): string | undefined {
  return process.env.GOOGLE_CLIENT_ID || process.env.AUTH_GOOGLE_ID || undefined;
}

export function googleClientSecret(): string | undefined {
  return process.env.GOOGLE_CLIENT_SECRET || process.env.AUTH_GOOGLE_SECRET || undefined;
}

export function googleConfigured(): boolean {
  return Boolean(googleClientId() && googleClientSecret());
}

export function demoAuthEnabled(): boolean {
  const flag = process.env.ENABLE_DEMO_AUTH ?? process.env.DEMO_AUTH;
  if (flag === "true") return true;
  if (flag === "false") return false;
  // Preview deployments are production builds, but Google is often production-only.
  // Keep demo sign-in available there so the fallback store can be tested end to end.
  if (process.env.VERCEL_ENV === "preview" && !googleConfigured()) return true;
  if (process.env.NODE_ENV === "production") return false;
  return !googleConfigured();
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const configured = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (demoAuthEnabled() && email.toLowerCase() === "demo@agentx.local") return true;
  if (!configured.length) return false;
  return configured.includes(email.toLowerCase());
}
