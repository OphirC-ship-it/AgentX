import { AGENTS } from "@/lib/agents";
import { mergeContentSignals } from "@/lib/content-signal";
import type { AgentReport, AgentStatus, ScanRecord } from "@/lib/types";

export type AgentRole = "Search" | "User / Personal Agent" | "Training";
export type MatrixFilter = "all" | "open" | "blocked" | "gap";
export type CheckStatus = "Pass" | "Warning" | "Info";
export type ActionTier = "critical" | "recommended" | "policy";
export type ActionOwner = "Infra / DevOps" | "SEO / Content" | "Policy";
export type NatureKind = "open" | "partial" | "policy" | "technical" | "gap";

export type ExecutiveKpis = {
  openAgents: number;
  policyBlocked: number;
  technicalBlocked: number;
  requiredActions: number;
};

export type AuditCheck = {
  id: string;
  name: string;
  status: CheckStatus;
  evidence: string;
};

export type AgentMatrixRow = {
  id: string;
  name: string;
  vendor: string;
  role: AgentRole;
  declaredPolicy: string;
  observedProbe: string;
  nature: string;
  natureKind: NatureKind;
  status: AgentStatus;
  enforcementGap: boolean;
};

export type ActionItem = {
  id: string;
  tier: ActionTier;
  priority: "Critical" | "Recommended" | "Policy note";
  owner: ActionOwner;
  title: string;
  happening: string;
  steps: string[];
  snippet?: string;
};

export type ActionPlan = {
  critical: ActionItem[];
  recommended: ActionItem[];
  policy: ActionItem[];
};

const USER_AGENT_IDS = new Set([
  "chatgpt-user",
  "claude-user",
  "perplexity-user",
  "google-agent",
  "meta-externalfetcher",
  "mistralai-user",
  "headless-browser",
]);

const TRAINING_AGENT_IDS = new Set([
  "gptbot",
  "claudebot",
  "google-extended",
  "ccbot",
  "meta-externalagent",
  "bytespider",
]);

const TRAINING_AGENT_TOKENS = new Set([
  "GPTBot",
  "ClaudeBot",
  "CCBot",
  "Meta-ExternalAgent",
  "Bytespider",
  "Applebot-Extended",
  "Google-Extended",
]);

export function agentRole(agent: Pick<AgentReport, "id" | "userAgents">): AgentRole {
  const definition = AGENTS.find((item) => item.id === agent.id);
  const token = agent.userAgents[0] || definition?.userAgents[0] || "";
  if (TRAINING_AGENT_IDS.has(agent.id) || TRAINING_AGENT_TOKENS.has(token)) {
    return "Training";
  }
  if (USER_AGENT_IDS.has(agent.id) || definition?.kind === "user-fetch" || definition?.kind === "browser") {
    return "User / Personal Agent";
  }
  return "Search";
}

export function natureOfBlock(agent: AgentReport, scan: ScanRecord): { text: string; kind: NatureKind } {
  const role = agentRole(agent);
  const http = scan.signals?.http;
  const tlsKind = scan.errorDetails?.kind;
  const tlsScanFailure = scan.status === "error" && Boolean(tlsKind?.startsWith("tls"));
  const pool = scan.diagnostics?.tlsPool;
  const tlsTotalFailure = Boolean(pool && pool.totalIps > 0 && pool.healthyIps === 0);

  if (tlsScanFailure || tlsTotalFailure) {
    return { text: "TLS / SSL Certificate Failure", kind: "technical" };
  }

  const probe = agent.observedHttp;
  const homepageChallenge = Boolean(http?.challenge);
  const homepageForbidden = http?.status === 403 || http?.status === 401;
  if (
    homepageChallenge ||
    homepageForbidden ||
    probe?.challenge ||
    probe?.status === 403 ||
    probe?.status === 401
  ) {
    return { text: "Edge / WAF Block (HTTP 403 / Challenge)", kind: "technical" };
  }

  if (probe && (probe.status >= 400 || probe.status === 0 || probe.blocked)) {
    const statusLabel = probe.status ? `HTTP ${probe.status}` : "no response";
    return { text: `Edge / WAF Block (${statusLabel} / Challenge)`, kind: "technical" };
  }

  if (http && (http.status >= 400 || http.status === 0)) {
    return { text: `Edge / WAF Block (HTTP ${http.status || "error"})`, kind: "technical" };
  }

  const declaredBlocked = agent.declaredPolicy === "Blocked" || agent.robots?.allowed === false;
  if (role !== "Training" && declaredBlocked) {
    return { text: "Blocked by robots.txt for User/Search Agent", kind: "technical" };
  }

  if (role === "Training" && (declaredBlocked || agent.status === "Blocked")) {
    const stillOpen = agent.enforcementGap || probe?.status === 200 || (!probe && http?.status === 200);
    if (stillOpen) {
      return {
        text: "Intentional Training Policy (Declarative only — server still returned HTTP 200)",
        kind: "gap",
      };
    }
    return { text: "Intentional Training Policy", kind: "policy" };
  }

  if (agent.enforcementGap) {
    return { text: "Enforcement Gap (Declared blocked, live probe HTTP 200)", kind: "gap" };
  }

  if (agent.status === "Works") {
    return { text: "Open & Readable", kind: "open" };
  }
  if (agent.status === "Partial") {
    return { text: "Open with caveats — reachable, but not fully agent-ready", kind: "partial" };
  }
  return { text: agent.blockedAt || "Blocked", kind: "technical" };
}

export function buildAgentMatrix(scan: ScanRecord): AgentMatrixRow[] {
  return scan.agents.map((agent) => {
    const nature = natureOfBlock(agent, scan);
    const probe = agent.observedHttp;
    return {
      id: agent.id,
      name: agent.name,
      vendor: agent.vendor,
      role: agentRole(agent),
      declaredPolicy: formatDeclaredPolicy(agent),
      observedProbe: formatObservedProbe(probe),
      nature: nature.text,
      natureKind: nature.kind,
      status: agent.status,
      enforcementGap: Boolean(agent.enforcementGap) || nature.kind === "gap",
    };
  });
}

export function filterAgentMatrix(rows: AgentMatrixRow[], filter: MatrixFilter): AgentMatrixRow[] {
  if (filter === "all") return rows;
  if (filter === "open") {
    return rows.filter((row) => (row.natureKind === "open" || row.natureKind === "partial") && !row.enforcementGap);
  }
  if (filter === "gap") return rows.filter((row) => row.enforcementGap || row.natureKind === "gap");
  return rows.filter(
    (row) => row.natureKind === "policy" || row.natureKind === "technical" || row.natureKind === "gap" || row.enforcementGap,
  );
}

export function buildExecutiveKpis(scan: ScanRecord): ExecutiveKpis {
  const rows = buildAgentMatrix(scan);
  const accessRows = rows.filter((row) => row.role !== "Training");
  const openAgents = accessRows.filter((row) => {
    const agent = scan.agents.find((item) => item.id === row.id);
    return Boolean(agent && isAllowedAndReachable(agent, scan, row));
  }).length;
  const policyBlocked = rows.filter((row) => row.role === "Training" && (row.natureKind === "policy" || row.natureKind === "gap")).length;
  const technicalBlocked = accessRows.filter((row) => row.natureKind === "technical").length;
  const plan = buildActionPlan(scan);
  return {
    openAgents,
    policyBlocked,
    technicalBlocked,
    requiredActions: plan.critical.length + plan.recommended.length,
  };
}

export function buildWhatWasTested(scan: ScanRecord): AuditCheck[] {
  const signals = scan.signals;
  const http = signals?.http;
  const html = signals?.html;
  const tls = scan.diagnostics?.tlsPool;
  const probes = signals?.probes ? Object.values(signals.probes) : [];
  const content = signals
    ? mergeContentSignals(signals.robots.rawPreview, signals.http.contentSignal || signals.cloudflare?.contentSignal.raw)
    : null;
  const actionability = scan.actionability ?? html?.actionability ?? null;
  const https = scan.url.startsWith("https://") || Boolean(http?.finalUrl.startsWith("https://"));

  const tlsBroken = tls?.brokenIps ?? 0;
  const homepageOk = Boolean(http && http.status >= 200 && http.status < 400 && !http.challenge);
  const tlsStatus: CheckStatus =
    scan.status === "error" && scan.errorDetails?.kind?.startsWith("tls")
      ? "Warning"
      : !https || !homepageOk || tlsBroken > 0
        ? "Warning"
        : "Pass";

  const robotsPresent = Boolean(signals?.robots.present);
  const probeCount = probes.length;
  const probeBlocked = probes.filter((probe) => probe.observedHttp.blocked || probe.observedHttp.challenge).length;
  const robotsTag = http?.xRobotsTag || "";
  const restrictiveHeader = /noindex|none|noai/i.test(robotsTag) || content?.search === "no" || content?.aiInput === "no";
  const textLength = html?.textLength ?? 0;
  const landmarks = html?.landmarks ?? [];
  const jsonLdTypes = html?.jsonLdTypes ?? [];
  const openGraph = html?.openGraph ?? [];
  const sitemapPresent = Boolean(signals?.discovery.sitemap.present);
  const canonical = Boolean(html?.hasCanonical);
  const formCount = actionability?.formCount ?? 0;
  const mailtoCount = actionability?.mailto.length ?? 0;
  const telCount = actionability?.tel.length ?? 0;
  const cloudflareDetected = Boolean(scan.cloudflare?.detected || signals?.cloudflare?.detected);
  const botSync = Boolean(scan.cloudflare?.botPreferenceSync || signals?.cloudflare?.botPreferenceSync.detected);
  const searchPresent = Boolean(
    scan.cloudflare?.searchForAgents.present || signals?.discovery.searchForAgents?.present,
  );

  return [
    {
      id: "https-tls",
      name: "Homepage HTTPS / TLS & Latency",
      status: tlsStatus,
      evidence: [
        https ? "HTTPS" : "HTTP only",
        http ? `HTTP ${http.status}` : scan.status === "error" ? "homepage fetch failed" : "status unavailable",
        `${scan.latencyMs} ms`,
        tls
          ? `TLS pool ${tls.healthyIps}/${tls.totalIps} healthy${tls.brokenIps ? ` (~${tls.estimatedFailureRatePct}% failure)` : ""}`
          : "TLS pool not recorded",
        http?.challenge ? `challenge: ${http.challengeReasons.join(", ") || "detected"}` : "no challenge",
      ].join(" · "),
    },
    {
      id: "robots",
      name: "robots.txt Policy Directives",
      status: robotsPresent ? "Pass" : "Warning",
      evidence: robotsPresent
        ? `Present (HTTP ${signals?.robots.status ?? "n/a"}) · ${signals?.robots.sitemaps.length ?? 0} sitemap directive(s) · ${summarizeRobots(signals?.robots.rawPreview)}`
        : "No robots.txt found; crawlers default to allowed.",
    },
    {
      id: "ua-probes",
      name: "Live Per-Agent User-Agent HTTP Probes",
      status: probeCount === 0 ? "Info" : probeBlocked > 0 ? "Warning" : "Pass",
      evidence:
        probeCount === 0
          ? "No live User-Agent probes were recorded for this scan."
          : `${probeCount} probes run · ${probeCount - probeBlocked} clean · ${probeBlocked} blocked or challenged · ${probes
              .map((probe) => `${probe.name} HTTP ${probe.observedHttp.status}`)
              .join(", ")}`,
    },
    {
      id: "headers",
      name: "Content-Signal & X-Robots-Tag Headers",
      status: restrictiveHeader ? "Warning" : content?.raw || robotsTag ? "Pass" : "Info",
      evidence: `X-Robots-Tag: ${robotsTag || "none"} · Content-Signal: ${content?.raw || http?.contentSignal || "none"} · search=${content?.search ?? "unset"} · ai-input=${content?.aiInput ?? "unset"} · ai-train=${content?.aiTrain ?? "unset"}`,
    },
    {
      id: "html",
      name: "Server-Rendered HTML & Semantic Landmarks",
      status: !html ? "Warning" : html.jsShell || textLength < 250 || landmarks.length < 2 ? "Warning" : "Pass",
      evidence: html
        ? `${html.textLength} characters of server-rendered text · landmarks: ${landmarks.join(", ") || "none"} · JS shell: ${html.jsShell ? "yes" : "no"} · H1 count: ${html.h1Count}`
        : "Homepage HTML could not be parsed.",
    },
    {
      id: "metadata",
      name: "Machine-Readable Metadata",
      status: jsonLdTypes.length && openGraph.length && sitemapPresent && canonical ? "Pass" : "Warning",
      evidence: `JSON-LD types: ${jsonLdTypes.join(", ") || "none"} · OpenGraph: ${openGraph.join(", ") || "none"} · sitemap.xml: ${
        sitemapPresent ? signals?.discovery.sitemap.url || "present" : "missing"
      } · canonical: ${canonical ? "present" : "missing"}`,
    },
    {
      id: "actionability",
      name: "Actionability & Lead Capture",
      status: formCount > 0 || mailtoCount > 0 || telCount > 0 ? "Pass" : "Warning",
      evidence: `${formCount} <form> element(s) vs ${mailtoCount} mailto: link(s) and ${telCount} tel: link(s)${
        actionability?.summary ? ` · ${actionability.summary}` : ""
      }`,
    },
    {
      id: "cloudflare",
      name: "Cloudflare Edge, Bot Preference Sync & /.well-known/search",
      status: botSync || !searchPresent ? "Warning" : cloudflareDetected ? "Pass" : "Info",
      evidence: `Cloudflare edge: ${cloudflareDetected ? "detected" : "not detected"} · Bot Preference Sync: ${
        botSync ? "managed block detected" : "not detected"
      } · /.well-known/search: ${searchPresent ? "present" : "missing"}`,
    },
  ];
}

export function buildActionPlan(scan: ScanRecord): ActionPlan {
  const critical: ActionItem[] = [];
  const recommended: ActionItem[] = [];
  const policy: ActionItem[] = [];
  const signals = scan.signals;
  const html = signals?.html;
  const host = hostnameOf(scan.url);
  const matrix = buildAgentMatrix(scan);
  const tls = scan.diagnostics?.tlsPool;

  if (scan.status === "error" && scan.errorDetails) {
    critical.push({
      id: "scan-error",
      tier: "critical",
      priority: "Critical",
      owner: "Infra / DevOps",
      title: scan.errorDetails.headline,
      happening: scan.errorDetails.explanation,
      steps: [scan.errorDetails.recommendation, "Re-scan the public homepage after the origin is reachable over HTTPS."],
      snippet: scan.errorDetails.wwwUrl ? `curl -I ${scan.errorDetails.wwwUrl}` : `curl -I ${scan.url}`,
    });
  }

  if (tls && tls.brokenIps > 0) {
    const broken = tls.results.filter((row) => row.status !== "ok");
    critical.push({
      id: "tls-pool",
      tier: "critical",
      priority: "Critical",
      owner: "Infra / DevOps",
      title: "Repair TLS on every public DNS IP",
      happening:
        tls.diagnosis?.impactSummary ||
        `${tls.brokenIps} of ${tls.totalIps} public IPs failed TLS for ${tls.hostname}.`,
      steps: tls.diagnosis?.remediationSteps?.length
        ? tls.diagnosis.remediationSteps
        : [
            `Install a certificate that covers ${tls.hostname} on every origin IP.`,
            "Confirm each A/AAAA record presents the same hostname in the certificate SAN list.",
          ],
      snippet:
        tls.diagnosis?.verificationCommand ||
        (broken[0]
          ? `openssl s_client -servername ${tls.hostname} -connect ${broken[0].ip}:443 </dev/null`
          : undefined),
    });
  }

  if (signals?.http.challenge || signals?.http.status === 403) {
    critical.push({
      id: "waf",
      tier: "critical",
      priority: "Critical",
      owner: "Infra / DevOps",
      title: "Allow reputable AI agents through the edge challenge",
      happening: signals.http.challenge
        ? `The homepage returned a bot challenge (${signals.http.challengeReasons.join(", ") || "challenge detected"}).`
        : `The homepage returned HTTP ${signals.http.status}.`,
      steps: [
        "Review WAF, bot-fight, and challenge rules for public marketing pages.",
        "Allow documented Search and User/Personal agent User-Agents to fetch public HTML.",
        "Keep training-crawler policy separate from search and user-agent access.",
      ],
      snippet: `# Example Cloudflare WAF skip for public pages\n(http.request.uri.path eq "/" and http.user_agent contains "OAI-SearchBot")`,
    });
  } else if (signals && signals.http.status >= 400) {
    critical.push({
      id: "http-error",
      tier: "critical",
      priority: "Critical",
      owner: "Infra / DevOps",
      title: `Restore a successful homepage response (HTTP ${signals.http.status})`,
      happening: `Agents received HTTP ${signals.http.status} at ${signals.http.finalUrl}.`,
      steps: ["Fix the origin or CDN error for the public homepage.", "Confirm HTTPS returns 200 without a challenge."],
      snippet: `curl -I ${signals.http.finalUrl}`,
    });
  }

  if (html?.jsShell) {
    critical.push({
      id: "js-shell",
      tier: "critical",
      priority: "Critical",
      owner: "SEO / Content",
      title: "Server-render the primary homepage content",
      happening: `The homepage looks like a JavaScript shell with only ${html.textLength} characters of server-rendered text.`,
      steps: [
        "Render the main headline, offer, and contact path in the initial HTML.",
        "Keep client-side hydration for interactivity after the first paint.",
      ],
      snippet: "<!-- Put the H1, offer, and contact CTA in server-rendered HTML, not only after JavaScript runs. -->",
    });
  } else if (html && html.textLength < 250) {
    critical.push({
      id: "thin-html",
      tier: "critical",
      priority: "Critical",
      owner: "SEO / Content",
      title: "Publish readable server-rendered copy",
      happening: `Only ${html.textLength} characters of text were available without JavaScript.`,
      steps: ["Add a clear H1, supporting paragraph, and contact path to the initial HTML response."],
    });
  }

  const blockedAccess = matrix.filter((row) => row.role !== "Training" && row.natureKind === "technical" && row.declaredPolicy.startsWith("Blocked"));
  if (blockedAccess.length) {
    critical.push({
      id: "robots-access",
      tier: "critical",
      priority: "Critical",
      owner: "Policy",
      title: "Unblock Search and User/Personal agents in robots.txt",
      happening: `${blockedAccess.map((row) => row.name).join(", ")} ${blockedAccess.length === 1 ? "is" : "are"} disallowed for public content.`,
      steps: [
        "Allow Search and User/Personal agents on public marketing paths.",
        "Keep training crawlers in a separate robots.txt group if you want them blocked.",
      ],
      snippet: blockedAccess
        .slice(0, 4)
        .map((row) => `User-agent: ${row.name}\nAllow: /`)
        .join("\n\n"),
    });
  }

  if (html && html.landmarks.length < 2) {
    recommended.push({
      id: "landmarks",
      tier: "recommended",
      priority: "Recommended",
      owner: "SEO / Content",
      title: "Add semantic HTML landmarks",
      happening: `Only ${html.landmarks.length} landmark(s) were found: ${html.landmarks.join(", ") || "none"}.`,
      steps: ["Wrap the page in header, nav, main, and footer so agents can navigate the structure."],
      snippet: "<header>…</header>\n<nav>…</nav>\n<main>…</main>\n<footer>…</footer>",
    });
  }

  if (html && !html.jsonLdCount) {
    recommended.push({
      id: "jsonld",
      tier: "recommended",
      priority: "Recommended",
      owner: "SEO / Content",
      title: "Add Schema.org JSON-LD",
      happening: "No JSON-LD types were detected on the homepage.",
      steps: ["Publish Organization or WebSite JSON-LD in the server-rendered HTML."],
      snippet: `<script type="application/ld+json">\n{\n  "@context": "https://schema.org",\n  "@type": "Organization",\n  "name": "${host}",\n  "url": "${scan.url}"\n}\n</script>`,
    });
  }

  if (html && html.openGraph.length === 0) {
    recommended.push({
      id: "opengraph",
      tier: "recommended",
      priority: "Recommended",
      owner: "SEO / Content",
      title: "Add OpenGraph tags",
      happening: "No OpenGraph tags were detected.",
      steps: ["Add og:title, og:description, and og:url to the homepage head."],
      snippet: `<meta property="og:title" content="${html.title || host}" />\n<meta property="og:url" content="${scan.url}" />`,
    });
  }

  if (signals && !signals.discovery.sitemap.present) {
    recommended.push({
      id: "sitemap",
      tier: "recommended",
      priority: "Recommended",
      owner: "SEO / Content",
      title: "Publish sitemap.xml",
      happening: "No sitemap.xml was found from robots.txt or the default /sitemap.xml path.",
      steps: ["Publish a sitemap and reference it from robots.txt."],
      snippet: `Sitemap: https://${host}/sitemap.xml`,
    });
  }

  if (html && !html.hasCanonical) {
    recommended.push({
      id: "canonical",
      tier: "recommended",
      priority: "Recommended",
      owner: "SEO / Content",
      title: "Add a canonical URL",
      happening: "The homepage did not declare a canonical link.",
      steps: ["Add a canonical tag that points at the preferred HTTPS homepage."],
      snippet: `<link rel="canonical" href="${scan.url}" />`,
    });
  }

  const actionability = scan.actionability ?? html?.actionability;
  if (actionability && actionability.formCount === 0) {
    recommended.push({
      id: "lead-form",
      tier: "recommended",
      priority: "Recommended",
      owner: "SEO / Content",
      title: "Add a machine-readable lead-capture form",
      happening: `${actionability.formCount} forms vs ${actionability.mailto.length} mailto: and ${actionability.tel.length} tel: links. ${actionability.summary}`,
      steps: [
        "Add a contact or lead form with labeled inputs and a submit control.",
        "Keep mailto: and tel: links as a fallback for agents that cannot submit forms.",
      ],
      snippet: `<form action="/contact" method="post">\n  <label>Email <input type="email" name="email" required /></label>\n  <button type="submit">Request a call</button>\n</form>`,
    });
  }

  if (signals && !signals.llms.llmsTxt.present) {
    recommended.push({
      id: "llms",
      tier: "recommended",
      priority: "Recommended",
      owner: "SEO / Content",
      title: "Publish llms.txt",
      happening: "llms.txt was not found. This optional protocol does not reduce the core score, but it helps agents find key pages.",
      steps: ["Publish /llms.txt with a short site summary and links to primary pages."],
      snippet: `# ${host}\n> Official site summary for AI agents.\n\n- [Home](${scan.url})`,
    });
  }

  if (signals && !signals.discovery.searchForAgents?.present) {
    recommended.push({
      id: "well-known-search",
      tier: "recommended",
      priority: "Recommended",
      owner: "Infra / DevOps",
      title: "Consider /.well-known/search",
      happening: signals.discovery.searchForAgents?.note || "No Search for Agents endpoint was detected at /.well-known/search.",
      steps: [
        "If you use Cloudflare Search for Agents, publish the well-known endpoint.",
        "This is optional and does not reduce the core readiness score.",
      ],
      snippet: `https://${host}/.well-known/search`,
    });
  }

  const trainingGaps = matrix.filter((row) => row.role === "Training" && (row.natureKind === "gap" || row.enforcementGap));
  const trainingPolicy = matrix.filter((row) => row.role === "Training" && row.natureKind === "policy");
  if (trainingGaps.length) {
    policy.push({
      id: "training-declarative",
      tier: "policy",
      priority: "Policy note",
      owner: "Policy",
      title: "Training crawlers are blocked in robots.txt only",
      happening: `${trainingGaps.map((row) => row.name).join(", ")} ${
        trainingGaps.length === 1 ? "is" : "are"
      } disallowed in robots.txt, but the live probe still returned HTTP 200. No fix required unless you want hard edge enforcement via Cloudflare/WAF.`,
      steps: [
        "Leave the declarative robots.txt policy in place if a polite crawler block is enough.",
        "If you want hard enforcement, add a Cloudflare/WAF rule that returns 403 to those training User-Agents.",
      ],
      snippet: trainingGaps
        .slice(0, 4)
        .map((row) => `User-agent: ${row.name}\nDisallow: /`)
        .join("\n\n"),
    });
  } else if (trainingPolicy.length) {
    policy.push({
      id: "training-enforced",
      tier: "policy",
      priority: "Policy note",
      owner: "Policy",
      title: "Training crawler blocks are an intentional policy",
      happening: `${trainingPolicy.map((row) => row.name).join(", ")} ${
        trainingPolicy.length === 1 ? "is" : "are"
      } blocked. This does not reduce the AgentX readiness score.`,
      steps: ["Keep Search and User/Personal agents allowed if you still want AI answers and assistants to read public pages."],
    });
  }

  const accessGaps = matrix.filter((row) => row.role !== "Training" && row.enforcementGap);
  if (accessGaps.length) {
    policy.push({
      id: "access-gap",
      tier: "policy",
      priority: "Policy note",
      owner: "Infra / DevOps",
      title: "Search or User agents are declared blocked but still reachable",
      happening: `${accessGaps.map((row) => row.name).join(", ")} received HTTP 200 even though robots.txt declares a block.`,
      steps: [
        "If the robots.txt block is intentional, enforce it at the edge.",
        "If those agents should read the site, remove the Disallow rule so declared policy matches reality.",
      ],
    });
  }

  if (scan.cloudflare?.botPreferenceSync) {
    policy.push({
      id: "bot-sync",
      tier: "policy",
      priority: "Policy note",
      owner: "Policy",
      title: "Cloudflare Bot Preference Sync is active",
      happening: "A managed Cloudflare bot preference or block signal was detected. Confirm it matches the robots.txt policy you intend.",
      steps: ["Review Cloudflare AI Crawl Control and Bot Preference Sync so Search, User, and Training categories match your policy."],
    });
  }

  return { critical, recommended, policy };
}

export function buildCopySummary(scan: ScanRecord): string {
  const kpis = buildExecutiveKpis(scan);
  const plan = buildActionPlan(scan);
  const host = hostnameOf(scan.url);
  const lines = [
    `AgentX executive audit for ${host}`,
    `McCann Digital · The Agent & The Caveman`,
    `Score: ${scan.overallScore}/100 · Access ${scan.subScores.access} · Readability ${scan.subScores.readability} · Metadata ${scan.subScores.metadata} · Policy ${scan.subScores.policy}`,
    `Open agents: ${kpis.openAgents} · Intentional policy blocks: ${kpis.policyBlocked} · Technical blocks: ${kpis.technicalBlocked} · Required actions: ${kpis.requiredActions}`,
    ...scan.highlights.slice(0, 4),
  ];
  if (plan.critical[0]) lines.push(`Top critical fix: ${plan.critical[0].title}`);
  else if (plan.recommended[0]) lines.push(`Top recommendation: ${plan.recommended[0].title}`);
  lines.push(`Scanned ${new Date(scan.createdAt).toISOString()} · ${scan.url}`);
  return lines.join("\n");
}

export function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "site";
  }
}

function isAllowedAndReachable(agent: AgentReport, scan: ScanRecord, row: AgentMatrixRow): boolean {
  if (row.role === "Training") return false;
  if (row.natureKind === "technical" || row.natureKind === "policy") return false;
  if (agent.declaredPolicy === "Blocked" || agent.robots?.allowed === false) return false;
  const probe = agent.observedHttp;
  if (probe) {
    return probe.status >= 200 && probe.status < 400 && !probe.blocked && !probe.challenge;
  }
  const http = scan.signals?.http;
  if (http) return http.status >= 200 && http.status < 400 && !http.challenge;
  return agent.status === "Works" || agent.status === "Partial";
}

function formatDeclaredPolicy(agent: AgentReport): string {
  const declared = agent.declaredPolicy || (agent.robots ? (agent.robots.allowed ? "Allowed" : "Blocked") : "Unspecified");
  if (agent.robots?.matchedRule) return `${declared} · ${agent.robots.matchedRule}`;
  return declared;
}

function formatObservedProbe(probe: AgentReport["observedHttp"]): string {
  if (!probe) return "Not probed";
  return `HTTP ${probe.status}${probe.challenge ? " · challenge" : ""}${probe.matchesBaseline ? " · matches baseline" : " · differs from baseline"}`;
}

function summarizeRobots(raw: string | null | undefined): string {
  if (!raw) return "empty file";
  const compact = raw.replace(/\s+/g, " ").trim();
  return compact.length > 140 ? `${compact.slice(0, 137)}…` : compact;
}
