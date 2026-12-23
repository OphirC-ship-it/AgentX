import {
  buildActionPlan,
  buildAgentMatrix,
  hostnameOf,
  type ActionItem,
} from "@/lib/audit-report";
import { executiveAuditDepth } from "@/lib/audit-depth";
import { museTechBrief } from "@/lib/muse-ready";
import { methodologyText } from "@/lib/methodology";
import type { AgentJourney, DiagnosticsPreview, JourneyStep, ScanRecord } from "@/lib/types";

export type BottomLine = {
  working: string[];
  blocking: string[];
  topPriority: string;
  topPriorityDetail: string;
};

export type Pillar = {
  id: string;
  label: string;
  score: number;
  status: "Strong" | "Watch" | "At risk";
};

export type AssistantCard = {
  id: string;
  name: string;
  group: "Search" | "Shopping" | "Personal";
  status: "Works" | "Friction" | "Blocked";
};

export type ItTicket = {
  id: string;
  bucket: "Fix This Week" | "Next Sprint" | "Optional";
  title: string;
  businessImpact: string;
  owner: "DevOps / Infra" | "Frontend" | "SEO / Content" | "Security / WAF";
  effort: "15 min" | "1–2 hrs" | "Half day";
  whatToDo: string[];
  ticket: string;
};

export type CapabilityCard = {
  id: "discovery" | "navigation" | "conversion";
  label: string;
  question: string;
  status: string;
  takeaway: string;
  tone: "good" | "watch" | "bad";
  score: number;
};

export type SpotlightAction = {
  id: string;
  title: string;
  impact: "High impact" | "Quick win";
  ticket: string;
};

export type AssistantGlance = {
  id: string;
  name: string;
  status: "Can browse" | "Friction" | "Blocked";
};

export type JourneyHumanStatus = "Smooth" | "Dead end" | "Blocked";

export type JourneyCheckCard = {
  readable: boolean;
  nextButton: boolean;
  canComplete: boolean;
  summary: string;
  status: JourneyHumanStatus;
};

export const EXECUTIVE_JARGON =
  /\b(200 OK|403|HTTP|HTML|JS shell|CTAs?|mailto:|tel:|robots\.txt|llms\.txt|\/\.well-known\/search|SNI|DNS A-record|User-Agent|SSL \/ DNS Pool)\b|\d+\s+characters/i;

export function buildBottomLine(scan: ScanRecord, preview?: DiagnosticsPreview | null): BottomLine {
  const capabilities = buildCapabilityCards(scan, preview);
  const actions = buildSpotlightActions(scan);
  return {
    working: capabilities.filter((card) => card.tone === "good").map((card) => `${card.label}: ${card.status}`),
    blocking: capabilities.filter((card) => card.tone !== "good").map((card) => `${card.label}: ${card.takeaway}`),
    topPriority: actions[0]?.title || "Keep public pages easy for assistants to use.",
    topPriorityDetail: buildExecutiveVerdict(scan, preview),
  };
}

export function buildExecutiveVerdict(scan: ScanRecord, preview?: DiagnosticsPreview | null): string {
  const forms = formCount(scan);
  const journey = scan.journey;
  const tlsBroken = Boolean(scan.diagnostics?.tlsPool?.brokenIps) || preview?.tlsHealthy === false;
  const blockedPage = Boolean(journey?.steps.some((step) => step.progression === "blocked"));
  const frictionPages = journey?.steps.filter((step) => step.progression === "friction").length ?? 0;
  const readable = scan.status === "ok" && !(scan.signals?.http.challenge) && (scan.signals?.html?.textLength ?? 400) > 200;

  if (scan.signals?.http.challenge) return "A security wall is stopping AI assistants before they can read your site.";
  if (tlsBroken) return "Some visits fail on a broken secure connection, including AI assistants.";
  if (blockedPage) return "AI assistants can start browsing, but a key page stops them.";
  if (frictionPages === 1) return "AI assistants can browse your site, but one page is a dead end.";
  if (frictionPages > 1) return "AI assistants can browse your site, but some pages are a dead end.";
  if (readable && forms === 0) return "AI assistants can read your site, but can't send you leads yet.";
  if (readable && forms > 0) return "AI assistants can find, browse, and take action on your site.";
  if (scan.status === "ok") return "AI assistants can reach your site, with a few gaps left to close.";
  return "This scan could not confirm that AI assistants can use the site.";
}

export function buildCapabilityCards(scan: ScanRecord, preview?: DiagnosticsPreview | null): CapabilityCard[] {
  const matrix = scan.agents.length ? buildAgentMatrix(scan) : [];
  const assistants = matrix.filter((row) => row.role !== "Training" && (row.status === "Works" || row.status === "Partial")).length
    || scan.agents.filter((agent) => agent.status === "Works" || agent.status === "Partial").length;
  const journey = scan.journey;
  const pagesSmooth = journey?.steps.filter((step) => step.progression === "ok").length ?? 0;
  const pagesBlocked = journey?.steps.filter((step) => step.progression === "blocked").length ?? 0;
  const pagesTotal = journey?.totalSteps ?? 0;
  const forms = formCount(scan);
  const tlsBroken = Boolean(scan.diagnostics?.tlsPool?.brokenIps) || preview?.tlsHealthy === false;
  const challenge = Boolean(scan.signals?.http.challenge);

  const discoveryTone: CapabilityCard["tone"] = challenge || assistants === 0 ? "bad" : assistants >= 8 ? "good" : "watch";
  const navigationTone: CapabilityCard["tone"] = !pagesTotal
    ? "watch"
    : pagesSmooth === pagesTotal
      ? "good"
      : pagesBlocked === pagesTotal
        ? "bad"
        : "watch";
  const conversionTone: CapabilityCard["tone"] = forms > 0 ? "good" : "bad";

  const discoveryScore = Math.round((scan.subScores.access + scan.subScores.discovery) / 2);
  const navigationScore = pagesTotal ? Math.round((pagesSmooth / pagesTotal) * 100) : scan.subScores.readability;
  const conversionScore = forms > 0 ? 90 : 28;

  return [
    {
      id: "discovery",
      label: "Discovery",
      question: "Can AI find you?",
      status: discoveryTone === "good" ? "Strong" : discoveryTone === "watch" ? "Limited" : "Blocked",
      takeaway: tlsBroken ? "Unstable access" : `${assistants} assistants`,
      tone: discoveryTone,
      score: tlsBroken ? Math.min(discoveryScore, 48) : discoveryScore,
    },
    {
      id: "navigation",
      label: "Navigation",
      question: "Can AI browse pages?",
      status: navigationTone === "good" ? "Smooth" : navigationTone === "watch" ? "Uneven" : "Blocked",
      takeaway: pagesTotal ? `${pagesSmooth} of ${pagesTotal} pages` : "Journey pending",
      tone: navigationTone,
      score: navigationScore,
    },
    {
      id: "conversion",
      label: "Conversion",
      question: "Can AI take action?",
      status: forms > 0 ? "Ready" : "Blocked",
      takeaway: forms > 0 ? "Online form" : "No online form",
      tone: conversionTone,
      score: conversionScore,
    },
  ];
}

export function buildSpotlightActions(scan: ScanRecord): SpotlightAction[] {
  const plan = buildActionPlan(scan);
  const tickets = buildItTickets(scan);
  const items = [...plan.critical, ...plan.recommended].filter((item) => item.id !== "llms" && item.id !== "well-known-search");
  const actions: SpotlightAction[] = [];
  const readiness = scan.readiness;
  if (scan.museReady?.challengeSeen || scan.museReady?.profileMismatch) {
    actions.push({
      id: "muse-signed",
      title: scan.museReady.shortInstruction,
      impact: "High impact",
      ticket: scan.museReady.playbook.steps[0] || scan.museReady.shortInstruction,
    });
  }
  if (readiness && readiness.getIn < 60) {
    actions.push({
      id: "get-in",
      title: "Let assistants open the public pages and see the same content a person sees",
      impact: "High impact",
      ticket: "Remove the challenge or block on the homepage and the first public pages.",
    });
  }
  if (readiness && readiness.action < 50) {
    const weak = readiness.checks.find((check) => check.score < 50);
    actions.push({
      id: "get-done",
      title: weak?.id === "structured"
        ? "Publish prices and products in a form an assistant can read"
        : weak?.id === "interfaces"
          ? "Give assistants a documented way to find offers or take an action"
          : "Add a public way to call, book, or send a lead without a wall",
      impact: "High impact",
      ticket: weak?.found || "Close the action gap found in this scan.",
    });
  }

  for (const item of items) {
    if (actions.length >= 3) break;
    const title = executiveActionTitle(item);
    if (!title || EXECUTIVE_JARGON.test(title) || actions.some((action) => action.title === title)) continue;
    const ticket = tickets.find((entry) => entry.id === item.id)?.ticket || title;
    actions.push({
      id: item.id,
      title,
      impact: item.tier === "critical" || item.id === "lead-form" || item.id === "tls-pool" || item.id === "waf" ? "High impact" : "Quick win",
      ticket,
    });
    if (actions.length === 3) break;
  }

  if (!actions.length) {
    actions.push({
      id: "keep-going",
      title: "Keep public pages easy for assistants to use",
      impact: "Quick win",
      ticket: "No urgent IT ticket was generated from this scan.",
    });
  }
  return actions.slice(0, 3);
}

export function buildSafeToIgnore(scan: ScanRecord): string {
  const plan = buildActionPlan(scan);
  const bits: string[] = [];
  if (plan.policy.some((item) => item.id === "training-declarative" || item.id === "training-enforced")) {
    bits.push("AI training blocks");
  }
  bits.push("Optional AI index files");
  return `Safe to leave as-is: ${bits.join(" · ")}`;
}

export function buildAssistantGlance(scan: ScanRecord): AssistantGlance[] {
  const wanted = [
    { id: "chatgpt", name: "ChatGPT", ids: ["chatgpt-user", "oai-searchbot"] },
    { id: "claude", name: "Claude", ids: ["claude-user", "claude-searchbot"] },
    { id: "perplexity", name: "Perplexity", ids: ["perplexity-user", "perplexitybot"] },
    { id: "gemini", name: "Gemini", ids: ["google-agent", "googlebot"] },
  ];
  return wanted.map((item) => {
    const agents = item.ids
      .map((id) => scan.agents.find((row) => row.id === id))
      .filter((agent): agent is ScanRecord["agents"][number] => Boolean(agent));
    return { id: item.id, name: item.name, status: glanceStatus(agents) };
  });
}

function glanceStatus(agents: ScanRecord["agents"]): AssistantGlance["status"] {
  if (!agents.length) return "Friction";
  if (agents.some((agent) => canAssistantBrowse(agent))) return "Can browse";
  if (agents.every((agent) => agent.status === "Blocked" || agent.observedHttp?.blocked || agent.observedHttp?.challenge)) {
    return "Blocked";
  }
  return "Friction";
}

function canAssistantBrowse(agent: ScanRecord["agents"][number]): boolean {
  if (agent.status === "Blocked" || agent.observedHttp?.blocked || agent.observedHttp?.challenge) return false;
  if (agent.status === "Works") return true;
  const probe = agent.observedHttp;
  return Boolean(probe && probe.status > 0 && probe.status < 400 && probe.matchesBaseline !== false);
}

export function journeyHumanStatus(step: JourneyStep): JourneyHumanStatus {
  if (step.progression === "blocked") return "Blocked";
  if (step.progression === "friction") return "Dead end";
  return "Smooth";
}

export function buildJourneyCheck(step: JourneyStep): JourneyCheckCard {
  const readable = !step.challenge && !step.jsShell && step.status > 0 && step.status < 400 && step.textLength >= 180;
  const nextButton = step.ctas.length > 0 || step.buttons.some((label) => /contact|buy|book|cart|basket|submit|send|start|next|form/i.test(label));
  const canComplete = step.forms.some((form) => form.fields.length > 0) || step.ctas.length > 0;
  const status = journeyHumanStatus(step);
  let summary = "The assistant could read this page and see a way forward.";
  if (status === "Blocked") summary = "This page stopped the assistant before it could continue.";
  else if (!readable) summary = "The assistant could not read the main content on this page.";
  else if (!nextButton) summary = "The page opened, but there was no clear next button.";
  else if (!canComplete) summary = "The assistant could browse, but could not finish a business action.";
  return { readable, nextButton, canComplete, summary, status };
}

export function journeyExecutiveSummary(journey: AgentJourney | null | undefined): string {
  if (!journey?.steps.length) return "A live browsing check was not recorded.";
  return journey.steps.map((step) => `${cleanPageName(step.label)} ${journeyHumanStatus(step)}`).join("  ·  ");
}

export function cleanPageName(label: string): string {
  const trimmed = label.replace(/\s+/g, " ").trim() || "Page";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function buildDoDont(scan: ScanRecord): { fix: string[]; leave: string[] } {
  return {
    fix: buildSpotlightActions(scan).map((action) => action.title),
    leave: [buildSafeToIgnore(scan)],
  };
}

export function buildPillars(scan: ScanRecord): Pillar[] {
  const journeyScore = journeyPillarScore(scan.journey);
  const forms = formCount(scan);
  const ctas = scan.journey?.steps.reduce((sum, step) => sum + step.ctas.length, 0) ?? 0;
  const actionScore = Math.max(15, Math.min(100, forms * 35 + Math.min(40, ctas * 8) + ((scan.actionability?.mailto.length ?? 0) + (scan.actionability?.tel.length ?? 0) > 0 ? 20 : 0)));
  return [
    pillar("access", "Access & Infrastructure", average([scan.subScores.access, tlsScore(scan)])),
    pillar("browse", "Agent Browsing & Navigation", average([scan.subScores.readability, journeyScore])),
    pillar("convert", "Actionability & Conversion", actionScore),
    pillar("search", "AI Search Visibility", scan.subScores.metadata),
  ];
}

export function buildAssistantGrid(scan: ScanRecord): AssistantCard[] {
  return buildAssistantGlance(scan).map((card) => ({
    id: card.id,
    name: card.name,
    group: "Personal",
    status: card.status === "Can browse" ? "Works" : card.status === "Blocked" ? "Blocked" : "Friction",
  }));
}

export function buildItTickets(scan: ScanRecord): ItTicket[] {
  const plan = buildActionPlan(scan);
  const tickets: ItTicket[] = [];
  for (const item of plan.critical) tickets.push(toTicket(item, "Fix This Week", scan));
  for (const item of plan.recommended.filter((entry) => entry.id !== "llms" && entry.id !== "well-known-search")) {
    tickets.push(toTicket(item, "Next Sprint", scan));
  }
  for (const item of [...plan.recommended.filter((entry) => entry.id === "llms" || entry.id === "well-known-search"), ...plan.policy]) {
    tickets.push(toTicket(item, "Optional", scan));
  }
  if (scan.journey) {
    for (const step of scan.journey.steps.filter(
      (entry) => entry.progression === "blocked" || entry.jsShell || entry.loginWall || entry.challenge,
    )) {
      tickets.push({
        id: `journey-${step.index}`,
        bucket: step.progression === "blocked" ? "Fix This Week" : "Next Sprint",
        title: `Unblock agent journey step: ${step.label}`,
        businessImpact:
          step.progression === "blocked"
            ? "An assistant cannot continue a real customer journey past this page."
            : "An assistant can open the page, but cannot reliably click the next business action.",
        owner: step.challenge ? "Security / WAF" : step.jsShell ? "Frontend" : "SEO / Content",
        effort: step.challenge ? "1–2 hrs" : "Half day",
        whatToDo: [
          step.summary,
          "Return server-rendered HTML with a visible next-step button or form.",
          "Re-scan and confirm the journey stepper turns green.",
        ],
        ticket: ticketMarkdown({
          title: `Unblock agent journey step: ${step.label}`,
          impact: step.summary,
          owner: step.challenge ? "Security / WAF" : "Frontend",
          url: step.url,
          details: `HTTP ${step.status}. JS shell: ${step.jsShell ? "yes" : "no"}. Challenge: ${step.challenge ? "yes" : "no"}. CTAs: ${step.ctas.join(", ") || "none"}.`,
          verify: `curl -I ${step.url}`,
        }),
      });
    }
  }
  return tickets;
}

export function buildCopyItBrief(scan: ScanRecord): string {
  const actions = buildSpotlightActions(scan);
  return [
    `IT brief for ${hostnameOf(scan.url)}`,
    `Score: ${scan.overallScore}/100`,
    `Agents can get in: ${scan.getInScore ?? scan.readiness?.getIn ?? scan.overallScore}/100`,
    `Agents can get things done: ${scan.actionScore ?? scan.readiness?.action ?? "n/a"}/100`,
    scan.readiness?.oneLinerEn ?? "",
    buildExecutiveVerdict(scan),
    "",
    "What to do next:",
    ...actions.map((action, index) => `${index + 1}. ${action.title}`),
    "",
    scan.museReady ? museTechBrief(scan.museReady) : "",
    "",
    methodologyText("en", scan),
    "",
    scan.url,
  ].join("\n");
}

export function journeyHeadline(journey: AgentJourney | null | undefined): string {
  return journeyExecutiveSummary(journey);
}

export function executiveCopyBlob(scan: ScanRecord, preview?: DiagnosticsPreview | null): string {
  const cards = buildCapabilityCards(scan, preview);
  const actions = buildSpotlightActions(scan);
  const assistants = buildAssistantGlance(scan);
  const journey = (scan.journey?.steps ?? []).flatMap((step) => {
    const check = buildJourneyCheck(step);
    return [cleanPageName(step.label), check.status, check.summary];
  });
  return [
    buildExecutiveVerdict(scan, preview),
    ...cards.flatMap((card) => [card.label, card.question, card.status, card.takeaway]),
    ...actions.map((action) => action.title),
    buildSafeToIgnore(scan),
    ...assistants.flatMap((card) => [card.name, card.status]),
    journeyExecutiveSummary(scan.journey),
    ...journey,
    scan.reliability?.executiveSummary ?? "",
    scan.reliability?.markdownOrMcpDetected ? "AI-ready Markdown / MCP detected" : "",
    ...(executiveAuditDepth(scan)?.pillars.flatMap((pillar) => [pillar.label, pillar.tested, pillar.found, pillar.status]) ?? []),
  ].join("\n");
}

function executiveActionTitle(item: ActionItem): string {
  if (item.id === "scan-error") return "Make the public site reachable again";
  if (item.id === "tls-pool") return "Repair the secure connection everywhere";
  if (item.id === "waf") return "Let trusted assistants through the wall";
  if (item.id === "http-error") return "Restore a working public homepage";
  if (item.id === "js-shell" || item.id === "thin-html") return "Put the main offer on the page";
  if (item.id === "robots-access") return "Let search assistants read public pages";
  if (item.id === "lead-form") return "Add a simple contact form so AI assistants can capture leads for you";
  if (item.id === "jsonld") return "Publish clear company facts for AI search";
  if (item.id === "canonical") return "Pick one preferred homepage address";
  if (item.id === "landmarks") return "Give key pages a clear structure";
  if (item.id === "opengraph") return "Add a clear preview for search and shares";
  if (item.id === "sitemap") return "Publish a map of your key pages";
  return item.title.replace(/\b(HTML|HTTP|robots\.txt|llms\.txt|User-Agent|JSON-LD|OpenGraph|sitemap\.xml)\b/gi, "").replace(/\s+/g, " ").trim();
}

function formCount(scan: ScanRecord): number {
  return scan.actionability?.formCount ?? scan.signals?.html?.actionability.formCount ?? 0;
}

function toTicket(item: ActionItem, bucket: ItTicket["bucket"], scan: ScanRecord): ItTicket {
  const owner = mapOwner(item);
  const effort = item.tier === "critical" ? "Half day" : item.tier === "recommended" ? "1–2 hrs" : "15 min";
  return {
    id: item.id,
    bucket,
    title: item.title,
    businessImpact: item.happening,
    owner,
    effort,
    whatToDo: item.steps,
    ticket: ticketMarkdown({
      title: item.title,
      impact: item.happening,
      owner,
      url: scan.url,
      details: item.snippet || item.steps.join(" "),
      verify: item.snippet?.startsWith("curl") || item.snippet?.startsWith("openssl") ? item.snippet : `curl -I ${scan.url}`,
    }),
  };
}

function mapOwner(item: ActionItem): ItTicket["owner"] {
  if (item.id === "waf" || item.owner === "Policy") return "Security / WAF";
  if (item.id === "js-shell" || item.id === "lead-form" || item.id === "landmarks") return "Frontend";
  if (item.owner === "Infra / DevOps") return "DevOps / Infra";
  return "SEO / Content";
}

function ticketMarkdown(input: {
  title: string;
  impact: string;
  owner: string;
  url: string;
  details: string;
  verify: string;
}): string {
  return [
    `## ${input.title}`,
    `Business impact: ${input.impact}`,
    `Owner: ${input.owner}`,
    `URL: ${input.url}`,
    "",
    "Technical details:",
    input.details,
    "",
    "Verification:",
    input.verify,
  ].join("\n");
}

function pillar(id: string, label: string, score: number): Pillar {
  const rounded = Math.max(0, Math.min(100, Math.round(score)));
  return {
    id,
    label,
    score: rounded,
    status: rounded >= 75 ? "Strong" : rounded >= 50 ? "Watch" : "At risk",
  };
}

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function tlsScore(scan: ScanRecord): number {
  const pool = scan.diagnostics?.tlsPool;
  if (!pool || pool.totalIps === 0) return scan.status === "ok" ? 80 : 20;
  return Math.round((pool.healthyIps / pool.totalIps) * 100);
}

function journeyPillarScore(journey: AgentJourney | null | undefined): number {
  if (!journey?.steps.length) return 50;
  const ok = journey.steps.filter((step) => step.progression === "ok").length;
  const friction = journey.steps.filter((step) => step.progression === "friction").length;
  return Math.round(((ok + friction * 0.5) / journey.steps.length) * 100);
}
