export type AgentDefinition = {
  id: string;
  name: string;
  vendor: string;
  userAgents: string[];
  kind: "crawler" | "user-fetch" | "browser";
};

export const AGENTS: AgentDefinition[] = [
  {
    id: "gptbot",
    name: "GPTBot",
    vendor: "OpenAI",
    userAgents: ["GPTBot"],
    kind: "crawler",
  },
  {
    id: "oai-searchbot",
    name: "OAI-SearchBot",
    vendor: "OpenAI",
    userAgents: ["OAI-SearchBot"],
    kind: "crawler",
  },
  {
    id: "chatgpt-user",
    name: "ChatGPT-User",
    vendor: "OpenAI",
    userAgents: ["ChatGPT-User"],
    kind: "user-fetch",
  },
  {
    id: "claudebot",
    name: "ClaudeBot",
    vendor: "Anthropic",
    userAgents: ["ClaudeBot"],
    kind: "crawler",
  },
  {
    id: "claude-user",
    name: "Claude-User",
    vendor: "Anthropic",
    userAgents: ["Claude-User"],
    kind: "user-fetch",
  },
  {
    id: "claude-agent",
    name: "Claude-Agent",
    vendor: "Anthropic",
    userAgents: ["Claude-Agent"],
    kind: "browser",
  },
  {
    id: "perplexitybot",
    name: "PerplexityBot",
    vendor: "Perplexity",
    userAgents: ["PerplexityBot"],
    kind: "crawler",
  },
  {
    id: "google-extended",
    name: "Google-Extended",
    vendor: "Google",
    userAgents: ["Google-Extended"],
    kind: "crawler",
  },
  {
    id: "claude-searchbot",
    name: "Claude-SearchBot",
    vendor: "Anthropic",
    userAgents: ["Claude-SearchBot"],
    kind: "crawler",
  },
  {
    id: "googlebot",
    name: "Googlebot",
    vendor: "Google",
    userAgents: ["Googlebot"],
    kind: "crawler",
  },
  {
    id: "bingbot",
    name: "Bingbot",
    vendor: "Microsoft",
    userAgents: ["Bingbot"],
    kind: "crawler",
  },
  {
    id: "applebot",
    name: "Applebot",
    vendor: "Apple",
    userAgents: ["Applebot"],
    kind: "crawler",
  },
  {
    id: "ccbot",
    name: "CCBot",
    vendor: "Common Crawl",
    userAgents: ["CCBot"],
    kind: "crawler",
  },
  {
    id: "meta-externalagent",
    name: "Meta-ExternalAgent",
    vendor: "Meta",
    userAgents: ["Meta-ExternalAgent", "meta-externalagent"],
    kind: "crawler",
  },
  {
    id: "bytespider",
    name: "Bytespider",
    vendor: "ByteDance",
    userAgents: ["Bytespider"],
    kind: "crawler",
  },
  {
    id: "perplexity-user",
    name: "Perplexity-User",
    vendor: "Perplexity",
    userAgents: ["Perplexity-User"],
    kind: "user-fetch",
  },
  {
    id: "google-agent",
    name: "Google-Agent",
    vendor: "Google",
    userAgents: ["Google-Agent"],
    kind: "user-fetch",
  },
  {
    id: "meta-externalfetcher",
    name: "Meta-ExternalFetcher",
    vendor: "Meta",
    userAgents: ["Meta-ExternalFetcher"],
    kind: "user-fetch",
  },
  {
    id: "mistralai-user",
    name: "MistralAI-User",
    vendor: "Mistral",
    userAgents: ["MistralAI-User"],
    kind: "user-fetch",
  },
  {
    id: "grok",
    name: "Grok / xAI",
    vendor: "xAI",
    userAgents: [],
    kind: "browser",
  },
  {
    id: "headless-browser",
    name: "Headless Browser Agent",
    vendor: "Automated browsers",
    userAgents: ["HeadlessChrome", "Playwright", "Puppeteer"],
    kind: "browser",
  },
];
