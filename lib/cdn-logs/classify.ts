import type { AgentGroup, ClassifiedAgent } from "@/lib/cdn-logs/types";

const RULES: Array<{ pattern: RegExp; group: AgentGroup; name: string; company: string | null; scanAgentId: string | null }> = [
  { pattern: /chatgpt-user/i, group: "ai_assistant", name: "ChatGPT-User", company: "OpenAI", scanAgentId: "chatgpt-user" },
  { pattern: /oai-searchbot/i, group: "ai_search", name: "OAI-SearchBot", company: "OpenAI", scanAgentId: "oai-searchbot" },
  { pattern: /gptbot/i, group: "ai_training", name: "GPTBot", company: "OpenAI", scanAgentId: "gptbot" },
  { pattern: /claude-searchbot/i, group: "ai_search", name: "Claude-SearchBot", company: "Anthropic", scanAgentId: "claude-searchbot" },
  { pattern: /claude-user/i, group: "ai_assistant", name: "Claude-User", company: "Anthropic", scanAgentId: "claude-user" },
  { pattern: /claude-agent/i, group: "ai_assistant", name: "Claude-Agent", company: "Anthropic", scanAgentId: "claude-agent" },
  { pattern: /claudebot/i, group: "ai_training", name: "ClaudeBot", company: "Anthropic", scanAgentId: "claudebot" },
  { pattern: /perplexity-user/i, group: "ai_assistant", name: "Perplexity-User", company: "Perplexity", scanAgentId: "perplexity-user" },
  { pattern: /perplexitybot|perplexity/i, group: "ai_search", name: "PerplexityBot", company: "Perplexity", scanAgentId: "perplexitybot" },
  { pattern: /google-agent/i, group: "ai_assistant", name: "Google-Agent", company: "Google", scanAgentId: "google-agent" },
  { pattern: /googlebot/i, group: "search_engine", name: "Googlebot", company: "Google", scanAgentId: "googlebot" },
  { pattern: /bingbot/i, group: "search_engine", name: "Bingbot", company: "Microsoft", scanAgentId: "bingbot" },
  { pattern: /applebot/i, group: "search_engine", name: "Applebot", company: "Apple", scanAgentId: "applebot" },
  { pattern: /meta-externalfetcher/i, group: "ai_assistant", name: "Meta-ExternalFetcher", company: "Meta", scanAgentId: "meta-externalfetcher" },
  { pattern: /meta-webindexer/i, group: "ai_search", name: "meta-webindexer", company: "Meta", scanAgentId: null },
  { pattern: /meta-externalagent/i, group: "ai_training", name: "Meta-ExternalAgent", company: "Meta", scanAgentId: "meta-externalagent" },
  { pattern: /mistralai-user/i, group: "ai_assistant", name: "MistralAI-User", company: "Mistral", scanAgentId: "mistralai-user" },
  { pattern: /ccbot/i, group: "ai_training", name: "CCBot", company: "Common Crawl", scanAgentId: "ccbot" },
  { pattern: /bytespider/i, group: "ai_training", name: "Bytespider", company: "ByteDance", scanAgentId: "bytespider" },
  { pattern: /cogbot/i, group: "other_bot", name: "CogBot", company: "Cognition", scanAgentId: null },
  { pattern: /dotbot/i, group: "seo_bot", name: "DotBot", company: "Moz", scanAgentId: null },
  { pattern: /semrush/i, group: "seo_bot", name: "SemrushBot", company: "Semrush", scanAgentId: null },
  { pattern: /bestlinks/i, group: "seo_bot", name: "BestLinksBacklinkMonitor", company: null, scanAgentId: null },
  { pattern: /facebookexternalhit/i, group: "other_bot", name: "facebookexternalhit", company: "Meta", scanAgentId: null },
  { pattern: /keenablebot|shapbot|trendiction|booabot|photon\//i, group: "other_bot", name: "other-bot", company: null, scanAgentId: null },
  { pattern: /python-requests|curl\/|go-http-client|scrapy/i, group: "script", name: "script", company: null, scanAgentId: null },
];

export function classifyUserAgent(userAgent: string): ClassifiedAgent {
  const ua = userAgent.trim();
  if (!ua) return { group: "empty", name: "(empty)", company: null, scanAgentId: null };
  for (const rule of RULES) {
    if (rule.pattern.test(ua)) {
      const name = rule.name === "other-bot" ? namedOtherBot(ua) : rule.name;
      return { group: rule.group, name, company: rule.company, scanAgentId: rule.scanAgentId };
    }
  }
  if (isSpoofedBrowser(ua)) {
    return { group: "spoofed_browser", name: "spoofed/old UA", company: null, scanAgentId: null };
  }
  if (/mozilla\/5\.0/i.test(ua)) {
    return { group: "normal_browser", name: "browser", company: null, scanAgentId: "headless-browser" };
  }
  return { group: "other_bot", name: ua.slice(0, 40) || "other-bot", company: null, scanAgentId: null };
}

function namedOtherBot(ua: string): string {
  const match = ua.match(/(KeenableBot|ShapBot|trendictionbot|BooaBot|Photon)/i);
  return match?.[1] ?? "other-bot";
}

function isSpoofedBrowser(ua: string): boolean {
  const u = ua.toLowerCase();
  if (/mozilla\/5\.[149]/.test(u) || u.includes("wine") || u.includes("virtualbox")) return true;
  if (/chrome\/\d+\.\d+\.\d+$/.test(u) || /chrome\/\d+\.\d+ safari/.test(u)) return true;
  if (/chrome\/(3[0-9]|4[0-9]|5[0-9]|6[0-9]|7[0-9])\./.test(u) || /firefox\/(3|4|5|6)\d/.test(u) || u.includes("opr/")) return true;
  if (u.trim() === "mozilla/5.0 (windows nt 10.0; win64; x64) applewebkit/537.36 (khtml, like gecko)") return true;
  return false;
}

export function pathKind(path: string): string {
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    decoded = path;
  }
  const q = decoded.toLowerCase();
  if (q.includes(" https://") || (path.toLowerCase().includes("%20") && q.includes("w,"))) {
    return "malformed";
  }
  if (q.startsWith("/wp-content") || /\.(jpg|jpeg|png|gif|webp|css|js|svg|ico|woff2?)(\?|$)/.test(q)) return "asset";
  if (q.startsWith("/robots.txt") || q.includes("sitemap") || q.startsWith("/llms")) return "discovery";
  return "page";
}
