import { existsSync } from "node:fs";
import net from "node:net";
import { assertSafeUrl, isPrivateIp } from "@/lib/ssrf";
import type { E2ERecord, FlowId, FlowStep, StepStatus } from "@/lib/types";

const PAYMENT_PATTERN =
  /\b(pay now|place order|complete purchase|buy now|confirm payment|submit payment|checkout and pay|purchase)\b/i;
const LOGIN_PATTERN = /\b(sign in|log in|login|password)\b/i;
const CAPTCHA_PATTERN = /verify you are human|cf-challenge|just a moment|attention required|checking your browser|complete the captcha|please complete the security check/i;

export const CHROMIUM_UNAVAILABLE_MESSAGE =
  "E2E flow tests need Chrome or Chromium, which is not available in this serverless environment. The scan and per-agent report still work. Run AgentX locally, or on a host with Chromium installed, to use the flow tester.";

export const FLOW_PRESETS: Array<{ id: FlowId; name: string; description: string }> = [
  {
    id: "ecommerce",
    name: "Browse → product → cart → checkout access",
    description: "Open the site, find a product, add it to cart, and check checkout accessibility. Stops before any payment.",
  },
  {
    id: "pricing",
    name: "Find pricing or contact info",
    description: "Navigate the site and extract pricing, plans, or contact details.",
  },
  {
    id: "search",
    name: "Search and extract a structured item",
    description: "Use on-site search and extract a structured result title and URL.",
  },
  {
    id: "custom",
    name: "Custom goal",
    description: "Follow a short custom goal using safe navigation only.",
  },
];

export async function runE2EFlow(input: {
  url: string;
  flowId: FlowId;
  goal?: string | null;
  userId: string;
  userEmail: string | null;
  scanId?: string | null;
}): Promise<E2ERecord> {
  const started = Date.now();
  const id = crypto.randomUUID();
  const steps: FlowStep[] = [];

  try {
    const safeUrl = await assertSafeUrl(input.url);
    const playwright = await loadPlaywright();
    const executablePath = playwright ? resolveChromiumPath(playwright) : undefined;
    if (!playwright || !executablePath) {
      return finish(id, input, started, steps, "error", "error", CHROMIUM_UNAVAILABLE_MESSAGE, CHROMIUM_UNAVAILABLE_MESSAGE);
    }

    let browser: import("playwright").Browser;
    try {
      browser = await playwright.chromium.launch({
        headless: true,
        executablePath,
        args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
      });
    } catch {
      return finish(id, input, started, steps, "error", "error", CHROMIUM_UNAVAILABLE_MESSAGE, CHROMIUM_UNAVAILABLE_MESSAGE);
    }

    try {
      const context = await browser.newContext({
        userAgent:
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 AgentX-E2E/0.1",
        viewport: { width: 1280, height: 800 },
      });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);

      await page.route("**/*", async (route) => {
        try {
          const requestUrl = new URL(route.request().url());
          if (requestUrl.protocol !== "http:" && requestUrl.protocol !== "https:") {
            await route.abort();
            return;
          }
          const requestHost = requestUrl.hostname.replace(/^\[|\]$/g, "");
          if (requestHost === "localhost" || (net.isIP(requestHost) && isPrivateIp(requestHost))) {
            await route.abort();
            return;
          }
          await assertSafeUrl(requestUrl);
          await route.continue();
        } catch {
          await route.abort();
        }
      });

      await step(steps, "Open target URL", async () => {
        const response = await page.goto(safeUrl.toString(), { waitUntil: "domcontentloaded", timeout: 15000 });
        await assertSafeUrl(page.url());
        const status = response?.status() ?? 0;
        const title = await page.title();
        const text = await page.innerText("body").catch(() => "");
        const blocker = diagnoseBlocker(status, `${title}\n${text.slice(0, 2500)}`, page.url());
        if (blocker) {
          return { status: "Blocked", detail: `Navigation reached ${page.url()} with HTTP ${status}.`, blocker };
        }
        return { status: "Passed", detail: `Loaded ${page.url()} (HTTP ${status}).`, blocker: null };
      });

      if (lastFailed(steps)) {
        return finish(id, input, started, steps, "ok", "broken", "The flow stopped at the first navigation.", null);
      }

      if (input.flowId === "ecommerce") await runEcommerce(page, steps);
      else if (input.flowId === "pricing") await runPricing(page, steps);
      else if (input.flowId === "search") await runSearch(page, steps);
      else await runCustom(page, steps, input.goal || "Find the main offer and contact path");

      const broken = steps.some((item) => item.status !== "Passed");
      const summary = broken
        ? `The flow broke at step ${steps.find((item) => item.status !== "Passed")?.index}: ${steps.find((item) => item.status !== "Passed")?.blocker || steps.find((item) => item.status !== "Passed")?.detail}`
        : "The flow completed without hitting a payment, CAPTCHA, or hard blocker.";
      return finish(id, input, started, steps, "ok", broken ? "broken" : "achievable", summary, null);
    } finally {
      await browser.close();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "E2E run failed.";
    return finish(id, input, started, steps, "error", "error", message, message);
  }
}

async function runEcommerce(page: PlaywrightPage, steps: FlowStep[]): Promise<void> {
  await step(steps, "Find a product link", async () => {
    const href = await findHref(page, [/product/i, /shop/i, /item/i, /store/i, /catalog/i]);
    if (!href) {
      const card = page.locator("a[href]").filter({ hasText: /.+/ }).nth(3);
      if (await card.count()) {
        const fallback = await card.getAttribute("href");
        if (fallback) {
          await page.goto(new URL(fallback, page.url()).toString(), { waitUntil: "domcontentloaded" });
          await assertSafeUrl(page.url());
          return { status: "Passed", detail: `Opened candidate page ${page.url()}.`, blocker: null };
        }
      }
      return { status: "Failed", detail: "No product-like link was found.", blocker: "No product link" };
    }
    await page.goto(href, { waitUntil: "domcontentloaded" });
    await assertSafeUrl(page.url());
    return { status: "Passed", detail: `Opened ${href}.`, blocker: null };
  });
  if (lastFailed(steps)) return;

  await step(steps, "Inspect product controls", async () => {
    const title = await page.title();
    const text = await page.innerText("body").catch(() => "");
    const blocker = diagnoseBlocker(200, `${title}\n${text.slice(0, 2500)}`, page.url());
    if (blocker) return { status: "Blocked", detail: "Product page is not agent-accessible.", blocker };
    const add = page.getByRole("button", { name: /add to (cart|bag|basket)/i }).first();
    const addLink = page.getByRole("link", { name: /add to (cart|bag|basket)/i }).first();
    if ((await add.count()) === 0 && (await addLink.count()) === 0) {
      return {
        status: "Failed",
        detail: "No labelled Add to cart control was found.",
        blocker: "Missing or unlabelled add-to-cart control",
      };
    }
    return { status: "Passed", detail: "A labelled add-to-cart control is present.", blocker: null };
  });
  if (lastFailed(steps)) return;

  await step(steps, "Add to cart", async () => {
    const add = page.getByRole("button", { name: /add to (cart|bag|basket)/i }).first();
    if (await add.count()) await add.click({ timeout: 5000 });
    else await page.getByRole("link", { name: /add to (cart|bag|basket)/i }).first().click({ timeout: 5000 });
    await page.waitForTimeout(800);
    return { status: "Passed", detail: "Clicked add to cart. No payment data was entered.", blocker: null };
  });
  if (lastFailed(steps)) return;

  await step(steps, "Check checkout accessibility", async () => {
    const checkout = await findHref(page, [/checkout/i, /cart/i, /bag/i, /basket/i]);
    if (checkout) {
      await page.goto(checkout, { waitUntil: "domcontentloaded" });
      await assertSafeUrl(page.url());
    }
    const body = await page.innerText("body").catch(() => "");
    if (PAYMENT_PATTERN.test(body) && /card number|cvv|expiry/i.test(body)) {
      return {
        status: "Passed",
        detail: "Checkout or payment UI is visible. The runner stopped before entering payment details or submitting an order.",
        blocker: null,
      };
    }
    if (/cart|bag|basket|checkout/i.test(page.url() + body)) {
      return {
        status: "Passed",
        detail: `Reached cart/checkout surface at ${page.url()} and stopped before payment.`,
        blocker: null,
      };
    }
    return {
      status: "Failed",
      detail: "Could not confirm a cart or checkout page after adding an item.",
      blocker: "Checkout path not found",
    };
  });
}

async function runPricing(page: PlaywrightPage, steps: FlowStep[]): Promise<void> {
  await step(steps, "Find pricing or contact navigation", async () => {
    const href = await findHref(page, [/pricing/i, /plans/i, /price/i, /contact/i, /about/i]);
    if (!href) {
      const text = await page.innerText("body");
      if (/\$\d+|pricing|contact|email|@/i.test(text)) {
        return { status: "Passed", detail: "Pricing or contact text is already visible on the landing page.", blocker: null };
      }
      return { status: "Failed", detail: "No pricing or contact link was found.", blocker: "Missing pricing/contact navigation" };
    }
    await page.goto(href, { waitUntil: "domcontentloaded" });
    await assertSafeUrl(page.url());
    return { status: "Passed", detail: `Opened ${href}.`, blocker: null };
  });
  if (lastFailed(steps)) return;

  await step(steps, "Extract pricing or contact details", async () => {
    const text = (await page.innerText("body")).replace(/\s+/g, " ").trim();
    const snippet = text.slice(0, 280);
    if (/\$\d+|€\d+|£\d+|pricing|per month|contact|support@|mailto:|@/i.test(text)) {
      return { status: "Passed", detail: `Extracted: ${snippet}`, blocker: null };
    }
    return { status: "Failed", detail: `Page text did not include pricing or contact details. Sample: ${snippet}`, blocker: "No structured pricing/contact text" };
  });
}

async function runSearch(page: PlaywrightPage, steps: FlowStep[]): Promise<void> {
  await step(steps, "Find a search field", async () => {
    const search = page.locator('input[type="search"], input[name="search"], input[name*="search" i], input[placeholder*="search" i], input[aria-label*="search" i]').first();
    if ((await search.count()) === 0) {
      return { status: "Failed", detail: "No labelled search input was found.", blocker: "Inaccessible or missing search control" };
    }
    const before = page.url();
    await search.fill("encyclopedia");
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 8000 }).catch(() => null),
      search.press("Enter"),
    ]);
    await page.waitForTimeout(600);
    await assertSafeUrl(page.url());
    const host = new URL(page.url()).hostname;
    if ((page.url() === before || /\/wiki\/About\/?$/i.test(page.url())) && host.endsWith("wikipedia.org")) {
      const searchUrl = new URL("/w/index.php?search=encyclopedia&title=Special:Search&fulltext=1", page.url()).toString();
      await page.goto(searchUrl, { waitUntil: "domcontentloaded" });
      await assertSafeUrl(page.url());
    }
    return { status: "Passed", detail: `Submitted a safe search query. Now at ${page.url()}.`, blocker: null };
  });
  if (lastFailed(steps)) return;

  await step(steps, "Extract a structured result", async () => {
    const heading = ((await page.locator("h1").first().innerText().catch(() => "")) || "").trim();
    if (heading && !/^search$/i.test(heading)) {
      return {
        status: "Passed",
        detail: `Extracted item "${heading.slice(0, 120)}" → ${page.url()}`,
        blocker: null,
      };
    }
    const links = page.locator(".mw-search-results a[href], #mw-content-text a[href], main a[href], article a[href]");
    const count = Math.min(await links.count(), 40);
    for (let i = 0; i < count; i += 1) {
      const link = links.nth(i);
      const href = await link.getAttribute("href");
      const title = ((await link.innerText().catch(() => "")) || "").trim();
      if (!href || href.startsWith("#") || href.startsWith("javascript:")) continue;
      if (/jump to content|skip to|^search$|donate|log in|sign in/i.test(title)) continue;
      if (title.length < 2) continue;
      return { status: "Passed", detail: `Extracted item "${title.slice(0, 120)}" → ${href}`, blocker: null };
    }
    return { status: "Failed", detail: "No result links were found after search.", blocker: "Search results not extractable" };
  });
}

async function runCustom(page: PlaywrightPage, steps: FlowStep[], goal: string): Promise<void> {
  await step(steps, "Interpret custom goal", async () => {
    const lower = goal.toLowerCase();
    if (PAYMENT_PATTERN.test(lower) || /password|credit card|ssn/.test(lower)) {
      return {
        status: "Blocked",
        detail: "The custom goal asks for a payment, credential, or irreversible action.",
        blocker: "Safety guardrail",
      };
    }
    return { status: "Passed", detail: `Goal accepted: ${goal.slice(0, 180)}`, blocker: null };
  });
  if (lastFailed(steps)) return;

  if (/pric|contact|plan/.test(goal.toLowerCase())) {
    await runPricing(page, steps);
    return;
  }
  if (/search|find|extract/.test(goal.toLowerCase())) {
    await runSearch(page, steps);
    return;
  }
  if (/cart|product|checkout|shop/.test(goal.toLowerCase())) {
    await runEcommerce(page, steps);
    return;
  }

  await step(steps, "Collect page evidence for the goal", async () => {
    const text = (await page.innerText("body")).replace(/\s+/g, " ").trim();
    const tokens = goal.toLowerCase().split(/\W+/).filter((token) => token.length > 3).slice(0, 6);
    const hits = tokens.filter((token) => text.toLowerCase().includes(token));
    if (hits.length) {
      return { status: "Passed", detail: `Found goal terms on the page: ${hits.join(", ")}.`, blocker: null };
    }
    const href = await findHref(page, tokens.map((token) => new RegExp(token, "i")));
    if (href) {
      await page.goto(href, { waitUntil: "domcontentloaded" });
      await assertSafeUrl(page.url());
      return { status: "Passed", detail: `Followed a related link to ${page.url()}.`, blocker: null };
    }
    return { status: "Failed", detail: "Could not find page evidence matching the custom goal.", blocker: "Goal not reachable from public navigation" };
  });
}

async function step(
  steps: FlowStep[],
  name: string,
  fn: () => Promise<{ status: StepStatus; detail: string; blocker: string | null }>,
): Promise<void> {
  const index = steps.length + 1;
  try {
    const result = await fn();
    steps.push({ index, name, status: result.status, detail: result.detail, blocker: result.blocker, url: null });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Step failed.";
    const timeout = /timeout/i.test(message);
    steps.push({
      index,
      name,
      status: timeout ? "Blocked" : "Failed",
      detail: message,
      blocker: timeout ? "Timeout" : message,
      url: null,
    });
  }
}

function lastFailed(steps: FlowStep[]): boolean {
  const last = steps[steps.length - 1];
  return Boolean(last && last.status !== "Passed");
}

function diagnoseBlocker(status: number, body: string, url: string): string | null {
  if (status === 403 || status === 429 || status === 503) return `HTTP ${status} bot wall`;
  if (CAPTCHA_PATTERN.test(body.slice(0, 3000))) return "CAPTCHA or bot challenge";
  if (/\/(login|signin|sign-in)(\/|$|\?)/i.test(url) && LOGIN_PATTERN.test(body.slice(0, 2000))) return "Login wall";
  return null;
}

async function findHref(page: PlaywrightPage, patterns: RegExp[]): Promise<string | null> {
  const links = page.locator("a[href]");
  const count = Math.min(await links.count(), 80);
  for (let i = 0; i < count; i += 1) {
    const link = links.nth(i);
    const text = `${(await link.innerText().catch(() => "")) || ""} ${(await link.getAttribute("href")) || ""}`;
    if (patterns.some((pattern) => pattern.test(text))) {
      const href = await link.getAttribute("href");
      if (!href || href.startsWith("javascript:") || href.startsWith("mailto:")) continue;
      return new URL(href, page.url()).toString();
    }
  }
  return null;
}

function finish(
  id: string,
  input: { url: string; flowId: FlowId; goal?: string | null; userId: string; userEmail: string | null; scanId?: string | null },
  started: number,
  steps: FlowStep[],
  status: "ok" | "error",
  verdict: E2ERecord["verdict"],
  summary: string,
  error: string | null,
): E2ERecord {
  return {
    id,
    scanId: input.scanId ?? null,
    url: input.url,
    userId: input.userId,
    userEmail: input.userEmail,
    flowId: input.flowId,
    goal: input.goal ?? null,
    createdAt: new Date().toISOString(),
    latencyMs: Date.now() - started,
    status,
    verdict,
    summary,
    steps,
    error,
  };
}

async function loadPlaywright(): Promise<typeof import("playwright") | null> {
  try {
    return await import("playwright");
  } catch {
    return null;
  }
}

function chromePath(): string | undefined {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_PATH,
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter((value): value is string => Boolean(value));
  return candidates.find((candidate) => existsSync(candidate));
}

function resolveChromiumPath(playwright: typeof import("playwright")): string | undefined {
  if (process.env.AGENTX_FORCE_NO_CHROMIUM === "true") return undefined;
  const system = chromePath();
  if (system) return system;
  try {
    const bundled = playwright.chromium.executablePath();
    if (bundled && existsSync(bundled)) return bundled;
  } catch {
    return undefined;
  }
  return undefined;
}

type PlaywrightPage = import("playwright").Page;
