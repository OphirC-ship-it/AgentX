import * as cheerio from "cheerio";
import { JOURNEY_MAX_LINKS } from "@/lib/browser-profile";
import { detectChallenge } from "@/lib/html";
import { safeFetch, type SafeFetchResult } from "@/lib/safe-fetch";
import { assertSafeUrl } from "@/lib/ssrf";
import type { AgentJourney, JourneyForm, JourneyProgress, JourneyStep } from "@/lib/types";

export type PageLink = {
  href: string;
  text: string;
  source: "nav" | "body";
};

export type PageModel = {
  title: string | null;
  textLength: number;
  jsShell: boolean;
  links: PageLink[];
  buttons: string[];
  ctas: string[];
  forms: JourneyForm[];
  loginWall: boolean;
};

export type BrowserFetch = (url: string, cookieHeader?: string) => Promise<SafeFetchResult>;

const SKIP_LINK = /^(mailto:|tel:|javascript:|sms:|#)/i;
const SKIP_PATH = /\/(logout|sign-?out|log-?out|wp-admin|cart\/add|checkout\/pay)(\/|$)/i;
const FILE_EXT = /\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4|mp3|css|js|xml|json)(\?|$)/i;
const LOGIN_PATTERN = /\b(sign in|log in|login|password|התחבר|כניסה)\b/i;
const CTA_PATTERN =
  /\b(add to cart|add to basket|add to bag|buy now|book|submit|next|contact|get started|request|checkout|הוסף לעגלה|קנה|הזמן|שלח|צור קשר|המשך)\b/i;
const PRODUCT_DETAIL = /\/(product|products|item|sku|catalogue)\/[^/]+_\d+|\/(product|products|item)\/[^/]+/i;
const WAF_PATTERN = /perimeterx|_pxcaptcha|px-captcha|akamai.?bot.?manager|captcha|access denied|bot detection|cf-challenge|challenge-platform/i;

const LINK_BUCKETS: Array<{ id: string; pattern: RegExp }> = [
  { id: "catalog", pattern: /product|catalog|shop|store|service|collection|menu|מוצר|חנות|שירות/i },
  { id: "pricing", pattern: /pric|plan|package|cost|מחיר|מסלול|חבילה/i },
  { id: "convert", pattern: /contact|lead|cart|checkout|book|demo|quote|appointment|צור.?קשר|עגלה|הזמן/i },
];

export class CookieJar {
  private cookies = new Map<string, string>();

  absorb(setCookies: string[] | undefined): void {
    for (const raw of setCookies ?? []) {
      const pair = raw.split(";")[0] ?? "";
      const eq = pair.indexOf("=");
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (name) this.cookies.set(name, value);
    }
  }

  header(): string | undefined {
    if (!this.cookies.size) return undefined;
    return [...this.cookies.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
  }
}

export function extractPageModel(html: string, baseUrl: string): PageModel {
  const $ = cheerio.load(html);
  const links: PageLink[] = [];
  $("a[href]").each((_, el) => {
    const href = ($(el).attr("href") || "").trim();
    const text = $(el).text().replace(/\s+/g, " ").trim();
    if (!href) return;
    const source = $(el).closest("nav, header, [role='navigation']").length ? "nav" : "body";
    links.push({ href, text, source });
  });

  const buttons: string[] = [];
  $("button, [role='button'], input[type='submit'], input[type='button']").each((_, el) => {
    const node = $(el);
    const text = (node.text() || node.attr("value") || node.attr("aria-label") || "").replace(/\s+/g, " ").trim();
    if (text) buttons.push(text.slice(0, 80));
  });

  const ctas = [...new Set([...buttons, ...links.map((link) => link.text)].filter((text) => CTA_PATTERN.test(text)))].slice(0, 12);

  const forms: JourneyForm[] = [];
  $("form").each((_, el) => {
    const form = $(el);
    const fields: string[] = [];
    let labeledFields = 0;
    form.find("input, textarea, select").each((__, field) => {
      const node = $(field);
      const type = (node.attr("type") || field.tagName || "text").toLowerCase();
      if (type === "hidden" || type === "submit" || type === "button") return;
      const name = node.attr("name") || node.attr("id") || type;
      fields.push(name);
      const id = node.attr("id");
      if (node.attr("aria-label") || node.attr("placeholder") || (id && $(`label[for="${id}"]`).length) || node.closest("label").length) {
        labeledFields += 1;
      }
    });
    if (!fields.length) return;
    forms.push({
      action: form.attr("action") || null,
      method: (form.attr("method") || "get").toLowerCase(),
      fields: fields.slice(0, 12),
      labeledFields,
    });
  });

  $("script, style, noscript, svg, template").remove();
  const text = $("body").text().replace(/\s+/g, " ").trim();
  const scriptCount = cheerio.load(html)("script").length;
  const textLength = text.length;
  const htmlLength = html.length;
  const textDensity = htmlLength ? textLength / htmlLength : 0;
  const rootShell = /id=["'](__next|root|app|__nuxt)["']/.test(html) && textLength < 280;
  const jsShell = (textLength < 200 && scriptCount >= 3) || (textDensity < 0.015 && scriptCount >= 2) || rootShell;
  const title = cheerio.load(html)("title").first().text().trim() || null;
  const loginWall = LOGIN_PATTERN.test(`${title || ""} ${text.slice(0, 400)}`) && forms.some((form) => form.fields.some((field) => /pass|email|user/i.test(field)));

  return {
    title,
    textLength,
    jsShell,
    links: resolveLinks(links, baseUrl),
    buttons: [...new Set(buttons)].slice(0, 16),
    ctas,
    forms: forms.slice(0, 8),
    loginWall,
  };
}

export function selectHighValueLinks(links: PageLink[], pageUrl: string, limit = 3): PageLink[] {
  const origin = safeOrigin(pageUrl);
  const homepage = normalizeUrl(pageUrl);
  const seen = new Set<string>([homepage]);
  const candidates: Array<PageLink & { score: number; bucket: string }> = [];

  for (const link of links) {
    const resolved = resolveHref(link.href, pageUrl);
    if (!resolved) continue;
    if (!origin || safeOrigin(resolved) !== origin) continue;
    if (SKIP_LINK.test(link.href) || FILE_EXT.test(resolved) || SKIP_PATH.test(resolved)) continue;
    const normalized = normalizeUrl(resolved);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    const haystack = `${link.text} ${resolved}`;
    const detail = PRODUCT_DETAIL.test(resolved);
    const bucket = detail
      ? "product-detail"
      : LINK_BUCKETS.find((item) => item.pattern.test(haystack))?.id ?? (link.source === "nav" ? "nav" : "other");
    let score = link.source === "nav" ? 4 : 1;
    if (bucket !== "other" && bucket !== "nav") score += 8;
    if (detail) score += 4;
    if (link.text.length > 1) score += 1;
    candidates.push({ ...link, href: resolved, score, bucket });
  }

  candidates.sort((a, b) => b.score - a.score);
  const picked: PageLink[] = [];
  const usedBuckets = new Set<string>();
  for (const candidate of candidates) {
    if (picked.length >= limit) break;
    if (candidate.bucket !== "other" && candidate.bucket !== "nav" && usedBuckets.has(candidate.bucket)) continue;
    picked.push({ href: candidate.href, text: candidate.text, source: candidate.source });
    usedBuckets.add(candidate.bucket);
  }
  for (const candidate of candidates) {
    if (picked.length >= limit) break;
    if (picked.some((item) => item.href === candidate.href)) continue;
    picked.push({ href: candidate.href, text: candidate.text, source: candidate.source });
  }
  return picked.slice(0, limit);
}

export function inspectFetchedPage(
  index: number,
  label: string,
  requestedUrl: string,
  result: SafeFetchResult | null,
): JourneyStep {
  if (!result) {
    return blockedStep(index, label, requestedUrl, "The page could not be fetched.");
  }
  const challengeReasons = detectChallenge(result.status, result.headers, result.body);
  const challengeSample = `${result.headers["cf-mitigated"] || ""} ${result.body.slice(0, 1800)}`;
  if (WAF_PATTERN.test(challengeSample) && (result.body.length < 20_000 || result.status === 403 || result.status === 429)) {
    challengeReasons.push("WAF or bot-wall markers");
  }
  const model = result.body ? extractPageModel(result.body, result.finalUrl) : emptyModel();
  const challenge = challengeReasons.length > 0 || result.status === 403 || result.status === 429;
  let progression: JourneyProgress = "ok";
  if (challenge || result.status >= 400 || result.status === 0) progression = "blocked";
  else if (model.jsShell || model.loginWall || (model.ctas.length === 0 && model.forms.length === 0 && index > 1)) progression = "friction";

  const path = pathOf(result.finalUrl || requestedUrl);
  const summary = summarizeStep({
    status: result.status,
    path,
    model,
    challenge,
    progression,
  });

  return {
    index,
    label,
    url: result.finalUrl || requestedUrl,
    path,
    status: result.status,
    latencyMs: result.latencyMs,
    title: model.title,
    textLength: model.textLength,
    jsShell: model.jsShell,
    challenge,
    challengeReasons: [...new Set(challengeReasons)].slice(0, 6),
    loginWall: model.loginWall,
    buttons: model.buttons,
    ctas: model.ctas,
    forms: model.forms,
    progression,
    summary,
    agentCanProgress: progression === "ok",
  };
}

export async function emulateBrowsingJourney(input: {
  startUrl: string;
  homepage?: SafeFetchResult | null;
  fetchPage?: BrowserFetch;
  maxLinks?: number;
}): Promise<AgentJourney> {
  const jar = new CookieJar();
  const fetchPage = input.fetchPage ?? defaultFetch;
  const startUrl = (await assertSafeUrl(input.startUrl)).toString();
  let homepage = input.homepage ?? null;
  if (!homepage) {
    homepage = await fetchPage(startUrl, jar.header());
  }
  jar.absorb(homepage.setCookies);

  const homeStep = inspectFetchedPage(1, "Homepage", startUrl, homepage);
  const model = homepage.body ? extractPageModel(homepage.body, homepage.finalUrl || startUrl) : emptyModel();
  const selected = selectHighValueLinks(model.links, homepage.finalUrl || startUrl, input.maxLinks ?? JOURNEY_MAX_LINKS);
  const steps: JourneyStep[] = [homeStep];

  for (const [offset, link] of selected.entries()) {
    try {
      await assertSafeUrl(link.href);
      const page = await fetchPage(link.href, jar.header());
      jar.absorb(page.setCookies);
      steps.push(inspectFetchedPage(offset + 2, friendlyLabel(link.text, link.href), link.href, page));
    } catch (error) {
      steps.push(
        blockedStep(
          offset + 2,
          friendlyLabel(link.text, link.href),
          link.href,
          error instanceof Error ? error.message : "The linked page could not be opened.",
        ),
      );
    }
  }

  const navigableCount = steps.filter((step) => step.progression !== "blocked").length;
  return {
    steps,
    navigableCount,
    totalSteps: steps.length,
    summary: steps.map((step) => `${step.label} (${step.status || "ERR"} · ${step.summary})`).join(" → "),
  };
}

export function pickBestLink(links: PageLink[], keywords: string[], pageUrl: string): PageLink | null {
  const origin = safeOrigin(pageUrl);
  let best: { link: PageLink; score: number } | null = null;
  for (const link of links) {
    const resolved = resolveHref(link.href, pageUrl);
    if (!resolved || (origin && safeOrigin(resolved) !== origin)) continue;
    if (SKIP_LINK.test(link.href) || FILE_EXT.test(resolved)) continue;
    if (normalizeUrl(resolved) === normalizeUrl(pageUrl)) continue;
    const haystack = `${link.text} ${resolved}`.toLowerCase();
    let score = keywords.reduce((sum, keyword) => (haystack.includes(keyword.toLowerCase()) ? sum + 3 : sum), 0);
    if (keywords.some((keyword) => /product|item|sku|מוצר|catalog|shop|חנות/.test(keyword.toLowerCase())) && PRODUCT_DETAIL.test(resolved)) {
      score += 8;
    }
    if (score <= 0) continue;
    if (link.source === "nav") score += 1;
    if (!best || score > best.score) best = { link: { ...link, href: resolved }, score };
  }
  return best?.link ?? null;
}

async function defaultFetch(url: string, cookieHeader?: string): Promise<SafeFetchResult> {
  return safeFetch(url, {
    timeoutMs: 5000,
    maxBytes: 800_000,
    truncate: true,
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
    headers: cookieHeader ? { Cookie: cookieHeader } : undefined,
  });
}

function resolveLinks(links: PageLink[], baseUrl: string): PageLink[] {
  const out: PageLink[] = [];
  for (const link of links) {
    const href = resolveHref(link.href, baseUrl);
    if (!href) continue;
    out.push({ ...link, href });
  }
  return out;
}

function resolveHref(href: string, baseUrl: string): string | null {
  try {
    return new URL(href, baseUrl).toString();
  } catch {
    return null;
  }
}

function normalizeUrl(value: string): string {
  try {
    const url = new URL(value);
    url.hash = "";
    if (url.pathname !== "/" && url.pathname.endsWith("/")) url.pathname = url.pathname.slice(0, -1);
    if (/\/index\.html?$/i.test(url.pathname)) url.pathname = url.pathname.replace(/\/index\.html?$/i, "") || "/";
    return url.toString();
  } catch {
    return value;
  }
}

function safeOrigin(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function friendlyLabel(text: string, href: string): string {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (trimmed) return trimmed.slice(0, 48);
  const path = pathOf(href);
  const slug = path
    .split("/")
    .filter(Boolean)
    .filter((part) => !/^index\.html?$/i.test(part))
    .pop();
  if (!slug) return path;
  return slug.replace(/[-_]\d+$/i, "").replace(/[-_]+/g, " ").slice(0, 48);
}

function pathOf(value: string): string {
  try {
    const url = new URL(value);
    return `${url.pathname}${url.search}` || "/";
  } catch {
    return value;
  }
}

function emptyModel(): PageModel {
  return { title: null, textLength: 0, jsShell: false, links: [], buttons: [], ctas: [], forms: [], loginWall: false };
}

function blockedStep(index: number, label: string, url: string, reason: string): JourneyStep {
  return {
    index,
    label,
    url,
    path: pathOf(url),
    status: 0,
    latencyMs: 0,
    title: null,
    textLength: 0,
    jsShell: false,
    challenge: false,
    challengeReasons: [],
    loginWall: false,
    buttons: [],
    ctas: [],
    forms: [],
    progression: "blocked",
    summary: reason,
    agentCanProgress: false,
  };
}

function summarizeStep(input: {
  status: number;
  path: string;
  model: PageModel;
  challenge: boolean;
  progression: JourneyProgress;
}): string {
  if (input.challenge) return "bot wall or challenge";
  if (input.status >= 400) return `HTTP ${input.status}`;
  if (input.model.loginWall) return "login wall";
  if (input.model.jsShell) return "JavaScript-only shell";
  const labeledForm = input.model.forms.find((form) => form.fields.length > 0);
  if (labeledForm) return `Form ready · ${labeledForm.fields.length} fields`;
  if (input.model.ctas.length) return `${input.model.ctas.length} CTAs found`;
  if (input.progression === "friction") return "readable, but few next-step actions";
  return `${input.model.textLength} chars readable`;
}
