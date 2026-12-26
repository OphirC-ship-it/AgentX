export function normalizeDomain(input: string): string {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return "";
  try {
    const url = trimmed.includes("://") ? new URL(trimmed) : new URL(`https://${trimmed}`);
    return url.hostname.replace(/\.$/, "").replace(/^www\./, "");
  } catch {
    return trimmed.replace(/^www\./, "").replace(/\/.*$/, "");
  }
}

export function siteIdFor(ownerId: string, domain: string): string {
  return `${ownerId}__${normalizeDomain(domain)}`.replace(/[^a-zA-Z0-9._-]/g, "_");
}
