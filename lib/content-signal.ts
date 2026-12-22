import type { ContentSignalPrefs } from "@/lib/types";

export type { ContentSignalPrefs };

const EMPTY: ContentSignalPrefs = {
  search: null,
  aiInput: null,
  aiTrain: null,
  use: null,
  raw: null,
  source: null,
};

export function emptyContentSignal(): ContentSignalPrefs {
  return { ...EMPTY };
}

export function parseContentSignal(raw: string | null | undefined): ContentSignalPrefs {
  if (!raw || !raw.trim()) return emptyContentSignal();
  const prefs = emptyContentSignal();
  prefs.raw = raw.trim();

  for (const part of raw.split(",")) {
    const [rawKey, rawValue] = part.split("=");
    if (!rawKey || rawValue === undefined) continue;
    const key = rawKey.trim().toLowerCase();
    const value = rawValue.trim().toLowerCase();
    if ((key === "search" || key === "ai-input" || key === "ai-train") && (value === "yes" || value === "no")) {
      if (key === "search") prefs.search = value;
      if (key === "ai-input") prefs.aiInput = value;
      if (key === "ai-train") prefs.aiTrain = value;
    }
    if (key === "use" && (value === "immediate" || value === "reference" || value === "full")) {
      prefs.use = value;
    }
  }

  return prefs;
}

export function extractContentSignalLines(robotsText: string): string[] {
  const lines: string[] = [];
  for (const rawLine of robotsText.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const match = line.match(/^content-signal\s*:\s*(.+)$/i);
    if (match?.[1]) lines.push(match[1].trim());
  }
  return lines;
}

export function mergeContentSignals(
  robotsText: string | null | undefined,
  headerValue: string | null | undefined,
): ContentSignalPrefs {
  const robotsLines = robotsText ? extractContentSignalLines(robotsText) : [];
  const fromRobots = robotsLines.length ? parseContentSignal(robotsLines.join(", ")) : emptyContentSignal();
  const fromHeader = parseContentSignal(headerValue);

  if (!fromRobots.raw && !fromHeader.raw) return emptyContentSignal();
  if (fromRobots.raw && !fromHeader.raw) return { ...fromRobots, source: "robots" };
  if (!fromRobots.raw && fromHeader.raw) return { ...fromHeader, source: "header" };

  return {
    search: fromRobots.search ?? fromHeader.search,
    aiInput: fromRobots.aiInput ?? fromHeader.aiInput,
    aiTrain: fromRobots.aiTrain ?? fromHeader.aiTrain,
    use: fromRobots.use ?? fromHeader.use,
    raw: [fromRobots.raw, fromHeader.raw].filter(Boolean).join(" | "),
    source: "both",
  };
}
