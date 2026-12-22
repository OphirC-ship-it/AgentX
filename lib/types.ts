export type AgentStatus = "Works" | "Partial" | "Blocked";

export type DeclaredPolicy = "Allowed" | "Blocked" | "Unspecified";

export type ObservedHttp = {
  status: number;
  blocked: boolean;
  challenge: boolean;
  bytes: number;
  matchesBaseline: boolean;
};

export type UaProbeResult = {
  id: string;
  name: string;
  role: "training" | "search" | "user";
  userAgent: string;
  declaredPolicy: DeclaredPolicy;
  observedHttp: ObservedHttp;
  enforcementGap: boolean;
};

export type ActionabilitySignals = {
  formCount: number;
  inputCount: number;
  submitCount: number;
  mailto: string[];
  tel: string[];
  summary: string;
};

export type PolicyVerdict = "Allowed" | "Blocked" | "Disallowed in robots.txt" | "Partial" | "Unknown";

export type PersonalAgentStatus = PolicyVerdict | "Coming soon";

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
  declaredPolicy?: DeclaredPolicy;
  observedHttp?: ObservedHttp | null;
  enforcementGap?: boolean;
  probeUserAgent?: string | null;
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
  actionability: ActionabilitySignals;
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

export type SearchForAgentsSignals = {
  present: boolean;
  ready: boolean;
  advertised: boolean;
  status: number | null;
  contentType: string | null;
  note: string;
};

export type DiscoverySignals = {
  mcp: WellKnownHit;
  aiPlugin: WellKnownHit;
  agentJson: WellKnownHit;
  openApi: WellKnownHit;
  swagger: WellKnownHit;
  searchForAgents: SearchForAgentsSignals;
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

export type ContentSignalPrefs = {
  search: "yes" | "no" | null;
  aiInput: "yes" | "no" | null;
  aiTrain: "yes" | "no" | null;
  use: "immediate" | "reference" | "full" | null;
  raw: string | null;
  source: "robots" | "header" | "both" | null;
};

export type CloudflareSignals = {
  detected: boolean;
  evidence: string[];
  cfRay: string | null;
  cfMitigated: string | null;
  server: string | null;
  turnstileOrChallenge: boolean;
  botPreferenceSync: {
    detected: boolean;
    managedBlock: boolean;
    contentSignalsPolicy: boolean;
    evidence: string[];
  };
  contentSignal: ContentSignalPrefs;
  usageAiTraining: RobotsDecision | null;
  searchForAgents: SearchForAgentsSignals;
};

export type CloudflareCategoryAgent = {
  name: string;
  userAgent: string;
  vendor: string;
  status: PolicyVerdict;
  robots: RobotsDecision | null;
};

export type CloudflareCategoryReport = {
  id: "search" | "training" | "agents";
  name: string;
  description: string;
  policy: PolicyVerdict;
  meaning: string;
  evidence: string[];
  agents: CloudflareCategoryAgent[];
};

export type PersonalAgentReport = {
  id: string;
  name: string;
  vendor: string;
  status: PersonalAgentStatus;
  comingSoon: boolean;
  evidence: string[];
  note: string;
};

export type CloudflareReport = {
  detected: boolean;
  botPreferenceSync: boolean;
  contentSignal: ContentSignalPrefs;
  searchForAgents: SearchForAgentsSignals;
  categories: CloudflareCategoryReport[];
  personalAgents: PersonalAgentReport[];
  honestyNote: string;
};

export type ScanSignals = {
  url: string;
  http: HttpSignals;
  html: HtmlSignals | null;
  robots: RobotsSignals;
  llms: LlmsSignals;
  discovery: DiscoverySignals;
  cloudflare?: CloudflareSignals;
  probes?: Record<string, UaProbeResult>;
  errors: string[];
};

export type ScanErrorDetails = {
  kind: "tls-mismatch" | "tls-expired" | "tls-untrusted" | "dns" | "refused" | "timeout" | "generic";
  headline: string;
  explanation: string;
  recommendation: string;
  technical: string;
  wwwUrl: string | null;
};

export type DiagnosticSeverity = "critical" | "high" | "medium" | "low" | "info";

export type TlsIpStatus = "ok" | "cert_mismatch" | "cert_expired" | "tls_error" | "connect_error";

export type TlsIpResult = {
  ip: string;
  family: "IPv4" | "IPv6";
  status: TlsIpStatus;
  subjectCN: string | null;
  sanList: string[];
  issuer: string | null;
  validTo: string | null;
  errorDetail: string | null;
};

export type RootCauseDiagnosis = {
  issueType: string;
  severity: DiagnosticSeverity;
  headline: string;
  whyBrowserLooksFine: string;
  technicalExplanation: string;
  impactSummary: string;
  remediationSteps: string[];
  verificationCommand: string | null;
};

export type TlsPoolReport = {
  hostname: string;
  port: number;
  totalIps: number;
  healthyIps: number;
  brokenIps: number;
  estimatedFailureRatePct: number;
  results: TlsIpResult[];
  diagnosis: RootCauseDiagnosis | null;
};

export type DeepDiagnosticIssue = RootCauseDiagnosis & {
  id: string;
  whatWeTested: string;
  whatFailedAndWhy: string;
  exactFix: string;
};

export type ScanDiagnostics = {
  tlsPool: TlsPoolReport | null;
  wwwTlsPool: TlsPoolReport | null;
  deepDiagnostics: DeepDiagnosticIssue[];
  healthySummary: string | null;
};

export type DiagnosticsPreview = {
  hasIssues: boolean;
  tlsHealthy: boolean | null;
  warnings: Array<{
    issueType: string;
    severity: DiagnosticSeverity;
    headline: string;
    explanation: string;
  }>;
};

export type JourneyProgress = "ok" | "friction" | "blocked";

export type JourneyForm = {
  action: string | null;
  method: string;
  fields: string[];
  labeledFields: number;
};

export type JourneyStep = {
  index: number;
  label: string;
  url: string;
  path: string;
  status: number;
  latencyMs: number;
  title: string | null;
  textLength: number;
  jsShell: boolean;
  challenge: boolean;
  challengeReasons: string[];
  loginWall: boolean;
  buttons: string[];
  ctas: string[];
  forms: JourneyForm[];
  progression: JourneyProgress;
  summary: string;
  agentCanProgress: boolean;
};

export type AgentJourney = {
  steps: JourneyStep[];
  summary: string;
  navigableCount: number;
  totalSteps: number;
};

export type MissionIntent =
  | "ecommerce"
  | "lead"
  | "pricing"
  | "booking"
  | "search"
  | "login"
  | "custom";

export type MissionPlanStep = {
  index: number;
  goal: string;
  keywords: string[];
  successSignals: string[];
};

export type MissionPlan = {
  prompt: string;
  language: "he" | "en" | "mixed";
  intent: MissionIntent;
  steps: MissionPlanStep[];
  planner: "deterministic" | "llm";
};

export type MissionStepStatus = "succeeded" | "friction" | "blocked";

export type MissionStepResult = {
  index: number;
  goal: string;
  pageVisited: string | null;
  found: string;
  status: MissionStepStatus;
  itFix: string | null;
};

export type MissionVerdict = "Mission Accomplished" | "Partial — Needs IT Fix" | "Blocked";

export type MissionResult = {
  plan: MissionPlan;
  verdict: MissionVerdict;
  steps: MissionStepResult[];
  summary: string;
};

export type ScanRecord = {
  id: string;
  url: string;
  createdAt: string;
  latencyMs: number;
  status: "ok" | "error";
  error: string | null;
  errorDetails?: ScanErrorDetails | null;
  diagnostics?: ScanDiagnostics | null;
  journey?: AgentJourney | null;
  overallScore: number;
  subScores: SubScores;
  highlights: string[];
  agents: AgentReport[];
  cloudflare?: CloudflareReport;
  actionability?: ActionabilitySignals | null;
  signals: ScanSignals | null;
  requesterIp: string | null;
};

export type TeaserAgent = {
  id: string;
  name: string;
  status: AgentStatus;
  summary: string;
  declaredPolicy?: DeclaredPolicy;
  observedHttp?: ObservedHttp | null;
  enforcementGap?: boolean;
};

export type TeaserScan = {
  id: string;
  url: string;
  createdAt: string;
  latencyMs: number;
  status: "ok" | "error";
  error: string | null;
  errorDetails?: ScanErrorDetails | null;
  diagnosticsPreview?: DiagnosticsPreview | null;
  overallScore: number;
  subScores: SubScores;
  highlights: string[];
  agents: TeaserAgent[];
  cloudflare?: CloudflareReport;
  actionability?: ActionabilitySignals | null;
  journey?: AgentJourney | null;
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
