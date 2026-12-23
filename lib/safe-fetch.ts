import http from "node:http";
import https from "node:https";
import { URL } from "node:url";
import zlib from "node:zlib";
import {
  SsrfError,
  assertSafeUrl,
  isRedirectStatus,
  resolvePublicAddresses,
} from "@/lib/ssrf";

export const SCAN_USER_AGENT =
  "AgentX/0.1 (+https://agentx.local; AI Agent Readiness & Compatibility Checker)";

export type SafeFetchOptions = {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  method?: "GET" | "HEAD" | "POST";
  accept?: string;
  headers?: Record<string, string>;
  body?: string;
  truncate?: boolean;
};

const MAX_POST_BODY_BYTES = 8_192;

export type SafeFetchResult = {
  url: string;
  finalUrl: string;
  status: number;
  headers: Record<string, string>;
  body: string;
  bytes: number;
  redirected: boolean;
  latencyMs: number;
  setCookies: string[];
};

const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_MAX_BYTES = 2_000_000;
const DEFAULT_MAX_REDIRECTS = 5;
export const MAX_IP_ATTEMPTS = 5;
const FAILOVER_ATTEMPT_TIMEOUT_MS = 3500;

export async function safeFetch(
  input: string,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResult> {
  const started = Date.now();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  let method = options.method ?? "GET";
  let body = options.body;
  if (method === "POST") {
    if (typeof body !== "string") {
      throw new Error("POST requests require a body.");
    }
    if (Buffer.byteLength(body) > MAX_POST_BODY_BYTES) {
      throw new Error("POST body exceeded the size limit.");
    }
  } else {
    body = undefined;
  }

  let current = await assertSafeUrl(input);
  const original = current.toString();
  let redirected = false;
  const setCookies: string[] = [];
  let lastRedirect: {
    url: string;
    status: number;
    headers: Record<string, string>;
    body: string;
    bytes: number;
  } | null = null;

  const finish = (
    url: string,
    status: number,
    headers: Record<string, string>,
    responseBody: string,
    bytes: number,
    didRedirect: boolean,
  ): SafeFetchResult => ({
    url: original,
    finalUrl: url,
    status,
    headers,
    body: responseBody,
    bytes,
    redirected: didRedirect,
    latencyMs: Date.now() - started,
    setCookies,
  });

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const remaining = timeoutMs - (Date.now() - started);
    if (remaining <= 0) {
      if (lastRedirect) {
        return finish(lastRedirect.url, lastRedirect.status, lastRedirect.headers, lastRedirect.body, lastRedirect.bytes, true);
      }
      throw new Error("Request timed out.");
    }

    let response: RawResponse;
    try {
      response = await requestOnce(current, {
        method,
        timeoutMs: remaining,
        maxBytes,
        accept: options.accept,
        headers: options.headers,
        body: method === "POST" ? body : undefined,
        truncate: options.truncate,
      });
    } catch (error) {
      if (lastRedirect) {
        return finish(lastRedirect.url, lastRedirect.status, lastRedirect.headers, lastRedirect.body, lastRedirect.bytes, true);
      }
      throw error;
    }
    setCookies.push(...response.setCookies);

    if (isRedirectStatus(response.status)) {
      lastRedirect = {
        url: current.toString(),
        status: response.status,
        headers: response.headers,
        body: response.body,
        bytes: response.bytes,
      };
      const location = response.headers.location;
      if (!location || hop === maxRedirects) {
        return finish(current.toString(), response.status, response.headers, response.body, response.bytes, redirected);
      }
      try {
        const next = new URL(location, current);
        current = await assertSafeUrl(next);
      } catch {
        return finish(current.toString(), response.status, response.headers, response.body, response.bytes, redirected);
      }
      redirected = true;
      if (response.status !== 307 && response.status !== 308) {
        method = "GET";
        body = undefined;
      }
      continue;
    }

    return finish(current.toString(), response.status, response.headers, response.body, response.bytes, redirected);
  }

  if (lastRedirect) {
    return finish(lastRedirect.url, lastRedirect.status, lastRedirect.headers, lastRedirect.body, lastRedirect.bytes, true);
  }
  throw new SsrfError("Too many redirects.");
}

export async function safeFetchOptional(
  input: string,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResult | null> {
  try {
    return await safeFetch(input, options);
  } catch {
    return null;
  }
}

type RequestOnceOptions = {
  method: "GET" | "HEAD" | "POST";
  timeoutMs: number;
  maxBytes: number;
  accept?: string;
  headers?: Record<string, string>;
  body?: string;
  truncate?: boolean;
};

type RawResponse = {
  status: number;
  headers: Record<string, string>;
  body: string;
  bytes: number;
  setCookies: string[];
};

export function isFailoverError(error: unknown): boolean {
  const code = error && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code : "";
  const message = error instanceof Error ? error.message : String(error ?? "");
  const haystack = `${code} ${message}`;
  return /ERR_TLS|CERT_|SSL|TLS|certificate|altnames|handshake|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ESOCKETTIMEDOUT|EHOSTUNREACH|ENETUNREACH|EPIPE|EAI_AGAIN|Request timed out|timed out/i.test(
    haystack,
  );
}

async function requestOnce(url: URL, options: RequestOnceOptions): Promise<RawResponse> {
  const addresses = (await resolvePublicAddresses(url.hostname)).slice(0, MAX_IP_ATTEMPTS);
  if (!addresses.length) {
    throw new Error("Hostname could not be resolved.");
  }

  const started = Date.now();
  let lastError: unknown;
  for (let index = 0; index < addresses.length; index += 1) {
    const remaining = options.timeoutMs - (Date.now() - started);
    if (remaining <= 0) {
      throw lastError instanceof Error ? lastError : new Error("Request timed out.");
    }
    const attemptsLeft = addresses.length - index;
    const attemptTimeout = Math.min(remaining, Math.max(FAILOVER_ATTEMPT_TIMEOUT_MS, Math.ceil(remaining / attemptsLeft)));
    try {
      return await requestAddress(url, addresses[index], { ...options, timeoutMs: attemptTimeout });
    } catch (error) {
      lastError = error;
      const canRetry = index < addresses.length - 1 && isFailoverError(error);
      if (!canRetry) throw error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Request failed.");
}

async function requestAddress(url: URL, address: string, options: RequestOnceOptions): Promise<RawResponse> {
  const family = address.includes(":") ? 6 : 4;
  const isHttps = url.protocol === "https:";
  const transport = isHttps ? https : http;
  const port = url.port ? Number(url.port) : isHttps ? 443 : 80;

  return new Promise((resolve, reject) => {
    let settled = false;
    const req = transport.request(
      {
        host: address,
        family,
        port,
        servername: isHttps ? url.hostname : undefined,
        path: `${url.pathname}${url.search}`,
        method: options.method,
        timeout: options.timeoutMs,
        headers: {
          Host: url.host,
          "User-Agent": SCAN_USER_AGENT,
          Accept: options.accept ?? "text/html,application/xhtml+xml,application/xml,text/plain,application/json;q=0.9,*/*;q=0.8",
          "Accept-Encoding": "gzip, deflate, br",
          Connection: "close",
          ...options.headers,
          ...(options.body
            ? {
                "Content-Type": options.headers?.["Content-Type"] ?? "application/x-www-form-urlencoded",
                "Content-Length": String(Buffer.byteLength(options.body)),
              }
            : {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let received = 0;
        let aborted = false;
        const finish = (
          parts: Buffer[],
          status: number,
          headers: http.IncomingHttpHeaders,
          limit: number,
        ) => {
          if (settled) return;
          settled = true;
          try {
            const raw = Buffer.concat(parts).subarray(0, limit);
            let decoded: Buffer = Buffer.from(raw);
            try {
              decoded = decodeBody(raw, headers["content-encoding"], limit);
            } catch (error) {
              if (error instanceof Error && /size limit|maxOutputLength|too large/i.test(error.message)) {
                reject(new Error("Response exceeded the size limit."));
                return;
              }
              const encoding = Array.isArray(headers["content-encoding"])
                ? headers["content-encoding"][0]
                : headers["content-encoding"];
              if (encoding && encoding !== "identity") {
                reject(new Error("Response could not be decompressed."));
                return;
              }
              decoded = raw;
            }
            if (decoded.length > limit && !options.truncate) {
              reject(new Error("Response exceeded the size limit."));
              return;
            }
            const body = decoded.subarray(0, limit);
            resolve({
              status,
              headers: flattenHeaders(headers),
              body: body.toString("utf8"),
              bytes: body.length,
              setCookies: extractSetCookies(headers),
            });
          } catch (error) {
            reject(error);
          }
        };

        res.on("data", (chunk: Buffer) => {
          received += chunk.length;
          if (received > options.maxBytes) {
            const overflow = received - options.maxBytes;
            chunks.push(chunk.subarray(0, Math.max(0, chunk.length - overflow)));
            aborted = true;
            req.destroy();
            if (options.truncate) {
              finish(chunks, res.statusCode ?? 0, res.headers, options.maxBytes);
              return;
            }
            reject(new Error("Response exceeded the size limit."));
            return;
          }
          chunks.push(chunk);
        });

        res.on("end", () => {
          if (aborted) return;
          finish(chunks, res.statusCode ?? 0, res.headers, options.maxBytes);
        });
      },
    );

    req.on("timeout", () => {
      req.destroy();
      if (!settled) reject(new Error("Request timed out."));
    });
    req.on("error", (error) => {
      if (!settled) reject(error);
    });
    if (options.body) req.write(options.body);
    req.end();
  });
}

function flattenHeaders(headers: http.IncomingHttpHeaders): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (typeof value === "string") out[key.toLowerCase()] = value;
    else if (Array.isArray(value)) out[key.toLowerCase()] = value.join(", ");
  }
  return out;
}

function extractSetCookies(headers: http.IncomingHttpHeaders): string[] {
  const value = headers["set-cookie"];
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function decodeBody(raw: Buffer, encoding: string | string[] | undefined, maxOutputLength: number): Buffer {
  const value = Array.isArray(encoding) ? encoding[0] : encoding;
  if (!value || value === "identity") return raw;
  const options = { maxOutputLength };
  if (value === "gzip") return zlib.gunzipSync(raw, options);
  if (value === "deflate") return zlib.inflateSync(raw, options);
  if (value === "br") return zlib.brotliDecompressSync(raw, options);
  return raw;
}

export function headerValue(headers: Record<string, string>, name: string): string | null {
  return headers[name.toLowerCase()] ?? null;
}
