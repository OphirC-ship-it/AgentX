import { describe, expect, it } from "vitest";
import { detectChallenge } from "@/lib/html";

describe("challenge detection", () => {
  it("does not treat a large content page as a bot wall just because scripts mention captcha", () => {
    const body = `<html><head><title>Wikipedia, the free encyclopedia</title></head><body>${"article ".repeat(4000)}<script>wgConfirmEditCaptchaNeededForGenericEdit":"hcaptcha"</script></body></html>`;
    expect(detectChallenge(200, {}, body)).toEqual([]);
  });

  it("detects a short Cloudflare interstitial", () => {
    const body = "<html><head><title>Just a moment...</title></head><body>Checking your browser before accessing</body></html>";
    expect(detectChallenge(200, { "cf-mitigated": "challenge" }, body).length).toBeGreaterThan(0);
  });

  it("does not treat a plain 403 block as a challenge", () => {
    const body = "<html><head><title>403 Forbidden</title></head><body>Access denied by the firewall.</body></html>";
    expect(detectChallenge(403, {}, body)).toEqual([]);
  });

  it("does not treat a Cloudflare hard-block page as a challenge", () => {
    const body = "<html><head><title>Attention Required! | Cloudflare</title></head><body>Sorry, you have been blocked. Why have I been blocked?</body></html>";
    expect(detectChallenge(403, { server: "cloudflare" }, body)).toEqual([]);
  });

  it("still detects a 403 challenge page from interstitial evidence", () => {
    const body = "<html><head><title>Just a moment...</title></head><body>Checking your browser before accessing</body></html>";
    expect(detectChallenge(403, { "cf-mitigated": "challenge" }, body).length).toBeGreaterThan(0);
  });
});
