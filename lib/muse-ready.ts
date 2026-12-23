import type { ReportLang } from "@/lib/report-mode";

export type MuseVendorId =
  | "shopify"
  | "cloudflare"
  | "akamai"
  | "aws"
  | "fastly"
  | "imperva"
  | "human"
  | "datadome"
  | "unknown";

export type MuseProfileId = "desktop-chrome" | "mobile-safari" | "headless";

export type MusePageResult = {
  url: string;
  status: number;
  challenge: boolean;
  blocked: boolean;
  reasons: string[];
};

export type MuseProfileResult = {
  id: MuseProfileId;
  label: string;
  homepage: MusePageResult | null;
  lead: MusePageResult | null;
};

export type MuseDoc = { label: string; url: string };

export type MusePlaybook = {
  vendorId: MuseVendorId;
  vendorName: string;
  shortHe: string;
  shortEn: string;
  steps: string[];
  keepOn: string[];
  verify: string[];
  docs: MuseDoc[];
  menuCertain: boolean;
};

export type MuseReadyReport = {
  vendorId: MuseVendorId;
  vendorName: string;
  evidence: string[];
  extraVendors: string[];
  botManagementPresent: boolean;
  challengeSeen: boolean;
  profileMismatch: boolean;
  leadUrl: string | null;
  flowOpen: boolean | null;
  profiles: MuseProfileResult[];
  shortInstruction: string;
  verdict: string;
  honesty: string;
  playbook: MusePlaybook;
  getInPenalty: number;
};

export type VendorDetectionInput = {
  headers: Record<string, string>;
  cookies: string[];
  body: string;
  cname?: string | null;
  server?: string | null;
};

const HONESTY_HE =
  "אנחנו לא יכולים לחתום כמו מיוז. הבדיקה מראה אם הגנה עוצרת דפדפן, ולא מאשרת שההגדרה לסוכנים חתומים כבר דולקת.";
const HONESTY_EN =
  "We cannot sign requests as Muse. This check shows whether a defense stops a browser. It cannot confirm that signed-agent access is already enabled.";

export const MUSE_PLAYBOOKS: Record<MuseVendorId, MusePlaybook> = {
  cloudflare: {
    vendorId: "cloudflare",
    vendorName: "Cloudflare",
    shortHe: "ב-Cloudflare: Security → Settings → סננו Bot traffic, ואשרו Verified bots ואת מדיניות Agents.",
    shortEn: "In Cloudflare: Security → Settings, filter Bot traffic, and allow Verified bots and the Agents policy.",
    menuCertain: true,
    steps: [
      "In the Cloudflare dashboard, open Security > Settings and filter by Bot traffic.",
      "Open AI Crawler and Agent access policies. Set Agents to Allow (do not block). Personal Agents inherit that policy; Cloudflare recommends Allow (do not block) for them. Save.",
      "If Super Bot Fight Mode is on, open it and set Verified bots to Allow. Signed agents are verified bots in Cloudflare's current taxonomy.",
      "If a WAF custom rule still challenges automated visits, add a Skip rule for cf.bot_management.verified_bot before the challenge rule. Custom rules run before Super Bot Fight Mode.",
      "Bot Fight Mode cannot be skipped with a WAF custom rule. If it is challenging agent visits, turn Bot Fight Mode off under Security > Settings > Bot traffic, then use Super Bot Fight Mode or Bot Management so verified bots can be allowed.",
    ],
    keepOn: [
      "Leave Definitely automated and Likely automated protections on for unsigned bots.",
      "Leave Training blocked if that is your policy. This change is about user-directed agents, not training crawlers.",
      "Do not turn Super Bot Fight Mode or Bot Management off for the whole site.",
    ],
    verify: [
      "Open Security > Analytics and the Events tab. A later agent visit should not be labeled Bot Fight Mode or Super Bot Fight Mode.",
      "Re-scan this site and confirm the homepage and the first cart, contact, or booking page open without a challenge.",
    ],
    docs: [
      { label: "AI Crawler and Agent access policies", url: "https://developers.cloudflare.com/bots/additional-configurations/block-ai-bots/" },
      { label: "Verified bots", url: "https://developers.cloudflare.com/bots/concepts/bot/verified-bots/" },
      { label: "Super Bot Fight Mode", url: "https://developers.cloudflare.com/bots/get-started/super-bot-fight-mode/" },
      { label: "Bot Fight Mode", url: "https://developers.cloudflare.com/bots/get-started/bot-fight-mode/" },
      { label: "Skip verified bots in WAF custom rules", url: "https://developers.cloudflare.com/waf/custom-rules/use-cases/challenge-bad-bots/" },
      { label: "Web Bot Auth", url: "https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/" },
    ],
  },
  akamai: {
    vendorId: "akamai",
    vendorName: "Akamai",
    shortHe: "ב-Akamai: ב-Bot Manager פתחו את קטגוריית הסוכנים המאומתים והגדירו Allow. את שאר הבוטים השאירו מוגנים.",
    shortEn: "In Akamai Bot Manager, set the verified agent category to Allow and keep protection on for other bots.",
    menuCertain: false,
    steps: [
      "In Akamai Control Center, open Bot Manager, also called Bot & Agent Control, for the security policy on this site. Akamai's public docs say verified bots are listed there and that you set an action by category. They do not publish one fixed click-path for every account, so use the Bot Manager screen for this policy.",
      "Find the verified bot or AI agent category that covers user-directed agents. Set that category action to Allow. Akamai documents Allow or Monitor for verified categories that matter to the business, and Deny for the rest.",
      "Akamai says its edge can verify Web Bot Auth signatures and then apply the policy you set for that validated traffic. Ask the Akamai team to confirm signed-agent traffic is classified and allowed.",
    ],
    keepOn: [
      "Keep Deny, Challenge, or tarpit on unknown and adversarial bots.",
      "Keep transactional protection on login and checkout for unsigned automation.",
    ],
    verify: [
      "In Bot & Agent Control reporting, confirm a later agent visit is allowed and that unknown bots are still mitigated.",
      "Re-scan and confirm the homepage and the first purchase or lead page open without a challenge.",
    ],
    docs: [
      { label: "Handle adversarial bots", url: "https://techdocs.akamai.com/cloud-security/docs/handle-adversarial-bots" },
      { label: "Bot detection methods", url: "https://techdocs.akamai.com/cloud-security/docs/detection-methods" },
      { label: "Bot & Agent Control dimensions", url: "https://techdocs.akamai.com/security-ctr/docs/dimensions-new" },
      { label: "Akamai Web Bot Authentication", url: "https://www.akamai.com/blog/security/redefine-trust-web-bot-authentication" },
    ],
  },
  aws: {
    vendorId: "aws",
    vendorName: "AWS WAF",
    shortHe: "ב-AWS WAF: הוסיפו את Bot Control בגרסה שתומכת ב-Web Bot Auth, ואשרו בקשות שסומנו כמאומתות.",
    shortEn: "In AWS WAF, use Bot Control on a version that supports Web Bot Auth, and allow requests labeled as verified.",
    menuCertain: false,
    steps: [
      "In the AWS WAF console, open the protection pack (web ACL) attached to this CloudFront distribution or regional resource. AWS notes the console layout can vary, so use the protection pack for this site.",
      "Add or edit the AWS Bot Control managed rule group. Web Bot Auth needs AWSManagedRulesBotControlRuleSet Version_4.0 or later on CloudFront, or Version_6.0 or later on regional resources. The static version must be selected explicitly.",
      "AWS WAF labels verified Web Bot Auth requests, including awswaf:managed:aws:bot-control:bot:web_bot_auth:verified. Allow that verified label. AWS documents that verified Web Bot Auth traffic is allowed by default on current Bot Control.",
      "If a custom rule still challenges or blocks bots, place an Allow rule for the verified label ahead of that challenge.",
    ],
    keepOn: [
      "Keep Bot Control rules that block or challenge unverified automated traffic.",
      "Do not remove the Bot Control rule group.",
    ],
    verify: [
      "In the protection pack logs or sampled requests, confirm a signed agent request carries the verified label and is allowed.",
      "Re-scan and confirm the homepage and the first purchase or lead page open without a challenge.",
    ],
    docs: [
      { label: "AWS WAF Bot Control", url: "https://docs.aws.amazon.com/waf/latest/developerguide/waf-bot-control.html" },
      { label: "Authenticate AI agent traffic with Bot Control", url: "https://aws.amazon.com/blogs/security/authenticate-legitimate-ai-agent-traffic-with-aws-waf-bot-control/" },
    ],
  },
  fastly: {
    vendorId: "fastly",
    vendorName: "Fastly",
    shortHe: "ב-Fastly: אשרו בוטים מאומתים ותעבורת AI fetcher, ואל תציגו להם אתגר. השאירו אתגרים לאוטומציה לא מזוהה.",
    shortEn: "In Fastly, allow verified bots and AI fetcher traffic, and do not challenge that traffic. Keep challenges for unidentified automation.",
    menuCertain: false,
    steps: [
      "Open Bot Management for this Fastly service. Fastly's public product docs describe verified bots, AI fetcher signals, and client challenges, and they do not publish one dashboard path that fits every account.",
      "Allow verified bots and AI fetcher traffic. Fastly documents verified-bot signals and AI fetcher categories that you can allow or block in Bot Management and the Next-Gen WAF.",
      "If client challenges are on, exclude that verified agent traffic from the challenge. Fastly documents dynamic, interactive, and non-interactive client challenges.",
      "Fastly's public Bot Management page does not document a Web Bot Auth switch. Ask Fastly whether signed-agent verification is available on this service, and until then allow the verified agent identities you intend to serve.",
    ],
    keepOn: [
      "Keep client challenges and bot rules on for unverified automation.",
      "Do not set Bot Management protection to log-only for the whole service.",
    ],
    verify: [
      "Check Fastly bot logs for a later agent visit and confirm it was allowed rather than challenged.",
      "Re-scan and confirm the homepage and the first purchase or lead page open without a challenge.",
    ],
    docs: [{ label: "Fastly Bot Management", url: "https://docs.fastly.com/products/bot-management" }],
  },
  imperva: {
    vendorId: "imperva",
    vendorName: "Imperva",
    shortHe: "ב-Imperva: ב-Advanced Bot Protection אשרו סוכנים מאומתים, והשאירו חסימה או אתגר לבוטים לא מזוהים.",
    shortEn: "In Imperva Advanced Bot Protection, allow verified agents and keep block or challenge responses for unidentified bots.",
    menuCertain: false,
    steps: [
      "Open Imperva Advanced Bot Protection for this site. Imperva's detailed console docs require a customer login, so the exact menu path depends on the account. Start from the Advanced Bot Protection policy for this site.",
      "Imperva publicly describes classifying traffic into human, good bot, and bad bot, with responses that include Allow, CAPTCHA, and Block. Set the response for the verified or good agent traffic you want to serve to Allow.",
      "If a path rule or smart control challenges the homepage or the cart, contact, or booking path, add an allow for that verified agent traffic on those public paths only.",
    ],
    keepOn: [
      "Keep CAPTCHA, challenge, and block responses for bad bots and unidentified automation.",
      "Do not disable Advanced Bot Protection for the whole site.",
    ],
    verify: [
      "In Imperva bot reporting, confirm a later agent visit was allowed and that bad-bot traffic is still challenged or blocked.",
      "Re-scan and confirm the homepage and the first purchase or lead page open without a challenge.",
    ],
    docs: [
      { label: "Imperva Advanced Bot Protection docs", url: "https://docs-cybersec-be.thalesgroup.com/bundle/advanced-bot-protection/page/abp/94085.htm" },
      { label: "Imperva Advanced Bot Protection", url: "https://www.imperva.com/products/advanced-bot-protection-management/" },
    ],
  },
  human: {
    vendorId: "human",
    vendorName: "HUMAN",
    shortHe: "ב-HUMAN: Sightline → Policies → AI Agents Permissions, ואשרו קריאה, התחברות וקופה לסוכן. אל תכבו את ההגנה.",
    shortEn: "In HUMAN: Sightline Cyberfraud Defense → Policies → AI Agents Permissions, and allow content, login, and checkout for the agent. Leave protection on.",
    menuCertain: true,
    steps: [
      "In Sightline, go to Sightline Cyberfraud Defense > Policies > AI Agents Permissions.",
      "Select the application for this site and find the AI agent, including Muse if it is listed.",
      "Allow Content & Products so the agent can read the site. Allow Login and Checkout if the agent should sign in or buy. HUMAN blocks login and checkout pages when only Content & Products is allowed.",
      "Set a rate limit, then Save changes.",
      "For known bots and crawlers that are not managed in AI Agents Permissions, open Policy Rules > Known bots & Crawlers and set the intended rule to Allow.",
    ],
    keepOn: [
      "Leave Deny in place for agents and bots you do not want.",
      "Do not turn Bot Defender or the application policy off.",
    ],
    verify: [
      "Confirm the saved permissions for that agent, then re-scan and open the first purchase or lead page without a challenge.",
    ],
    docs: [
      { label: "Manage AI agent permissions", url: "https://docs.humansecurity.com/applications/manage-ai-agent-permissions" },
      { label: "Traffic policy settings", url: "https://docs.humansecurity.com/applications/traffic-policy-settings" },
    ],
  },
  datadome: {
    vendorId: "datadome",
    vendorName: "DataDome",
    shortHe: "ב-DataDome: Agentic Trust → Access Control, והגדירו לסוכן Allow או Intent-Based. אל תכבו את ההגנה הכללית.",
    shortEn: "In DataDome: Agentic Trust → Access Control, and set the agent to Allow or Intent-Based. Leave global protection on.",
    menuCertain: true,
    steps: [
      "In the DataDome dashboard, open Agentic Trust > Access Control.",
      "Find the agent and set its policy to Allow, or keep Intent-Based if that already lets a normal shopping visit through. DataDome documents Allow, Block, Rate Limit, Time-Box, Intent-Based, and Monetize.",
      "If the agent may browse but not buy, open the agent and allow the cart, contact, or checkout endpoints it needs.",
      "Also review Access Control > Verified Bots so a verified bot category is not set to block.",
    ],
    keepOn: [
      "Leave Global Protection on.",
      "Keep Block or CAPTCHA on agents and bots you do not want to serve.",
    ],
    verify: [
      "Open the agent's detailed view and check the latest requests. A later visit should be allowed.",
      "Re-scan and confirm the homepage and the first purchase or lead page open without a challenge.",
    ],
    docs: [
      { label: "Agentic Trust Access Control", url: "https://docs.datadome.co/docs/agentic-trust-dashboard-access-control" },
      { label: "Checklist before activating protection", url: "https://docs.datadome.co/docs/checklist-before-activating-protection" },
    ],
  },
  shopify: {
    vendorId: "shopify",
    vendorName: "Shopify",
    shortHe: "ב-Shopify זיהוי סוכנים חתומים כבר פעיל. בדקו שאפליקציית בוטים חיצונית, או הגנת הקופה, לא עוצרת את הביקור.",
    shortEn: "Shopify already recognizes signed agents. Check that a third-party bot app, or checkout bot protection, is not stopping the visit.",
    menuCertain: true,
    steps: [
      "Shopify documents Web Bot Auth for storefront and Storefront API requests. Verified bots get consistent identification and higher rate limits. There is no merchant switch required to turn that recognition on.",
      "Check installed apps for a third-party bot or firewall app that challenges visitors, and allow signed agent traffic there.",
      "If the store is on Shopify Plus and checkout bot protection is active, confirm it is not challenging a normal agent checkout. Shopify says that feature is for auto-checkout bots on Plus.",
      "For Meta agentic checkout, Shopify says purchasing through Meta is active by default for eligible stores. To review it, go to Sales channels > Agentic, open Meta AI and Muse, and confirm Agentic checkout is on.",
    ],
    keepOn: [
      "Leave Shopify's own abuse and checkout protections on for unsigned automation.",
      "Do not remove bot protection apps entirely. Narrow them so signed agents can browse and buy.",
    ],
    verify: [
      "Open the storefront and the first cart or contact page and confirm no challenge appears.",
      "If Meta checkout matters, confirm Agentic checkout is still on under Sales channels > Agentic.",
    ],
    docs: [
      { label: "Shopify Web Bot Auth", url: "https://shopify.dev/docs/api/usage/web-bot-auth" },
      { label: "Selling on Meta", url: "https://help.shopify.com/en/manual/online-sales-channels/agentic-storefronts/meta" },
      { label: "Shopify checkout bot protection", url: "https://help.shopify.com/en/manual/checkout-settings/bot-protection" },
    ],
  },
  unknown: {
    vendorId: "unknown",
    vendorName: "Unknown",
    shortHe: "לא זיהינו ספק הגנה ברור. בקשו מהצוות לאשר סוכנים חתומים בפלטפורמת הבוטים, ולהשאיר הגנה על בוטים לא חתומים.",
    shortEn: "No clear defense vendor was detected. Ask the team to allow signed agents in the bot platform, and keep protection on for unsigned bots.",
    menuCertain: false,
    steps: [
      "Ask the team which CDN or bot-management product sits in front of the site.",
      "In that product, allow verified or signed agents, including Muse and other agents that sign requests with Web Bot Auth.",
      "Turn off CAPTCHA or bot challenges for those signed agents on public pages and on the first cart, contact, or booking path.",
      "If the vendor has no signed-agent setting, ask the vendor and keep a narrow allow for the agent identities you intend to serve.",
    ],
    keepOn: [
      "Keep challenges and blocks for unsigned bots and abusive automation.",
      "Do not disable bot protection for the whole site.",
    ],
    verify: [
      "Re-scan and confirm the homepage and the first purchase or lead page open without a challenge on desktop, mobile, and a headless browser.",
    ],
    docs: [
      { label: "Cloudflare Web Bot Auth", url: "https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/" },
      { label: "AWS WAF Bot Control", url: "https://docs.aws.amazon.com/waf/latest/developerguide/waf-bot-control.html" },
    ],
  },
};

export function detectMuseVendor(input: VendorDetectionInput): {
  vendorId: MuseVendorId;
  vendorName: string;
  evidence: string[];
  extraVendors: string[];
} {
  const headers = lowerHeaders(input.headers);
  const cookies = input.cookies.join("\n").toLowerCase();
  const body = input.body.slice(0, 20_000).toLowerCase();
  const server = `${input.server ?? ""} ${headers.server ?? ""}`.toLowerCase();
  const cname = (input.cname ?? "").toLowerCase();
  const hits: Array<{ id: MuseVendorId; evidence: string[] }> = [];

  const shopify = collect([
    headers["x-shopid"] ? `x-shopid: ${headers["x-shopid"]}` : null,
    headers["x-shopify-stage"] ? `x-shopify-stage: ${headers["x-shopify-stage"]}` : null,
    headers["x-sorting-hat-shopid"] ? "x-sorting-hat-shopid" : null,
    /shopify/.test(headers["powered-by"] ?? "") ? "powered-by: Shopify" : null,
    /_shopify|shopify_/.test(cookies) ? "Shopify cookie" : null,
    /cdn\.shopify\.com|shopify/.test(cname) ? `CNAME ${input.cname}` : null,
  ]);
  if (shopify.length) hits.push({ id: "shopify", evidence: shopify });

  const cloudflare = collect([
    headers["cf-ray"] ? `cf-ray: ${headers["cf-ray"]}` : null,
    headers["cf-mitigated"] ? `cf-mitigated: ${headers["cf-mitigated"]}` : null,
    /cloudflare/.test(server) ? `server: ${headers.server ?? input.server}` : null,
    /__cf_bm|cf_clearance/.test(cookies) ? "Cloudflare bot cookie" : null,
    /cloudflare/.test(cname) ? `CNAME ${input.cname}` : null,
  ]);
  if (cloudflare.length) hits.push({ id: "cloudflare", evidence: cloudflare });

  const akamai = collect([
    headers["x-akamai-transformed"] ? "x-akamai-transformed" : null,
    /akamai/.test(server) ? `server: ${headers.server ?? input.server}` : null,
    /_abck|bm_sz|ak_bmsc/.test(cookies) ? "Akamai bot cookie" : null,
    /akamai|edgekey|edgesuite/.test(cname) ? `CNAME ${input.cname}` : null,
  ]);
  if (akamai.length) hits.push({ id: "akamai", evidence: akamai });

  const aws = collect([
    headers["x-amz-cf-id"] ? "x-amz-cf-id" : null,
    headers["x-amz-cf-pop"] ? `x-amz-cf-pop: ${headers["x-amz-cf-pop"]}` : null,
    headers["x-amzn-waf-action"] ? `x-amzn-waf-action: ${headers["x-amzn-waf-action"]}` : null,
    /awselb|cloudfront/.test(server) ? `server: ${headers.server ?? input.server}` : null,
    /awsalb|awselb/.test(cookies) ? "AWS load balancer cookie" : null,
    /cloudfront|amazonaws/.test(cname) ? `CNAME ${input.cname}` : null,
  ]);
  if (aws.length) hits.push({ id: "aws", evidence: aws });

  const fastly = collect([
    headers["x-served-by"] ? `x-served-by: ${headers["x-served-by"]}` : null,
    headers["x-fastly-request-id"] ? "x-fastly-request-id" : null,
    /fastly/.test(server) ? `server: ${headers.server ?? input.server}` : null,
    /_fs_ch_/.test(cookies) ? "Fastly challenge cookie" : null,
    /fastly/.test(cname) ? `CNAME ${input.cname}` : null,
  ]);
  if (fastly.length) hits.push({ id: "fastly", evidence: fastly });

  const imperva = collect([
    headers["x-iinfo"] ? "x-iinfo" : null,
    /imperva|incapsula/.test(server) ? `server: ${headers.server ?? input.server}` : null,
    /visid_incap|incap_ses|nlbi_/.test(cookies) ? "Imperva cookie" : null,
    /incapdns|imperva/.test(cname) ? `CNAME ${input.cname}` : null,
    /_incapsula_resource/.test(body) ? "Imperva challenge markup" : null,
  ]);
  if (imperva.length) hits.push({ id: "imperva", evidence: imperva });

  const human = collect([
    headers["x-px"] ? "x-px" : null,
    /_px|_pxhd|_pxvid|_px3/.test(cookies) ? "HUMAN / PerimeterX cookie" : null,
    /perimeterx|humansecurity|px-captcha/.test(body) ? "HUMAN / PerimeterX markup" : null,
  ]);
  if (human.length) hits.push({ id: "human", evidence: human });

  const datadome = collect([
    headers["x-datadome"] ? "x-datadome" : null,
    headers["x-dd-b"] ? "x-dd-b" : null,
    /datadome/.test(cookies) ? "DataDome cookie" : null,
    /datadome|captcha-delivery/.test(body) ? "DataDome markup" : null,
  ]);
  if (datadome.length) hits.push({ id: "datadome", evidence: datadome });

  const primary = pickPrimary(hits);
  const playbook = MUSE_PLAYBOOKS[primary?.id ?? "unknown"];
  return {
    vendorId: playbook.vendorId,
    vendorName: playbook.vendorName,
    evidence: primary?.evidence ?? [],
    extraVendors: hits.filter((hit) => hit.id !== playbook.vendorId).map((hit) => MUSE_PLAYBOOKS[hit.id].vendorName),
  };
}

export function buildMuseReadyReport(input: {
  detection: ReturnType<typeof detectMuseVendor>;
  profiles: MuseProfileResult[];
  leadUrl: string | null;
  lang?: ReportLang;
}): MuseReadyReport {
  const lang = input.lang ?? "en";
  const playbook = MUSE_PLAYBOOKS[input.detection.vendorId];
  const pages = input.profiles.flatMap((profile) => [profile.homepage, profile.lead].filter((page): page is MusePageResult => Boolean(page)));
  const challengeSeen = pages.some((page) => page.challenge || page.blocked);
  const outcomes = input.profiles
    .map((profile) => profile.homepage)
    .filter((page): page is MusePageResult => Boolean(page))
    .map((page) => page.challenge || page.blocked);
  const profileMismatch = outcomes.length >= 2 && outcomes.some(Boolean) && outcomes.some((blocked) => !blocked);
  const leadPages = input.profiles.map((profile) => profile.lead).filter((page): page is MusePageResult => Boolean(page));
  const flowOpen = input.leadUrl ? leadPages.length > 0 && leadPages.every((page) => !page.challenge && !page.blocked && page.status > 0 && page.status < 400) : null;
  const botManagementPresent =
    input.detection.vendorId !== "unknown" ||
    challengeSeen ||
    input.detection.evidence.length > 0;

  let getInPenalty = 0;
  if (challengeSeen) getInPenalty += 12;
  if (profileMismatch) getInPenalty += 8;

  const verdict = verdictFor({
    lang,
    vendorName: playbook.vendorName,
    challengeSeen,
    profileMismatch,
    flowOpen,
    leadUrl: input.leadUrl,
  });

  return {
    vendorId: playbook.vendorId,
    vendorName: playbook.vendorName,
    evidence: input.detection.evidence,
    extraVendors: input.detection.extraVendors,
    botManagementPresent,
    challengeSeen,
    profileMismatch,
    leadUrl: input.leadUrl,
    flowOpen,
    profiles: input.profiles,
    shortInstruction: lang === "he" ? playbook.shortHe : playbook.shortEn,
    verdict,
    honesty: lang === "he" ? HONESTY_HE : HONESTY_EN,
    playbook,
    getInPenalty,
  };
}

export function museTechBrief(report: MuseReadyReport): string {
  const playbook = report.playbook;
  return [
    `Ready for Muse / signed agents`,
    `Vendor: ${report.vendorName}`,
    report.evidence.length ? `Detected from: ${report.evidence.join("; ")}` : "No vendor fingerprint was stored.",
    report.extraVendors.length ? `Also seen: ${report.extraVendors.join(", ")}` : null,
    report.verdict,
    report.honesty,
    "",
    "What to do:",
    ...playbook.steps.map((step, index) => `${index + 1}. ${step}`),
    "",
    "What not to turn off:",
    ...playbook.keepOn.map((item) => `- ${item}`),
    "",
    "How to verify:",
    ...playbook.verify.map((item) => `- ${item}`),
    "",
    "Docs:",
    ...playbook.docs.map((doc) => `- ${doc.label}: ${doc.url}`),
  ]
    .filter((line): line is string => line != null)
    .join("\n");
}

export function localizeMuseReport(report: MuseReadyReport, lang: ReportLang): MuseReadyReport {
  return buildMuseReadyReport({
    detection: {
      vendorId: report.vendorId,
      vendorName: report.vendorName,
      evidence: report.evidence,
      extraVendors: report.extraVendors,
    },
    profiles: report.profiles,
    leadUrl: report.leadUrl,
    lang,
  });
}

function verdictFor(input: {
  lang: ReportLang;
  vendorName: string;
  challengeSeen: boolean;
  profileMismatch: boolean;
  flowOpen: boolean | null;
  leadUrl: string | null;
}): string {
  const vendor = input.vendorName === "Unknown" ? (input.lang === "he" ? "האתר" : "This site") : input.vendorName;
  if (input.lang === "he") {
    if (input.challengeSeen && input.profileMismatch) {
      return `${vendor}: דפדפן אחד נעצר במסך בדיקה, ודפדפן אחר עבר. סוכן חתום עלול להיתקע.`;
    }
    if (input.challengeSeen) return `${vendor}: הופיע מסך בדיקה או חסימה בביקור. סוכן עלול להיעצר לפני שהוא קורא או קונה.`;
    if (input.flowOpen === false) return `${vendor}: דף הבית נפתח, אבל הצעד הראשון לקנייה או לפנייה נעצר.`;
    if (input.leadUrl) return `${vendor}: הדפדפנים שנבדקו נכנסו לדף הבית ולצעד הראשון בלי מסך בדיקה.`;
    return `${vendor}: הדפדפנים שנבדקו נכנסו לדף הבית בלי מסך בדיקה. לא נמצא צעד קנייה או פנייה לבדיקה.`;
  }
  if (input.challengeSeen && input.profileMismatch) {
    return `${vendor}: one browser was stopped by a check, and another got through. A signed agent can get stuck.`;
  }
  if (input.challengeSeen) return `${vendor}: a challenge or block appeared. An agent can be stopped before it can read or buy.`;
  if (input.flowOpen === false) return `${vendor}: the homepage opened, but the first purchase or lead step was stopped.`;
  if (input.leadUrl) return `${vendor}: the browsers we checked opened the homepage and the first next step without a challenge.`;
  return `${vendor}: the browsers we checked opened the homepage without a challenge. No purchase or lead step was found to test.`;
}

function pickPrimary(hits: Array<{ id: MuseVendorId; evidence: string[] }>): { id: MuseVendorId; evidence: string[] } | null {
  const order: MuseVendorId[] = ["shopify", "datadome", "human", "imperva", "cloudflare", "akamai", "fastly", "aws"];
  for (const id of order) {
    const hit = hits.find((item) => item.id === id);
    if (hit) return hit;
  }
  return hits[0] ?? null;
}

function lowerHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) out[key.toLowerCase()] = value;
  return out;
}

function collect(values: Array<string | null>): string[] {
  return values.filter((value): value is string => Boolean(value));
}
