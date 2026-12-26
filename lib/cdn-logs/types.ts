export type CdnProvider = "cloudflare" | "generic";

export type LogFormat = "csv" | "json" | "ndjson";

export type ScreeningVerdict = "passed" | "passed_with_cleaning" | "rejected";

export type ScreeningFinding = {
  code: string;
  message: string;
  count: number;
};

export type ScreeningResult = {
  verdict: ScreeningVerdict;
  format: LogFormat | null;
  provider: CdnProvider | null;
  filename: string;
  bytes: number;
  rowsAccepted: number;
  rowsRejected: number;
  findings: ScreeningFinding[];
  droppedPersonalFields: string[];
};

export type NormalizedLogRow = {
  datetime: string | null;
  referer: string;
  securityAction: string;
  userAgent: string;
  method: string;
  host: string;
  path: string;
  status: number | null;
  cacheStatus: string;
  country: string;
  originStatus: number | null;
};

export type AgentGroup =
  | "ai_assistant"
  | "ai_training"
  | "ai_search"
  | "search_engine"
  | "seo_bot"
  | "other_bot"
  | "spoofed_browser"
  | "normal_browser"
  | "empty"
  | "script";

export type ClassifiedAgent = {
  group: AgentGroup;
  name: string;
  company: string | null;
  scanAgentId: string | null;
};

export type CountMap = Record<string, number>;

export type AgentLogStats = {
  name: string;
  group: AgentGroup;
  company: string | null;
  scanAgentId: string | null;
  requests: number;
  sharePct: number;
  actions: CountMap;
  statuses: CountMap;
  cache: CountMap;
  methods: CountMap;
  topPaths: Array<{ path: string; count: number }>;
  dominantStatus: number | null;
  blockedSharePct: number;
  allowedSharePct: number;
};

export type SuspiciousItem = {
  kind: "false_positive" | "malformed" | "spoofed" | "empty_ua";
  title: string;
  detail: string;
  count: number;
};

export type LogAnalysis = {
  sampleSize: number;
  startedAt: string | null;
  endedAt: string | null;
  spanMs: number | null;
  spanLabel: string;
  caveat: string;
  hosts: string[];
  groups: Array<{ group: AgentGroup; requests: number; sharePct: number }>;
  agents: AgentLogStats[];
  actions: CountMap;
  statuses: CountMap;
  cache: CountMap;
  topPaths: Array<{ path: string; count: number }>;
  suspicious: SuspiciousItem[];
  unseenScanAgents: string[];
  score: number;
};

export type ComparisonVerdict = "match" | "mismatch" | "cant_confirm";

export type AgentComparison = {
  agentId: string;
  agentName: string;
  scanPredicted: string;
  scanStatus: number | null;
  scanBlocked: boolean | null;
  scanChallenge: boolean | null;
  logsObserved: string;
  logRequests: number;
  logDominantStatus: number | null;
  verdict: ComparisonVerdict;
  note: string;
};

export type ScanLogComparison = {
  scanId: string;
  scanCreatedAt: string;
  analysisId: string;
  agents: AgentComparison[];
  matches: number;
  mismatches: number;
  unconfirmed: number;
  trustScore: number;
  trustVerdict: "high" | "medium" | "low";
  bottomLine: string;
};
