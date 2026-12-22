import { scoreFromPillarStatus, scoreFromStepStatus, scoreFromTone, tierFromScore, type VerdictTier } from "@/lib/result-score";
import type { AuditPillar, JourneyStep } from "@/lib/types";

export type CheckExplainer = {
  id: string;
  title: string;
  tested: string;
  expected: string;
  why: string;
  found: string;
  score: number;
  tier: VerdictTier;
};

const PILLAR_COPY: Record<string, { expected: string; why: string }> = {
  infrastructure: {
    expected: "Every public address should answer with a matching secure connection.",
    why: "If some visits fail, assistants and customers can hit a broken site even when a browser looks fine.",
  },
  policy: {
    expected: "Public pages should stay reachable, with crawl rules that match what the site actually allows.",
    why: "Confusing or blocking rules hide the business from AI assistants that customers already use.",
  },
  parity: {
    expected: "Assistants should see the same useful page content a person sees.",
    why: "If assistants get a thinner or blocked page, they recommend the wrong offer or skip the site.",
  },
  repeat: {
    expected: "A second visit should look as open and complete as the first.",
    why: "Unstable access makes assistants give different answers from one customer question to the next.",
  },
  discovery: {
    expected: "Assistants should find a clear public map of the site and its main pages.",
    why: "If the site is hard to discover, AI answers send customers to competitors instead.",
  },
  journey: {
    expected: "An assistant should open the homepage and keep moving through the next useful pages.",
    why: "A dead-end page stops a customer journey before a lead, booking, or sale can happen.",
  },
};

const CAPABILITY_COPY: Record<string, { tested: string; expected: string; why: string }> = {
  discovery: {
    tested: "We checked whether AI assistants can find and open the public site.",
    expected: "Assistants should reach the homepage and read the main offer.",
    why: "If assistants cannot find you, customers asking AI never see the business.",
  },
  navigation: {
    tested: "We checked whether an assistant can browse from the homepage into the next pages.",
    expected: "Each key page should open cleanly and show a clear next step.",
    why: "If browsing stalls, assistants cannot guide a customer to the right page.",
  },
  conversion: {
    tested: "We checked whether an assistant can take a real customer action, such as sending a lead.",
    expected: "A public form or clear contact path should be available without a dead end.",
    why: "If assistants cannot complete an action, visits do not turn into customers.",
  },
};

export function explainPillar(pillar: AuditPillar): CheckExplainer {
  const copy = PILLAR_COPY[pillar.id] ?? {
    expected: "The check should finish with a clear, usable public result.",
    why: "This check shows whether assistants can rely on the site for real customer questions.",
  };
  const score = scoreFromPillarStatus(pillar.status);
  return {
    id: pillar.id,
    title: pillar.label,
    tested: pillar.tested,
    expected: copy.expected,
    why: copy.why,
    found: pillar.found,
    score,
    tier: tierFromScore(score),
  };
}

export function explainCapability(card: {
  id: string;
  label: string;
  question: string;
  status: string;
  takeaway: string;
  tone: "good" | "watch" | "bad";
  score?: number;
}): CheckExplainer {
  const copy = CAPABILITY_COPY[card.id] ?? {
    tested: card.question,
    expected: "The site should make this step easy for an assistant.",
    why: "This is part of whether AI can find, browse, and act for a customer.",
  };
  const score = card.score ?? scoreFromTone(card.tone);
  return {
    id: card.id,
    title: `${card.label}: ${card.question}`,
    tested: copy.tested,
    expected: copy.expected,
    why: copy.why,
    found: `${card.status}. ${card.takeaway}.`,
    score,
    tier: tierFromScore(score),
  };
}

export function explainJourneyStep(step: JourneyStep, summary: string): CheckExplainer {
  const score =
    step.progression === "ok" ? 92 : step.progression === "friction" ? 58 : scoreFromStepStatus(step.progression);
  return {
    id: `journey-${step.index}`,
    title: step.label,
    tested: "We opened this page the way an AI assistant would and looked for readable content and a next step.",
    expected: "The page should open, show the main content, and offer a clear way forward.",
    why: "If this page stalls, the assistant cannot continue a real customer journey.",
    found: summary,
    score,
    tier: tierFromScore(score),
  };
}

export function explainAssistant(card: { id: string; name: string; status: string }): CheckExplainer {
  const score = card.status === "Can browse" ? 92 : card.status === "Friction" ? 60 : 26;
  return {
    id: card.id,
    title: card.name,
    tested: `We checked whether ${card.name} can open and read the public site.`,
    expected: `${card.name} should reach the homepage and understand the main offer.`,
    why: `Customers already ask ${card.name} for recommendations. If it cannot browse, the business is missing from those answers.`,
    found:
      card.status === "Can browse"
        ? `${card.name} can browse the site.`
        : card.status === "Friction"
          ? `${card.name} can start, but the visit is uneven.`
          : `${card.name} is blocked from using the site.`,
    score,
    tier: tierFromScore(score),
  };
}

export function explainMission(verdict: string, prompt: string): CheckExplainer {
  const score = verdict === "Mission Accomplished" ? 94 : verdict === "Blocked" ? 28 : 58;
  return {
    id: "mission",
    title: "Live agent mission",
    tested: `We asked an assistant to try this task: ${prompt}`,
    expected: "The assistant should finish the task using public pages, buttons, and forms.",
    why: "This shows whether a real customer request can be completed on the site.",
    found: verdict,
    score,
    tier: tierFromScore(score),
  };
}

export function explainE2E(summary: string, score: number, mode: string): CheckExplainer {
  return {
    id: "e2e",
    title: "End-to-end flow test",
    tested: `We ran a live multi-step visit with the ${mode}.`,
    expected: "Each step should open the next public page or control and stop before payment or login.",
    why: "This is the closest check to a real assistant trying to finish a customer task.",
    found: summary,
    score,
    tier: tierFromScore(score),
  };
}

export function explainTicket(ticket: { id: string; title: string; businessImpact: string; bucket: string }): CheckExplainer {
  const score = ticket.bucket === "Fix This Week" ? 32 : ticket.bucket === "Next Sprint" ? 58 : 72;
  return {
    id: ticket.id,
    title: ticket.title,
    tested: "We turned the scan findings into a practical IT action.",
    expected: "The fix should make the public site easier for assistants to find, browse, or complete.",
    why: ticket.businessImpact,
    found: `${ticket.bucket}: ${ticket.title}`,
    score,
    tier: tierFromScore(score),
  };
}

export function explainOverall(score: number, verdict: string): CheckExplainer {
  return {
    id: "overall",
    title: "Overall agent readiness",
    tested: "We combined live access, browsing, content, and action checks into one readiness score.",
    expected: "A ready site lets assistants find, read, and use the public pages.",
    why: "This score is the fastest way to see whether AI assistants can help customers reach the business.",
    found: verdict,
    score,
    tier: tierFromScore(score),
  };
}
