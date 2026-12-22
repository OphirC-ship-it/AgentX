export type CloudflareCategoryId = "search" | "training" | "agents";

export type PolicyAgent = {
  name: string;
  userAgent: string;
  vendor: string;
};

export const SEARCH_AGENTS: PolicyAgent[] = [
  { name: "OAI-SearchBot", userAgent: "OAI-SearchBot", vendor: "OpenAI" },
  { name: "Claude-SearchBot", userAgent: "Claude-SearchBot", vendor: "Anthropic" },
  { name: "PerplexityBot", userAgent: "PerplexityBot", vendor: "Perplexity" },
  { name: "Googlebot", userAgent: "Googlebot", vendor: "Google" },
  { name: "Bingbot", userAgent: "Bingbot", vendor: "Microsoft" },
  { name: "Applebot", userAgent: "Applebot", vendor: "Apple" },
];

export const TRAINING_AGENTS: PolicyAgent[] = [
  { name: "GPTBot", userAgent: "GPTBot", vendor: "OpenAI" },
  { name: "ClaudeBot", userAgent: "ClaudeBot", vendor: "Anthropic" },
  { name: "Google-Extended", userAgent: "Google-Extended", vendor: "Google" },
  { name: "CCBot", userAgent: "CCBot", vendor: "Common Crawl" },
  { name: "Meta-ExternalAgent", userAgent: "Meta-ExternalAgent", vendor: "Meta" },
  { name: "Bytespider", userAgent: "Bytespider", vendor: "ByteDance" },
  { name: "AI training usage token", userAgent: "__usage_ai-training", vendor: "IETF / Cloudflare" },
];

export const AGENT_BEHAVIOR_AGENTS: PolicyAgent[] = [
  { name: "ChatGPT-User", userAgent: "ChatGPT-User", vendor: "OpenAI" },
  { name: "Claude-User", userAgent: "Claude-User", vendor: "Anthropic" },
  { name: "Perplexity-User", userAgent: "Perplexity-User", vendor: "Perplexity" },
  { name: "Google-Agent", userAgent: "Google-Agent", vendor: "Google" },
  { name: "Meta-ExternalFetcher", userAgent: "Meta-ExternalFetcher", vendor: "Meta" },
  { name: "MistralAI-User", userAgent: "MistralAI-User", vendor: "Mistral" },
];

export const PERSONAL_AGENTS = [
  {
    id: "claude-duet",
    name: "Claude Duet",
    vendor: "Anthropic",
    vendorUserAgents: ["Claude-User"],
    relatedVendorAgents: ["Claude-SearchBot", "ClaudeBot"],
    comingSoon: false,
  },
  {
    id: "dots",
    name: "dots",
    vendor: "OpenAI",
    vendorUserAgents: ["ChatGPT-User"],
    relatedVendorAgents: ["OAI-SearchBot", "GPTBot"],
    comingSoon: false,
  },
  {
    id: "gemini-tasks",
    name: "Gemini Tasks",
    vendor: "Google",
    vendorUserAgents: ["Google-Agent"],
    relatedVendorAgents: ["Googlebot", "Google-Extended"],
    comingSoon: false,
  },
  {
    id: "muse",
    name: "Muse",
    vendor: "Meta",
    vendorUserAgents: ["Meta-ExternalFetcher"],
    relatedVendorAgents: ["Meta-ExternalAgent"],
    comingSoon: false,
  },
  {
    id: "instinct",
    name: "Instinct",
    vendor: "Cloudflare",
    vendorUserAgents: [],
    relatedVendorAgents: [],
    comingSoon: true,
  },
] as const;

export const PERSONAL_AGENT_NOTE =
  "Cloudflare verifies Personal Agents with Web Bot Auth or other cryptographic signatures at the edge. AgentX can only report publicly observable robots.txt, Content-Signal, and challenge signals. A per-agent Cloudflare dashboard override can be confirmed only with a signed agent request, or in Cloudflare Security > Settings > AI Crawler and Agent access policies.";

export const CATEGORY_COPY: Record<
  CloudflareCategoryId,
  { name: string; description: string; allowed: string; blocked: string; disallowed: string }
> = {
  search: {
    name: "Search",
    description: "Crawlers that collect or index content so it can be found later, including AI search bots.",
    allowed: "Search crawlers are not publicly disallowed. The site can still be indexed for search answers.",
    blocked: "The homepage challenged or blocked this unsigned scan, so search crawlers may also be stopped at the edge.",
    disallowed: "robots.txt or Content-Signal asks search crawlers not to index this content.",
  },
  training: {
    name: "Training",
    description: "Crawlers that take content to train or fine-tune a model, including mixed-purpose crawlers.",
    allowed: "No public training disallow was found. Training crawlers are not told to stay away in robots.txt.",
    blocked: "The homepage challenged or blocked this unsigned scan, so training crawlers may also be stopped at the edge.",
    disallowed: "robots.txt, Content-Signal ai-train=no, or __usage_ai-training asks training crawlers not to use this content.",
  },
  agents: {
    name: "Agents",
    description: "Real-time user-action and browser-use agents acting on a person's behalf.",
    allowed: "User-action agents are not publicly disallowed, and no AI-input restriction was published.",
    blocked: "The homepage challenged or blocked this unsigned scan, so personal and chat agents may also be stopped.",
    disallowed: "robots.txt or Content-Signal ai-input=no restricts agents that fetch content for a person in real time.",
  },
};

export function categoryAgents(id: CloudflareCategoryId): PolicyAgent[] {
  if (id === "search") return SEARCH_AGENTS;
  if (id === "training") return TRAINING_AGENTS;
  return AGENT_BEHAVIOR_AGENTS;
}

export function allPolicyUserAgents(): string[] {
  return [
    ...SEARCH_AGENTS,
    ...TRAINING_AGENTS,
    ...AGENT_BEHAVIOR_AGENTS,
  ].map((agent) => agent.userAgent);
}
