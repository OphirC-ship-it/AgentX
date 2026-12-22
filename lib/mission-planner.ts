import {
  CookieJar,
  extractPageModel,
  inspectFetchedPage,
  pickBestLink,
  type BrowserFetch,
} from "@/lib/agent-browser";
import { safeFetch, type SafeFetchResult } from "@/lib/safe-fetch";
import { assertSafeUrl } from "@/lib/ssrf";
import type {
  MissionIntent,
  MissionPlan,
  MissionPlanStep,
  MissionResult,
  MissionStepResult,
  MissionStepStatus,
  MissionVerdict,
} from "@/lib/types";

const INTENT_PATTERNS: Array<{ intent: MissionIntent; pattern: RegExp }> = [
  { intent: "ecommerce", pattern: /cart|checkout|product|shop|buy|עגל|מוצר|קניות|קנה|חנות/i },
  { intent: "lead", pattern: /contact|lead|form|טופס|ליד|יצירת קשר|צור קשר|השאר/i },
  { intent: "pricing", pattern: /pric|plan|compar|מחיר|מסלול|השווה|חבילה/i },
  { intent: "booking", pattern: /book|appointment|reserv|תור|הזמן|פגישה/i },
  { intent: "login", pattern: /login|sign in|account|התחבר|חשבון|כניסה/i },
  { intent: "search", pattern: /find|search|look up|מצא|חפש|מידע/i },
];

export function detectPromptLanguage(prompt: string): "he" | "en" | "mixed" {
  const hebrew = /[\u0590-\u05FF]/.test(prompt);
  const latin = /[A-Za-z]/.test(prompt);
  if (hebrew && latin) return "mixed";
  if (hebrew) return "he";
  return "en";
}

export function detectMissionIntent(prompt: string): MissionIntent {
  for (const item of INTENT_PATTERNS) {
    if (item.pattern.test(prompt)) return item.intent;
  }
  return "custom";
}

export function planMission(prompt: string, url: string): MissionPlan {
  const trimmed = prompt.trim();
  const intent = detectMissionIntent(trimmed);
  return {
    prompt: trimmed,
    language: detectPromptLanguage(trimmed),
    intent,
    steps: stepsForIntent(intent, trimmed, url),
    planner: "deterministic",
  };
}

export async function planMissionWithOptionalLlm(prompt: string, url: string): Promise<MissionPlan> {
  const fallback = planMission(prompt, url);
  const key = process.env.OPENAI_API_KEY;
  if (!key) return fallback;
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0,
        messages: [
          {
            role: "system",
            content:
              "Return JSON only: {\"steps\":[{\"goal\":\"...\",\"keywords\":[\"...\"],\"successSignals\":[\"...\"]}]}. 4 or 5 read-only website inspection steps. Never include payment submission.",
          },
          { role: "user", content: `URL: ${url}\nGoal: ${prompt}` },
        ],
      }),
    });
    if (!response.ok) return fallback;
    const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = payload.choices?.[0]?.message?.content || "";
    const parsed = JSON.parse(raw.replace(/```json|```/g, "").trim()) as { steps?: Array<Partial<MissionPlanStep>> };
    const steps = (parsed.steps ?? [])
      .filter((step) => step.goal)
      .slice(0, 5)
      .map((step, index) => ({
        index: index + 1,
        goal: String(step.goal),
        keywords: Array.isArray(step.keywords) ? step.keywords.map(String).slice(0, 8) : fallback.steps[index]?.keywords ?? [],
        successSignals: Array.isArray(step.successSignals)
          ? step.successSignals.map(String).slice(0, 8)
          : fallback.steps[index]?.successSignals ?? [],
      }));
    if (steps.length < 4) return fallback;
    return { ...fallback, steps, planner: "llm" };
  } catch {
    return fallback;
  }
}

export async function executeMission(input: {
  prompt: string;
  url: string;
  fetchPage?: BrowserFetch;
}): Promise<MissionResult> {
  const plan = await planMissionWithOptionalLlm(input.prompt, input.url);
  const startUrl = (await assertSafeUrl(input.url)).toString();
  const jar = new CookieJar();
  const fetchPage = input.fetchPage ?? defaultFetch;
  const homepage = await fetchPage(startUrl, jar.header());
  jar.absorb(homepage.setCookies);
  const homeModel = homepage.body ? extractPageModel(homepage.body, homepage.finalUrl || startUrl) : null;

  const results: MissionStepResult[] = [];
  let currentUrl = homepage.finalUrl || startUrl;
  let currentHtml = homepage.body;
  let currentModel = homeModel;
  let inspected = inspectFetchedPage(1, "Homepage", startUrl, homepage);

  for (const step of plan.steps) {
    let evaluated = evaluateStep(step, currentUrl, currentHtml, currentModel, inspected);
    let hops = 0;
    while (evaluated.status !== "succeeded" && hops < 2) {
      const links = currentModel?.links ?? [];
      const match = pickBestLink(links, hopKeywords(step), currentUrl);
      if (!match) break;
      try {
        await assertSafeUrl(match.href);
        const page = await fetchPage(match.href, jar.header());
        jar.absorb(page.setCookies);
        currentUrl = page.finalUrl || match.href;
        currentHtml = page.body;
        currentModel = page.body ? extractPageModel(page.body, currentUrl) : null;
        inspected = inspectFetchedPage(step.index, step.goal, match.href, page);
        evaluated = evaluateStep(step, currentUrl, currentHtml, currentModel, inspected);
        hops += 1;
      } catch (error) {
        evaluated = {
          index: step.index,
          goal: step.goal,
          pageVisited: match.href,
          found: error instanceof Error ? error.message : "The next page could not be opened.",
          status: "blocked",
          itFix: "Make the next-step URL publicly reachable over HTTPS without a bot challenge.",
        };
        break;
      }
    }
    if (evaluated.status !== "succeeded" && !evaluated.itFix) {
      evaluated = {
        ...evaluated,
        itFix: evaluated.itFix || `Add a clear internal link for "${step.goal}" that an agent can follow without JavaScript.`,
      };
    }
    results.push(evaluated);
  }

  const verdict = verdictFor(results);
  return {
    plan,
    verdict,
    steps: results,
    summary: `${verdict}: ${results.filter((step) => step.status === "succeeded").length}/${results.length} steps succeeded.`,
  };
}

function stepsForIntent(intent: MissionIntent, prompt: string, url: string): MissionPlanStep[] {
  if (intent === "ecommerce") {
    return [
      step(1, "Discover the catalog or store section", ["product", "shop", "store", "catalog", "מוצר", "חנות"], ["catalog link"]),
      step(2, "Open a product page", ["product", "item", "sku", "מוצר"], ["product title"]),
      step(3, "Locate price and product details", ["price", "₪", "$", "מחיר"], ["price"]),
      step(4, "Locate the Add to Cart action", ["add to cart", "add to basket", "cart", "basket", "עגלה", "הוסף"], ["add to cart"]),
      step(5, "Verify cart or checkout is reachable", ["cart", "checkout", "עגלה", "קופה"], ["cart"]),
    ];
  }
  if (intent === "lead") {
    return [
      step(1, "Find the contact or lead page", ["contact", "lead", "צור קשר", "יצירת קשר"], ["contact link"]),
      step(2, "Open the contact page", ["contact", "form", "טופס"], ["contact page"]),
      step(3, "Locate a form an agent can complete", ["name", "email", "phone", "שם", "אימייל"], ["form"]),
      step(4, "Confirm a submit or send action exists", ["submit", "send", "שלח"], ["submit"]),
    ];
  }
  if (intent === "pricing") {
    return [
      step(1, "Find pricing or plans", ["pricing", "plans", "מחיר", "מסלול"], ["pricing link"]),
      step(2, "Open the pricing page", ["pricing", "plan", "מחיר"], ["pricing page"]),
      step(3, "Extract comparable plan details", ["plan", "month", "year", "חודש"], ["plan names"]),
      step(4, "Confirm a next step such as contact or signup", ["contact", "start", "signup", "התחל"], ["cta"]),
    ];
  }
  if (intent === "booking") {
    return [
      step(1, "Find booking or appointment entry", ["book", "appointment", "תור", "הזמן"], ["booking link"]),
      step(2, "Open the booking page", ["book", "calendar", "תור"], ["booking page"]),
      step(3, "Locate date, service, or contact fields", ["date", "time", "service", "תאריך"], ["form"]),
      step(4, "Confirm the agent can progress without paying", ["book", "continue", "המשך"], ["cta"]),
    ];
  }
  if (intent === "login") {
    return [
      step(1, "Find the account or sign-in entry", ["login", "sign in", "account", "התחבר"], ["login link"]),
      step(2, "Open the sign-in page", ["login", "password", "סיסמה"], ["login form"]),
      step(3, "Check whether a login wall blocks public content", ["password", "email"], ["login wall"]),
      step(4, "Confirm public pages remain reachable without signing in", ["home", "product", "contact"], ["public page"]),
    ];
  }
  if (intent === "search") {
    return [
      step(1, "Open the homepage and read the main offer", ["home", url], ["homepage"]),
      step(2, "Find a relevant internal page for the request", keywordsFromPrompt(prompt), ["internal link"]),
      step(3, "Extract the requested information from readable HTML", keywordsFromPrompt(prompt), ["text"]),
      step(4, "Confirm a next action or contact path exists", ["contact", "buy", "book", "צור קשר"], ["cta"]),
    ];
  }
  return [
    step(1, "Open the homepage", ["home"], ["homepage"]),
    step(2, `Find a page related to: ${prompt.slice(0, 80)}`, keywordsFromPrompt(prompt), ["internal link"]),
    step(3, "Inspect whether the page is readable without JavaScript", ["content"], ["text"]),
    step(4, "Look for a safe next action", ["contact", "submit", "next", "המשך"], ["cta"]),
  ];
}

function evaluateStep(
  step: MissionPlanStep,
  pageUrl: string,
  html: string,
  model: ReturnType<typeof extractPageModel> | null,
  inspected: ReturnType<typeof inspectFetchedPage> | null,
): MissionStepResult {
  if (!inspected || inspected.progression === "blocked") {
    return {
      index: step.index,
      goal: step.goal,
      pageVisited: pageUrl,
      found: inspected?.summary || "The page was blocked or unreachable.",
      status: "blocked",
      itFix: "Allow public agent traffic through the WAF and return HTTP 200 HTML for this step.",
    };
  }

  const signalHit = stepLooksComplete(step, pageUrl, html, model);
  const foundBits = [
    model?.title,
    model?.ctas[0],
    model?.forms[0]?.fields.length ? `form with ${model.forms[0].fields.length} fields` : null,
    model?.links.find((link) => step.keywords.some((keyword) => `${link.text} ${link.href}`.toLowerCase().includes(keyword.toLowerCase())))?.text,
  ].filter(Boolean);

  let status: MissionStepStatus = signalHit ? "succeeded" : "friction";
  if (inspected.jsShell || inspected.loginWall) status = "friction";
  if (inspected.progression === "friction" && !signalHit) status = "friction";

  return {
    index: step.index,
    goal: step.goal,
    pageVisited: pageUrl,
    found: foundBits.join(" · ") || inspected.summary,
    status,
    itFix:
      status === "succeeded"
        ? null
        : inspected.jsShell
          ? "Server-render this step so agents can see the button, price, or form without executing JavaScript."
          : inspected.loginWall
            ? "Keep this journey available without a login wall, or provide a public guest path."
            : `Expose a clear ${step.successSignals[0] || "next-step"} control in server-rendered HTML.`,
  };
}

function hopKeywords(step: MissionPlanStep): string[] {
  if (/product page|price|add to cart/i.test(step.goal)) {
    return [...step.keywords, "product", "products", "catalogue", "item"];
  }
  return step.keywords;
}

function stepLooksComplete(
  step: MissionPlanStep,
  pageUrl: string,
  html: string,
  model: ReturnType<typeof extractPageModel> | null,
): boolean {
  const goal = step.goal.toLowerCase();
  const path = pathOf(pageUrl).toLowerCase();
  const title = (model?.title || "").toLowerCase();
  const controls = [...(model?.buttons ?? []), ...(model?.ctas ?? [])].join(" ").toLowerCase();
  const links = (model?.links ?? []).map((link) => `${link.text} ${link.href}`).join(" ").toLowerCase();
  const fields = (model?.forms ?? []).flatMap((form) => form.fields).join(" ").toLowerCase();
  const haystack = `${path} ${title} ${controls} ${links} ${fields} ${html}`.toLowerCase();
  const keywordHit = step.keywords.some((keyword) => haystack.includes(keyword.toLowerCase()));
  const pathOrTitleHit = step.keywords.some((keyword) => `${path} ${title}`.includes(keyword.toLowerCase()));

  if (/discover|find the|find pricing|find booking|find a relevant|find a page/.test(goal)) {
    return keywordHit || step.keywords.some((keyword) => links.includes(keyword.toLowerCase()));
  }
  if (/product page/.test(goal)) {
    return /\/(product|products|item|sku)\/[^/]+|\/catalogue\/(?!category\/)[^/]+_\d+/i.test(pageUrl);
  }
  if (/\bopen\b/.test(goal)) {
    const atHome = path === "/" || path === "/index.html" || path === "/index.htm";
    return !atHome && (pathOrTitleHit || keywordHit);
  }
  if (/price|plan details|comparable/.test(goal)) {
    return /(?:price|מחיר|₪|\$|€|£)\s*\d|\d+[.,]\d{2}|\/\s*mo|per month|לחודש|מסלול/i.test(`${title} ${html}`);
  }
  if (/form an agent|date, service|contact fields/.test(goal)) return (model?.forms.length ?? 0) > 0;
  if (/add to cart|submit|send action|next step|progress without paying|safe next action|next action/.test(goal)) {
    return (
      step.keywords.some((keyword) => controls.includes(keyword.toLowerCase())) ||
      /add to cart|add to basket|submit|send|checkout|הוסף|שלח|המשך/i.test(controls)
    );
  }
  if (/cart or checkout/.test(goal)) {
    return /\/(cart|checkout|bag)(\/|$)/i.test(path) || /\b(view cart|shopping cart|your cart|checkout|עגלת|קופה)\b/i.test(`${links} ${controls} ${title}`);
  }
  if (/readable html|without javascript|requested information/.test(goal)) {
    return Boolean(model && model.textLength > 180 && !model.jsShell);
  }
  return keywordHit;
}

function pathOf(value: string): string {
  try {
    const url = new URL(value);
    return `${url.pathname}${url.search}` || "/";
  } catch {
    return value;
  }
}

function verdictFor(steps: MissionStepResult[]): MissionVerdict {
  if (!steps.length || steps.every((step) => step.status === "blocked")) return "Blocked";
  if (steps.some((step) => step.status === "blocked") || steps.some((step) => step.status === "friction")) {
    return "Partial — Needs IT Fix";
  }
  return "Mission Accomplished";
}

function step(index: number, goal: string, keywords: string[], successSignals: string[]): MissionPlanStep {
  return { index, goal, keywords, successSignals };
}

function keywordsFromPrompt(prompt: string): string[] {
  return prompt
    .split(/[^\p{L}\p{N}]+/u)
    .map((part) => part.trim())
    .filter((part) => part.length > 2)
    .slice(0, 8);
}

async function defaultFetch(url: string, cookieHeader?: string): Promise<SafeFetchResult> {
  return safeFetch(url, {
    timeoutMs: 5000,
    maxBytes: 800_000,
    truncate: true,
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
    headers: cookieHeader ? { Cookie: cookieHeader } : undefined,
  });
}
