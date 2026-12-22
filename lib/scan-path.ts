export function scanPath(id: string, url?: string | null): string {
  if (!url) return `/scan/${id}`;
  return `/scan/${id}?url=${encodeURIComponent(url)}`;
}

export function recoveryPlan(input: {
  status: number;
  hasToken: boolean;
  urlParam: string | null;
}): "ok" | "token" | "rescan" | "expired" {
  if (input.status !== 404) return "ok";
  if (input.hasToken) return "token";
  if (input.urlParam) return "rescan";
  return "expired";
}
