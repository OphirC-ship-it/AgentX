import { evaluateRobots, parseRobots } from "@/lib/robots";
import { LIVE_UA_PROBES } from "@/lib/ua-identities";
import type { ReportLang } from "@/lib/report-mode";
import type {
  AgentReport,
  CloudflareReport,
  InstinctProbe,
  ObservedHttp,
  RobotsDecision,
  ScanRecord,
  TeaserScan,
  UaProbeResult,
} from "@/lib/types";

export const VISITOR_SAME_MIN = 90;
export const VISITOR_PARTIAL_MIN = 60;

export type VisitorMood = "love" | "ok" | "confused" | "blocked";
export type SameAsHuman = "yes" | "partial" | "no" | "unknown";
export type VisitorGroup = "leading" | "also";

export type VisitorTech = {
  checkedVia: string;
  userAgentSent: string | null;
  robotsToken: string | null;
  robotsAllowed: boolean | null;
  robotsRule: string | null;
  httpStatus: number | null;
  challenge: boolean | null;
  cloudflareDetected: boolean;
  cloudflareNote: string | null;
  identitySource: string;
};

export type VisitorCard = {
  id: string;
  name: string;
  vendor: string;
  mark: string;
  group: VisitorGroup;
  mood: VisitorMood;
  face: string;
  sentence: string;
  sameAsHuman: SameAsHuman;
  sameAsHumanLabel: string;
  identityNote: string | null;
  tech: VisitorTech | null;
};

export type VisitorReport = {
  cards: VisitorCard[];
};

type ProbeView = {
  id: string;
  status: number | null;
  blocked: boolean;
  challenge: boolean;
  matchesBaseline: boolean;
  similarityPct: number | null;
  userAgent: string | null;
  robotsAllowed: boolean | null;
  robotsRule: string | null;
};

type VisitorSource = {
  httpStatus: number;
  challenge: boolean;
  probes: Record<string, ProbeView>;
  robots: Record<string, RobotsDecision>;
  robotsText: string | null;
  cloudflare: CloudflareReport | null;
  agents: Array<Pick<AgentReport, "id" | "name" | "status"> & { observedHttp?: ObservedHttp | null }>;
  instinct?: InstinctProbe | null;
  includeTech: boolean;
};

const FACE: Record<VisitorMood, string> = {
  love: "😍",
  ok: "🙂",
  confused: "😬",
  blocked: "🚫",
};

const PROBE_BY_ID = Object.fromEntries(LIVE_UA_PROBES.map((item) => [item.id, item]));

export function buildVisitorReport(input: {
  httpStatus: number;
  challenge: boolean;
  probes?: Record<string, UaProbeResult> | null;
  robots?: Record<string, RobotsDecision> | null;
  robotsText?: string | null;
  cloudflare?: CloudflareReport | null;
  agents?: Array<Pick<AgentReport, "id" | "name" | "status"> & { observedHttp?: ObservedHttp | null }>;
  reliability?: ScanRecord["reliability"];
  instinct?: InstinctProbe | null;
  includeTech: boolean;
  lang: ReportLang;
}): VisitorReport {
  const probes: Record<string, ProbeView> = {};
  for (const probe of Object.values(input.probes ?? {})) {
    const parity = input.reliability?.probes.find((item) => item.id === probe.id);
    probes[probe.id] = {
      id: probe.id,
      status: probe.observedHttp.status,
      blocked: probe.observedHttp.blocked,
      challenge: probe.observedHttp.challenge,
      matchesBaseline: probe.observedHttp.matchesBaseline,
      similarityPct: probe.similarityPct ?? parity?.similarityPct ?? null,
      userAgent: probe.userAgent,
      robotsAllowed: probe.declaredPolicy === "Blocked" ? false : probe.declaredPolicy === "Allowed" ? true : null,
      robotsRule: null,
    };
  }
  return {
    cards: visitorCards({
      httpStatus: input.httpStatus,
      challenge: input.challenge,
      probes,
      robots: input.robots ?? {},
      robotsText: input.robotsText ?? null,
      cloudflare: input.cloudflare ?? null,
      agents: input.agents ?? [],
      instinct: input.instinct ?? null,
      includeTech: input.includeTech,
    }, input.lang),
  };
}

export function visitorsFromScan(
  scan: (TeaserScan & { locked: true }) | (ScanRecord & { locked: false }),
  lang: ReportLang,
): VisitorReport {
  if (scan.visitors?.cards.length) {
    return localizeStored(scan.visitors, lang, !scan.locked);
  }
  const full = scan.locked ? null : scan;
  return buildVisitorReport({
    httpStatus: full?.signals?.http.status ?? (scan.journey?.steps[0]?.status ?? 200),
    challenge: Boolean(full?.signals?.http.challenge) || Boolean(scan.journey?.steps.some((step) => step.challenge)),
    probes: full?.signals?.probes ?? null,
    robots: full?.signals?.robots.agents ?? null,
    robotsText: full?.signals?.robots.rawPreview ?? null,
    cloudflare: scan.cloudflare ?? null,
    agents: scan.agents,
    reliability: full?.reliability ?? full?.signals?.reliability ?? null,
    instinct: scan.instinctProbe ?? null,
    includeTech: !scan.locked,
    lang,
  });
}

export function visitorTechBrief(report: VisitorReport): string {
  return report.cards
    .map((card) => {
      const tech = card.tech;
      if (!tech) return `${card.name}: ${card.mood}`;
      return [
        `${card.name} (${card.vendor})`,
        `checked via: ${tech.checkedVia}`,
        `user-agent sent: ${tech.userAgentSent ?? "none"}`,
        `robots token: ${tech.robotsToken ?? "none"}`,
        `robots allowed: ${tech.robotsAllowed == null ? "unknown" : tech.robotsAllowed ? "yes" : "no"}`,
        `robots rule: ${tech.robotsRule ?? "none"}`,
        `HTTP status: ${tech.httpStatus ?? "unknown"}`,
        `challenge: ${tech.challenge == null ? "unknown" : tech.challenge ? "yes" : "no"}`,
        `Cloudflare detected: ${tech.cloudflareDetected ? "yes" : "no"}`,
        tech.cloudflareNote ? `Cloudflare: ${tech.cloudflareNote}` : null,
        `source: ${tech.identitySource}`,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
}

function visitorCards(source: VisitorSource, lang: ReportLang): VisitorCard[] {
  const leading = [
    productCard("chatgpt", "ChatGPT", "OpenAI", "GPT", "leading", source, lang, {
      primary: "chatgpt-user",
      also: ["oai-searchbot"],
      robotsTokens: ["ChatGPT-User", "OAI-SearchBot"],
      honorsRobots: false,
    }),
    productCard("claude", "Claude", "Anthropic", "Cl", "leading", source, lang, {
      primary: "claude-user",
      also: ["claude-searchbot", "claude-agent"],
      robotsTokens: ["Claude-User", "Claude-SearchBot", "Claude-Agent"],
      honorsRobots: true,
    }),
    geminiCard(source, lang),
    productCard("perplexity", "Perplexity", "Perplexity", "Px", "leading", source, lang, {
      primary: "perplexity-user",
      also: ["perplexitybot"],
      robotsTokens: ["Perplexity-User", "PerplexityBot"],
      honorsRobots: false,
    }),
    proxyCard("grok", "Grok", "xAI", "Gk", source, lang, {
      noteHe: "נבדק דרך פרופיל דפדפן רגיל, כי ל-xAI אין זהות מתועדת.",
      noteEn: "Checked through a regular browser profile, because xAI publishes no documented identity.",
      checkedVia: "generic browser profile",
      identitySource: "xAI publishes no crawler user agent or robots.txt token.",
      personalId: null,
      robotsHint: grokRobotsDecision(source.robotsText),
    }),
    productCard("muse", "Muse", "Meta", "Mu", "leading", source, lang, {
      primary: "meta-externalfetcher",
      also: ["meta-externalagent"],
      robotsTokens: ["meta-externalfetcher", "Meta-ExternalFetcher", "meta-externalagent"],
      honorsRobots: false,
      noteHe: "נבדק דרך המנוע של Meta.",
      noteEn: "Checked through Meta's documented fetcher.",
      personalId: "muse",
    }),
    proxyCard("dots", "Dots", "OpenAI", "Do", source, lang, {
      noteHe: "נבדק דרך פרופיל דפדפן רגיל, כי OpenAI לא מפרסם זהות נפרדת ל-Dots.",
      noteEn: "Checked through a regular browser profile, because OpenAI publishes no separate Dots identity.",
      checkedVia: "generic browser profile",
      identitySource: "https://developers.openai.com/commerce/agent-access",
      personalId: "dots",
      robotsHint: null,
    }),
    instinctCard(source, lang),
  ];

  const alsoIds = [
    "gptbot",
    "oai-searchbot",
    "chatgpt-user",
    "claudebot",
    "claude-searchbot",
    "claude-user",
    "claude-agent",
    "perplexitybot",
    "perplexity-user",
    "googlebot",
    "google-agent",
    "google-extended",
    "meta-externalagent",
    "meta-externalfetcher",
    "bingbot",
    "applebot",
    "ccbot",
    "mistralai-user",
  ];

  const also = alsoIds.map((id) =>
    id === "google-extended" ? googleExtendedCard(source, lang) : identityCard(id, source, lang),
  );

  return [...leading, ...also];
}

function productCard(
  id: string,
  name: string,
  vendor: string,
  mark: string,
  group: VisitorGroup,
  source: VisitorSource,
  lang: ReportLang,
  spec: {
    primary: string;
    also: string[];
    robotsTokens: string[];
    honorsRobots: boolean;
    noteHe?: string;
    noteEn?: string;
    personalId?: string;
  },
): VisitorCard {
  const primary = probeOf(source, spec.primary);
  const companions = spec.also.map((item) => probeOf(source, item)).filter((item): item is ProbeView => Boolean(item));
  const robots = robotsFor(source, spec.robotsTokens);
  const personal = spec.personalId ? personalStatus(source, spec.personalId) : null;
  const outcome = judge(source, primary, companions, robots, spec.honorsRobots, personal);
  return finishCard({
    id,
    name,
    vendor,
    mark,
    group,
    outcome,
    lang,
    identityNote: lang === "he" ? spec.noteHe ?? null : spec.noteEn ?? null,
    tech: source.includeTech
      ? {
          checkedVia: PROBE_BY_ID[spec.primary]?.name ?? spec.primary,
          userAgentSent: primary?.userAgent ?? PROBE_BY_ID[spec.primary]?.userAgent ?? null,
          robotsToken: spec.robotsTokens[0] ?? null,
          robotsAllowed: robots.allowed,
          robotsRule: robots.rule,
          httpStatus: primary?.status ?? null,
          challenge: primary?.challenge ?? null,
          cloudflareDetected: Boolean(source.cloudflare?.detected),
          cloudflareNote: personal,
          identitySource: PROBE_BY_ID[spec.primary]?.source ?? "documented identity",
        }
      : null,
  });
}

function geminiCard(source: VisitorSource, lang: ReportLang): VisitorCard {
  const agent = probeOf(source, "google-agent");
  const bot = probeOf(source, "googlebot");
  const extended = robotsFor(source, ["Google-Extended"]);
  const outcome = judge(source, agent ?? bot, bot ? [bot] : [], extended, true, personalStatus(source, "gemini-tasks"));
  return finishCard({
    id: "gemini",
    name: "Gemini",
    vendor: "Google",
    mark: "Ge",
    group: "leading",
    outcome,
    lang,
    identityNote:
      lang === "he"
        ? "נבדק דרך המנוע של Google. לכלל של Gemini אין זהות בקשה נפרדת."
        : "Checked through Google's documented engine. Gemini's content rule has no separate request identity.",
    tech: source.includeTech
      ? {
          checkedVia: "Google-Agent and Googlebot",
          userAgentSent: agent?.userAgent ?? PROBE_BY_ID["google-agent"]?.userAgent ?? null,
          robotsToken: "Google-Extended",
          robotsAllowed: extended.allowed,
          robotsRule: extended.rule,
          httpStatus: agent?.status ?? bot?.status ?? null,
          challenge: agent?.challenge ?? bot?.challenge ?? null,
          cloudflareDetected: Boolean(source.cloudflare?.detected),
          cloudflareNote: personalStatus(source, "gemini-tasks"),
          identitySource: "https://developers.google.com/crawling/docs/google-extended",
        }
      : null,
  });
}

function googleExtendedCard(source: VisitorSource, lang: ReportLang): VisitorCard {
  const bot = probeOf(source, "googlebot");
  const robots = robotsFor(source, ["Google-Extended"]);
  const outcome = judge(source, bot, [], robots, true, null);
  return finishCard({
    id: "google-extended",
    name: "Google-Extended",
    vendor: "Google",
    mark: "GX",
    group: "also",
    outcome,
    lang,
    identityNote:
      lang === "he"
        ? "נבדק דרך המנוע של Googlebot. ל-Google-Extended אין מחרוזת בקשה נפרדת."
        : "Checked through Googlebot. Google-Extended has no separate request string.",
    tech: source.includeTech
      ? {
          checkedVia: "Googlebot",
          userAgentSent: bot?.userAgent ?? PROBE_BY_ID.googlebot?.userAgent ?? null,
          robotsToken: "Google-Extended",
          robotsAllowed: robots.allowed,
          robotsRule: robots.rule,
          httpStatus: bot?.status ?? null,
          challenge: bot?.challenge ?? null,
          cloudflareDetected: Boolean(source.cloudflare?.detected),
          cloudflareNote: null,
          identitySource: "https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers",
        }
      : null,
  });
}

function identityCard(id: string, source: VisitorSource, lang: ReportLang): VisitorCard {
  const probeDef = PROBE_BY_ID[id];
  const probe = probeOf(source, id);
  const robots = robotsFor(source, [probeDef?.robotsToken ?? id, probeDef?.name ?? id]);
  const honorsRobots = probeDef?.role !== "user";
  const outcome = judge(source, probe, [], robots, honorsRobots, null);
  return finishCard({
    id,
    name: probeDef?.name ?? id,
    vendor: vendorFor(id),
    mark: (probeDef?.name ?? id).slice(0, 2),
    group: "also",
    outcome,
    lang,
    identityNote: null,
    tech: source.includeTech
      ? {
          checkedVia: probeDef?.name ?? id,
          userAgentSent: probe?.userAgent ?? probeDef?.userAgent ?? null,
          robotsToken: probeDef?.robotsToken ?? null,
          robotsAllowed: robots.allowed,
          robotsRule: robots.rule,
          httpStatus: probe?.status ?? null,
          challenge: probe?.challenge ?? null,
          cloudflareDetected: Boolean(source.cloudflare?.detected),
          cloudflareNote: null,
          identitySource: probeDef?.source ?? "documented identity",
        }
      : null,
  });
}

function instinctCard(source: VisitorSource, lang: ReportLang): VisitorCard {
  const probe = source.instinct;
  const blocked = Boolean(probe?.ran && (probe.challenge || probe.blocked));
  const mood: VisitorMood = !probe?.ran ? "confused" : blocked ? "blocked" : "love";
  const resultHe = !probe?.ran
    ? "בדיקת הדפדפן לא רצה הפעם."
    : blocked
      ? "ההגנות עצרו אותו במסך בדיקה או בחסימה."
      : "ההגנות לא עצרו אותו, והוא ראה את הדף.";
  const resultEn = !probe?.ran
    ? "The browser check did not run this time."
    : blocked
      ? "Your defenses stopped it with a challenge or a block."
      : "Your defenses did not stop it, and it saw the page.";
  const leadHe = "אינסטינקט נכנס כמו לקוח רגיל. השאלה היא אם ההגנות שלך עוצרות אותו";
  const leadEn = "Instinct comes in like a regular customer. The question is whether your defenses stop it.";
  return {
    id: "instinct",
    name: "Instinct",
    vendor: "Spear Street Technology",
    mark: "In",
    group: "leading",
    mood,
    face: FACE[mood],
    sentence: lang === "he" ? `${leadHe}. ${resultHe}` : `${leadEn} ${resultEn}`,
    sameAsHuman: !probe?.ran ? "unknown" : blocked ? "no" : "yes",
    sameAsHumanLabel: sameLabel(!probe?.ran ? "unknown" : blocked ? "no" : "yes", lang),
    identityNote: lang === "he" ? "אין לו שם בקשה משלו. הוא מגיע כמו דפדפן רגיל." : "It publishes no request name of its own. It arrives like an ordinary browser.",
    tech: source.includeTech
      ? {
          checkedVia: "Headless Chromium, Linux desktop Chrome user agent, 800×600 window, page-to-page navigation",
          userAgentSent: probe?.userAgent ?? null,
          robotsToken: null,
          robotsAllowed: null,
          robotsRule: null,
          httpStatus: probe?.status ?? null,
          challenge: probe ? probe.challenge : null,
          cloudflareDetected: Boolean(source.cloudflare?.detected),
          cloudflareNote: personalStatus(source, "instinct"),
          identitySource: "https://airglow.so/agents/instinct and https://fingerprint.com/blog/how-to-detect-instinct-ai-agent/",
        }
      : null,
  };
}

function proxyCard(
  id: string,
  name: string,
  vendor: string,
  mark: string,
  source: VisitorSource,
  lang: ReportLang,
  spec: {
    noteHe: string;
    noteEn: string;
    checkedVia: string;
    identitySource: string;
    personalId: string | null;
      robotsHint: { token: string; allowed: boolean; rule: string | null } | null;
  },
): VisitorCard {
  const browser: ProbeView = {
    id,
    status: source.httpStatus,
    blocked: source.challenge || source.httpStatus >= 400 || source.httpStatus === 0,
    challenge: source.challenge,
    matchesBaseline: true,
    similarityPct: 100,
    userAgent: null,
    robotsAllowed: spec.robotsHint?.allowed ?? null,
    robotsRule: spec.robotsHint?.rule ?? null,
  };
  const personal = spec.personalId ? personalStatus(source, spec.personalId) : null;
  const outcome = judge(
    source,
    browser,
    [],
    { allowed: spec.robotsHint?.allowed ?? null, rule: spec.robotsHint?.rule ?? null },
    false,
    personal,
  );
  return finishCard({
    id,
    name,
    vendor,
    mark,
    group: "leading",
    outcome,
    lang,
    identityNote: lang === "he" ? spec.noteHe : spec.noteEn,
    tech: source.includeTech
      ? {
          checkedVia: spec.checkedVia,
          userAgentSent: null,
          robotsToken: spec.robotsHint?.token ?? null,
          robotsAllowed: spec.robotsHint?.allowed ?? null,
          robotsRule: spec.robotsHint?.rule ?? null,
          httpStatus: source.httpStatus,
          challenge: source.challenge,
          cloudflareDetected: Boolean(source.cloudflare?.detected),
          cloudflareNote: personal,
          identitySource: spec.identitySource,
        }
      : null,
  });
}

function judge(
  source: VisitorSource,
  primary: ProbeView | null,
  companions: ProbeView[],
  robots: { allowed: boolean | null; rule: string | null },
  honorsRobots: boolean,
  personal: string | null,
): { mood: VisitorMood; same: SameAsHuman } {
  const doorBlocked =
    source.challenge ||
    source.httpStatus >= 400 ||
    source.httpStatus === 0 ||
    Boolean(primary?.blocked) ||
    Boolean(primary?.challenge) ||
    personal === "Blocked";
  if (doorBlocked || (honorsRobots && robots.allowed === false)) {
    return { mood: "blocked", same: "no" };
  }
  const same = sameAsHuman(primary);
  const companionBlocked = companions.some((item) => item.blocked || item.challenge);
  if (same === "no" || companionBlocked || robots.allowed === false || personal === "Partial") {
    return { mood: "confused", same: same === "yes" ? "partial" : same };
  }
  if (same === "partial" || same === "unknown") return { mood: "ok", same };
  return { mood: "love", same: "yes" };
}

function sameAsHuman(probe: ProbeView | null): SameAsHuman {
  if (!probe || probe.status == null) return "unknown";
  if (probe.blocked || probe.challenge) return "no";
  if (probe.similarityPct != null) {
    if (probe.similarityPct >= VISITOR_SAME_MIN) return "yes";
    if (probe.similarityPct >= VISITOR_PARTIAL_MIN) return "partial";
    return "no";
  }
  return probe.matchesBaseline ? "yes" : "partial";
}

function finishCard(input: {
  id: string;
  name: string;
  vendor: string;
  mark: string;
  group: VisitorGroup;
  outcome: { mood: VisitorMood; same: SameAsHuman };
  lang: ReportLang;
  identityNote: string | null;
  tech: VisitorTech | null;
}): VisitorCard {
  return {
    id: input.id,
    name: input.name,
    vendor: input.vendor,
    mark: input.mark,
    group: input.group,
    mood: input.outcome.mood,
    face: FACE[input.outcome.mood],
    sentence: sentenceFor(input.name, input.outcome.mood, input.lang),
    sameAsHuman: input.outcome.same,
    sameAsHumanLabel: sameLabel(input.outcome.same, input.lang),
    identityNote: input.identityNote,
    tech: input.tech,
  };
}

function instinctSentence(card: VisitorCard, lang: ReportLang): string {
  const blocked = card.mood === "blocked";
  const unknown = card.sameAsHuman === "unknown";
  if (lang === "he") {
    const result = unknown ? "בדיקת הדפדפן לא רצה הפעם." : blocked ? "ההגנות עצרו אותו במסך בדיקה או בחסימה." : "ההגנות לא עצרו אותו, והוא ראה את הדף.";
    return `אינסטינקט נכנס כמו לקוח רגיל. השאלה היא אם ההגנות שלך עוצרות אותו. ${result}`;
  }
  const result = unknown
    ? "The browser check did not run this time."
    : blocked
      ? "Your defenses stopped it with a challenge or a block."
      : "Your defenses did not stop it, and it saw the page.";
  return `Instinct comes in like a regular customer. The question is whether your defenses stop it. ${result}`;
}

function sentenceFor(name: string, mood: VisitorMood, lang: ReportLang): string {
  const spoken = spokenName(name, lang);
  if (lang === "he") {
    if (mood === "love") return `${spoken} נכנס ומצא הכל`;
    if (mood === "ok") return `${spoken} נכנס, וראה כמעט את מה שאדם רואה`;
    if (mood === "confused") return `${spoken} נכנס, אבל התבלבל בדרך`;
    return `${spoken} נחסם בדלת`;
  }
  if (mood === "love") return `${spoken} came in and found everything`;
  if (mood === "ok") return `${spoken} came in and saw almost what a person sees`;
  if (mood === "confused") return `${spoken} got in, then got confused on the way`;
  return `${spoken} was stopped at the door`;
}

function spokenName(name: string, lang: ReportLang): string {
  if (lang !== "he") return name;
  const names: Record<string, string> = {
    ChatGPT: "צ'אט GPT",
    Claude: "קלוד",
    Gemini: "ג'מיני",
    Perplexity: "פרפלקסיטי",
    Grok: "גרוק",
    Muse: "מיוז",
    Dots: "דוטס",
    Instinct: "אינסטינקט",
  };
  return names[name] ?? name;
}

function sameLabel(value: SameAsHuman, lang: ReportLang): string {
  if (lang === "he") {
    if (value === "yes") return "קיבל את אותו תוכן כמו אדם";
    if (value === "partial") return "קיבל תוכן דומה, עם הבדלים";
    if (value === "no") return "לא קיבל את אותו תוכן כמו אדם";
    return "לא ברור אם קיבל את אותו תוכן כמו אדם";
  }
  if (value === "yes") return "Got the same content as a person";
  if (value === "partial") return "Got similar content, with differences";
  if (value === "no") return "Did not get the same content as a person";
  return "Unclear whether the content matched a person";
}

function probeOf(source: VisitorSource, id: string): ProbeView | null {
  if (source.probes[id]) return source.probes[id];
  const agent = source.agents.find((item) => item.id === id);
  if (!agent?.observedHttp) return null;
  return {
    id,
    status: agent.observedHttp.status,
    blocked: agent.observedHttp.blocked,
    challenge: agent.observedHttp.challenge,
    matchesBaseline: agent.observedHttp.matchesBaseline,
    similarityPct: null,
    userAgent: null,
    robotsAllowed: agent.status === "Blocked" ? false : null,
    robotsRule: null,
  };
}

function robotsFor(source: VisitorSource, tokens: string[]): { allowed: boolean | null; rule: string | null } {
  for (const token of tokens) {
    const decision = source.robots[token] ?? source.robots[token.toLowerCase()];
    if (decision) return { allowed: decision.allowed, rule: decision.matchedRule };
  }
  return { allowed: null, rule: null };
}

function personalStatus(source: VisitorSource, id: string): string | null {
  return source.cloudflare?.personalAgents.find((agent) => agent.id === id)?.status ?? null;
}

function grokRobotsDecision(robotsText: string | null): { token: string; allowed: boolean; rule: string | null } | null {
  if (!robotsText) return null;
  const match = robotsText.match(/user-agent:\s*([^\n]*(?:grok|xai)[^\n]*)/i);
  if (!match) return null;
  const token = match[1].trim();
  const decision = evaluateRobots(parseRobots(robotsText), token, "/");
  return { token, allowed: decision.allowed, rule: decision.matchedRule };
}

function identityNoteFor(id: string, lang: ReportLang): string | null {
  const notes: Record<string, { he: string; en: string }> = {
    gemini: {
      he: "נבדק דרך המנוע של Google. לכלל של Gemini אין זהות בקשה נפרדת.",
      en: "Checked through Google's documented engine. Gemini's content rule has no separate request identity.",
    },
    grok: {
      he: "נבדק דרך פרופיל דפדפן רגיל, כי ל-xAI אין זהות מתועדת.",
      en: "Checked through a regular browser profile, because xAI publishes no documented identity.",
    },
    muse: {
      he: "נבדק דרך המנוע של Meta.",
      en: "Checked through Meta's documented fetcher.",
    },
    dots: {
      he: "נבדק דרך פרופיל דפדפן רגיל, כי OpenAI לא מפרסם זהות נפרדת ל-Dots.",
      en: "Checked through a regular browser profile, because OpenAI publishes no separate Dots identity.",
    },
    instinct: {
      he: "אין לו שם בקשה משלו. הוא מגיע כמו דפדפן רגיל.",
      en: "It publishes no request name of its own. It arrives like an ordinary browser.",
    },
    "google-extended": {
      he: "נבדק דרך המנוע של Googlebot. ל-Google-Extended אין מחרוזת בקשה נפרדת.",
      en: "Checked through Googlebot. Google-Extended has no separate request string.",
    },
  };
  const note = notes[id];
  if (!note) return null;
  return lang === "he" ? note.he : note.en;
}

function vendorFor(id: string): string {
  if (id.startsWith("gpt") || id.startsWith("oai") || id.startsWith("chatgpt")) return "OpenAI";
  if (id.startsWith("claude")) return "Anthropic";
  if (id.startsWith("perplexity")) return "Perplexity";
  if (id.startsWith("google")) return "Google";
  if (id.startsWith("meta")) return "Meta";
  if (id === "bingbot") return "Microsoft";
  if (id === "applebot") return "Apple";
  if (id === "ccbot") return "Common Crawl";
  if (id.startsWith("mistral")) return "Mistral";
  return "Web";
}

function localizeStored(report: VisitorReport, lang: ReportLang, includeTech: boolean): VisitorReport {
  return {
    cards: report.cards.map((card) => ({
      ...card,
      face: FACE[card.mood],
      sentence: card.id === "instinct" ? instinctSentence(card, lang) : sentenceFor(card.name, card.mood, lang),
      sameAsHumanLabel: sameLabel(card.sameAsHuman, lang),
      identityNote: identityNoteFor(card.id, lang) ?? card.identityNote,
      tech: includeTech ? card.tech : null,
    })),
  };
}

export function publicVisitorReport(report: VisitorReport): VisitorReport {
  return {
    cards: report.cards.map((card) => ({ ...card, tech: null })),
  };
}

