import {
  AGENT_BEHAVIOR_AGENTS,
  CATEGORY_COPY,
  PERSONAL_AGENT_NOTE,
  PERSONAL_AGENTS,
  SEARCH_AGENTS,
  TRAINING_AGENTS,
  categoryAgents,
  type CloudflareCategoryId,
} from "@/lib/cloudflare-policies";
import { mergeContentSignals, type ContentSignalPrefs } from "@/lib/content-signal";
import { evaluateRobots, parseRobots } from "@/lib/robots";
import type {
  CloudflareCategoryReport,
  CloudflareReport,
  CloudflareSignals,
  PersonalAgentReport,
  PolicyVerdict,
  RobotsDecision,
  ScanSignals,
  SearchForAgentsSignals,
} from "@/lib/types";

const TURNSTILE_PATTERNS = [
  /cf-turnstile/i,
  /challenges\.cloudflare\.com/i,
  /cdn-cgi\/challenge-platform/i,
  /cf-browser-verification/i,
];

export function detectCloudflareEdge(input: {
  headers: Record<string, string>;
  server: string | null;
  body: string;
  challengeReasons: string[];
}): Pick<
  CloudflareSignals,
  "detected" | "evidence" | "cfRay" | "cfMitigated" | "server" | "turnstileOrChallenge"
> {
  const evidence: string[] = [];
  const cfRay = input.headers["cf-ray"] ?? null;
  const cfMitigated = input.headers["cf-mitigated"] ?? null;
  const server = input.server;
  if (cfRay) evidence.push(`cf-ray: ${cfRay}`);
  if (server && /cloudflare/i.test(server)) evidence.push(`server: ${server}`);
  if (cfMitigated) evidence.push(`cf-mitigated: ${cfMitigated}`);

  const turnstile = TURNSTILE_PATTERNS.some((pattern) => pattern.test(input.body));
  if (turnstile) evidence.push("Turnstile or Cloudflare challenge markup was present in the homepage HTML.");
  if (input.challengeReasons.some((reason) => /cloudflare|challenge|captcha/i.test(reason))) {
    evidence.push(...input.challengeReasons.filter((reason) => /cloudflare|challenge|captcha|403|503/i.test(reason)));
  }

  return {
    detected: Boolean(cfRay || (server && /cloudflare/i.test(server)) || cfMitigated || turnstile),
    evidence: [...new Set(evidence)],
    cfRay,
    cfMitigated,
    server,
    turnstileOrChallenge: turnstile || Boolean(cfMitigated) || input.challengeReasons.length > 0,
  };
}

export function detectBotPreferenceSync(robotsText: string | null): CloudflareSignals["botPreferenceSync"] {
  const text = robotsText ?? "";
  const managedBlock =
    /#\s*BEGIN Cloudflare Managed content/i.test(text) && /#\s*END Cloudflare Managed Content/i.test(text);
  const contentSignalsPolicy =
    /as a condition of accessing this website, you agree to abide by the/i.test(text) &&
    /content signals/i.test(text);
  const evidence: string[] = [];
  if (managedBlock) {
    evidence.push("robots.txt contains a Cloudflare managed block between BEGIN/END Cloudflare Managed content markers.");
  }
  if (contentSignalsPolicy) {
    evidence.push("robots.txt includes the Cloudflare Content Signals Policy comments.");
  }
  if (/content-signal\s*:/i.test(text) && (managedBlock || contentSignalsPolicy)) {
    evidence.push("A Content-Signal directive is published alongside the Cloudflare robots.txt policy text.");
  }
  return {
    detected: managedBlock,
    managedBlock,
    contentSignalsPolicy,
    evidence,
  };
}

export function detectSearchAdvertisement(html: string | null): boolean {
  if (!html) return false;
  return /name=["']agent:endpoint["']/i.test(html) && /\/\.well-known\/search/i.test(html);
}

export function classifySearchForAgents(input: {
  status: number | null;
  contentType: string | null;
  body: string;
  advertised: boolean;
}): SearchForAgentsSignals {
  const body = input.body || "";
  const markdown = (input.contentType || "").includes("markdown") || (input.contentType || "").includes("text/plain");
  const looksLikeSearch =
    /search for agents/i.test(body) ||
    /\/\.well-known\/search/i.test(body) ||
    /no results found/i.test(body) ||
    /^##\s+.+\(score:/im.test(body);
  const ready = input.status === 200 && (looksLikeSearch || (input.advertised && markdown));
  const indexing = input.status === 503;
  const present = ready || indexing || (input.advertised && (input.status === 200 || input.status === 503));

  let note = "No Cloudflare Search for Agents endpoint was detected at /.well-known/search.";
  if (ready) note = "Search for Agents answered at /.well-known/search.";
  else if (indexing) note = "Search for Agents is present but still indexing (HTTP 503).";
  else if (input.advertised) note = "The homepage advertises /.well-known/search, but the endpoint did not return a usable search response.";
  else if (input.status) note = `/.well-known/search returned HTTP ${input.status} without a Search for Agents response.`;

  return {
    present,
    ready,
    advertised: input.advertised,
    status: input.status,
    contentType: input.contentType,
    note,
  };
}

export function observeCloudflare(input: {
  headers: Record<string, string>;
  server: string | null;
  body: string;
  challengeReasons: string[];
  contentSignalHeader: string | null;
  robotsText: string | null;
  robotsDecisions: Record<string, RobotsDecision>;
  search: SearchForAgentsSignals;
}): CloudflareSignals {
  const edge = detectCloudflareEdge(input);
  const botPreferenceSync = detectBotPreferenceSync(input.robotsText);
  const contentSignal = mergeContentSignals(input.robotsText, input.contentSignalHeader);
  const usageAiTraining = input.robotsText
    ? evaluateRobots(parseRobots(input.robotsText), "__usage_ai-training", "/")
    : input.robotsDecisions["__usage_ai-training"] ?? null;

  return {
    ...edge,
    botPreferenceSync,
    contentSignal,
    usageAiTraining,
    searchForAgents: input.search,
  };
}

export function buildCloudflareReport(signals: ScanSignals): CloudflareReport {
  const observation = signals.cloudflare ?? fallbackObservation(signals);
  const categories = (["search", "training", "agents"] as CloudflareCategoryId[]).map((id) =>
    buildCategoryReport(id, signals, observation),
  );
  const personalAgents = PERSONAL_AGENTS.map((agent) => buildPersonalAgentReport(agent, signals, observation, categories));

  return {
    detected: observation.detected,
    botPreferenceSync: observation.botPreferenceSync.detected,
    contentSignal: observation.contentSignal,
    searchForAgents: observation.searchForAgents,
    categories,
    personalAgents,
    honestyNote: PERSONAL_AGENT_NOTE,
  };
}

export function toCloudflareTeaser(report: CloudflareReport): CloudflareReport {
  return {
    ...report,
    categories: report.categories.map((category) => ({
      ...category,
      agents: category.agents.map((agent) => ({
        ...agent,
        robots: agent.robots
          ? {
              allowed: agent.robots.allowed,
              matchedRule: null,
              crawlDelay: agent.robots.crawlDelay,
              group: agent.robots.group,
              userAgent: agent.robots.userAgent,
            }
          : null,
      })),
    })),
    personalAgents: report.personalAgents.map((agent) => ({
      ...agent,
      evidence: agent.comingSoon ? agent.evidence : agent.evidence.slice(0, 1),
    })),
  };
}

function fallbackObservation(signals: ScanSignals): CloudflareSignals {
  return observeCloudflare({
    headers: signals.http.headers,
    server: signals.http.server,
    body: "",
    challengeReasons: signals.http.challengeReasons,
    contentSignalHeader: signals.http.contentSignal,
    robotsText: signals.robots.rawPreview,
    robotsDecisions: signals.robots.agents,
    search: signals.discovery.searchForAgents ?? {
      present: false,
      ready: false,
      advertised: false,
      status: null,
      contentType: null,
      note: "Search for Agents was not checked.",
    },
  });
}

function buildCategoryReport(
  id: CloudflareCategoryId,
  signals: ScanSignals,
  observation: CloudflareSignals,
): CloudflareCategoryReport {
  const copy = CATEGORY_COPY[id];
  const agents = categoryAgents(id).map((agent) => {
    const robots = signals.robots.agents[agent.userAgent] ?? null;
    return {
      name: agent.name,
      userAgent: agent.userAgent,
      vendor: agent.vendor,
      robots,
      status: agentVerdict(robots, signals),
    };
  });

  const evidence: string[] = [];
  if (observation.detected) evidence.push(...observation.evidence);
  if (signals.robots.present) evidence.push(`robots.txt HTTP ${signals.robots.status ?? "unknown"}.`);
  else evidence.push("No robots.txt was found.");
  if (observation.botPreferenceSync.managedBlock) {
    evidence.push("Cloudflare Bot Preference Sync managed robots.txt block detected.");
  }
  if (observation.contentSignal.raw) {
    evidence.push(`Content-Signal: ${observation.contentSignal.raw}`);
  }
  if (signals.http.challenge) {
    evidence.push(`Homepage challenge: ${signals.http.challengeReasons.join("; ") || `HTTP ${signals.http.status}`}.`);
  } else {
    evidence.push(`Homepage HTTP ${signals.http.status}.`);
  }

  const disallowed = agents.filter((agent) => agent.robots && !agent.robots.allowed);
  const signalRestriction = categorySignalRestriction(id, observation.contentSignal);
  if (signalRestriction) evidence.push(signalRestriction);
  if (id === "training" && observation.usageAiTraining && !observation.usageAiTraining.allowed) {
    evidence.push(
      `User-agent: __usage_ai-training is disallowed${observation.usageAiTraining.matchedRule ? ` via ${observation.usageAiTraining.matchedRule}` : ""}.`,
    );
  }
  for (const agent of disallowed) {
    evidence.push(
      `${agent.userAgent} is disallowed in robots.txt${agent.robots?.matchedRule ? ` (${agent.robots.matchedRule})` : ""}.`,
    );
  }

  const policy = categoryPolicy({
    challenge: signals.http.challenge || signals.http.status >= 400,
    robotsPresent: signals.robots.present,
    homepageOk: signals.http.status >= 200 && signals.http.status < 400 && !signals.http.challenge,
    disallowedCount: disallowed.length,
    agentCount: agents.length,
    signalRestricted: Boolean(signalRestriction),
    usageDisallowed: id === "training" && Boolean(observation.usageAiTraining && !observation.usageAiTraining.allowed),
  });

  const meaning =
    policy === "Allowed"
      ? copy.allowed
      : policy === "Blocked"
        ? copy.blocked
        : policy === "Disallowed in robots.txt"
          ? copy.disallowed
          : policy === "Partial"
            ? `${copy.description} Some public signals allow this behavior and others restrict it.`
            : `${copy.description} AgentX could not confirm a public allow or block from the fetched signals.`;

  return {
    id,
    name: copy.name,
    description: copy.description,
    policy,
    meaning,
    evidence: [...new Set(evidence)].slice(0, 12),
    agents,
  };
}

function categoryPolicy(input: {
  challenge: boolean;
  robotsPresent: boolean;
  homepageOk: boolean;
  disallowedCount: number;
  agentCount: number;
  signalRestricted: boolean;
  usageDisallowed: boolean;
}): PolicyVerdict {
  if (input.challenge) return "Blocked";
  if (!input.homepageOk && !input.robotsPresent) return "Unknown";
  if (input.signalRestricted || input.usageDisallowed) {
    return input.disallowedCount > 0 && input.disallowedCount < input.agentCount ? "Partial" : "Disallowed in robots.txt";
  }
  if (input.disallowedCount > 0 && input.disallowedCount === input.agentCount) return "Disallowed in robots.txt";
  if (input.disallowedCount > 0) return "Partial";
  if (input.homepageOk) return "Allowed";
  return "Unknown";
}

function categorySignalRestriction(id: CloudflareCategoryId, signal: ContentSignalPrefs): string | null {
  if (id === "search" && signal.search === "no") return "Content-Signal search=no restricts search indexing.";
  if (id === "training" && signal.aiTrain === "no") return "Content-Signal ai-train=no restricts model training.";
  if (id === "agents" && signal.aiInput === "no") return "Content-Signal ai-input=no restricts real-time AI input.";
  if (signal.use === "immediate" && id !== "search") {
    return "Content-Signal use=immediate allows interaction but not storing or reuse.";
  }
  return null;
}

function agentVerdict(robots: RobotsDecision | null, signals: ScanSignals): PolicyVerdict {
  if (signals.http.challenge || signals.http.status >= 400) return "Blocked";
  if (robots && !robots.allowed) return "Disallowed in robots.txt";
  if (signals.http.status >= 200 && signals.http.status < 400) return "Allowed";
  return "Unknown";
}

function buildPersonalAgentReport(
  agent: (typeof PERSONAL_AGENTS)[number],
  signals: ScanSignals,
  observation: CloudflareSignals,
  categories: CloudflareCategoryReport[],
): PersonalAgentReport {
  if (agent.comingSoon) {
    return {
      id: agent.id,
      name: agent.name,
      vendor: agent.vendor,
      status: "Coming soon",
      comingSoon: true,
      evidence: ["Cloudflare lists Instinct as Coming soon in AI Crawler and Agent access policies."],
      note: "Instinct is not yet configurable in the Cloudflare panel, so AgentX does not infer an access result for it.",
    };
  }

  const agentsCategory = categories.find((category) => category.id === "agents");
  const vendorDecisions = agent.vendorUserAgents.map((userAgent) => ({
    userAgent,
    robots: signals.robots.agents[userAgent] ?? null,
  }));
  const evidence: string[] = [
    `Observable Agents user-agent checked: ${agent.vendorUserAgents.join(", ")}.`,
  ];
  for (const related of agent.relatedVendorAgents) {
    const robots = signals.robots.agents[related];
    if (robots && !robots.allowed) {
      evidence.push(
        `Related vendor crawler ${related} is disallowed in robots.txt${robots.matchedRule ? ` (${robots.matchedRule})` : ""}. This does not by itself prove the Personal Agent is blocked.`,
      );
    }
  }
  if (agentsCategory) evidence.push(`Agents category observed policy: ${agentsCategory.policy}.`);
  if (observation.contentSignal.aiInput) {
    evidence.push(`Content-Signal ai-input=${observation.contentSignal.aiInput}.`);
  }
  if (observation.turnstileOrChallenge || signals.http.challenge) {
    evidence.push("A Cloudflare challenge, Turnstile marker, or homepage block was observed on this unsigned scan.");
  }
  for (const decision of vendorDecisions) {
    if (decision.robots && !decision.robots.allowed) {
      evidence.push(
        `${decision.userAgent} is disallowed in robots.txt${decision.robots.matchedRule ? ` (${decision.robots.matchedRule})` : ""}.`,
      );
    }
  }

  let status: PolicyVerdict = "Unknown";
  if (signals.http.challenge || signals.http.status >= 400 || observation.cfMitigated) {
    status = "Blocked";
  } else if (vendorDecisions.some((item) => item.robots && !item.robots.allowed) || observation.contentSignal.aiInput === "no") {
    status = vendorDecisions.every((item) => item.robots && !item.robots.allowed)
      ? "Disallowed in robots.txt"
      : "Partial";
  } else if (agentsCategory?.policy === "Disallowed in robots.txt") {
    status = "Disallowed in robots.txt";
  } else if (agentsCategory?.policy === "Partial") {
    status = "Partial";
  } else if (signals.http.status >= 200 && signals.http.status < 400) {
    status = "Allowed";
  }

  return {
    id: agent.id,
    name: agent.name,
    vendor: agent.vendor,
    status,
    comingSoon: false,
    evidence,
    note: PERSONAL_AGENT_NOTE,
  };
}

export function cloudflareHighlights(report: CloudflareReport): string[] {
  const highlights: string[] = [];
  highlights.push(
    report.detected
      ? "Cloudflare was detected at the edge."
      : "Cloudflare edge headers were not detected on the homepage.",
  );
  highlights.push(
    report.botPreferenceSync
      ? "Cloudflare Bot Preference Sync managed robots.txt content was detected."
      : "No Cloudflare managed robots.txt block was detected.",
  );
  for (const category of report.categories) {
    highlights.push(`${category.name} policy looks ${category.policy}.`);
  }
  highlights.push(
    report.searchForAgents.present
      ? "Cloudflare Search for Agents is available at /.well-known/search."
      : "/.well-known/search was not available.",
  );
  return highlights;
}

export { SEARCH_AGENTS, TRAINING_AGENTS, AGENT_BEHAVIOR_AGENTS };
