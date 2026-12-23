import { mergeContentSignals } from "@/lib/content-signal";
import { TRAINING_AGENT_TOKENS } from "@/lib/ua-probe";
import type { DeclaredPolicy, RobotsDecision, ScanSignals } from "@/lib/types";

const SEARCH_TOKENS = new Set(["OAI-SearchBot", "Claude-SearchBot", "PerplexityBot", "Googlebot", "Bingbot"]);
const USER_TOKENS = new Set([
  "ChatGPT-User",
  "Claude-User",
  "Perplexity-User",
  "Google-Agent",
  "Meta-ExternalFetcher",
  "MistralAI-User",
  "Claude-Agent",
]);

export function declaredPolicyFor(token: string, signals: ScanSignals): DeclaredPolicy {
  const robots = robotsDecision(token, signals);
  const content = mergeContentSignals(signals.robots.rawPreview, signals.http.contentSignal);
  const robotsTag = (signals.http.xRobotsTag || "").toLowerCase();
  const training = (TRAINING_AGENT_TOKENS as readonly string[]).includes(token) || token === "__usage_ai-training";
  const search = SEARCH_TOKENS.has(token);
  const user = USER_TOKENS.has(token);

  if (robots && !robots.allowed) return "Blocked";
  if (training && (content.aiTrain === "no" || usageTrainingBlocked(signals))) return "Blocked";
  if (search && content.search === "no") return "Blocked";
  if (user && content.aiInput === "no") return "Blocked";
  if (robotsTag.includes("noai") || robotsTag.includes("noimageai")) return "Blocked";
  if (search && (robotsTag.includes("noindex") || robotsTag.includes("none"))) return "Blocked";
  if (robots?.allowed || signals.robots.present) return "Allowed";
  return "Unspecified";
}

function robotsDecision(token: string, signals: ScanSignals): RobotsDecision | null {
  return signals.robots.agents[token] ?? null;
}

function usageTrainingBlocked(signals: ScanSignals): boolean {
  const usage = signals.robots.agents["__usage_ai-training"];
  return Boolean(usage && !usage.allowed);
}
