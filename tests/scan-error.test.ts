import { describe, expect, it } from "vitest";
import { formatScanError, wwwRetryUrl } from "@/lib/scan-error";

describe("friendly scan errors", () => {
  it("explains a TLS certificate hostname mismatch and offers the www retry", () => {
    const error = Object.assign(
      new Error("Hostname/IP does not match certificate's altnames: Host: 555.co.il. is not in the cert's altnames: DNS:9000000.co.il"),
      { code: "ERR_TLS_CERT_ALTNAME_INVALID" },
    );
    const details = formatScanError(error, "https://555.co.il/");
    expect(details.kind).toBe("tls-mismatch");
    expect(details.headline).toBe("SSL Certificate Mismatch");
    expect(details.explanation).toContain("9000000.co.il");
    expect(details.explanation).toContain("555.co.il");
    expect(details.recommendation).toContain("SAN list");
    expect(details.technical).toContain("altnames");
    expect(details.wwwUrl).toBe("https://www.555.co.il/");
  });

  it("translates expired certificates, DNS failures, refused connections, and timeouts", () => {
    expect(formatScanError(Object.assign(new Error("certificate has expired"), { code: "CERT_HAS_EXPIRED" }), "https://example.com").kind).toBe(
      "tls-expired",
    );
    expect(
      formatScanError(Object.assign(new Error("self signed certificate"), { code: "DEPTH_ZERO_SELF_SIGNED_CERT" }), "https://example.com")
        .kind,
    ).toBe("tls-untrusted");
    expect(formatScanError(Object.assign(new Error("getaddrinfo ENOTFOUND missing.example"), { code: "ENOTFOUND" }), "https://missing.example").headline).toBe(
      "Domain Not Found",
    );
    expect(formatScanError(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }), "https://example.com").headline).toBe(
      "Connection Refused",
    );
    expect(formatScanError(new Error("Request timed out."), "https://example.com").headline).toBe("Connection Timed Out");
  });

  it("does not offer a www retry when the URL already uses www", () => {
    expect(wwwRetryUrl("https://www.555.co.il/")).toBeNull();
    expect(wwwRetryUrl("https://555.co.il/path")).toBe("https://www.555.co.il/");
  });
});
