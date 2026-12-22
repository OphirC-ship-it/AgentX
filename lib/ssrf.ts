import dns from "node:dns/promises";
import https from "node:https";
import net from "node:net";

export class SsrfError extends Error {
  readonly code = "SSRF_BLOCKED";

  constructor(message: string) {
    super(message);
    this.name = "SsrfError";
  }
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
  "kubernetes",
  "kubernetes.default",
  "kubernetes.default.svc",
]);

const BLOCKED_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".intranet",
  ".corp",
  ".home",
  ".lan",
  ".localdomain",
];

export function normalizeTargetUrl(input: string): URL {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new SsrfError("URL is required.");
  }
  if (trimmed.length > 2048) {
    throw new SsrfError("URL is too long.");
  }
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) {
    throw new SsrfError("URL is invalid.");
  }

  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new SsrfError("URL is invalid.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SsrfError("Only http and https URLs are allowed.");
  }
  if (url.username || url.password) {
    throw new SsrfError("URLs with credentials are not allowed.");
  }

  url.hash = "";
  assertSafeHostname(url.hostname);
  assertSafePort(url);
  return url;
}

export function assertSafeHostname(hostname: string): void {
  const host = hostname.replace(/\.$/, "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) {
    throw new SsrfError("Hostname is missing.");
  }
  if (host.includes("%")) {
    throw new SsrfError("Encoded or scoped hostnames are not allowed.");
  }
  if (BLOCKED_HOSTNAMES.has(host)) {
    throw new SsrfError("That hostname is not allowed.");
  }
  if (BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    throw new SsrfError("That hostname is not allowed.");
  }
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    throw new SsrfError("Numeric IP tricks are not allowed.");
  }
  if (net.isIP(host)) {
    assertPublicIp(host);
  }
}

export function assertSafePort(url: URL): void {
  const port = url.port
    ? Number(url.port)
    : url.protocol === "https:"
      ? 443
      : 80;
  if (port !== 80 && port !== 443) {
    throw new SsrfError("Only ports 80 and 443 are allowed.");
  }
}

export function isPrivateIp(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^\[|\]$/g, "");

  if (normalized.startsWith("::ffff:")) {
    const mapped = normalized.slice("::ffff:".length);
    if (net.isIP(mapped) === 4) {
      return isPrivateIp(mapped);
    }
    const hexMapped = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (hexMapped) {
      const hi = Number.parseInt(hexMapped[1], 16);
      const lo = Number.parseInt(hexMapped[2], 16);
      const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      return isPrivateIp(ipv4);
    }
  }

  if (net.isIP(normalized) === 4) {
    const parts = normalized.split(".").map((part) => Number(part));
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51) return true;
    if (a === 203 && b === 0) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIP(normalized) === 6) {
    if (normalized === "::" || normalized === "::1") return true;
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
    if (normalized.startsWith("fe8") || normalized.startsWith("fe9")) return true;
    if (normalized.startsWith("fea") || normalized.startsWith("feb")) return true;
    if (normalized.startsWith("ff")) return true;
    if (normalized.startsWith("2001:db8")) return true;
    if (normalized.startsWith("2001:2")) return true;
    return false;
  }

  return true;
}

export function assertPublicIp(ip: string): void {
  if (isPrivateIp(ip)) {
    throw new SsrfError("Private, loopback, link-local, and metadata addresses are blocked.");
  }
}

export async function resolvePublicAddresses(hostname: string): Promise<string[]> {
  const host = hostname.replace(/\.$/, "").toLowerCase().replace(/^\[|\]$/g, "");
  assertSafeHostname(host);

  if (net.isIP(host)) {
    assertPublicIp(host);
    return [host];
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new SsrfError("Hostname could not be resolved.");
  }

  if (!records.length) {
    throw new SsrfError("Hostname could not be resolved.");
  }

  const addresses = [...new Set(records.map((record) => record.address))];
  const publicAddresses = addresses.filter((address) => !isPrivateIp(address));
  if (publicAddresses.length === addresses.length && publicAddresses.length > 0) {
    return publicAddresses;
  }

  // Some sandboxed resolvers map public hostnames onto 198.18.0.0/15.
  // Fall back to DNS-over-HTTPS and pin the real public addresses.
  const dohAddresses = await resolveViaDoh(host);
  if (!dohAddresses.length) {
    throw new SsrfError("Hostname could not be resolved to a public address.");
  }
  for (const address of dohAddresses) {
    assertPublicIp(address);
  }
  return dohAddresses;
}

async function resolveViaDoh(hostname: string): Promise<string[]> {
  const answers = [
    ...(await dohQuery(hostname, "A")),
    ...(await dohQuery(hostname, "AAAA")),
  ];
  return [...new Set(answers.filter((address) => net.isIP(address)))];
}

function dohQuery(hostname: string, type: "A" | "AAAA"): Promise<string[]> {
  const path = `/dns-query?name=${encodeURIComponent(hostname)}&type=${type}`;
  return new Promise((resolve) => {
    const req = https.request(
      {
        host: "1.1.1.1",
        servername: "cloudflare-dns.com",
        path,
        method: "GET",
        timeout: 4000,
        headers: {
          Host: "cloudflare-dns.com",
          Accept: "application/dns-json",
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let received = 0;
        res.on("data", (chunk: Buffer) => {
          received += chunk.length;
          if (received > 64_000) {
            req.destroy();
            resolve([]);
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
              Answer?: Array<{ type: number; data: string }>;
            };
            const expected = type === "A" ? 1 : 28;
            resolve(
              (parsed.Answer ?? [])
                .filter((answer) => answer.type === expected)
                .map((answer) => answer.data),
            );
          } catch {
            resolve([]);
          }
        });
      },
    );
    req.on("timeout", () => {
      req.destroy();
      resolve([]);
    });
    req.on("error", () => resolve([]));
    req.end();
  });
}

export async function assertSafeUrl(input: string | URL): Promise<URL> {
  const url = typeof input === "string" ? normalizeTargetUrl(input) : input;
  if (typeof input !== "string") {
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new SsrfError("Only http and https URLs are allowed.");
    }
    if (url.username || url.password) {
      throw new SsrfError("URLs with credentials are not allowed.");
    }
    assertSafeHostname(url.hostname);
    assertSafePort(url);
  }
  await resolvePublicAddresses(url.hostname);
  return url;
}

export function isRedirectStatus(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}
