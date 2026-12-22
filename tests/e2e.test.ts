import { describe, expect, it } from "vitest";
import { CHROMIUM_UNAVAILABLE_MESSAGE, runE2EFlow } from "@/lib/e2e";

describe("E2E runner fallback", () => {
  it("returns a friendly message when Chromium is unavailable", async () => {
    const previous = process.env.AGENTX_FORCE_NO_CHROMIUM;
    process.env.AGENTX_FORCE_NO_CHROMIUM = "true";
    try {
      const run = await runE2EFlow({
        url: "https://example.com",
        flowId: "pricing",
        userId: "demo-user",
        userEmail: "demo@agentx.local",
      });
      expect(run.status).toBe("error");
      expect(run.verdict).toBe("error");
      expect(run.summary).toBe(CHROMIUM_UNAVAILABLE_MESSAGE);
      expect(run.error).toBe(CHROMIUM_UNAVAILABLE_MESSAGE);
    } finally {
      if (previous === undefined) delete process.env.AGENTX_FORCE_NO_CHROMIUM;
      else process.env.AGENTX_FORCE_NO_CHROMIUM = previous;
    }
  });
});
