import { EventEmitter } from "node:events";
import https from "node:https";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ssrf", async () => {
  const actual = await vi.importActual<typeof import("@/lib/ssrf")>("@/lib/ssrf");
  return {
    ...actual,
    assertSafeUrl: vi.fn(async (input: string | URL) => (typeof input === "string" ? new URL(input) : input)),
    resolvePublicAddresses: vi.fn(async () => ["203.0.113.10", "203.0.113.11", "203.0.113.12"]),
  };
});

import { isFailoverError, safeFetch } from "@/lib/safe-fetch";

describe("multi-IP DNS failover", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("retries the next public IP after a TLS mismatch on the first address", async () => {
    const seen: string[] = [];
    vi.spyOn(https, "request").mockImplementation(((options: { host?: string }, callback?: (res: EventEmitter & { statusCode: number; headers: Record<string, string> }) => void) => {
      const req = new EventEmitter() as EventEmitter & { destroy: () => void; end: () => void };
      req.destroy = () => undefined;
      req.end = () => {
        const host = String(options.host);
        seen.push(host);
        queueMicrotask(() => {
          if (host === "203.0.113.10") {
            const error = Object.assign(new Error("Hostname/IP does not match certificate's altnames: Host: 555.co.il."), {
              code: "ERR_TLS_CERT_ALTNAME_INVALID",
            });
            req.emit("error", error);
            return;
          }
          const res = new EventEmitter() as EventEmitter & {
            statusCode: number;
            headers: Record<string, string>;
          };
          res.statusCode = 200;
          res.headers = { "content-type": "text/html" };
          callback?.(res);
          res.emit("data", Buffer.from("<html>ok</html>"));
          res.emit("end");
        });
      };
      return req as unknown as ReturnType<typeof https.request>;
    }) as typeof https.request);

    const result = await safeFetch("https://555.co.il/", { timeoutMs: 4000, maxBytes: 10_000 });
    expect(seen[0]).toBe("203.0.113.10");
    expect(seen).toContain("203.0.113.11");
    expect(result.status).toBe(200);
    expect(result.body).toContain("ok");
  });

  it("keeps the original 302 when the redirect target cannot be followed", async () => {
    vi.spyOn(https, "request").mockImplementation(((options: { host?: string; path?: string }, callback?: (res: EventEmitter & { statusCode: number; headers: Record<string, string> }) => void) => {
      const req = new EventEmitter() as EventEmitter & { destroy: () => void; end: () => void };
      req.destroy = () => undefined;
      req.end = () => {
        queueMicrotask(() => {
          const res = new EventEmitter() as EventEmitter & {
            statusCode: number;
            headers: Record<string, string>;
          };
          if (String(options.path || "/").includes("abuse")) {
            req.emit("error", new Error("Request timed out."));
            return;
          }
          res.statusCode = 302;
          res.headers = { location: "https://abuse.example/abuse", "content-type": "text/html" };
          callback?.(res);
          res.emit("data", Buffer.from("redirect"));
          res.emit("end");
        });
      };
      return req as unknown as ReturnType<typeof https.request>;
    }) as typeof https.request);

    const result = await safeFetch("https://555.co.il/", { timeoutMs: 4000, maxBytes: 10_000 });
    expect(result.status).toBe(302);
    expect(result.redirected).toBe(true);
  });

  it("treats TLS, timeout, and connection failures as failover-worthy", () => {
    expect(isFailoverError(Object.assign(new Error("certificate mismatch"), { code: "ERR_TLS_CERT_ALTNAME_INVALID" }))).toBe(true);
    expect(isFailoverError(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }))).toBe(true);
    expect(isFailoverError(new Error("Request timed out."))).toBe(true);
    expect(isFailoverError(new Error("Redirect response missing Location header."))).toBe(false);
  });
});
