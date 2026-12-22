export const MAX_JSON_BODY_BYTES = 32 * 1024;
export const MAX_SCAN_TOKEN_BODY_BYTES = 256 * 1024;
export const MAX_URL_CHARS = 2048;
export const MAX_PROMPT_CHARS = 300;
export const NO_STORE_HEADERS = { "Cache-Control": "no-store, private" } as const;

const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

export function hasControlChars(value: string): boolean {
  return CONTROL_CHARS.test(value);
}

export function jsonError(message: string, status: number, headers?: HeadersInit): Response {
  return Response.json({ error: message }, { status, headers });
}

export function publicErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object" && "code" in error && error.code === "SSRF_BLOCKED" && error instanceof Error) {
    return error.message;
  }
  return fallback;
}

export async function readJsonBody<T>(
  request: Request,
  maxBytes = MAX_JSON_BODY_BYTES,
): Promise<{ ok: true; body: T } | { ok: false; response: Response }> {
  const declared = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, response: jsonError("Request body is too large.", 413) };
  }

  const raw = await readBodyWithLimit(request, maxBytes);
  if (raw == null) {
    return { ok: false, response: jsonError("Request body is too large.", 413) };
  }
  if (!raw.trim()) {
    return { ok: false, response: jsonError("JSON body is required.", 400) };
  }
  try {
    return { ok: true, body: JSON.parse(raw) as T };
  } catch {
    return { ok: false, response: jsonError("JSON body is invalid.", 400) };
  }
}

export function assertSameOrigin(request: Request): Response | null {
  const allowed = allowedOrigins(request);
  const origin = request.headers.get("origin");
  if (origin) {
    return allowed.has(origin) ? null : jsonError("Cross-origin request blocked.", 403);
  }
  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return allowed.has(new URL(referer).origin) ? null : jsonError("Cross-origin request blocked.", 403);
    } catch {
      return jsonError("Cross-origin request blocked.", 403);
    }
  }
  return jsonError("Cross-origin request blocked.", 403);
}

export function sanitizePdfText(value: string, maxChars = 500): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").slice(0, maxChars);
}

export function csvSafeCell(value: string): string {
  const neutralized = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(neutralized)) return `"${neutralized.replaceAll('"', '""')}"`;
  return neutralized;
}

export const SECURITY_HEADERS: Array<{ key: string; value: string }> = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://lh3.googleusercontent.com",
      "font-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "form-action 'self' https://accounts.google.com",
    ].join("; "),
  },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

async function readBodyWithLimit(request: Request, maxBytes: number): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8");
}

function allowedOrigins(request: Request): Set<string> {
  const url = new URL(request.url);
  const origins = new Set<string>([url.origin]);
  const forwardedHost = firstHeader(request.headers.get("x-forwarded-host")) || request.headers.get("host");
  const forwardedProto = firstHeader(request.headers.get("x-forwarded-proto")) || url.protocol.replace(":", "");
  if (forwardedHost && (forwardedProto === "http" || forwardedProto === "https")) {
    origins.add(`${forwardedProto}://${forwardedHost}`);
  }
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      origins.add(new URL(configured).origin);
    } catch {
      // Ignore invalid configured origins.
    }
  }
  return origins;
}

function firstHeader(value: string | null): string | null {
  const first = value?.split(",")[0]?.trim();
  return first || null;
}
