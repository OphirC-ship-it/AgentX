export type LiveProbeTarget = {
  id: string;
  name: string;
  role: "training" | "search" | "user";
  robotsToken: string;
  userAgent: string;
  source: string;
};

export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export const BROWSER_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";

export const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent": BROWSER_USER_AGENT,
  Accept: BROWSER_ACCEPT,
  "Accept-Language": "en-US,en;q=0.9",
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Upgrade-Insecure-Requests": "1",
};

export const MARKDOWN_ACCEPT = "text/markdown, text/plain;q=0.9, text/html;q=0.8";

// Strings below are copied from each operator's published crawler page.
// Anthropic documents ClaudeBot, Claude-User, and Claude-SearchBot as robots.txt
// tokens and does not publish a full Mozilla string, so those probes send the token.
// Google-Extended is a robots.txt control token with no separate HTTP user agent,
// so it is not live-probed.

// Strings below are copied from each operator's published crawler page.
// Anthropic documents ClaudeBot, Claude-User, and Claude-SearchBot as robots.txt
// tokens and does not publish a full Mozilla string, so those probes send the token.
// Google-Extended is a robots.txt control token with no separate HTTP user agent,
// so it is not live-probed.
export const LIVE_UA_PROBES: LiveProbeTarget[] = [
  {
    id: "gptbot",
    name: "GPTBot",
    role: "training",
    robotsToken: "GPTBot",
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.4; +https://openai.com/gptbot",
    source: "https://developers.openai.com/api/docs/bots",
  },
  {
    id: "oai-searchbot",
    name: "OAI-SearchBot",
    role: "search",
    robotsToken: "OAI-SearchBot",
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36; compatible; OAI-SearchBot/1.4; +https://openai.com/searchbot",
    source: "https://developers.openai.com/api/docs/bots",
  },
  {
    id: "chatgpt-user",
    name: "ChatGPT-User",
    role: "user",
    robotsToken: "ChatGPT-User",
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
    source: "https://developers.openai.com/api/docs/bots",
  },
  {
    id: "claude-searchbot",
    name: "Claude-SearchBot",
    role: "search",
    robotsToken: "Claude-SearchBot",
    userAgent: "Claude-SearchBot",
    source: "https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler",
  },
  {
    id: "claudebot",
    name: "ClaudeBot",
    role: "training",
    robotsToken: "ClaudeBot",
    userAgent: "ClaudeBot",
    source: "https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler",
  },
  {
    id: "claude-user",
    name: "Claude-User",
    role: "user",
    robotsToken: "Claude-User",
    userAgent: "Claude-User",
    source: "https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler",
  },
  {
    id: "claude-agent",
    name: "Claude-Agent",
    role: "user",
    robotsToken: "Claude-Agent",
    userAgent:
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko;compatible; Claude-Agent/1.0) Chrome/154.0.0.0 Safari/537.36",
    source: "https://support.claude.com/en/articles/18234133-how-do-anthropic-hosted-browsers-identify-themselves-when-they-browse-the-web-on-a-user-s-behalf",
  },
  {
    id: "perplexity-user",
    name: "Perplexity-User",
    role: "user",
    robotsToken: "Perplexity-User",
    userAgent: "Mozilla/5.0 (compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)",
    source: "https://docs.perplexity.ai/docs/resources/perplexity-crawlers",
  },
  {
    id: "perplexitybot",
    name: "PerplexityBot",
    role: "search",
    robotsToken: "PerplexityBot",
    userAgent: "Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
    source: "https://docs.perplexity.ai/docs/resources/perplexity-crawlers",
  },
  {
    id: "googlebot",
    name: "Googlebot",
    role: "search",
    robotsToken: "Googlebot",
    userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    source: "https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers",
  },
  {
    id: "google-agent",
    name: "Google-Agent",
    role: "user",
    robotsToken: "Google-Agent",
    // Google publishes Chrome/W.X.Y.Z as a version placeholder. Chrome/137.0.0.0 is the
    // desktop version Google published on the same user-triggered fetchers page.
    userAgent:
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko; compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent) Chrome/137.0.0.0 Safari/537.36",
    source: "https://developers.google.com/crawling/docs/crawlers-fetchers/google-user-triggered-fetchers",
  },
  {
    id: "meta-externalagent",
    name: "Meta-ExternalAgent",
    role: "training",
    robotsToken: "meta-externalagent",
    userAgent: "meta-externalagent/1.1 (+/documentation/sharing/webmasters/web-crawlers)",
    source: "https://developers.facebook.com/documentation/sharing/webmasters/web-crawlers",
  },
  {
    id: "meta-externalfetcher",
    name: "Meta-ExternalFetcher",
    role: "user",
    robotsToken: "meta-externalfetcher",
    userAgent: "meta-externalfetcher/1.1 (+/documentation/sharing/webmasters/web-crawlers)",
    source: "https://developers.facebook.com/documentation/sharing/webmasters/web-crawlers",
  },
  {
    id: "bingbot",
    name: "Bingbot",
    role: "search",
    robotsToken: "Bingbot",
    userAgent: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    source: "https://www.bing.com/webmasters/help/which-crawlers-does-bing-use-8c184ec0",
  },
  {
    id: "applebot",
    name: "Applebot",
    role: "search",
    robotsToken: "Applebot",
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)",
    source: "https://support.apple.com/en-us/119829",
  },
  {
    id: "ccbot",
    name: "CCBot",
    role: "training",
    robotsToken: "CCBot",
    userAgent: "CCBot/2.0 (https://commoncrawl.org/faq/)",
    source: "https://commoncrawl.org/ccbot",
  },
  {
    id: "mistralai-user",
    name: "MistralAI-User",
    role: "user",
    robotsToken: "MistralAI-User",
    userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; MistralAI-User/1.0; +https://docs.mistral.ai/robots)",
    source: "https://docs.mistral.ai/robots",
  },
];

export const ACCESS_AGENT_TOKENS = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
] as const;

export const TRAINING_AGENT_TOKENS = [
  "GPTBot",
  "ClaudeBot",
  "CCBot",
  "Meta-ExternalAgent",
  "Bytespider",
  "Applebot-Extended",
  "Google-Extended",
] as const;

