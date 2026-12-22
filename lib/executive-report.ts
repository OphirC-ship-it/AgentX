import {
  agentRole,
  buildActionPlan,
  buildAgentMatrix,
  buildWhatWasTested,
  hostnameOf,
  type ActionItem,
} from "@/lib/audit-report";
import type { AgentJourney, DiagnosticsPreview, ScanRecord } from "@/lib/types";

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

export type CheckedBadge = {
  id: string;
  label: string;
  status: "Pass" | "Warning" | "Info";
  detail: string;
};

export function buildBottomLine(scan: ScanRecord, preview?: DiagnosticsPreview | null): BottomLine {
  const working: string[] = [];
  const blocking: string[] = [];
  const matrix = scan.agents.length ? buildAgentMatrix(scan) : [];
  const openSearch = matrix.filter((row) => row.role !== "Training" && (row.natureKind === "open" || row.natureKind === "partial")).length;
  const journey = scan.journey;
  const tls = scan.diagnostics?.tlsPool;
  const forms = scan.actionability?.formCount ?? scan.signals?.html?.actionability.formCount ?? 0;
  const plan = buildActionPlan(scan);

  if (scan.status === "ok" && (scan.signals?.http.status ?? 0) < 400 && !scan.signals?.http.challenge) {
    working.push("AI search and shopping assistants can reach the public homepage.");
  }
  if (openSearch > 0) working.push(`${openSearch} search and personal agents are allowed and reachable.`);
  if (journey && journey.navigableCount > 0) {
    working.push(`${journey.navigableCount} of ${journey.totalSteps} key pages were navigable in the live browsing check.`);
  }
  if ((scan.signals?.html?.textLength ?? 0) > 250) working.push("The homepage has readable text without relying on a browser.");
  if (!working.length) working.push("The scan completed, but few agent-ready strengths were confirmed.");

  if (tls && tls.brokenIps > 0) {
    blocking.push(`${tls.estimatedFailureRatePct}% of AI agents can hit a broken SSL server.`);
  } else if (!tls && preview?.tlsHealthy === false) {
    blocking.push(preview.warnings[0]?.headline || "Some visitors and AI agents can hit a broken SSL server.");
  }
  if (scan.signals?.http.challenge) blocking.push("A bot wall is stopping assistants before they can read the site.");
  if (scan.signals?.html?.jsShell) blocking.push("Key content appears only after JavaScript, so many agents see an empty page.");
  if (forms === 0) blocking.push("There is no structured lead form for agents to submit.");
  if (journey?.steps.some((step) => step.progression === "blocked" && step.index > 1)) {
    blocking.push("At least one high-value internal page blocked the browsing agent.");
  }
  if (!blocking.length) blocking.push("No major business blocker was confirmed on this scan.");

  const top = plan.critical[0] ?? plan.recommended[0];
  return {
    working: working.slice(0, 3),
    blocking: blocking.slice(0, 3),
    topPriority: top?.title || "Keep search and personal agents able to read public pages.",
    topPriorityDetail: top?.happening || "No urgent IT ticket was generated from this scan.",
  };
}

export function buildDoDont(scan: ScanRecord): { fix: string[]; leave: string[] } {
  const plan = buildActionPlan(scan);
  const fix = [...plan.critical, ...plan.recommended]
    .filter((item) => item.id !== "llms" && item.id !== "well-known-search")
    .slice(0, 5)
    .map((item) => plainFix(item));
  const leave: string[] = [];
  if (plan.policy.some((item) => item.id === "training-declarative" || item.id === "training-enforced")) {
    leave.push("Intentional AI training crawler blocks such as GPTBot or ClaudeBot. This is a policy choice, not a sales outage.");
  }
  leave.push("Optional files such as llms.txt or /.well-known/search. Useful later, not required for the core score.");
  if ((scan.subScores.discovery ?? 0) < 40) {
    leave.push("Building a full agent API before the public pages are readable and convertible.");
  }
  return {
    fix: fix.length ? fix : ["No high-business-impact fix is required this week."],
    leave,
  };
}

export function buildPillars(scan: ScanRecord): Pillar[] {
  const journeyScore = journeyPillarScore(scan.journey);
  const forms = scan.actionability?.formCount ?? 0;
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
  const wanted = [
    { id: "oai-searchbot", group: "Search" as const },
    { id: "perplexitybot", group: "Search" as const },
    { id: "googlebot", group: "Search" as const },
    { id: "chatgpt-user", group: "Personal" as const },
    { id: "claude-user", group: "Personal" as const },
    { id: "perplexity-user", group: "Shopping" as const },
    { id: "google-agent", group: "Shopping" as const },
  ];
  return wanted.map((item) => {
    const agent = scan.agents.find((row) => row.id === item.id);
    const status = agent?.status === "Works" ? "Works" : agent?.status === "Blocked" ? "Blocked" : "Friction";
    return {
      id: item.id,
      name: agent?.name || item.id,
      group: item.group,
      status: agent ? status : "Friction",
    };
  });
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

export function buildCheckedBadges(scan: ScanRecord): CheckedBadge[] {
  const checks = buildWhatWasTested(scan);
  const journey = scan.journey;
  return [
    badge("ssl", "SSL / DNS Pool", scan.diagnostics?.tlsPool?.brokenIps ? "Warning" : "Pass", checks[0]?.evidence || "TLS pool checked"),
    badge("robots", "Robots & Edge Policies", checks[1]?.status || "Info", checks[1]?.evidence || "robots.txt checked"),
    badge("probes", "Live AI User-Agent Probes", checks[2]?.status || "Info", checks[2]?.evidence || "User-Agent probes checked"),
    badge(
      "journey",
      "3-Link Browsing Emulation",
      !journey ? "Info" : journey.steps.some((step) => step.progression === "blocked") ? "Warning" : "Pass",
      journey?.summary || "Browsing emulation was not recorded for this scan.",
    ),
    badge("cta", "Interactive CTAs & Forms", checks[6]?.status || "Info", checks[6]?.evidence || "Forms and CTAs checked"),
  ];
}

export function buildCopyItBrief(scan: ScanRecord): string {
  const bottom = buildBottomLine(scan);
  const tickets = buildItTickets(scan).filter((ticket) => ticket.bucket !== "Optional").slice(0, 5);
  return [
    `IT brief for ${hostnameOf(scan.url)}`,
    `Score: ${scan.overallScore}/100`,
    `Top priority: ${bottom.topPriority}`,
    bottom.topPriorityDetail,
    "",
    "What's blocking business:",
    ...bottom.blocking.map((item) => `- ${item}`),
    "",
    "Hand-off tickets:",
    ...tickets.map((ticket) => `- [${ticket.bucket}] ${ticket.title} · ${ticket.owner} · ${ticket.effort}`),
    "",
    scan.url,
  ].join("\n");
}

export function journeyHeadline(journey: AgentJourney | null | undefined): string {
  if (!journey?.steps.length) return "Browsing emulation was not recorded.";
  return journey.steps
    .map((step) => {
      const mark = step.progression === "ok" ? "OK" : step.progression === "friction" ? "Friction" : "Blocked";
      return `${step.label} (${step.status || "ERR"} ${mark} · ${step.summary})`;
    })
    .join(" → ");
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

function plainFix(item: ActionItem): string {
  if (item.id === "tls-pool") return "Repair the broken secure servers so every visitor and AI agent gets a valid certificate.";
  if (item.id === "waf") return "Stop the bot wall from blocking legitimate AI assistants on public pages.";
  if (item.id === "js-shell" || item.id === "thin-html") return "Put the main offer and next step in the page HTML, not only in JavaScript.";
  if (item.id === "lead-form") return "Add a real contact or lead form agents can complete.";
  if (item.id === "jsonld") return "Add structured business facts so AI search can quote the company accurately.";
  return item.title;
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

function badge(id: string, label: string, status: CheckedBadge["status"], detail: string): CheckedBadge {
  return { id, label, status, detail };
}

export function assistantRoleLabel(agentId: string, scan: ScanRecord): string {
  const agent = scan.agents.find((item) => item.id === agentId);
  return agent ? agentRole(agent) : "Search";
}
