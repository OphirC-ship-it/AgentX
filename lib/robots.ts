import type { RobotsDecision } from "@/lib/types";

export type RobotsRule = {
  type: "allow" | "disallow";
  pattern: string;
};

export type RobotsGroup = {
  agents: string[];
  rules: RobotsRule[];
  crawlDelay: number | null;
};

export type RobotsFile = {
  groups: RobotsGroup[];
  sitemaps: string[];
};

export function parseRobots(text: string): RobotsFile {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let current: RobotsGroup | null = null;
  let sawRule = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "sitemap") {
      if (value) sitemaps.push(value);
      continue;
    }

    if (field === "user-agent") {
      if (!current || sawRule) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
        sawRule = false;
      }
      if (value) current.agents.push(value.toLowerCase());
      continue;
    }

    if (!current) continue;

    if (field === "allow" || field === "disallow") {
      current.rules.push({ type: field, pattern: value });
      sawRule = true;
      continue;
    }

    if (field === "crawl-delay") {
      const parsed = Number(value);
      if (Number.isFinite(parsed) && parsed >= 0) {
        current.crawlDelay = parsed;
        sawRule = true;
      }
    }
  }

  return { groups, sitemaps };
}

export function evaluateRobots(
  file: RobotsFile,
  userAgent: string,
  path = "/",
): RobotsDecision {
  const token = userAgent.toLowerCase();
  const specific = file.groups.filter((group) =>
    group.agents.some((agent) => agent !== "*" && agentMatches(agent, token)),
  );
  const wildcard = file.groups.filter((group) => group.agents.includes("*"));
  const selected = specific.length ? specific : wildcard;
  const group: RobotsDecision["group"] = specific.length
    ? "specific"
    : wildcard.length
      ? "wildcard"
      : "none";

  if (!selected.length) {
    return {
      allowed: true,
      matchedRule: null,
      crawlDelay: null,
      group,
      userAgent,
    };
  }

  const rules = selected.flatMap((item) => item.rules);
  const crawlDelay =
    selected.map((item) => item.crawlDelay).find((value) => value !== null) ?? null;

  let best: { rule: RobotsRule; length: number } | null = null;
  for (const rule of rules) {
    if (rule.type === "disallow" && rule.pattern === "") {
      continue;
    }
    if (!pathMatches(rule.pattern || "/", path) && rule.pattern !== "") {
      continue;
    }
    if (rule.pattern === "" && rule.type === "allow") {
      continue;
    }
    const length = rule.pattern.length;
    if (
      !best ||
      length > best.length ||
      (length === best.length && rule.type === "allow" && best.rule.type === "disallow")
    ) {
      best = { rule, length };
    }
  }

  if (!best) {
    return {
      allowed: true,
      matchedRule: selected.some((item) =>
        item.rules.some((rule) => rule.type === "disallow" && rule.pattern === ""),
      )
        ? "Disallow:"
        : null,
      crawlDelay,
      group,
      userAgent,
    };
  }

  return {
    allowed: best.rule.type === "allow",
    matchedRule: `${best.rule.type === "allow" ? "Allow" : "Disallow"}: ${best.rule.pattern}`,
    crawlDelay,
    group,
    userAgent,
  };
}

function agentMatches(ruleAgent: string, token: string): boolean {
  if (ruleAgent === token) return true;
  if (token.includes(ruleAgent) || ruleAgent.includes(token)) return true;
  return false;
}

export function pathMatches(pattern: string, path: string): boolean {
  if (!pattern) return true;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  let regex = "^";
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i];
    if (char === "*") {
      regex += ".*";
    } else if (char === "$" && i === pattern.length - 1) {
      regex += "$";
    } else {
      regex += escapeRegex(char);
    }
  }
  if (!pattern.endsWith("$")) {
    regex += ".*";
  }
  return new RegExp(regex).test(normalizedPath);
}

function escapeRegex(value: string): string {
  return value.replace(/[|\\{}()[\]^$+?.]/g, "\\$&");
}
