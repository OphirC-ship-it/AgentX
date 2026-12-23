import * as cheerio from "cheerio";
import type { ActionabilitySignals, HtmlSignals } from "@/lib/types";

export const CHALLENGE_HTTP_STATUSES = [401, 403, 429, 503] as const;

export const JS_SHELL_TEXT_MAX = 200;
export const JS_SHELL_SCRIPT_MIN = 3;
export const JS_SHELL_DENSITY_MAX = 0.015;
export const JS_SHELL_DENSITY_SCRIPT_MIN = 2;
export const JS_SHELL_ROOT_TEXT_MAX = 280;

export const CHALLENGE_PATTERNS = [
  /just a moment/i,
  /cf-browser-verification/i,
  /attention required/i,
  /checking your browser/i,
  /verify you are human/i,
  /pardon our interruption/i,
  /enable javascript and cookies to continue/i,
  /request unsuccessful\. incapsula/i,
  /why have i been blocked/i,
];

export function detectChallenge(status: number, headers: Record<string, string>, body: string): string[] {
  const reasons: string[] = [];
  if (status === CHALLENGE_HTTP_STATUSES[0]) reasons.push("HTTP 401 unauthorized");
  if (status === CHALLENGE_HTTP_STATUSES[1]) reasons.push("HTTP 403 forbidden");
  if (status === CHALLENGE_HTTP_STATUSES[2]) reasons.push("HTTP 429 rate limited");
  if (status === CHALLENGE_HTTP_STATUSES[3]) reasons.push("HTTP 503 unavailable");
  if ((headers["cf-mitigated"] || "").toLowerCase() === "challenge") {
    reasons.push("Cloudflare cf-mitigated: challenge");
  }

  const title = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  const sample = `${title}\n${body.slice(0, 4000)}`;
  const interstitial = body.length < 20_000 || /just a moment|attention required|access denied|captcha/i.test(title);
  if (interstitial) {
    for (const pattern of CHALLENGE_PATTERNS) {
      if (pattern.test(sample)) {
        reasons.push(`Challenge page pattern: ${pattern.source}`);
        break;
      }
    }
    if (/captcha|verify you are human|bot detection/i.test(title)) {
      reasons.push("Challenge page title");
    }
  }
  return reasons;
}

export function analyzeHtml(html: string): HtmlSignals {
  const $ = cheerio.load(html);
  const scriptCount = $("script").length;
  const jsonLdCount = $('script[type="application/ld+json"]').length;
  const jsonLdTypes: string[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).text();
    try {
      collectJsonLdTypes(JSON.parse(raw), jsonLdTypes);
    } catch {
      jsonLdTypes.push("invalid-json");
    }
  });

  const openGraph: string[] = [];
  $('meta[property^="og:"]').each((_, el) => {
    const property = $(el).attr("property");
    if (property) openGraph.push(property);
  });

  const landmarks: string[] = [];
  for (const selector of ["header", "nav", "main", "footer", "article", "[role='main']", "[role='navigation']"]) {
    if ($(selector).length) landmarks.push(selector.replace("[role='", "").replace("']", ""));
  }

  const openApiHints: string[] = [];
  $("link[rel], a[href]").each((_, el) => {
    const href = ($(el).attr("href") || "").toLowerCase();
    const rel = ($(el).attr("rel") || "").toLowerCase();
    if (href.includes("openapi") || href.includes("swagger") || rel.includes("service-desc")) {
      openApiHints.push($(el).attr("href") || rel);
    }
  });

  let unlabeledControls = 0;
  $("button, a, input, select, textarea").each((_, el) => {
    const node = $(el);
    const tag = el.tagName.toLowerCase();
    const text = node.text().replace(/\s+/g, " ").trim();
    const aria = node.attr("aria-label") || node.attr("aria-labelledby") || node.attr("title");
    const alt = node.attr("alt");
    const placeholder = node.attr("placeholder");
    const id = node.attr("id");
    const labelled = Boolean(text || aria || alt || placeholder || (id && $(`label[for="${id}"]`).length));
    if (!labelled && tag !== "a") unlabeledControls += 1;
    if (!labelled && tag === "a" && !node.attr("href")) unlabeledControls += 1;
  });

  const images = $("img");
  let imagesMissingAlt = 0;
  images.each((_, el) => {
    if (!$(el).attr("alt")) imagesMissingAlt += 1;
  });

  const actionability = detectActionability($);

  $("script, style, noscript, svg, template").remove();
  const text = $("body").text().replace(/\s+/g, " ").trim();
  const textLength = text.length;
  const htmlLength = html.length;
  const textDensity = htmlLength ? textLength / htmlLength : 0;
  const rootShell = /id=["'](__next|root|app|__nuxt)["']/.test(html) && textLength < JS_SHELL_ROOT_TEXT_MAX;
  const jsShell =
    (textLength < JS_SHELL_TEXT_MAX && scriptCount >= JS_SHELL_SCRIPT_MIN) ||
    (textDensity < JS_SHELL_DENSITY_MAX && scriptCount >= JS_SHELL_DENSITY_SCRIPT_MIN) ||
    rootShell;

  return {
    title: $("title").first().text().trim() || null,
    metaDescription: $('meta[name="description"]').attr("content")?.trim() || null,
    textLength,
    htmlLength,
    textDensity: Number(textDensity.toFixed(4)),
    scriptCount,
    jsShell,
    landmarks: [...new Set(landmarks)],
    jsonLdCount,
    jsonLdTypes: [...new Set(jsonLdTypes)].slice(0, 12),
    openGraph: [...new Set(openGraph)],
    hasCanonical: $('link[rel="canonical"]').length > 0,
    lang: $("html").attr("lang") || null,
    h1Count: $("h1").length,
    linkCount: $("a[href]").length,
    imageCount: images.length,
    imagesMissingAlt,
    unlabeledControls,
    openApiHints: [...new Set(openApiHints)].slice(0, 8),
    apiDocHints: collectApiDocHints($),
    bookingLinks: collectBookingLinks($),
    webMcp: /webmcp|modelContext|navigator\.modelContext/i.test(html),
    actionability,
  };
}

function collectApiDocHints($: cheerio.CheerioAPI): string[] {
  const hints: string[] = [];
  $("a[href]").each((_, el) => {
    const href = ($(el).attr("href") || "").trim();
    const text = $(el).text().replace(/\s+/g, " ").trim();
    if (/\/(api|docs|developers|developer)(\/|$|\?)/i.test(href) || /\b(api docs|developer docs|openapi)\b/i.test(text)) {
      hints.push(href || text);
    }
  });
  return [...new Set(hints)].slice(0, 8);
}

function collectBookingLinks($: cheerio.CheerioAPI): string[] {
  const links: string[] = [];
  $("a[href]").each((_, el) => {
    const href = ($(el).attr("href") || "").trim();
    const text = $(el).text().replace(/\s+/g, " ").trim();
    if (/book|booking|reserve|appointment|schedule|test[\s-]?drive|נסיעת מבחן|קבע|הזמן תור/i.test(`${href} ${text}`)) {
      links.push(text || href);
    }
  });
  return [...new Set(links)].slice(0, 8);
}

export function detectActionability($: cheerio.CheerioAPI): ActionabilitySignals {
  const formCount = $("form").length;
  const inputCount = $("input, textarea, select").length;
  const submitCount = $("button[type='submit'], input[type='submit'], button:not([type])").length;
  const mailto = uniqueLinks($, "mailto:");
  const tel = uniqueLinks($, "tel:");
  return {
    formCount,
    inputCount,
    submitCount,
    mailto,
    tel,
    summary: actionabilitySummary({ formCount, inputCount, submitCount, mailto, tel }),
  };
}

export function actionabilitySummary(input: {
  formCount: number;
  inputCount: number;
  submitCount: number;
  mailto: string[];
  tel: string[];
}): string {
  if (input.formCount > 0) {
    return `Detected ${input.formCount} HTML form${input.formCount === 1 ? "" : "s"}, ${input.inputCount} input field${input.inputCount === 1 ? "" : "s"}, and ${input.submitCount} submit control${input.submitCount === 1 ? "" : "s"}.`;
  }
  if (input.mailto.length && input.tel.length) {
    return `No HTML lead/contact form detected — email link: ${input.mailto.join(", ")}; phone link: ${input.tel.join(", ")}.`;
  }
  if (input.mailto.length) {
    return `No HTML lead/contact form detected — email link only: ${input.mailto.join(", ")}.`;
  }
  if (input.tel.length) {
    return `No HTML lead/contact form detected — phone link only: ${input.tel.join(", ")}.`;
  }
  return "No HTML lead/contact form, email link, or phone link detected.";
}

function uniqueLinks($: cheerio.CheerioAPI, prefix: "mailto:" | "tel:"): string[] {
  const values: string[] = [];
  $(`a[href^="${prefix}"], a[href^="${prefix.toUpperCase()}"]`).each((_, el) => {
    const href = $(el).attr("href") || "";
    const value = decodeURIComponent(href.slice(prefix.length).split("?")[0] || "").trim();
    if (value) values.push(value);
  });
  return [...new Set(values)].slice(0, 8);
}

function collectJsonLdTypes(value: unknown, out: string[]): void {
  if (!value) return;
  if (Array.isArray(value)) {
    for (const item of value) collectJsonLdTypes(item, out);
    return;
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const type = record["@type"];
    if (typeof type === "string") out.push(type);
    if (Array.isArray(type)) {
      for (const item of type) if (typeof item === "string") out.push(item);
    }
    if (record["@graph"]) collectJsonLdTypes(record["@graph"], out);
  }
}

export function analyzeLlmsTxt(body: string): { structured: boolean; hasTitle: boolean; linkCount: number; actionHints: boolean } {
  const hasTitle = /^\s*#\s+\S+/m.test(body);
  const linkCount = (body.match(/\[[^\]]+\]\([^)]+\)/g) || []).length;
  const hasSection = /^\s*##\s+\S+/m.test(body);
  const structured = hasTitle && (linkCount > 0 || hasSection || body.includes(">"));
  const actionHints = /\b(book|buy|order|contact|schedule|checkout|api|mcp|openapi|action)\b/i.test(body);
  return { structured, hasTitle, linkCount, actionHints };
}

export function looksLikeJson(body: string): boolean {
  const trimmed = body.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return false;
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
}

export function looksLikeOpenApi(body: string): boolean {
  try {
    const parsed = JSON.parse(body) as Record<string, unknown>;
    return Boolean(parsed.openapi || parsed.swagger || parsed.paths);
  } catch {
    return /"openapi"\s*:|"swagger"\s*:/.test(body);
  }
}
