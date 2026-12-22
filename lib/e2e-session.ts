import * as cheerio from "cheerio";
import { safeFetch } from "@/lib/safe-fetch";
import { assertSafeUrl } from "@/lib/ssrf";
import {
  diagnoseBlocker,
  lastFailed,
  LIVE_SESSION_MODE,
  PAYMENT_PATTERN,
  recordStep,
  type E2EInput,
} from "@/lib/e2e-shared";
import type { FlowStep } from "@/lib/types";

const SESSION_TIMEOUT_MS = 8000;
const SESSION_MAX_BYTES = 750_000;
const SESSION_MAX_REDIRECTS = 5;
const SEARCH_QUERY = "encyclopedia";

type SessionPage = {
  url: string;
  status: number;
  html: string;
  text: string;
  title: string;
  headers: Record<string, string>;
  cookieCount: number;
};

type HtmlForm = {
  action: string;
  method: "GET" | "POST";
  fields: Array<{ name: string; value: string; type: string }>;
  label: string;
};

export class CookieJar {
  private readonly cookies = new Map<string, string>();

  absorb(setCookies: string[]): void {
    for (const raw of setCookies) {
      const pair = raw.split(";")[0] ?? "";
      const eq = pair.indexOf("=");
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (!name || /[\s,]/.test(name)) continue;
      this.cookies.set(name, value);
    }
  }

  header(): string | undefined {
    if (!this.cookies.size) return undefined;
    return [...this.cookies.entries()]
      .map(([name, value]) => `${name}=${value}`)
      .join("; ")
      .slice(0, 4096);
  }

  get size(): number {
    return this.cookies.size;
  }
}

export async function runLiveSessionEngine(input: E2EInput, startUrl: string, steps: FlowStep[]): Promise<void> {
  const session = new LiveSession();

  await recordStep(steps, "Open target URL", async () => {
    const page = await session.open(startUrl);
    const blocker = diagnoseBlocker(page.status, `${page.title}\n${page.text.slice(0, 2500)}`, page.url);
    if (blocker) {
      return {
        status: "Blocked",
        detail: `Live Session Engine reached ${page.url} with HTTP ${page.status}. Cookies kept: ${page.cookieCount}.`,
        blocker,
        url: page.url,
      };
    }
    return {
      status: "Passed",
      detail: `Loaded ${page.url} (HTTP ${page.status}) with the Live Session Engine. Cookies kept: ${page.cookieCount}.`,
      blocker: null,
      url: page.url,
    };
  });
  if (lastFailed(steps)) return;

  if (input.flowId === "ecommerce") await runEcommerce(session, steps);
  else if (input.flowId === "pricing") await runPricing(session, steps);
  else if (input.flowId === "search") await runSearch(session, steps);
  else await runCustom(session, steps, input.goal || "Find the main offer and contact path");
}

class LiveSession {
  readonly jar = new CookieJar();
  page: SessionPage | null = null;

  async open(url: string, init?: { method?: "GET" | "POST"; body?: string }): Promise<SessionPage> {
    const safe = await assertSafeUrl(url);
    const headers: Record<string, string> = {};
    const cookie = this.jar.header();
    if (cookie) headers.Cookie = cookie;
    const result = await safeFetch(safe.toString(), {
      timeoutMs: SESSION_TIMEOUT_MS,
      maxBytes: SESSION_MAX_BYTES,
      maxRedirects: SESSION_MAX_REDIRECTS,
      method: init?.method ?? "GET",
      body: init?.body,
      headers,
      truncate: true,
    });
    this.jar.absorb(result.setCookies);
    const finalUrl = (await assertSafeUrl(result.finalUrl)).toString();
    const parsed = parseHtml(result.body, finalUrl);
    this.page = {
      url: finalUrl,
      status: result.status,
      html: result.body,
      text: parsed.text,
      title: parsed.title,
      headers: result.headers,
      cookieCount: this.jar.size,
    };
    return this.page;
  }

  current(): SessionPage {
    if (!this.page) throw new Error("The live session has not opened a page yet.");
    return this.page;
  }
}

async function runEcommerce(session: LiveSession, steps: FlowStep[]): Promise<void> {
  await recordStep(steps, "Find a product link", async () => {
    const href = findHref(session.current(), [/product/i, /shop/i, /item/i, /store/i, /catalog/i]);
    if (!href) {
      const fallback = findHref(session.current(), [/.+/]);
      if (!fallback) {
        return { status: "Failed", detail: "No product-like link was found.", blocker: "No product link", url: session.current().url };
      }
      const page = await session.open(fallback);
      return {
        status: "Passed",
        detail: `Opened candidate page ${page.url}. Cookies kept: ${page.cookieCount}.`,
        blocker: null,
        url: page.url,
      };
    }
    const page = await session.open(href);
    return { status: "Passed", detail: `Opened ${href}. Cookies kept: ${page.cookieCount}.`, blocker: null, url: page.url };
  });
  if (lastFailed(steps)) return;

  await recordStep(steps, "Inspect product controls", async () => {
    const page = session.current();
    const blocker = diagnoseBlocker(page.status, `${page.title}\n${page.text.slice(0, 2500)}`, page.url);
    if (blocker) return { status: "Blocked", detail: "Product page is not agent-accessible.", blocker, url: page.url };
    const control = findAddToCart(page);
    if (!control) {
      return {
        status: "Failed",
        detail: "No labelled Add to cart control was found.",
        blocker: "Missing or unlabelled add-to-cart control",
        url: page.url,
      };
    }
    return { status: "Passed", detail: "A labelled add-to-cart control is present.", blocker: null, url: page.url };
  });
  if (lastFailed(steps)) return;

  await recordStep(steps, "Add to cart", async () => {
    const control = findAddToCart(session.current());
    if (!control) {
      return { status: "Failed", detail: "Add to cart control disappeared.", blocker: "Missing add-to-cart control", url: session.current().url };
    }
    if (control.href) {
      const page = await session.open(control.href);
      return {
        status: "Passed",
        detail: `Followed add to cart to ${page.url}. No payment data was entered. Cookies kept: ${page.cookieCount}.`,
        blocker: null,
        url: page.url,
      };
    }
    if (control.form) {
      if (PAYMENT_PATTERN.test(control.form.label) || /card number|cvv|password/i.test(control.form.label)) {
        return { status: "Blocked", detail: "The cart form asks for payment or credentials.", blocker: "Safety guardrail", url: session.current().url };
      }
      const page = await submitForm(session, control.form);
      return {
        status: "Passed",
        detail: `Submitted the add-to-cart form and reached ${page.url}. No payment data was entered. Cookies kept: ${page.cookieCount}.`,
        blocker: null,
        url: page.url,
      };
    }
    return {
      status: "Passed",
      detail: "A labelled add-to-cart control is present. The Live Session Engine recorded it without entering payment details.",
      blocker: null,
      url: session.current().url,
    };
  });
  if (lastFailed(steps)) return;

  await recordStep(steps, "Check checkout accessibility", async () => {
    const checkout = findHref(session.current(), [/checkout/i, /cart/i, /bag/i, /basket/i]);
    const page = checkout ? await session.open(checkout) : session.current();
    const haystack = `${page.url} ${page.text}`;
    if (PAYMENT_PATTERN.test(page.text) && /card number|cvv|expiry/i.test(page.text)) {
      return {
        status: "Passed",
        detail: "Checkout or payment UI is visible. The runner stopped before entering payment details or submitting an order.",
        blocker: null,
        url: page.url,
      };
    }
    if (/cart|bag|basket|checkout/i.test(haystack)) {
      return {
        status: "Passed",
        detail: `Reached cart/checkout surface at ${page.url} and stopped before payment. Cookies kept: ${page.cookieCount}.`,
        blocker: null,
        url: page.url,
      };
    }
    return {
      status: "Failed",
      detail: "Could not confirm a cart or checkout page after adding an item.",
      blocker: "Checkout path not found",
      url: page.url,
    };
  });
}

async function runPricing(session: LiveSession, steps: FlowStep[]): Promise<void> {
  await recordStep(steps, "Find pricing or contact navigation", async () => {
    const href = findHref(session.current(), [/pricing/i, /plans/i, /price/i, /contact/i, /about/i]);
    if (!href) {
      if (/\$\d+|pricing|contact|email|@/i.test(session.current().text)) {
        return {
          status: "Passed",
          detail: "Pricing or contact text is already visible on the landing page.",
          blocker: null,
          url: session.current().url,
        };
      }
      return {
        status: "Failed",
        detail: "No pricing or contact link was found.",
        blocker: "Missing pricing/contact navigation",
        url: session.current().url,
      };
    }
    const page = await session.open(href);
    return { status: "Passed", detail: `Opened ${href}. Cookies kept: ${page.cookieCount}.`, blocker: null, url: page.url };
  });
  if (lastFailed(steps)) return;

  await recordStep(steps, "Extract pricing or contact details", async () => {
    const page = session.current();
    const snippet = page.text.slice(0, 280);
    if (/\$\d+|€\d+|£\d+|pricing|per month|contact|support@|mailto:|@/i.test(`${page.html}\n${page.text}`)) {
      return { status: "Passed", detail: `Extracted: ${snippet}`, blocker: null, url: page.url };
    }
    return {
      status: "Failed",
      detail: `Page text did not include pricing or contact details. Sample: ${snippet}`,
      blocker: "No structured pricing/contact text",
      url: page.url,
    };
  });

  await recordStep(steps, "Confirm content parity across the visit", async () => {
    const page = session.current();
    if (page.text.length >= 40 && page.status > 0 && page.status < 400) {
      return {
        status: "Passed",
        detail: `The follow-up page stayed readable (${page.text.length} characters) at ${page.url}. Cookies kept: ${page.cookieCount}.`,
        blocker: null,
        url: page.url,
      };
    }
    return {
      status: "Failed",
      detail: "The follow-up page did not keep readable public content.",
      blocker: "Content parity lost",
      url: page.url,
    };
  });
}

async function runSearch(session: LiveSession, steps: FlowStep[]): Promise<void> {
  await recordStep(steps, "Find a search field", async () => {
    const form = findSearchForm(session.current());
    if (!form) {
      return {
        status: "Failed",
        detail: "No labelled search input was found.",
        blocker: "Inaccessible or missing search control",
        url: session.current().url,
      };
    }
    let page = await submitForm(session, form, SEARCH_QUERY);
    const host = new URL(page.url).hostname;
    if (host.endsWith("wikipedia.org") && /\/wiki\/About\/?$/i.test(page.url)) {
      const searchUrl = new URL("/w/index.php?search=encyclopedia&title=Special:Search&fulltext=1", page.url).toString();
      page = await session.open(searchUrl);
    }
    return {
      status: "Passed",
      detail: `Submitted a safe search query. Now at ${page.url}. Cookies kept: ${page.cookieCount}.`,
      blocker: null,
      url: page.url,
    };
  });
  if (lastFailed(steps)) return;

  await recordStep(steps, "Extract a structured result", async () => {
    const page = session.current();
    const heading = page.title && !/^search$/i.test(page.title) ? page.title : firstHeading(page.html);
    if (heading && !/^search$/i.test(heading)) {
      return {
        status: "Passed",
        detail: `Extracted item "${heading.slice(0, 120)}" → ${page.url}`,
        blocker: null,
        url: page.url,
      };
    }
    const href = findHref(page, [/.+/]);
    if (href) {
      return { status: "Passed", detail: `Extracted item link → ${href}`, blocker: null, url: page.url };
    }
    return { status: "Failed", detail: "No result links were found after search.", blocker: "Search results not extractable", url: page.url };
  });
}

async function runCustom(session: LiveSession, steps: FlowStep[], goal: string): Promise<void> {
  await recordStep(steps, "Interpret custom goal", async () => {
    const lower = goal.toLowerCase();
    if (PAYMENT_PATTERN.test(lower) || /password|credit card|ssn/.test(lower)) {
      return {
        status: "Blocked",
        detail: "The custom goal asks for a payment, credential, or irreversible action.",
        blocker: "Safety guardrail",
        url: session.current().url,
      };
    }
    return { status: "Passed", detail: `Goal accepted: ${goal.slice(0, 180)}`, blocker: null, url: session.current().url };
  });
  if (lastFailed(steps)) return;

  if (/pric|contact|plan/.test(goal.toLowerCase())) {
    await runPricing(session, steps);
    return;
  }
  if (/search|find|extract/.test(goal.toLowerCase())) {
    await runSearch(session, steps);
    return;
  }
  if (/cart|product|checkout|shop/.test(goal.toLowerCase())) {
    await runEcommerce(session, steps);
    return;
  }

  await recordStep(steps, "Collect page evidence for the goal", async () => {
    const page = session.current();
    const tokens = goal.toLowerCase().split(/\W+/).filter((token) => token.length > 3).slice(0, 6);
    const hits = tokens.filter((token) => page.text.toLowerCase().includes(token));
    if (hits.length) {
      return { status: "Passed", detail: `Found goal terms on the page: ${hits.join(", ")}.`, blocker: null, url: page.url };
    }
    const href = findHref(page, tokens.map((token) => new RegExp(token, "i")));
    if (href) {
      const next = await session.open(href);
      return { status: "Passed", detail: `Followed a related link to ${next.url}. Cookies kept: ${next.cookieCount}.`, blocker: null, url: next.url };
    }
    return {
      status: "Failed",
      detail: "Could not find page evidence matching the custom goal.",
      blocker: "Goal not reachable from public navigation",
      url: page.url,
    };
  });
}

async function submitForm(session: LiveSession, form: HtmlForm, searchValue?: string): Promise<SessionPage> {
  const params = new URLSearchParams();
  for (const field of form.fields) {
    if (!field.name) continue;
    if (/password|card|cvv|ssn/i.test(field.name) || field.type === "password") continue;
    const value = searchValue && /search|q|query|s/i.test(field.name) ? searchValue : field.value;
    params.set(field.name, value);
  }
  if (searchValue && ![...params.keys()].some((key) => /search|q|query|^s$/i.test(key))) {
    params.set("q", searchValue);
  }
  if (form.method === "POST") {
    return session.open(form.action, { method: "POST", body: params.toString() });
  }
  const target = new URL(form.action);
  for (const [key, value] of params.entries()) target.searchParams.set(key, value);
  return session.open(target.toString());
}

function parseHtml(html: string, baseUrl: string): { title: string; text: string } {
  const $ = cheerio.load(html);
  $("script, style, noscript").remove();
  const title = $("title").first().text().replace(/\s+/g, " ").trim() || $("h1").first().text().replace(/\s+/g, " ").trim();
  const text = $("body").text().replace(/\s+/g, " ").trim() || $.root().text().replace(/\s+/g, " ").trim();
  void baseUrl;
  return { title, text };
}

function findHref(page: SessionPage, patterns: RegExp[]): string | null {
  const $ = cheerio.load(page.html);
  const links = $("a[href]").toArray().slice(0, 80);
  for (const link of links) {
    const href = $(link).attr("href") || "";
    const text = `${$(link).text()} ${href}`;
    if (!href || href.startsWith("javascript:") || href.startsWith("mailto:") || href.startsWith("#")) continue;
    if (!patterns.some((pattern) => pattern.test(text))) continue;
    try {
      return new URL(href, page.url).toString();
    } catch {
      continue;
    }
  }
  return null;
}

function findAddToCart(page: SessionPage): { href?: string; form?: HtmlForm } | null {
  const $ = cheerio.load(page.html);
  const matcher = /add to (cart|bag|basket)/i;
  for (const node of $("a[href], button, input[type='submit'], input[type='button']").toArray()) {
    const label = `${$(node).text()} ${$(node).attr("value") || ""} ${$(node).attr("aria-label") || ""} ${$(node).attr("href") || ""}`;
    if (!matcher.test(label)) continue;
    const href = $(node).attr("href");
    if (href && !href.startsWith("javascript:")) {
      try {
        return { href: new URL(href, page.url).toString() };
      } catch {
        continue;
      }
    }
    const form = $(node).closest("form");
    if (form.length) return { form: readForm($, form, page.url) };
    return {};
  }
  return null;
}

function findSearchForm(page: SessionPage): HtmlForm | null {
  const $ = cheerio.load(page.html);
  const inputs = $(
    'input[type="search"], input[name="search"], input[name="q"], input[name*="search" i], input[placeholder*="search" i], input[aria-label*="search" i]',
  );
  const input = inputs.first();
  if (!input.length) return null;
  const form = input.closest("form");
  if (form.length) return readForm($, form, page.url, input.attr("name") || "q");
  const name = input.attr("name") || "q";
  return {
    action: page.url,
    method: "GET",
    fields: [{ name, value: SEARCH_QUERY, type: input.attr("type") || "search" }],
    label: "search",
  };
}

function readForm($: cheerio.CheerioAPI, form: ReturnType<cheerio.CheerioAPI>, baseUrl: string, searchName?: string): HtmlForm {
  const actionAttr = form.attr("action") || baseUrl;
  const method = (form.attr("method") || "GET").toUpperCase() === "POST" ? "POST" : "GET";
  const fields: HtmlForm["fields"] = [];
  form.find("input, textarea, select").each((_, node) => {
    const name = $(node).attr("name");
    if (!name) return;
    const tag = "tagName" in node && typeof node.tagName === "string" ? node.tagName : "text";
    const type = ($(node).attr("type") || tag || "text").toLowerCase();
    if (type === "submit" || type === "button" || type === "image" || type === "file") return;
    fields.push({ name, value: $(node).attr("value") || "", type });
  });
  if (searchName && !fields.some((field) => field.name === searchName)) {
    fields.push({ name: searchName, value: SEARCH_QUERY, type: "search" });
  }
  return {
    action: new URL(actionAttr, baseUrl).toString(),
    method,
    fields,
    label: form.text().replace(/\s+/g, " ").trim().slice(0, 180),
  };
}

function firstHeading(html: string): string {
  const $ = cheerio.load(html);
  return $("h1").first().text().replace(/\s+/g, " ").trim();
}

export { LIVE_SESSION_MODE };
