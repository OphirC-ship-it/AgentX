import * as cheerio from "cheerio";
import { looksLikeJson } from "@/lib/html";
import { isMarkdownNative, type ProbeResponse } from "@/lib/probe-diff";
import { safeFetchOptional, type SafeFetchResult } from "@/lib/safe-fetch";
import { mapPool } from "@/lib/ua-probe";
import type { AgentDiscovery } from "@/lib/types";

const DISCOVERY_TIMEOUT_MS = 3500;
const LINK_RELS = ["mcp", "service-desc", "describedby", "api-catalog"];

export type DiscoveryFetch = {
  url: string;
  result: SafeFetchResult | null;
  via: string;
};

export function parseLinkHeader(value: string | null | undefined): Array<{ href: string; rel: string }> {
  if (!value) return [];
  return value
    .split(/,(?=\s*<)/)
    .map((part) => {
      const href = part.match(/<([^>]+)>/)?.[1]?.trim();
      const rel = part.match(/rel\s*=\s*"?([^";,]+)"?/i)?.[1]?.trim().toLowerCase();
      return href && rel ? { href, rel } : null;
    })
    .filter((item): item is { href: string; rel: string } => Boolean(item));
}

export function htmlDiscoveryHints(html: string, baseUrl: string): {
  markdownAlternates: string[];
  htmlHints: string[];
} {
  if (!html) return { markdownAlternates: [], htmlHints: [] };
  const $ = cheerio.load(html);
  const markdownAlternates: string[] = [];
  const htmlHints: string[] = [];

  $("link[rel]").each((_, el) => {
    const rel = ($(el).attr("rel") || "").toLowerCase();
    const type = ($(el).attr("type") || "").toLowerCase();
    const href = resolveHref($(el).attr("href"), baseUrl);
    if (!href) return;
    if (rel.includes("alternate") && (type.includes("markdown") || href.toLowerCase().endsWith(".md"))) {
      markdownAlternates.push(href);
    }
    if (LINK_RELS.some((item) => rel.includes(item)) || /mcp|agent\.json|ai-plugin|api-catalog/i.test(href)) {
      htmlHints.push(`${rel || "link"} ${href}`);
    }
  });

  $("meta[name], meta[property]").each((_, el) => {
    const name = ($(el).attr("name") || $(el).attr("property") || "").toLowerCase();
    const content = $(el).attr("content") || "";
    if (/mcp|agent|markdown|ai-plugin/i.test(`${name} ${content}`)) {
      htmlHints.push(`${name}: ${content}`.slice(0, 180));
    }
  });

  return {
    markdownAlternates: [...new Set(markdownAlternates)].slice(0, 4),
    htmlHints: [...new Set(htmlHints)].slice(0, 8),
  };
}

export function buildAgentDiscovery(input: {
  origin: string;
  homepage: ProbeResponse;
  markdownResponse: ProbeResponse | null;
  llmsTxt?: { present: boolean; status: number | null };
  llmsFullTxt?: { present: boolean; status: number | null };
  fetches: DiscoveryFetch[];
}): AgentDiscovery {
  const hints = htmlDiscoveryHints(input.homepage.body, input.homepage.finalUrl || input.origin);
  const linkHeaders = parseLinkHeader(input.homepage.headers.link).map((item) => `${item.rel} ${item.href}`);
  const markdownNegotiation = {
    requested: true,
    contentType: input.markdownResponse?.headers["content-type"] ?? null,
    markdownTokens: input.markdownResponse?.headers["x-markdown-tokens"] ?? null,
    redirectedToMarkdown: Boolean(
      input.markdownResponse &&
        (isMarkdownNative(input.markdownResponse) ||
          pathnameEndsWithMd(input.markdownResponse.finalUrl)),
    ),
    finalUrl: input.markdownResponse?.finalUrl ?? null,
    servedMarkdown: isMarkdownNative(input.markdownResponse),
  };

  const markdownAlternates: AgentDiscovery["markdownAlternates"] = [
    ...hints.markdownAlternates.map((href) => {
      const hit = input.fetches.find((item) => item.url === href);
      return {
        source: "html-alternate",
        href,
        present: isPresent(hit?.result ?? null, "markdown-alternate"),
        status: hit?.result?.status ?? null,
      };
    }),
    ...["/index.md", "/llms.txt", "/llms-full.txt"].map((path) => {
      const href = `${input.origin}${path}`;
      const hit = input.fetches.find((item) => item.url === href || item.url.endsWith(path));
      const present =
        path === "/llms.txt"
          ? Boolean(input.llmsTxt?.present)
          : path === "/llms-full.txt"
            ? Boolean(input.llmsFullTxt?.present)
            : isPresent(hit?.result ?? null, "index-md");
      return {
        source: path,
        href,
        present,
        status: hit?.result?.status ?? (path === "/llms.txt" ? input.llmsTxt?.status ?? null : path === "/llms-full.txt" ? input.llmsFullTxt?.status ?? null : null),
      };
    }),
  ];

  const mcpEndpoints = input.fetches
    .filter((item) => item.via !== "markdown-alternate" && item.via !== "index-md")
    .map((item) => ({
      url: item.url,
      present: isPresent(item.result, item.via),
      status: item.result?.status ?? null,
      contentType: item.result?.headers["content-type"] ?? null,
      via: item.via,
    }));

  for (const link of parseLinkHeader(input.homepage.headers.link)) {
    if (!LINK_RELS.includes(link.rel)) continue;
    const href = resolveHref(link.href, input.origin) || link.href;
    if (mcpEndpoints.some((item) => item.url === href)) continue;
    mcpEndpoints.push({
      url: href,
      present: true,
      status: null,
      contentType: null,
      via: `link:${link.rel}`,
    });
  }

  const redirectedToAgentSurface = Boolean(
    markdownNegotiation.redirectedToMarkdown ||
      markdownAlternates.some((item) => item.present && item.href.toLowerCase().includes(".md")) ||
      mcpEndpoints.some((item) => item.present),
  );

  return {
    markdownNegotiation,
    markdownAlternates,
    mcpEndpoints,
    linkHeaders,
    htmlHints: hints.htmlHints,
    redirectedToAgentSurface,
  };
}

export async function probeAgentDiscovery(input: {
  origin: string;
  homepage: SafeFetchResult;
  markdownResponse: SafeFetchResult | null;
  existing: {
    mcp: SafeFetchResult | null;
    plugin: SafeFetchResult | null;
    agentJson: SafeFetchResult | null;
    llmsTxt: SafeFetchResult | null;
    llmsFullTxt: SafeFetchResult | null;
  };
}): Promise<AgentDiscovery> {
  const hints = htmlDiscoveryHints(input.homepage.body, input.homepage.finalUrl);
  const extraUrls = [
    { url: `${input.origin}/.well-known/mcp.json`, via: "well-known-mcp-json" },
    { url: `${input.origin}/mcp`, via: "mcp-path" },
    { url: `${input.origin}/.well-known/api-catalog`, via: "well-known-api-catalog" },
    { url: `${input.origin}/index.md`, via: "index-md" },
    ...hints.markdownAlternates.map((url) => ({ url, via: "markdown-alternate" })),
  ];

  const extras = await mapPool(extraUrls, 3, async (item) => {
    if (item.via === "mcp-path") {
      const head = await safeFetchOptional(item.url, { method: "HEAD", timeoutMs: DISCOVERY_TIMEOUT_MS, maxBytes: 8_000 });
      if (head && head.status !== 405 && head.status !== 501) {
        return { ...item, result: head };
      }
    }
    const result = await safeFetchOptional(item.url, {
      timeoutMs: DISCOVERY_TIMEOUT_MS,
      maxBytes: 80_000,
      truncate: true,
      accept: item.via.includes("md") || item.via.includes("markdown")
        ? "text/markdown,text/plain,*/*"
        : "application/json,text/plain,*/*",
    });
    return { ...item, result };
  });

  return buildAgentDiscovery({
    origin: input.origin,
    homepage: input.homepage,
    markdownResponse: input.markdownResponse,
    llmsTxt: {
      present: Boolean(input.existing.llmsTxt && input.existing.llmsTxt.status >= 200 && input.existing.llmsTxt.status < 300 && input.existing.llmsTxt.body.trim()),
      status: input.existing.llmsTxt?.status ?? null,
    },
    llmsFullTxt: {
      present: Boolean(
        input.existing.llmsFullTxt &&
          input.existing.llmsFullTxt.status >= 200 &&
          input.existing.llmsFullTxt.status < 300 &&
          input.existing.llmsFullTxt.body.trim(),
      ),
      status: input.existing.llmsFullTxt?.status ?? null,
    },
    fetches: [
      { url: `${input.origin}/.well-known/mcp`, result: input.existing.mcp, via: "well-known-mcp" },
      { url: `${input.origin}/.well-known/ai-plugin.json`, result: input.existing.plugin, via: "well-known-ai-plugin" },
      { url: `${input.origin}/.well-known/agent.json`, result: input.existing.agentJson, via: "well-known-agent-json" },
      ...extras,
    ],
  });
}

export function discoveryDetected(discovery: AgentDiscovery): boolean {
  return Boolean(
    discovery.markdownNegotiation.servedMarkdown ||
      discovery.markdownAlternates.some((item) => item.present) ||
      discovery.mcpEndpoints.some((item) => item.present) ||
      discovery.linkHeaders.length ||
      discovery.htmlHints.length,
  );
}

function isPresent(result: SafeFetchResult | null, via = ""): boolean {
  if (!result || result.status < 200 || result.status >= 300) return false;
  const type = result.headers["content-type"] || "";
  if (via.includes("json") || via.includes("mcp") || via.includes("catalog") || via.includes("plugin") || via.includes("agent")) {
    return looksLikeJson(result.body) || /json/i.test(type) || /mcp|jsonrpc|"tools"/i.test(result.body.slice(0, 2000));
  }
  if (via.includes("md") || via.includes("markdown")) {
    return Boolean(result.body.trim()) && !/<html|<body/i.test(result.body.slice(0, 200));
  }
  return Boolean(result.body.trim());
}

function pathnameEndsWithMd(url: string): boolean {
  try {
    return new URL(url).pathname.toLowerCase().endsWith(".md");
  } catch {
    return false;
  }
}

function resolveHref(href: string | undefined, baseUrl: string): string | null {
  if (!href) return null;
  try {
    return new URL(href, baseUrl).toString();
  } catch {
    return null;
  }
}
