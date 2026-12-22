import * as cheerio from "cheerio";
import type { HtmlSignals } from "@/lib/types";

const CHALLENGE_PATTERNS = [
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
  if (status === 401) reasons.push("HTTP 401 unauthorized");
  if (status === 403) reasons.push("HTTP 403 forbidden");
  if (status === 429) reasons.push("HTTP 429 rate limited");
  if (status === 503) reasons.push("HTTP 503 unavailable");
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

  $("script, style, noscript, svg, template").remove();
  const text = $("body").text().replace(/\s+/g, " ").trim();
  const textLength = text.length;
  const htmlLength = html.length;
  const textDensity = htmlLength ? textLength / htmlLength : 0;
  const rootShell = /id=["'](__next|root|app|__nuxt)["']/.test(html) && textLength < 280;
  const jsShell = (textLength < 200 && scriptCount >= 3) || (textDensity < 0.015 && scriptCount >= 2) || rootShell;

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
  };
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

export function analyzeLlmsTxt(body: string): { structured: boolean; hasTitle: boolean; linkCount: number } {
  const hasTitle = /^\s*#\s+\S+/m.test(body);
  const linkCount = (body.match(/\[[^\]]+\]\([^)]+\)/g) || []).length;
  const hasSection = /^\s*##\s+\S+/m.test(body);
  const structured = hasTitle && (linkCount > 0 || hasSection || body.includes(">"));
  return { structured, hasTitle, linkCount };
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
