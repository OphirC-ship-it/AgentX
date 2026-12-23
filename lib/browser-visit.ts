import net from "node:net";
import { launchE2EBrowser } from "@/lib/e2e-launch";
import { detectChallenge } from "@/lib/html";
import { assertSafeUrl, isPrivateIp } from "@/lib/ssrf";
import type { MusePageResult, MuseProfileResult } from "@/lib/muse-ready";
import type { InstinctProbe } from "@/lib/types";

export type { InstinctProbe };

export const INSTINCT_VIEWPORT = { width: 800, height: 600 } as const;
export const MOBILE_SAFARI_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";

export type BrowserVisitBundle = {
  instinct: InstinctProbe;
  headless: MuseProfileResult;
};

const LEAD_PATTERN = /cart|checkout|contact|book|booking|appointment|reserve|test[\s-]?drive|lead|צור.?קשר|עגלה|הזמן|קבע/i;

export function linuxDesktopChromeUa(version: string): string {
  const chrome = version.split(".")[0] || "131";
  return `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chrome}.0.0.0 Safari/537.36`;
}

export function findLeadUrl(html: string, pageUrl: string): string | null {
  const hrefs = [...html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
  let origin: string;
  try {
    origin = new URL(pageUrl).origin;
  } catch {
    return null;
  }
  for (const match of hrefs) {
    const href = match[1] ?? "";
    const text = (match[2] ?? "").replace(/<[^>]+>/g, " ");
    if (!LEAD_PATTERN.test(`${href} ${text}`)) continue;
    try {
      const resolved = new URL(href, pageUrl);
      if (resolved.origin !== origin) continue;
      if (resolved.protocol !== "http:" && resolved.protocol !== "https:") continue;
      return resolved.toString();
    } catch {
      continue;
    }
  }
  return null;
}

export async function runBrowserVisits(input: {
  url: string;
  leadUrl: string | null;
}): Promise<BrowserVisitBundle> {
  const emptyHeadless: MuseProfileResult = {
    id: "headless",
    label: "Headless browser",
    homepage: null,
    lead: null,
  };
  const skipped: InstinctProbe = {
    ran: false,
    userAgent: null,
    viewport: INSTINCT_VIEWPORT,
    pages: [],
    status: null,
    challenge: false,
    blocked: false,
    reasons: ["The browser check could not run."],
    note: "The browser check could not run.",
  };

  const launched = await launchE2EBrowser();
  if (!launched) return { instinct: skipped, headless: emptyHeadless };

  try {
    const version = launched.browser.version();
    const instinctUa = linuxDesktopChromeUa(version);
    const instinct = await visitAsInstinct(launched.browser, input.url, instinctUa);
    const headless = await visitHeadless(launched.browser, input.url, input.leadUrl);
    return { instinct, headless };
  } catch {
    return { instinct: skipped, headless: emptyHeadless };
  } finally {
    await launched.cleanup();
  }
}

async function visitAsInstinct(
  browser: import("playwright-core").Browser,
  url: string,
  userAgent: string,
): Promise<InstinctProbe> {
  const context = await browser.newContext({
    userAgent,
    viewport: INSTINCT_VIEWPORT,
    locale: "en-US",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await guardPage(page);
  const pages: string[] = [];
  try {
    await assertSafeUrl(url);
    const first = await openPage(page, url);
    pages.push(first.url);
    let worst = first;
    const next = first.challenge || first.blocked ? null : await firstSameOriginLink(page, url);
    if (next) {
      const second = await openPage(page, next);
      pages.push(second.url);
      if (second.challenge || second.blocked || second.status >= 400) worst = second;
    }
    return {
      ran: true,
      userAgent,
      viewport: INSTINCT_VIEWPORT,
      pages,
      status: worst.status,
      challenge: worst.challenge,
      blocked: worst.blocked,
      reasons: worst.reasons,
      note: worst.challenge || worst.blocked
        ? "A challenge, block, or interstitial stopped the ordinary Linux Chrome visit."
        : "The ordinary Linux Chrome visit opened the page without a challenge.",
    };
  } catch (error) {
    return {
      ran: true,
      userAgent,
      viewport: INSTINCT_VIEWPORT,
      pages,
      status: null,
      challenge: false,
      blocked: true,
      reasons: [error instanceof Error ? error.message : "Browser visit failed."],
      note: "The ordinary Linux Chrome visit did not finish.",
    };
  } finally {
    await context.close().catch(() => undefined);
  }
}

async function visitHeadless(
  browser: import("playwright-core").Browser,
  url: string,
  leadUrl: string | null,
): Promise<MuseProfileResult> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    locale: "en-US",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await guardPage(page);
  try {
    const homepage = await openPage(page, url);
    const lead = leadUrl && !homepage.challenge && !homepage.blocked ? await openPage(page, leadUrl) : null;
    return { id: "headless", label: "Headless browser", homepage, lead };
  } catch {
    return { id: "headless", label: "Headless browser", homepage: null, lead: null };
  } finally {
    await context.close().catch(() => undefined);
  }
}

async function openPage(page: import("playwright-core").Page, url: string): Promise<MusePageResult & { url: string }> {
  await assertSafeUrl(url);
  const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 12000 });
  await assertSafeUrl(page.url());
  const status = response?.status() ?? 0;
  const headers = response?.headers() ?? {};
  const body = await page.content().catch(() => "");
  const reasons = detectChallenge(status, headers, body);
  const challenge = reasons.length > 0;
  return {
    url: page.url(),
    status,
    challenge,
    blocked: challenge || status >= 400 || status === 0,
    reasons,
  };
}

async function firstSameOriginLink(page: import("playwright-core").Page, pageUrl: string): Promise<string | null> {
  const origin = new URL(pageUrl).origin;
  const href = await page.$$eval("a[href]", (anchors) => {
    for (const anchor of anchors) {
      const value = anchor.getAttribute("href") || "";
      if (value && !value.startsWith("#") && !value.startsWith("mailto:") && !value.startsWith("tel:")) return value;
    }
    return null;
  }).catch(() => null);
  if (!href) return null;
  try {
    const resolved = new URL(href, pageUrl);
    if (resolved.origin !== origin) return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

async function guardPage(page: import("playwright-core").Page): Promise<void> {
  await page.route("**/*", async (route) => {
    try {
      const requestUrl = new URL(route.request().url());
      if (requestUrl.protocol !== "http:" && requestUrl.protocol !== "https:") {
        await route.abort();
        return;
      }
      const host = requestUrl.hostname.replace(/^\[|\]$/g, "");
      if (host === "localhost" || (net.isIP(host) && isPrivateIp(host))) {
        await route.abort();
        return;
      }
      await assertSafeUrl(requestUrl);
      await route.continue();
    } catch {
      await route.abort();
    }
  });
}
