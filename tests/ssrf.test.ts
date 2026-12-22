import { describe, expect, it } from "vitest";
import {
  SsrfError,
  assertSafeUrl,
  isPrivateIp,
  normalizeTargetUrl,
} from "@/lib/ssrf";

describe("SSRF guard", () => {
  it("allows public https URLs and adds https when the scheme is missing", () => {
    expect(normalizeTargetUrl("example.com").toString()).toBe("https://example.com/");
    expect(normalizeTargetUrl("https://example.com/path").hostname).toBe("example.com");
  });

  it("rejects non-http schemes, credentials, and unsafe ports", () => {
    expect(() => normalizeTargetUrl("file:///etc/passwd")).toThrow(SsrfError);
    expect(() => normalizeTargetUrl("ftp://example.com")).toThrow(SsrfError);
    expect(() => normalizeTargetUrl("https://user:pass@example.com")).toThrow(SsrfError);
    expect(() => normalizeTargetUrl("https://example.com:8443")).toThrow(SsrfError);
  });

  it("blocks loopback, private, link-local, and metadata addresses", () => {
    expect(isPrivateIp("127.0.0.1")).toBe(true);
    expect(isPrivateIp("10.0.0.8")).toBe(true);
    expect(isPrivateIp("192.168.1.20")).toBe(true);
    expect(isPrivateIp("172.16.4.4")).toBe(true);
    expect(isPrivateIp("169.254.169.254")).toBe(true);
    expect(isPrivateIp("::1")).toBe(true);
    expect(isPrivateIp("fc00::1")).toBe(true);
    expect(isPrivateIp("8.8.8.8")).toBe(false);
    expect(() => normalizeTargetUrl("http://127.0.0.1")).toThrow(SsrfError);
    expect(() => normalizeTargetUrl("http://169.254.169.254/latest/meta-data")).toThrow(SsrfError);
    expect(() => normalizeTargetUrl("http://localhost")).toThrow(SsrfError);
    expect(() => normalizeTargetUrl("http://2130706433")).toThrow(SsrfError);
  });

  it("resolves a public hostname and rejects a loopback literal", async () => {
    const url = await assertSafeUrl("https://example.com");
    expect(url.hostname).toBe("example.com");
    await expect(assertSafeUrl("http://127.0.0.1")).rejects.toBeInstanceOf(SsrfError);
  });
});
