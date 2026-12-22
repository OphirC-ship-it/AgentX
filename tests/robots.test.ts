import { describe, expect, it } from "vitest";
import { evaluateRobots, parseRobots, pathMatches } from "@/lib/robots";

const SAMPLE = `
User-agent: *
Disallow: /private
Allow: /private/public
Crawl-delay: 2

User-agent: GPTBot
Disallow: /

User-agent: ClaudeBot
Allow: /
Disallow: /tmp

Sitemap: https://example.com/sitemap.xml
`;

describe("robots.txt parser", () => {
  it("parses groups, crawl-delay, and sitemaps", () => {
    const parsed = parseRobots(SAMPLE);
    expect(parsed.sitemaps).toEqual(["https://example.com/sitemap.xml"]);
    expect(parsed.groups).toHaveLength(3);
    expect(parsed.groups[0]?.crawlDelay).toBe(2);
  });

  it("applies specific GPTBot disallow over the wildcard group", () => {
    const parsed = parseRobots(SAMPLE);
    const gpt = evaluateRobots(parsed, "GPTBot", "/");
    expect(gpt.allowed).toBe(false);
    expect(gpt.group).toBe("specific");
    expect(gpt.matchedRule).toContain("Disallow: /");
  });

  it("uses wildcard rules and longest-match Allow for other agents", () => {
    const parsed = parseRobots(SAMPLE);
    const perplexity = evaluateRobots(parsed, "PerplexityBot", "/private/public/page");
    expect(perplexity.group).toBe("wildcard");
    expect(perplexity.allowed).toBe(true);
    expect(perplexity.crawlDelay).toBe(2);

    const blocked = evaluateRobots(parsed, "PerplexityBot", "/private/secret");
    expect(blocked.allowed).toBe(false);
  });

  it("does not treat Applebot-Extended rules as Applebot rules", () => {
    const parsed = parseRobots(`
User-agent: *
Allow: /

User-agent: Applebot-Extended
Disallow: /
`);
    expect(evaluateRobots(parsed, "Applebot", "/").allowed).toBe(true);
    expect(evaluateRobots(parsed, "Applebot-Extended", "/").allowed).toBe(false);
  });

  it("matches robots wildcards and end anchors", () => {
    expect(pathMatches("/*.php$", "/index.php")).toBe(true);
    expect(pathMatches("/*.php$", "/index.php?x=1")).toBe(false);
    expect(pathMatches("/tmp", "/tmp/file")).toBe(true);
  });
});
