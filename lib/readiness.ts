import { clampScore } from "@/lib/result-score";
import type { MuseReadyReport } from "@/lib/muse-ready";
import type { AgentJourney, ScanRecord, ScanSignals, TeaserScan } from "@/lib/types";

export const ACTION_WEIGHTS = {
  structured: 0.25,
  contact: 0.25,
  interfaces: 0.25,
  flow: 0.25,
} as const;

export const READINESS_BLEND = {
  getIn: 0.5,
  action: 0.5,
} as const;

export const STRUCTURED_TYPES = [
  "Product",
  "Offer",
  "AggregateOffer",
  "LocalBusiness",
  "AutoDealer",
  "Car",
  "Vehicle",
  "Motorcycle",
  "Menu",
  "Service",
  "PriceSpecification",
  "Store",
  "Restaurant",
];

export type ReadinessCheck = {
  id: "structured" | "contact" | "interfaces" | "flow";
  weight: number;
  score: number;
  tested: string;
  expected: string;
  why: string;
  found: string;
};

export type ReadinessReport = {
  getIn: number;
  action: number;
  overall: number;
  oneLinerHe: string;
  oneLinerEn: string;
  checks: ReadinessCheck[];
  weighting: string;
};

export type ReadinessContext = {
  journey?: AgentJourney | null;
  muse?: MuseReadyReport | null;
  markdownServed?: boolean;
};

export function scoreGetIn(signals: ScanSignals, baseOverall: number, muse?: MuseReadyReport | null): number {
  let score = baseOverall;
  if (muse?.getInPenalty) score -= muse.getInPenalty;
  if (signals.http.challenge || signals.http.status >= 400) score = Math.min(score, 39);
  return clampScore(score);
}

export function scoreActionReadiness(signals: ScanSignals, context: ReadinessContext = {}): {
  score: number;
  checks: ReadinessCheck[];
} {
  const checks = [
    structuredCheck(signals),
    contactCheck(signals, context.journey),
    interfacesCheck(signals, context.markdownServed),
    flowCheck(signals, context.journey),
  ];
  let score = clampScore(checks.reduce((sum, check) => sum + check.score * check.weight, 0));
  if (signals.http.challenge || signals.http.status >= 400) score = Math.min(score, 25);
  return { score, checks };
}

export function buildReadiness(
  signals: ScanSignals,
  baseOverall: number,
  context: ReadinessContext = {},
): ReadinessReport {
  const action = scoreActionReadiness(signals, context);
  const getIn = scoreGetIn(signals, baseOverall, context.muse);
  let overall = clampScore(getIn * READINESS_BLEND.getIn + action.score * READINESS_BLEND.action);
  if (signals.http.challenge || signals.http.status >= 400) overall = Math.min(overall, 39);
  const lines = oneLiners(getIn, action.score);
  return {
    getIn,
    action: action.score,
    overall,
    oneLinerHe: lines.he,
    oneLinerEn: lines.en,
    checks: action.checks,
    weighting:
      "Get-in keeps the previous access, readability, metadata, and policy blend, then subtracts a Muse penalty when a challenge or a browser mismatch appears. Action readiness is four equal checks: structured prices or products, a contact or booking path, machine interfaces, and a key flow without a login or challenge wall. The combined score is the average of the two.",
  };
}

export function readinessFromScan(scan: ScanRecord | TeaserScan): ReadinessReport {
  if (scan.readiness) return scan.readiness;
  const getIn = scan.getInScore ?? scan.overallScore;
  const action = scan.actionScore ?? fallbackAction(scan);
  const lines = oneLiners(getIn, action);
  return {
    getIn,
    action,
    overall: scan.overallScore,
    oneLinerHe: lines.he,
    oneLinerEn: lines.en,
    checks: [],
    weighting:
      "Get-in is whether agents can open the site and see the same content as a person. Action readiness is whether they can find an offer and finish a task.",
  };
}

export function oneLiners(getIn: number, action: number): { he: string; en: string } {
  const highIn = getIn >= 70;
  const lowIn = getIn < 50;
  const highDo = action >= 70;
  const lowDo = action < 50;
  if (highIn && lowDo) {
    return {
      he: "סוכנים מגיעים אלייך, אבל הולכים למתחרה כדי לסגור",
      en: "Agents reach you, then go to a competitor to finish the job.",
    };
  }
  if (highIn && highDo) {
    return {
      he: "סוכנים נכנסים אלייך וגם יכולים לסגור אצלך",
      en: "Agents can get in and can also get things done with you.",
    };
  }
  if (lowIn && highDo) {
    return {
      he: "יש דרך לסגור, אבל הסוכנים נתקעים בדלת",
      en: "There is a way to finish the job, but agents get stuck at the door.",
    };
  }
  if (lowIn && lowDo) {
    return {
      he: "סוכנים לא נכנסים, וגם אין להם דרך לסגור",
      en: "Agents cannot get in, and they also have no way to finish the job.",
    };
  }
  return {
    he: "סוכנים מסתדרים חלקית. כדאי לסגור את הפער שנשאר השבוע",
    en: "Agents can partly manage. Close the remaining gap this week.",
  };
}

export function actionSentence(scan: ScanRecord | TeaserScan, lang: "he" | "en"): string {
  const readiness = readinessFromScan(scan);
  const contact = readiness.checks.find((check) => check.id === "contact");
  const flow = readiness.checks.find((check) => check.id === "flow");
  const forms = scan.actionability?.formCount ?? 0;
  const booking = "signals" in scan ? scan.signals?.html?.bookingLinks?.length ?? 0 : 0;
  if (readiness.action >= 70) {
    return lang === "he" ? "סוכן יכול למצוא הצעה ולהתקדם לפעולה." : "An agent can find an offer and move toward an action.";
  }
  if (forms === 0 && booking === 0 && (scan.actionability?.tel.length ?? 0) === 0 && (scan.actionability?.mailto.length ?? 0) === 0) {
    return lang === "he"
      ? "אין לסוכן דרך לקבוע נסיעת מבחן או להשאיר פנייה בלי טופס אנושי."
      : "An agent has no way to book a test drive or leave a lead without a human form.";
  }
  if ((flow?.score ?? 100) < 50 || (contact?.score ?? 100) < 50) {
    return lang === "he"
      ? "יש דפים לקריאה, אבל אין לסוכן דרך ברורה לסיים פעולה."
      : "Pages can be read, but the agent has no clear way to finish an action.";
  }
  return lang === "he" ? "סוכן יכול להתחיל, אבל חסרים לו פרטים או דרך לסגור." : "An agent can start, but is missing details or a way to finish.";
}

function structuredCheck(signals: ScanSignals): ReadinessCheck {
  const types = signals.html?.jsonLdTypes ?? [];
  const matched = types.filter((type) => STRUCTURED_TYPES.some((wanted) => type.toLowerCase() === wanted.toLowerCase()));
  const score = matched.length ? 100 : types.length ? 35 : 0;
  return {
    id: "structured",
    weight: ACTION_WEIGHTS.structured,
    score,
    tested: "We looked for machine-readable prices, products, or business details on the homepage.",
    expected: "A product, offer, or local business record should be published in a structured form an agent can read.",
    why: "If prices and products are only in pictures or loose text, an agent cannot compare the offer and may send the customer elsewhere.",
    found: matched.length
      ? `Structured offer types found: ${matched.join(", ")}.`
      : types.length
        ? `Structured data was present, but not a product, offer, or business record. Types: ${types.join(", ")}.`
        : "No structured product, offer, or business record was found.",
  };
}

function contactCheck(signals: ScanSignals, journey?: AgentJourney | null): ReadinessCheck {
  const action = signals.html?.actionability;
  const booking = signals.html?.bookingLinks ?? [];
  const formReady = Boolean(action && action.formCount > 0 && action.inputCount > 0 && action.submitCount > 0);
  const challengedForm = Boolean(journey?.steps.some((step) => step.forms.length > 0 && (step.challenge || step.loginWall)));
  let score = 0;
  if (formReady && !challengedForm && !signals.http.challenge) score += 70;
  else if (formReady) score += 25;
  if (action?.tel.length || action?.mailto.length) score += 15;
  if (booking.length) score += 15;
  score = Math.min(100, score);
  return {
    id: "contact",
    weight: ACTION_WEIGHTS.contact,
    score,
    tested: "We looked for a reachable contact, lead, or booking path: a fillable form, a phone or email link, or a booking link.",
    expected: "An agent should find a way to call, write, book, or send a lead without hitting a challenge wall.",
    why: "A visit that cannot become a call, booking, or lead sends the customer to a competitor who is easier to finish with.",
    found: [
      formReady ? `${action?.formCount} form${action?.formCount === 1 ? "" : "s"} with fields and a submit control.` : "No fillable form with a submit control.",
      challengedForm ? "A form page also showed a login or challenge wall." : null,
      action?.tel.length ? `Phone links: ${action.tel.join(", ")}.` : "No phone link.",
      action?.mailto.length ? `Email links: ${action.mailto.join(", ")}.` : "No email link.",
      booking.length ? `Booking links: ${booking.join(", ")}.` : "No booking link.",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

function interfacesCheck(signals: ScanSignals, markdownServed?: boolean): ReadinessCheck {
  const discovery = signals.discovery;
  const bits: string[] = [];
  let score = 0;
  if (discovery.mcp.present || discovery.agentJson.present || discovery.aiPlugin.present) {
    score += 40;
    bits.push("A machine interface file was published.");
  }
  if (discovery.openApi.present || discovery.swagger.present || (signals.html?.openApiHints?.length ?? 0) > 0 || (signals.html?.apiDocHints?.length ?? 0) > 0) {
    score += 25;
    bits.push("Public API documentation or an API description was found.");
  }
  if (signals.html?.webMcp) {
    score += 15;
    bits.push("A browser action interface was hinted on the page.");
  }
  if (signals.llms.llmsTxt.actionHints || markdownServed) {
    score += 20;
    bits.push(signals.llms.llmsTxt.actionHints ? "The agent text file describes actions." : "A Markdown version of the page was served.");
  }
  return {
    id: "interfaces",
    weight: ACTION_WEIGHTS.interfaces,
    score: Math.min(100, score),
    tested: "We checked for machine interfaces an agent can use: a published action file, public API docs, a browser action hint, an agent text file that describes actions, or a Markdown version.",
    expected: "An agent should find at least one documented way to read offers or take an action without scraping a human page.",
    why: "Without a machine interface, the agent can only imitate a person and often fails at the last step.",
    found: bits.length ? bits.join(" ") : "No machine interface, public API docs, action file, or Markdown version was found.",
  };
}

function flowCheck(signals: ScanSignals, journey?: AgentJourney | null): ReadinessCheck {
  const steps = journey?.steps ?? [];
  const openAction = steps.some(
    (step) =>
      !step.challenge &&
      !step.loginWall &&
      step.status > 0 &&
      step.status < 400 &&
      (step.forms.some((form) => form.fields.length > 0) || step.ctas.length > 0),
  );
  const blocked = steps.some((step) => step.challenge || step.loginWall || step.progression === "blocked");
  let score = 0;
  if (signals.http.challenge || signals.http.status >= 400) score = 0;
  else if (openAction && !blocked) score = 100;
  else if (openAction) score = 55;
  else if (steps.some((step) => step.ctas.length > 0 || step.forms.length > 0)) score = 30;
  else if ((signals.html?.actionability.formCount ?? 0) > 0 && !signals.http.challenge) score = 45;
  return {
    id: "flow",
    weight: ACTION_WEIGHTS.flow,
    score,
    tested: "We walked from the homepage toward a next step and checked whether a key action stayed open without a login or challenge wall.",
    expected: "An agent should reach a form or a clear action button without being asked to sign in or prove it is human.",
    why: "If the key flow stops at a login or challenge wall, the agent cannot finish the customer's task.",
    found: signals.http.challenge
      ? "The homepage itself showed a challenge, so the flow could not start."
      : openAction
        ? blocked
          ? "A later page offered an action, but another step hit a login or challenge wall."
          : "A public page offered a form or action button without a login or challenge wall."
        : "No open form or action button was reached without a wall.",
  };
}

function fallbackAction(scan: ScanRecord | TeaserScan): number {
  const forms = scan.actionability?.formCount ?? 0;
  const discovery = scan.subScores.discovery;
  return clampScore((forms > 0 ? 40 : 10) + Math.round(discovery * 0.3));
}
