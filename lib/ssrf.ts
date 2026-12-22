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

  if (net.isIP(normalized) === 4) {
    return isPrivateIpv4(normalized);
  }

  if (net.isIP(normalized) === 6) {
    const hextets = parseIpv6Hextets(normalized);
    if (!hextets) return true;

    const embedded = embeddedIpv4(hextets);
    if (embedded) return isPrivateIpv4(embedded);

    const [first] = hextets;
    if (hextets.every((part, index) => (index === 7 ? part <= 1 : part === 0))) return true;
    if ((first & 0xfe00) === 0xfc00) return true;
    if ((first & 0xffc0) === 0xfe80) return true;
    if ((first & 0xffc0) === 0xfec0) return true;
    if ((first & 0xff00) === 0xff00) return true;
    if (first === 0x2001 && hextets[1] === 0x0db8) return true;
    if (first === 0x2001 && hextets[1] === 0x0002) return true;
    if (first === 0x2001 && hextets[1] === 0) return true;
    if (first === 0x0100 && hextets[1] === 0 && hextets[2] === 0 && hextets[3] === 0) return true;
    return false;
  }

  return true;
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map((part) => Number(part));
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

function parseIpv6Hextets(input: string): number[] | null {
  let ip = input;
  if (ip.includes(".")) {
    const lastColon = ip.lastIndexOf(":");
    if (lastColon === -1) return null;
    const ipv4 = ip.slice(lastColon + 1);
    if (net.isIP(ipv4) !== 4) return null;
    const parts = ipv4.split(".").map((part) => Number(part));
    const hi = ((parts[0] << 8) | parts[1]).toString(16);
    const lo = ((parts[2] << 8) | parts[3]).toString(16);
    ip = `${ip.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = ip.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  if (halves.length === 1 && head.length !== 8) return null;
  const missing = 8 - head.length - tail.length;
  if (missing < 0) return null;
  const hextets = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (hextets.length !== 8) return null;
  const values = hextets.map((part) => Number.parseInt(part, 16));
  if (values.some((part) => !Number.isInteger(part) || part < 0 || part > 0xffff)) return null;
  return values;
}

function embeddedIpv4(hextets: number[]): string | null {
  const [a, b, c, d, e, f, g, h] = hextets;
  const ipv4 = (hi: number, lo: number) => `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;

  // IPv4-mapped ::ffff:0:0/96 and expanded forms.
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && f === 0xffff) return ipv4(g, h);
  // IPv4-translated ::ffff:0:0:0/96.
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0xffff && f === 0) return ipv4(g, h);
  // NAT64 well-known prefix 64:ff9b::/96.
  if (a === 0x64 && b === 0xff9b && c === 0 && d === 0 && e === 0 && f === 0) return ipv4(g, h);
  // Deprecated IPv4-compatible ::/96, excluding :: and ::1.
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && f === 0 && !(g === 0 && h <= 1)) return ipv4(g, h);
  // 6to4 2002::/16 embeds the IPv4 address in the next 32 bits.
  if (a === 0x2002) return ipv4(b, c);
  return null;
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
