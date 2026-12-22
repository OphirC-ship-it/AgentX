import net from "node:net";
import tls from "node:tls";
import { assertPublicIp, resolvePublicAddresses } from "@/lib/ssrf";
import type { RootCauseDiagnosis, TlsIpResult, TlsIpStatus, TlsPoolReport } from "@/lib/types";

export const TLS_DIAGNOSTIC_IP_CAP = 8;
export const TLS_DIAGNOSTIC_TIMEOUT_MS = 3500;

export type TlsProbeFn = (ip: string, hostname: string, port: number, timeoutMs: number) => Promise<TlsIpResult>;

export type TlsAuditOptions = {
  port?: number;
  timeoutMs?: number;
  ipCap?: number;
  resolveAddresses?: (hostname: string) => Promise<string[]>;
  probeIp?: TlsProbeFn;
};

export async function auditTlsPool(hostname: string, options: TlsAuditOptions = {}): Promise<TlsPoolReport> {
  const port = options.port ?? 443;
  const timeoutMs = options.timeoutMs ?? TLS_DIAGNOSTIC_TIMEOUT_MS;
  const ipCap = options.ipCap ?? TLS_DIAGNOSTIC_IP_CAP;
  const resolveAddresses = options.resolveAddresses ?? resolvePublicAddresses;
  const probeIp = options.probeIp ?? probeTlsIp;

  let addresses: string[] = [];
  try {
    addresses = (await resolveAddresses(hostname)).slice(0, ipCap);
  } catch (error) {
    return summarizeTlsPool(hostname, port, [
      {
        ip: "unresolved",
        family: "IPv4",
        status: "connect_error",
        subjectCN: null,
        sanList: [],
        issuer: null,
        validTo: null,
        errorDetail: error instanceof Error ? error.message : "Hostname could not be resolved.",
      },
    ]);
  }

  const results = await Promise.all(addresses.map((ip) => probeIp(ip, hostname, port, timeoutMs)));
  return summarizeTlsPool(hostname, port, results);
}

export function summarizeTlsPool(hostname: string, port: number, results: TlsIpResult[]): TlsPoolReport {
  const totalIps = results.length;
  const healthyIps = results.filter((item) => item.status === "ok").length;
  const brokenIps = totalIps - healthyIps;
  const estimatedFailureRatePct = totalIps ? Math.round((brokenIps / totalIps) * 100) : 0;
  return {
    hostname,
    port,
    totalIps,
    healthyIps,
    brokenIps,
    estimatedFailureRatePct,
    results,
    diagnosis: diagnoseTlsPool(hostname, port, results, healthyIps, brokenIps, estimatedFailureRatePct),
  };
}

export function probeTlsIp(ip: string, hostname: string, port: number, timeoutMs: number): Promise<TlsIpResult> {
  const family = net.isIP(ip) === 6 ? "IPv6" : "IPv4";
  try {
    assertPublicIp(ip);
  } catch (error) {
    return Promise.resolve(connectFailure(ip, family, error instanceof Error ? error.message : "Private address blocked."));
  }
  return new Promise((resolve) => {
    const socket = tls.connect(
      {
        host: ip,
        port,
        servername: hostname,
        rejectUnauthorized: false,
        timeout: timeoutMs,
      },
      () => {
        const cert = socket.getPeerCertificate();
        const result = classifyCertificate(ip, family, hostname, cert, socket.authorized, socket.authorizationError);
        socket.end();
        resolve(result);
      },
    );
    socket.on("timeout", () => {
      socket.destroy();
      resolve(connectFailure(ip, family, "TLS handshake timed out."));
    });
    socket.on("error", (error) => {
      resolve(connectFailure(ip, family, error.message, error));
    });
  });
}

export function classifyCertificate(
  ip: string,
  family: "IPv4" | "IPv6",
  hostname: string,
  cert: tls.PeerCertificate | null | undefined,
  authorized: boolean,
  authorizationError: Error | string | null | undefined,
): TlsIpResult {
  if (!cert || !cert.subject) {
    return {
      ip,
      family,
      status: "tls_error",
      subjectCN: null,
      sanList: [],
      issuer: null,
      validTo: null,
      errorDetail: "The server did not present a TLS certificate.",
    };
  }

  const subjectCN = firstName(cert.subject.CN);
  const issuer = firstName(cert.issuer?.CN) || firstName(cert.issuer?.O);
  const sanList = parseSanList(cert.subjectaltname);
  const validTo = cert.valid_to || null;
  const validFrom = cert.valid_from || null;
  const now = Date.now();
  const expiresAt = validTo ? Date.parse(validTo) : Number.NaN;
  const startsAt = validFrom ? Date.parse(validFrom) : Number.NaN;

  if (Number.isFinite(expiresAt) && now > expiresAt) {
    return {
      ip,
      family,
      status: "cert_expired",
      subjectCN,
      sanList,
      issuer,
      validTo,
      errorDetail: `Certificate expired on ${validTo}.`,
    };
  }
  if (Number.isFinite(startsAt) && now < startsAt) {
    return {
      ip,
      family,
      status: "tls_error",
      subjectCN,
      sanList,
      issuer,
      validTo,
      errorDetail: `Certificate is not valid until ${validFrom}.`,
    };
  }

  const identityError = tls.checkServerIdentity(hostname, cert);
  if (identityError) {
    return {
      ip,
      family,
      status: "cert_mismatch",
      subjectCN,
      sanList,
      issuer,
      validTo,
      errorDetail: identityError.message,
    };
  }

  if (!authorized) {
    const detail =
      authorizationError instanceof Error
        ? authorizationError.message
        : typeof authorizationError === "string"
          ? authorizationError
          : "Certificate is not trusted.";
    const expired = /CERT_HAS_EXPIRED|certificate has expired/i.test(detail);
    return {
      ip,
      family,
      status: expired ? "cert_expired" : "tls_error",
      subjectCN,
      sanList,
      issuer,
      validTo,
      errorDetail: detail,
    };
  }

  return {
    ip,
    family,
    status: "ok",
    subjectCN,
    sanList,
    issuer,
    validTo,
    errorDetail: null,
  };
}

function diagnoseTlsPool(
  hostname: string,
  port: number,
  results: TlsIpResult[],
  healthyIps: number,
  brokenIps: number,
  estimatedFailureRatePct: number,
): RootCauseDiagnosis | null {
  if (!results.length || brokenIps === 0) return null;
  const broken = results.filter((item) => item.status !== "ok");
  const sample = broken[0];
  const mismatch = broken.some((item) => item.status === "cert_mismatch");
  const expired = broken.some((item) => item.status === "cert_expired");
  const partial = healthyIps > 0;
  const issueType = partial ? "tls-partial" : mismatch ? "tls-full-mismatch" : expired ? "tls-full-expired" : "tls-full";
  const presented = sample?.subjectCN || sample?.sanList[0] || "a different certificate";
  const commandIp = sample?.ip && sample.ip !== "unresolved" ? sample.ip : hostname;
  const verificationCommand = `openssl s_client -servername ${hostname} -connect ${commandIp}:${port} </dev/null`;

  if (partial) {
    return {
      issueType,
      severity: "high",
      headline: `Intermittent SSL issue detected across your DNS servers (~${estimatedFailureRatePct}% of AI agents & visitors may fail)`,
      whyBrowserLooksFine: `Round-robin DNS means a browser often lands on one of the ${healthyIps} healthy IP${healthyIps === 1 ? "" : "s"}, while about ${estimatedFailureRatePct}% of traffic and AI agents hit a broken node.`,
      technicalExplanation: `${brokenIps} of ${results.length} public DNS endpoints for ${hostname} failed the TLS identity or handshake check. One broken node presented ${presented} with SNI ${hostname}.`,
      impactSummary: `${brokenIps} of ${results.length} DNS servers misconfigured — ~${estimatedFailureRatePct}% random failure rate for AI agents & users.`,
      remediationSteps: [
        `Install a certificate that covers ${hostname} on every origin IP in the DNS pool.`,
        "Remove or repair any node that still serves a certificate for a different domain.",
        "Re-check each public A/AAAA address with the openssl verification command after the change.",
      ],
      verificationCommand,
    };
  }

  return {
    issueType,
    severity: "critical",
    headline: `SSL/TLS failed on every resolved DNS endpoint for ${hostname}`,
    whyBrowserLooksFine:
      "If a browser still opens the site, it may be using a cached connection, a different hostname such as www, or a network path that does not match this scan.",
    technicalExplanation: `All ${results.length} audited public IPs for ${hostname} failed TLS. Sample error: ${sample?.errorDetail || "handshake failed"}.`,
    impactSummary: `Every scanned DNS endpoint failed TLS, so strict HTTP clients and AI agents cannot fetch ${hostname} over HTTPS.`,
    remediationSteps: [
      `Serve a valid certificate for ${hostname} on every public IP.`,
      "Confirm the certificate SAN list includes both the apex domain and www if both are published.",
      "Re-test each IP with the openssl command below.",
    ],
    verificationCommand,
  };
}

function parseSanList(subjectaltname: string | undefined): string[] {
  if (!subjectaltname) return [];
  return subjectaltname
    .split(",")
    .map((part) => part.trim().replace(/^DNS:/i, ""))
    .filter(Boolean);
}

function firstName(value: string | string[] | undefined): string | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] || null : value;
}

function connectFailure(ip: string, family: "IPv4" | "IPv6", detail: string, error?: NodeJS.ErrnoException): TlsIpResult {
  const haystack = `${error?.code || ""} ${detail}`;
  const status: TlsIpStatus = /CERT_|ALTNAME|certificate|SSL|TLS|handshake/i.test(haystack) ? "tls_error" : "connect_error";
  return {
    ip,
    family,
    status,
    subjectCN: null,
    sanList: [],
    issuer: null,
    validTo: null,
    errorDetail: detail,
  };
}
