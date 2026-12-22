export type AgentStatus = "Works" | "Partial" | "Blocked";

export type SubScores = {
  access: number;
  readability: number;
  metadata: number;
  discovery: number;
  policy: number;
};

export type RobotsDecision = {
  allowed: boolean;
  matchedRule: string | null;
  crawlDelay: number | null;
  group: "specific" | "wildcard" | "none";
  userAgent: string;
};

export type AgentReport = {
  id: string;
  name: string;
  vendor: string;
  userAgents: string[];
  status: AgentStatus;
  summary: string;
  works: string[];
  fails: string[];
  blockedAt: string | null;
  recommendations: string[];
  robots: RobotsDecision | null;
};

export type HttpSignals = {
  finalUrl: string;
  status: number;
  redirected: boolean;
  headers: Record<string, string>;
  xRobotsTag: string | null;
  contentSignal: string | null;
  cacheControl: string | null;
  securityHeaders: string[];
  challenge: boolean;
  challengeReasons: string[];
  server: string | null;
  contentType: string | null;
  bytes: number;
  latencyMs: number;
};

export type HtmlSignals = {
  title: string | null;
  metaDescription: string | null;
  textLength: number;
  htmlLength: number;
  textDensity: number;
  scriptCount: number;
  jsShell: boolean;
  landmarks: string[];
  jsonLdCount: number;
  jsonLdTypes: string[];
  openGraph: string[];
  hasCanonical: boolean;
  lang: string | null;
  h1Count: number;
  linkCount: number;
  imageCount: number;
  imagesMissingAlt: number;
  unlabeledControls: number;
  openApiHints: string[];
};

export type LlmsSignals = {
  llmsTxt: {
    present: boolean;
    status: number | null;
    structured: boolean;
    hasTitle: boolean;
    linkCount: number;
    bytes: number;
  };
  llmsFullTxt: {
    present: boolean;
    status: number | null;
    bytes: number;
  };
};

export type DiscoverySignals = {
  mcp: WellKnownHit;
  aiPlugin: WellKnownHit;
  agentJson: WellKnownHit;
  openApi: WellKnownHit;
  swagger: WellKnownHit;
  sitemap: {
    present: boolean;
    status: number | null;
    url: string | null;
    source: "robots" | "default" | null;
  };
};

export type WellKnownHit = {
  present: boolean;
  status: number | null;
  contentType: string | null;
  validJson: boolean;
  bytes: number;
};

export type RobotsSignals = {
  present: boolean;
  status: number | null;
  sitemaps: string[];
  rawPreview: string | null;
  agents: Record<string, RobotsDecision>;
};

export type ScanSignals = {
  url: string;
  http: HttpSignals;
  html: HtmlSignals | null;
  robots: RobotsSignals;
  llms: LlmsSignals;
  discovery: DiscoverySignals;
  errors: string[];
};

export type ScanRecord = {
  id: string;
  url: string;
  createdAt: string;
  latencyMs: number;
  status: "ok" | "error";
  error: string | null;
  overallScore: number;
  subScores: SubScores;
  highlights: string[];
  agents: AgentReport[];
  signals: ScanSignals | null;
  requesterIp: string | null;
};

export type TeaserAgent = {
  id: string;
  name: string;
  status: AgentStatus;
  summary: string;
};

export type TeaserScan = {
  id: string;
  url: string;
  createdAt: string;
  latencyMs: number;
  status: "ok" | "error";
  error: string | null;
  overallScore: number;
  subScores: SubScores;
  highlights: string[];
  agents: TeaserAgent[];
  locked: true;
};

export type FlowId = "ecommerce" | "pricing" | "search" | "custom";

export type StepStatus = "Passed" | "Blocked" | "Failed";

export type FlowStep = {
  index: number;
  name: string;
  status: StepStatus;
  detail: string;
  blocker: string | null;
  url: string | null;
};

export type E2ERecord = {
  id: string;
  scanId: string | null;
  url: string;
  userId: string;
  userEmail: string | null;
  flowId: FlowId;
  goal: string | null;
  createdAt: string;
  latencyMs: number;
  status: "ok" | "error";
  verdict: "achievable" | "broken" | "error";
  summary: string;
  steps: FlowStep[];
  error: string | null;
};

export type QuotaRecord = {
  userId: string;
  windowStart: string;
  count: number;
};

export type StoreShape = {
  scans: ScanRecord[];
  e2eRuns: E2ERecord[];
  quotas: Record<string, QuotaRecord>;
};
