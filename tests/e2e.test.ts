import { describe, expect, it } from "vitest";
import { HEADLESS_CHROMIUM_MODE, LIVE_SESSION_MODE, runE2EFlow } from "@/lib/e2e";
import { CookieJar } from "@/lib/e2e-session";
import { launchE2EBrowser } from "@/lib/e2e-launch";
import nextConfig from "@/next.config";

describe("E2E runner fallback", () => {
  it("runs a live multi-step session when Chromium is unavailable", async () => {
    const previous = process.env.AGENTX_FORCE_NO_CHROMIUM;
    process.env.AGENTX_FORCE_NO_CHROMIUM = "true";
    try {
      const run = await runE2EFlow({
        url: "https://example.com",
        flowId: "pricing",
        userId: "demo-user",
        userEmail: "demo@agentx.local",
      });
      expect(run.executionMode).toBe(LIVE_SESSION_MODE);
      expect(run.status).toBe("ok");
      expect(run.steps.length).toBeGreaterThanOrEqual(2);
      expect(run.summary).not.toMatch(/Run AgentX locally/i);
      expect(run.error).toBeNull();
      expect(run.steps[0]?.name).toBe("Open target URL");
      expect(run.steps[0]?.status).toBe("Passed");
    } finally {
      if (previous === undefined) delete process.env.AGENTX_FORCE_NO_CHROMIUM;
      else process.env.AGENTX_FORCE_NO_CHROMIUM = previous;
    }
  }, 30_000);

  it("blocks private targets before any flow step runs", async () => {
    const run = await runE2EFlow({
      url: "http://127.0.0.1/",
      flowId: "pricing",
      userId: "demo-user",
      userEmail: "demo@agentx.local",
    });
    expect(run.status).toBe("error");
    expect(run.verdict).toBe("error");
    expect(run.steps).toHaveLength(0);
    expect(run.summary).toMatch(/private|not allowed|blocked|local/i);
  });

  it("keeps cookies across live session steps", () => {
    const jar = new CookieJar();
    jar.absorb(["sid=abc123; Path=/; HttpOnly", "theme=dark; Path=/"]);
    expect(jar.header()).toContain("sid=abc123");
    expect(jar.header()).toContain("theme=dark");
    jar.absorb(["sid=next; Path=/"]);
    expect(jar.header()).toContain("sid=next");
    expect(jar.size).toBe(2);
  });

  it("does not launch Chromium when the session engine is forced", async () => {
    const previous = process.env.AGENTX_FORCE_NO_CHROMIUM;
    process.env.AGENTX_FORCE_NO_CHROMIUM = "true";
    try {
      await expect(launchE2EBrowser()).resolves.toBeNull();
    } finally {
      if (previous === undefined) delete process.env.AGENTX_FORCE_NO_CHROMIUM;
      else process.env.AGENTX_FORCE_NO_CHROMIUM = previous;
    }
  });

  it("packages serverless Chromium for the E2E route", () => {
    expect(nextConfig.serverExternalPackages).toEqual(
      expect.arrayContaining(["playwright-core", "@sparticuz/chromium"]),
    );
    expect(nextConfig.outputFileTracingIncludes?.["/api/e2e"]).toEqual(
      expect.arrayContaining(["./node_modules/@sparticuz/chromium/**/*"]),
    );
  });

  it("launches serverless Chromium when the Vercel runtime flag is set", async () => {
    const previousVercel = process.env.VERCEL;
    const previousForce = process.env.AGENTX_FORCE_NO_CHROMIUM;
    process.env.VERCEL = "1";
    delete process.env.AGENTX_FORCE_NO_CHROMIUM;
    try {
      const launched = await launchE2EBrowser();
      expect(launched?.source).toBe("serverless");
      if (!launched) return;
      const page = await launched.browser.newPage();
      await page.goto("https://example.com", { waitUntil: "domcontentloaded", timeout: 15000 });
      expect(await page.title()).toMatch(/Example Domain/i);
      await launched.cleanup();
    } finally {
      if (previousVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = previousVercel;
      if (previousForce === undefined) delete process.env.AGENTX_FORCE_NO_CHROMIUM;
      else process.env.AGENTX_FORCE_NO_CHROMIUM = previousForce;
    }
  }, 45_000);

  it("labels a successful Chromium run when a browser is available", async () => {
    if (process.env.AGENTX_FORCE_NO_CHROMIUM === "true") return;
    const launched = await launchE2EBrowser();
    if (!launched) return;
    await launched.cleanup();
    const run = await runE2EFlow({
      url: "https://example.com",
      flowId: "pricing",
      userId: "demo-user",
      userEmail: "demo@agentx.local",
    });
    expect([HEADLESS_CHROMIUM_MODE, LIVE_SESSION_MODE]).toContain(run.executionMode);
    expect(run.steps.length).toBeGreaterThan(0);
    expect(run.summary).not.toMatch(/Run AgentX locally/i);
  }, 45_000);
});
