export type ScanErrorDetails = {
  kind: "tls-mismatch" | "tls-expired" | "tls-untrusted" | "dns" | "refused" | "timeout" | "generic";
  headline: string;
  explanation: string;
  recommendation: string;
  technical: string;
  wwwUrl: string | null;
};

export function formatScanError(error: unknown, scannedUrl: string): ScanErrorDetails {
  const technical = technicalMessage(error);
  const code = errorCode(error);
  const host = hostnameOf(scannedUrl);
  const wwwUrl = wwwRetryUrl(scannedUrl);
  const haystack = `${code} ${technical}`;

  if (isTlsMismatch(haystack)) {
    const certHost = certificateHost(technical) || "a different domain";
    return {
      kind: "tls-mismatch",
      headline: "SSL Certificate Mismatch",
      explanation: `This domain presented a security certificate issued for a different domain (\`${certHost}\`), not \`${host}\`. AI agents and strict HTTP clients automatically block sites with invalid TLS certificates.`,
      recommendation: `Add \`${host}\` to the SSL certificate SAN list or redirect cleanly over valid HTTPS.`,
      technical,
      wwwUrl,
    };
  }

  if (/CERT_HAS_EXPIRED|certificate has expired/i.test(haystack)) {
    return {
      kind: "tls-expired",
      headline: "SSL Certificate Expired",
      explanation: `The security certificate for \`${host}\` has expired. AI agents and strict HTTP clients automatically block sites with expired TLS certificates.`,
      recommendation: `Renew the SSL certificate for \`${host}\` and serve the renewed certificate over HTTPS.`,
      technical,
      wwwUrl,
    };
  }

  if (/DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT|self[- ]signed certificate/i.test(haystack)) {
    return {
      kind: "tls-untrusted",
      headline: "SSL Certificate Not Trusted",
      explanation: `\`${host}\` presented a self-signed or otherwise untrusted security certificate. AI agents and strict HTTP clients automatically block sites with invalid TLS certificates.`,
      recommendation: `Install a certificate from a trusted certificate authority for \`${host}\`, or redirect cleanly over valid HTTPS.`,
      technical,
      wwwUrl,
    };
  }

  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(haystack)) {
    return {
      kind: "dns",
      headline: "Domain Not Found",
      explanation: `AgentX could not find a DNS record for \`${host}\`. The domain may be misspelled, expired, or missing DNS records.`,
      recommendation: `Check the spelling of \`${host}\` and confirm its DNS records, then scan again.`,
      technical,
      wwwUrl,
    };
  }

  if (/ECONNREFUSED/i.test(haystack)) {
    return {
      kind: "refused",
      headline: "Connection Refused",
      explanation: `\`${host}\` refused the connection. The server may be offline or not accepting HTTPS on this address.`,
      recommendation: `Confirm that \`${host}\` is online and accepting HTTPS connections, then scan again.`,
      technical,
      wwwUrl,
    };
  }

  if (/ETIMEDOUT|ESOCKETTIMEDOUT|Request timed out|timed out/i.test(haystack)) {
    return {
      kind: "timeout",
      headline: "Connection Timed Out",
      explanation: `\`${host}\` did not respond in time. The site may be slow, overloaded, or blocking requests from AgentX.`,
      recommendation: `Check that \`${host}\` is reachable over HTTPS and try the scan again.`,
      technical,
      wwwUrl,
    };
  }

  return {
    kind: "generic",
    headline: "Scan Could Not Finish",
    explanation: `AgentX could not complete the scan for \`${host}\`.`,
    recommendation: "Check the URL and try again. If the problem continues, review the technical details.",
    technical,
    wwwUrl: null,
  };
}

export function wwwRetryUrl(scannedUrl: string): string | null {
  try {
    const url = new URL(scannedUrl);
    const host = url.hostname.toLowerCase();
    if (!host || host.startsWith("www.") || !host.includes(".")) return null;
    return `https://www.${host}/`;
  } catch {
    return null;
  }
}

function technicalMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  return "Scan failed.";
}

function errorCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") {
    return error.code;
  }
  return "";
}

function hostnameOf(scannedUrl: string): string {
  try {
    return new URL(scannedUrl).hostname || scannedUrl;
  } catch {
    return scannedUrl;
  }
}

function isTlsMismatch(haystack: string): boolean {
  return /ERR_TLS_CERT_ALTNAME_INVALID|Hostname\/IP does not match certificate|altnames/i.test(haystack);
}

function certificateHost(message: string): string | null {
  const dns = message.match(/DNS:([A-Za-z0-9*.-]+)/i);
  if (dns?.[1]) return dns[1];
  const issued = message.match(/altnames?:\s*([A-Za-z0-9*.-]+)/i);
  return issued?.[1] ?? null;
}
