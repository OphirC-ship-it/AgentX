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
  if (process.env.DEMO_AUTH === "true") return true;
  if (process.env.DEMO_AUTH === "false") return false;
  return !googleConfigured();
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const configured = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (!configured.length) return true;
  if (demoAuthEnabled() && email.toLowerCase() === "demo@agent-readiness.local") return true;
  return configured.includes(email.toLowerCase());
}
