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
    shortHe: "ב-Cloudflare: \u2066Security → Settings\u2069, סננו \u2066Bot traffic\u2069, ואשרו \u2066Verified bots\u2069 ואת מדיניות \u2066Agents\u2069.",
    shortEn: "In Cloudflare: Security → Settings, filter Bot traffic, and allow Verified bots and the Agents policy.",
    menuCertain: true,
    steps: [
      "In the Cloudflare dashboard, open the domain, then go to Security > Settings and filter by Bot traffic.",
      "Open AI Crawler and Agent access policies. Set Agents to Allow (do not block). Personal Agents inherit that policy, and Cloudflare recommends Allow (do not block) for them. Save.",
      "If Super Bot Fight Mode or Bot Management is on, stay on Security > Settings, filter Bot traffic, and set Verified bots to Allow. As of July 1, 2026, Cloudflare treats signed agents as verified bots.",
      "If a WAF custom rule still challenges automated visits, open Security > WAF, create a custom rule with expression (cf.bot_management.verified_bot), and set the action to Skip. Put that rule before the challenge rule. Custom rules run before Super Bot Fight Mode.",
      "Bot Fight Mode cannot be skipped with a WAF custom rule. If it is challenging agent visits, turn Bot Fight Mode off under Security > Settings, filter Bot traffic, then use Super Bot Fight Mode or Bot Management so verified bots can be allowed.",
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
      { label: "Bot settings versus custom rules", url: "https://developers.cloudflare.com/bots/plans/biz-and-ent/" },
      { label: "Web Bot Auth", url: "https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth/" },
    ],
  },
  akamai: {
    vendorId: "akamai",
    vendorName: "Akamai",
    shortHe: "ב-Akamai: ב-\u2066Bot & Agent Control\u2069 הגדירו \u2066Allow\u2069 לקטגוריית \u2066AI fetchers and agents\u2069. השאירו הגנה על בוטים לא מזוהים.",
    shortEn: "In Akamai Bot & Agent Control, set AI fetchers and agents to Allow, and keep protection on for unidentified bots.",
    menuCertain: false,
    steps: [
      "Open the Akamai security policy for this site and find Bot & Agent Control. Akamai's public docs say verified bots are listed there and that you set an action by category. They do not publish one fixed click-path for every account, so use the Bot & Agent Control screen on this policy.",
      "Find the AI fetchers and agents category. Akamai split AI traffic into AI training crawlers, AI search crawlers, and AI fetchers and agents. Set AI fetchers and agents to Allow. Akamai documents Allow or Monitor for verified categories that matter to the business.",
      "Akamai verifies Web Bot Auth signatures at the edge, then applies the policy you set. In Web Security Analytics, the verification method dimension separates Signed traffic from signal-verified traffic. Confirm a later signed visit is allowed.",
      "If Muse is not yet in the verified category, ask Akamai to confirm the bot name. Do not create a custom category for a different agent and assume it covers Muse.",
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
      { label: "Akamai AI bot categories", url: "https://www.akamai.com/blog/security/introducing-more-granular-controls-ai-bot-traffic" },
      { label: "Akamai Web Bot Authentication", url: "https://www.akamai.com/blog/security/redefine-trust-web-bot-authentication" },
      { label: "Signed and signaled agents", url: "https://www.akamai.com/blog/security/signed-vs-signaled-what-ai-agent-identity-proves" },
    ],
  },
  aws: {
    vendorId: "aws",
    vendorName: "AWS WAF",
    shortHe: "ב-AWS WAF: ב-\u2066protection pack\u2069 הוסיפו \u2066Bot Control\u2069 בגרסה שתומכת ב-\u2066Web Bot Auth\u2069, ואשרו את התווית \u2066verified\u2069.",
    shortEn: "In AWS WAF, open the protection pack, add Bot Control on a version that supports Web Bot Auth, and allow the verified label.",
    menuCertain: true,
    steps: [
      "Sign in to the AWS WAF console and choose protection packs (web ACLs). Open the protection pack attached to this CloudFront distribution or regional resource. AWS notes that the console layout can vary, so start from that protection pack.",
      "Open the Rules tab, choose Add rules, then Add managed rule groups. Add AWSManagedRulesBotControlRuleSet if it is not already there, then edit it.",
      "Web Bot Auth needs AWSManagedRulesBotControlRuleSet Version_4.0 or later on CloudFront, or Version_6.0 or later on regional resources. AWS says the static version must be selected explicitly. Do not assume the default version includes Web Bot Auth.",
      "AWS WAF labels verified Web Bot Auth requests as awswaf:managed:aws:bot-control:bot:web_bot_auth:verified. Current Bot Control allows verified Web Bot Auth traffic by default. If a custom rule still challenges or blocks bots, add an Allow rule for that verified label and place it ahead of the challenge rule.",
      "Save the protection pack. Test in count mode before enforcing a new block.",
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
      { label: "Add the Bot Control rule group", url: "https://docs.aws.amazon.com/waf/latest/developerguide/waf-bot-control-rg-using.html" },
      { label: "Add a managed rule group in the console", url: "https://docs.aws.amazon.com/waf/latest/developerguide/waf-using-managed-rule-group.html" },
      { label: "Authenticate AI agent traffic with Bot Control", url: "https://aws.amazon.com/blogs/security/authenticate-legitimate-ai-agent-traffic-with-aws-waf-bot-control/" },
    ],
  },
  fastly: {
    vendorId: "fastly",
    vendorName: "Fastly",
    shortHe: "ב-Fastly: \u2066Security → Next-Gen WAF → Rules\u2069, ואשרו את האות \u2066VERIFIED-BOT.AI-AGENT\u2069. אל תאתגרו בוטים מאומתים.",
    shortEn: "In Fastly: Security → Next-Gen WAF → Rules, and allow the VERIFIED-BOT.AI-AGENT signal. Do not challenge verified bots.",
    menuCertain: true,
    steps: [
      "In the Fastly control panel, go to Security > Next-Gen WAF > Rules, select the workspace for this site, and click Add workspace rule. In the Next-Gen WAF control panel, the same rule is under Rules > Site Rules > Add site rule.",
      "Set Type to Request. Add a condition where Signal equals VERIFIED-BOT.AI-AGENT. Fastly documents that signal as AI agents that browse and interact with websites to complete tasks for a user. If the visit is a user-requested fetch rather than an agent, also allow VERIFIED-BOT.AI-FETCHER. Set the action to Allow.",
      "If a client-challenge rule is on, edit it so it does not challenge verified bots. Fastly's challenge guide says to add a condition where the Verified Bot signal does not exist, then keep the challenge action for the rest of the traffic.",
      "Fastly's public Bot Management page documents verified-bot signals and client challenges. It does not document a separate Web Bot Auth switch. If Muse is not yet tagged as a verified AI agent, ask Fastly whether that agent is in the verified list before writing a broader allow.",
    ],
    keepOn: [
      "Keep challenge and block rules on for SUSPECTED-BOT and other unverified automation.",
      "Do not turn Next-Gen WAF or Bot Management off for the whole service.",
    ],
    verify: [
      "In Next-Gen WAF request logs, confirm a later agent visit carries VERIFIED-BOT.AI-AGENT and was allowed rather than challenged.",
      "Re-scan and confirm the homepage and the first purchase or lead page open without a challenge.",
    ],
    docs: [
      { label: "Fastly Bot Management", url: "https://docs.fastly.com/products/bot-management" },
      { label: "Next-Gen WAF system signals", url: "https://www.fastly.com/documentation/guides/next-gen-waf/signals/using-system-signals" },
      { label: "Working with request rules", url: "https://www.fastly.com/documentation/guides/next-gen-waf/rules/working-with-request-rules" },
      { label: "Exclude verified bots from client challenges", url: "https://www.fastly.com/documentation/guides/security/client-challenges/serving-challenges-with-interstitial-pages/" },
    ],
  },
  imperva: {
    vendorId: "imperva",
    vendorName: "Imperva",
    shortHe: "ב-Imperva: \u2066Application → Websites → Website Settings → Security\u2069. השאירו \u2066Good Bots\u2069 מאושרים, ואל תכבו את חסימת \u2066Bad Bots\u2069.",
    shortEn: "In Imperva: Application → Websites → the site → Website Settings → Security. Keep Good Bots allowed, and leave Bad Bots blocked.",
    menuCertain: true,
    steps: [
      "Log in to my.imperva.com. On the top menu, click Application. In the sidebar, click Websites, open this website, click Website Settings, then click Security.",
      "In Bot Access Control, leave All Good Bots allowed. Imperva allows good bots by default. Open the Good Bots list and confirm the agent is still checked if it appears there.",
      "If the agent is challenged as a suspected bot, click Add exception, choose Client app ID, and add only that agent. Imperva says an exception overrides the Bot Access Control rules for the matching client.",
      "Imperva's public client list includes several AI bots, and it does not currently list Muse by that name. If Muse is not in Client Classification, ask Imperva support to confirm the client name before adding an exception. Do not allow an unrelated Meta crawler and assume it is Muse.",
      "If this site also uses Advanced Bot Protection, open that product's policy for the site and allow only the verified agent. Imperva's public Cloud WAF docs give the Security Settings path above. The Advanced Bot Protection console labels can differ by account, so use that policy screen and the linked docs.",
    ],
    keepOn: [
      "Leave Block Bad Bots on.",
      "Leave the suspected-bot challenge on for clients Imperva cannot classify.",
      "Do not disable Cloud WAF or Advanced Bot Protection for the whole site.",
    ],
    verify: [
      "In Imperva bot reporting, confirm a later agent visit was allowed and that bad-bot traffic is still blocked.",
      "Re-scan and confirm the homepage and the first purchase or lead page open without a challenge.",
    ],
    docs: [
      { label: "Imperva Web Protection Security Settings", url: "https://docs-cybersec.thalesgroup.com/bundle/cloud-application-security/page/settings/security-settings.htm" },
      { label: "Imperva Bot Mitigation", url: "https://docs-cybersec.thalesgroup.com/bundle/cloud-application-security/page/settings/auto-mitigation.htm" },
      { label: "Imperva Client Classification", url: "https://docs-cybersec.thalesgroup.com/bundle/cloud-application-security/page/settings/client-classification.htm" },
    ],
  },
  human: {
    vendorId: "human",
    vendorName: "HUMAN",
    shortHe: "ב-HUMAN: \u2066Sightline → Policies → AI Agents Permissions\u2069, ואשרו קריאה, התחברות וקופה לסוכן. אל תכבו את ההגנה.",
    shortEn: "In HUMAN: Sightline Cyberfraud Defense → Policies → AI Agents Permissions, and allow content, login, and checkout for the agent. Leave protection on.",
    menuCertain: true,
    steps: [
      "In Sightline, go to Sightline Cyberfraud Defense > Policies > AI Agents Permissions.",
      "Select the application for this site and find the AI agent, including Muse if it is listed.",
      "Allow Content & Products so the agent can read the site. Allow Login and Checkout if the agent should sign in or buy. HUMAN blocks login and checkout pages when only Content & Products is allowed.",
      "Set a rate limit, then Save changes.",
      "If the agent is not listed in AI Agents Permissions, open Sightline Cyberfraud Defense > Policies > Traffic Policy Settings > Policy Rules > Known bots & Crawlers. If the agent is managed by AgenticTrust, use Managed by AgenticTrust. Otherwise set that known-bot rule to Allow and leave the rule on.",
      "HUMAN can only manage permissions for AI agents it already knows. If Muse is not listed, use Suggest a new AI Agent and do not turn protection off while you wait.",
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
    shortHe: "ב-DataDome: \u2066Agentic Trust → Access Control\u2069, והגדירו לסוכן \u2066Allow\u2069 או \u2066Intent-Based\u2069. אל תכבו את ההגנה הכללית.",
    shortEn: "In DataDome: Agentic Trust → Access Control, and set the agent to Allow or Intent-Based. Leave global protection on.",
    menuCertain: true,
    steps: [
      "In the DataDome dashboard, open Agentic Trust > Access Control.",
      "Find the agent and set its policy to Allow, or keep Intent-Based if that already lets a normal shopping visit through. DataDome documents Allow, Block, Rate Limit, Time-Box, Intent-Based, and Monetize.",
      "If the agent may browse but not buy, open the agent and allow the cart, contact, or checkout endpoints it needs.",
      "Also open Access Control > Verified Bots and confirm a verified bot category is not set to block. DataDome can authenticate agents with Web Bot Auth. An automated request from an agent DataDome has not authenticated is treated as threat detection and blocked by default.",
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
      { label: "DataDome bot and agent authentication", url: "https://docs.datadome.co/docs/bot-authentication" },
    ],
  },
  shopify: {
    vendorId: "shopify",
    vendorName: "Shopify",
    shortHe: "ב-Shopify זיהוי סוכנים חתומים כבר פעיל. בדקו שאפליקציית בוטים חיצונית, או הגנת הקופה, לא עוצרת את הביקור.",
    shortEn: "Shopify already recognizes signed agents. Check that a third-party bot app, or checkout bot protection, is not stopping the visit.",
    menuCertain: true,
    steps: [
      "Shopify documents Web Bot Auth for storefront and Storefront API requests. Verified bots get consistent identification and higher rate limits. There is no merchant switch that turns that recognition on.",
      "Do not use Settings > Users > Security > Web Bot Auth for this. Shopify documents that screen for registering a bot that your own organization operates.",
      "Check installed apps for a third-party bot or firewall app that challenges visitors, and allow signed agent traffic in that app. Shopify's help docs do not publish one menu for every third-party app.",
      "If the store is on Shopify Plus and checkout bot protection is active, open Settings > Bot protection and confirm a scheduled event is not challenging a normal agent checkout. Shopify says that feature is for auto-checkout bots on Plus.",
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

export const MUSE_CHALLENGE_PENALTY = 12;
export const MUSE_PROFILE_MISMATCH_PENALTY = 8;
export const MUSE_VENDOR_ORDER: MuseVendorId[] = ["shopify", "datadome", "human", "imperva", "cloudflare", "akamai", "fastly", "aws"];

export const MUSE_VENDOR_FINGERPRINTS: Record<Exclude<MuseVendorId, "unknown">, string[]> = {
  shopify: ["header x-shopid", "header x-shopify-stage", "header x-sorting-hat-shopid", "powered-by Shopify", "Shopify cookie", "Shopify CNAME"],
  cloudflare: ["header cf-ray", "header cf-mitigated", "server Cloudflare", "Cloudflare bot cookie", "Cloudflare CNAME"],
  akamai: ["header x-akamai-transformed", "server Akamai", "Akamai bot cookie", "Akamai CNAME"],
  aws: ["header x-amz-cf-id", "header x-amz-cf-pop", "header x-amzn-waf-action", "server CloudFront or ELB", "AWS cookie", "CloudFront CNAME"],
  fastly: ["header x-served-by", "header x-fastly-request-id", "server Fastly", "Fastly challenge cookie", "Fastly CNAME"],
  imperva: ["header x-iinfo", "server Imperva or Incapsula", "Imperva cookie", "Imperva CNAME", "Imperva challenge markup"],
  human: ["header x-px", "HUMAN / PerimeterX cookie", "HUMAN / PerimeterX markup"],
  datadome: ["header x-datadome", "header x-dd-b", "DataDome cookie", "DataDome markup"],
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
  if (challengeSeen) getInPenalty += MUSE_CHALLENGE_PENALTY;
  if (profileMismatch) getInPenalty += MUSE_PROFILE_MISMATCH_PENALTY;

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
    playbook.menuCertain
      ? "The menu path below is taken from the vendor's current public docs."
      : "The vendor's public docs do not publish one fixed click-path for every account. Follow the setting named below and the linked docs.",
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
  const vendorName = input.vendorName === "Unknown" ? (input.lang === "he" ? "האתר" : "This site") : input.vendorName;
  const vendor = input.lang === "he" && input.vendorName !== "Unknown" ? `\u2066${vendorName}\u2069` : vendorName;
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
  for (const id of MUSE_VENDOR_ORDER) {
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
