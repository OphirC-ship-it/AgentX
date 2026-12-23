import { AGENTS } from "@/lib/agents";
import { allPolicyUserAgents } from "@/lib/cloudflare-policies";

export function robotsTokensEvaluated(): string[] {
  return [
    ...new Set([
      ...AGENTS.flatMap((agent) => agent.userAgents),
      ...allPolicyUserAgents(),
      "Claude-Agent",
      "Googlebot",
      "Google-Agent",
      "meta-externalagent",
      "meta-externalfetcher",
      "Meta-ExternalAgent",
      "Meta-ExternalFetcher",
      "__usage_ai-training",
    ]),
  ];
}
