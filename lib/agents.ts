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
    id: "grok",
    name: "Grok / xAI",
    vendor: "xAI",
    userAgents: ["Grok", "GrokBot", "xAI-Bot", "xai-bot"],
    kind: "crawler",
  },
  {
    id: "headless-browser",
    name: "Headless Browser Agent",
    vendor: "Automated browsers",
    userAgents: ["HeadlessChrome", "Playwright", "Puppeteer"],
    kind: "browser",
  },
];
