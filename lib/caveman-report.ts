import { hostnameOf } from "@/lib/audit-report";
import { clampScore } from "@/lib/result-score";
import type { ReportLang } from "@/lib/report-mode";
import type { MuseReadyReport } from "@/lib/muse-ready";
import { visitorsFromScan, type VisitorCard, type VisitorMood } from "@/lib/visitors";
import { cavemanHowWeTested } from "@/lib/methodology";
import type {
  ActionabilitySignals,
  AgentJourney,
  AgentStatus,
  AuditDepthReport,
  DiagnosticsPreview,
  ScanRecord,
  SubScores,
  TeaserScan,
} from "@/lib/types";

export const CAVEMAN_JARGON =
  /\b(CDN|robots(?:\.txt)?|user-agent|schema|WAF|bot management|Web Bot Auth|HTTPS?|JavaScript|JS|API|markup|crawl\w*|MCP|OpenAPI|SSL|TLS|DNS|JSON-LD|llms(?:\.txt)?|sitemap|OpenGraph|HTML|Cloudflare|CAPTCHA|Imperva|Akamai|Fastly|DataDome|Shopify)\b/i;

export type CavemanMoodId = "love" | "ok" | "confused" | "blocked";
export type CavemanStopStatus = "smooth" | "hard" | "blocked";
export type CavemanEase = "easy" | "medium" | "project";

export type CavemanScan = {
  id: string;
  url: string;
  locked: boolean;
  status: "ok" | "error";
  error: string | null;
  overallScore: number;
  getInScore?: number;
  actionScore?: number;
  subScores: SubScores;
  agents: Array<{
    id: string;
    name: string;
    status: AgentStatus;
    summary: string;
    observedHttp?: { status: number; blocked: boolean; challenge: boolean } | null;
  }>;
  actionability?: ActionabilitySignals | null;
  journey?: AgentJourney | null;
  auditDepth?: Pick<AuditDepthReport, "strip" | "pillars"> | null;
  diagnosticsPreview?: DiagnosticsPreview | null;
  tlsBroken?: boolean;
  challenge?: boolean;
  jsShell?: boolean;
  thinPage?: boolean;
  museReady?: MuseReadyReport | null;
  visitors?: ScanRecord["visitors"];
  readiness?: ScanRecord["readiness"];
};

export type CavemanMood = {
  id: CavemanMoodId;
  face: string;
  line: string;
  score: number;
};

export type CavemanStop = {
  id: "door" | "home" | "info" | "browse" | "task";
  emoji: string;
  title: string;
  status: CavemanStopStatus;
  mark: string;
  sentence: string;
};

export type CavemanAction = {
  id: string;
  emoji: string;
  title: string;
  why: string;
  ease: CavemanEase;
  easeLabel: string;
};

export type CavemanMetric = {
  label: string;
  face: string;
  sentence: string;
  score: number;
};

export type CavemanMuseCopy = {
  title: string;
  what: string;
  gotIn: string;
  next: string;
};

export type CavemanVisitorLine = {
  sentence: string;
  note: string | null;
};

export type CavemanCopy = {
  dir: "rtl" | "ltr";
  agentMode: string;
  cavemanMode: string;
  chromeKicker: string;
  chromeLead: string;
  scanAnother: string;
  storyTitle: string;
  storyLead: string;
  visitTitle: string;
  moodTitle: string;
  actionsTitle: string;
  whyLead: string;
  neighborTitle: string;
  neighborLead: string;
  neighborPlaceholder: string;
  neighborButton: string;
  neighborPending: string;
  neighborError: string;
  techTitle: string;
  techLead: string;
  downloadPdf: string;
  copyLink: string;
  copyBrief: string;
  copyPrompt: string;
  copied: string;
  copyFailed: string;
  unlockTitle: string;
  unlockLead: string;
  demoSignIn: string;
  teaserNote: string;
  whoTitle: string;
  whoLead: string;
  whoMore: string;
  closer: string;
  closerLead: string;
  share: string;
  sendTech: string;
  shared: string;
  smooth: string;
  hard: string;
  blocked: string;
  you: string;
  neighbor: string;
  getInLabel: string;
  actionLabel: string;
};

type ReportInput = (TeaserScan & { locked: true }) | (ScanRecord & { locked: false }) | CavemanScan;

const COPY: Record<ReportLang, CavemanCopy> = {
  he: {
    dir: "rtl",
    agentMode: "מצב סוכן",
    cavemanMode: "מצב איש מערות",
    chromeKicker: "הביקור באתר שלך ☕",
    chromeLead: "הסוכן ואיש המערות",
    scanAnother: "לבדוק אתר אחר",
    storyTitle: "ככה הסוכנים מרגישים אצלך",
    storyLead: "ביקרנו אצלך כמו לקוח שמבקש עזרה. הנה הסיפור, בפשטות ובחיוך ☕",
    visitTitle: "מה קרה בביקור",
    moodTitle: "איך הסוכנים מרגישים אצלך",
    actionsTitle: "שלושה דברים לעשות השבוע",
    whyLead: "למה זה טוב לך",
    neighborTitle: "את/ה מול השכן",
    neighborLead: "תכניסו אתר של מתחרה, ונגיד למי יותר קל להמליץ 👀",
    neighborPlaceholder: "האתר של השכן",
    neighborButton: "להשוות",
    neighborPending: "בודקים את השכן…",
    neighborError: "לא הצלחנו לבדוק את השכן.",
    techTitle: "לשלוח לאיש הטכני",
    techLead: "כאן יש פתק פשוט. כל הפרטים מחכים לאיש הטכני שלכם 👉",
    downloadPdf: "להוריד את הדוח לאיש הטכני",
    copyLink: "לשתף את הקישור",
    copyBrief: "להעתיק את הפתק לאיש הטכני",
    copyPrompt: "להעתיק בקשה לתיקון",
    copied: "הועתק ✨",
    copyFailed: "לא הצלחנו להעתיק.",
    unlockTitle: "רוצים את כל הסיפור? 💛",
    unlockLead: "אחרי כניסה תראו את שלושת הדברים לשבוע, את ההשוואה לשכן, ואת הכפתור לשליחה לאיש הטכני.",
    demoSignIn: "כניסת הדגמה",
    teaserNote: "בטעימה רואים את הפרצופים ואת תחילת הביקור. עוד צעד קטן והסיפור נפתח 💛",
    whoTitle: "מי ביקר אצלך 👋",
    whoLead: "כל אחד מספר לך במילים שלו איך היה הביקור.",
    whoMore: "עוד אורחים מופיעים בפתק לאיש הטכני 👉",
    closer: "עוד צעד קטן ואתם מקבלים לקוחות מסוכנים 💛",
    closerLead: "את/ה כבר בדרך הנכונה. שתפו את הסיפור, או שלחו אותו לאיש הטכני.",
    share: "לשתף את הסיפור",
    sendTech: "לשלוח לאיש הטכני 👉",
    shared: "הקישור מוכן לשיתוף ✨",
    smooth: "הלך חלק",
    hard: "כמעט שם",
    blocked: "נתקעו",
    you: "את/ה",
    neighbor: "השכן",
    getInLabel: "הסוכנים נכנסים? 🚪",
    actionLabel: "הסוכנים מצליחים לקנות/לסגור? 🛒",
  },
  en: {
    dir: "ltr",
    agentMode: "Agent mode",
    cavemanMode: "Caveman mode",
    chromeKicker: "Your site visit ☕",
    chromeLead: "The Agent and the Caveman",
    scanAnother: "Check another site",
    storyTitle: "How the helpers feel about you",
    storyLead: "We visited like a customer asking for help. Here is the story, simply and with a smile ☕",
    visitTitle: "What happened on the visit",
    moodTitle: "How the helpers feel about you",
    actionsTitle: "Three things to do this week",
    whyLead: "Why this is good for you",
    neighborTitle: "You vs the neighbor",
    neighborLead: "Enter a competitor site, and we will say who is easier to recommend 👀",
    neighborPlaceholder: "Neighbor website",
    neighborButton: "Compare",
    neighborPending: "Checking the neighbor…",
    neighborError: "Could not check the neighbor.",
    techTitle: "Send to your tech person",
    techLead: "This is a simple note. The details wait for your tech person 👉",
    downloadPdf: "Download the note for your tech person",
    copyLink: "Share the link",
    copyBrief: "Copy the note for your tech person",
    copyPrompt: "Copy a fix request",
    copied: "Copied ✨",
    copyFailed: "Could not copy.",
    unlockTitle: "Want the full story? 💛",
    unlockLead: "After sign-in you get the three weekly steps, the neighbor compare, and the send-to-tech button.",
    demoSignIn: "Demo sign-in",
    teaserNote: "The taste shows the faces and the start of the visit. One small step opens the rest 💛",
    whoTitle: "Who visited you 👋",
    whoLead: "Each one tells you, in their own words, how the visit went.",
    whoMore: "More visitors show up in the note for your tech person 👉",
    closer: "One small step, and helpers start bringing you customers 💛",
    closerLead: "You are already on the way. Share the story, or send it to your tech person.",
    share: "Share the story",
    sendTech: "Send to your tech person 👉",
    shared: "The link is ready to share ✨",
    smooth: "Went smoothly",
    hard: "Almost there",
    blocked: "Got stuck",
    you: "You",
    neighbor: "Neighbor",
    getInLabel: "Can the helpers get in? 🚪",
    actionLabel: "Can the helpers buy or finish? 🛒",
  },
};

export function cavemanCopy(lang: ReportLang): CavemanCopy {
  return COPY[lang];
}

export function asCavemanScan(scan: ReportInput): CavemanScan {
  if ("tlsBroken" in scan || "challenge" in scan) return scan as CavemanScan;
  const full = scan as ScanRecord & { locked?: boolean };
  const teaser = scan as TeaserScan;
  return {
    id: scan.id,
    url: scan.url,
    locked: Boolean(scan.locked),
    status: scan.status,
    error: scan.error,
    overallScore: scan.overallScore,
    getInScore: scan.getInScore,
    actionScore: scan.actionScore,
    subScores: scan.subScores,
    agents: scan.agents,
    actionability: scan.actionability ?? full.signals?.html?.actionability ?? null,
    journey: scan.journey ?? null,
    auditDepth: scan.auditDepth ?? (full.auditDepth ? { strip: full.auditDepth.strip, pillars: full.auditDepth.pillars } : null),
    diagnosticsPreview: teaser.diagnosticsPreview ?? null,
    tlsBroken: Boolean(full.diagnostics?.tlsPool?.brokenIps) || teaser.diagnosticsPreview?.tlsHealthy === false,
    challenge: Boolean(full.signals?.http.challenge) || Boolean(scan.journey?.steps.some((step) => step.challenge)),
    jsShell: Boolean(full.signals?.html?.jsShell) || Boolean(scan.journey?.steps[0]?.jsShell),
    thinPage: Boolean(full.signals?.html && full.signals.html.textLength < 250) || Boolean(scan.journey?.steps[0] && scan.journey.steps[0].textLength < 180),
    museReady: scan.museReady ?? null,
    visitors: scan.visitors ?? null,
    readiness: scan.readiness ?? null,
  };
}

export function moodFromScore(score: number, lang: ReportLang): CavemanMood {
  const value = clampScore(score);
  if (value >= 85) {
    return { id: "love", face: "😍", line: lang === "he" ? "מרגישים בבית" : "They feel at home", score: value };
  }
  if (value >= 65) {
    return { id: "ok", face: "🙂", line: lang === "he" ? "מסתדרים יפה" : "They manage nicely", score: value };
  }
  if (value >= 40) {
    return { id: "confused", face: "😕", line: lang === "he" ? "קצת מתבלבלים" : "They get a little lost", score: value };
  }
  return { id: "blocked", face: "😔", line: lang === "he" ? "נתקעים בדלת" : "They get stuck at the door", score: value };
}

export function cavemanScores(scanInput: ReportInput): { getIn: number; action: number; overall: number } {
  const scan = asCavemanScan(scanInput);
  const getIn = scan.readiness?.getIn ?? scan.getInScore ?? scan.overallScore;
  const action = scan.readiness?.action ?? scan.actionScore ?? scan.overallScore;
  const overall = scan.readiness?.overall ?? scan.overallScore;
  return { getIn: clampScore(getIn), action: clampScore(action), overall: clampScore(overall) };
}

export function cavemanMetrics(scanInput: ReportInput, lang: ReportLang): { getIn: CavemanMetric; action: CavemanMetric; oneLiner: string } {
  const copy = cavemanCopy(lang);
  const scores = cavemanScores(scanInput);
  const getInMood = moodFromScore(scores.getIn, lang);
  const actionMood = moodFromScore(scores.action, lang);
  return {
    getIn: {
      label: copy.getInLabel,
      face: getInMood.face,
      sentence: getInFeeling(scores.getIn, lang),
      score: scores.getIn,
    },
    action: {
      label: copy.actionLabel,
      face: actionMood.face,
      sentence: actionFeeling(scores.action, lang),
      score: scores.action,
    },
    oneLiner: cavemanOneLiner(scores.getIn, scores.action, lang),
  };
}

export function cavemanMuseCopy(muse: MuseReadyReport | null | undefined, lang: ReportLang): CavemanMuseCopy | null {
  if (!muse) return null;
  const blocked = muse.challengeSeen || muse.profileMismatch;
  if (lang === "he") {
    return {
      title: "מוכן למיוז 🛍️",
      what: "מיוז הוא העוזר החכם של מטא שקונה בשביל אנשים.",
      gotIn: blocked
        ? "הפעם השומר בכניסה עצר את הביקור 😕"
        : muse.flowOpen === false
          ? "מיוז נכנס, אבל לא מצא דרך להמשיך לקנייה או לפנייה 🙂"
          : "מיוז הצליח להיכנס ולהסתכל 🚪",
      next: blocked
        ? "תעבירו לאיש הטכני שלכם 👉 כדי שהעוזרים החכמים יוכלו להיכנס."
        : muse.flowOpen === false
          ? "תוסיפו דרך ברורה לקנות או להשאיר פנייה 🛒"
          : "את/ה במקום טוב. שמרו על הדלת פתוחה ✨",
    };
  }
  return {
    title: "Ready for Muse 🛍️",
    what: "Muse is Meta's smart helper that buys for people.",
    gotIn: blocked
      ? "This time the guard at the door stopped the visit 😕"
      : muse.flowOpen === false
        ? "Muse got in, but found no way to buy or leave a request 🙂"
        : "Muse got in and looked around 🚪",
    next: blocked
      ? "Pass this to your tech person 👉 so smart helpers can get in."
      : muse.flowOpen === false
        ? "Add a clear way to buy or leave a request 🛒"
        : "You are in a good place. Keep the door open ✨",
  };
}

export function cavemanVisitorLine(card: Pick<VisitorCard, "id" | "name" | "mood" | "sameAsHuman">, lang: ReportLang): CavemanVisitorLine {
  return {
    sentence: visitorVoice(card.name, card.mood, card.sameAsHuman, lang),
    note: emulatedNote(card.id, lang),
  };
}

export function buildCavemanStory(scanInput: ReportInput, lang: ReportLang): CavemanStop[] {
  const scan = asCavemanScan(scanInput);
  return [doorStop(scan, lang), homeStop(scan, lang), infoStop(scan, lang), browseStop(scan, lang), taskStop(scan, lang)];
}

export function visibleCavemanStory(scanInput: ReportInput, lang: ReportLang): CavemanStop[] {
  const story = buildCavemanStory(scanInput, lang);
  return asCavemanScan(scanInput).locked ? story.slice(0, 2) : story;
}

export function buildCavemanActions(scanInput: ReportInput, lang: ReportLang): CavemanAction[] {
  const scan = asCavemanScan(scanInput);
  const actions: CavemanAction[] = [];
  const push = (action: Omit<CavemanAction, "easeLabel">) => {
    if (actions.some((item) => item.id === action.id) || actions.length >= 3) return;
    actions.push({ ...action, easeLabel: easeLabel(action.ease, lang) });
  };

  const readiness = scanInput && "readiness" in scanInput ? scanInput.readiness : scan.readiness;
  const muse = scanInput && "museReady" in scanInput ? scanInput.museReady : scan.museReady;
  if (muse?.challengeSeen || muse?.profileMismatch) {
    push({
      id: "signed-door",
      emoji: "👉",
      title: lang === "he" ? "תעבירו לאיש הטכני שלכם 👉" : "Pass this to your tech person 👉",
      why:
        lang === "he"
          ? "למה זה טוב לך: כשהשומר בכניסה מכיר עוזרים חכמים, לקוחות שמבקשים המלצה שומעים עליך."
          : "Why this is good for you: when the guard at the door knows smart helpers, customers asking for a recommendation hear about you.",
      ease: "project",
    });
  }
  if (readiness && readiness.action < 50) {
    push({
      id: "finish-job",
      emoji: "🛒",
      title: lang === "he" ? "תוסיפו דרך פשוטה לקנות, להזמין או להשאיר פנייה." : "Add a simple way to buy, book, or leave a request.",
      why:
        lang === "he"
          ? "למה זה טוב לך: בלי זה הסוכן הולך לסגור אצל מישהו אחר, ואת/ה מפספס/ת לקוח."
          : "Why this is good for you: without this, the helper finishes somewhere else and you miss a customer.",
      ease: "medium",
    });
  }
  if (scan.status === "error" || scan.challenge) {
    push({
      id: "open-door",
      emoji: "🚪",
      title: lang === "he" ? "תבקשו לפתוח את הדלת לסוכנים." : "Ask to open the door for helpers.",
      why:
        lang === "he"
          ? "למה זה טוב לך: אם הם לא נכנסים, לקוחות שמבקשים המלצה פשוט לא שומעים עליך."
          : "Why this is good for you: if they cannot enter, customers asking for a recommendation never hear about you.",
      ease: "project",
    });
  }
  if (scan.tlsBroken) {
    push({
      id: "safe-visit",
      emoji: "🛡️",
      title: lang === "he" ? "תדאגו שכל ביקור ירגיש בטוח עד הסוף." : "Make every visit feel safe all the way through.",
      why:
        lang === "he"
          ? "למה זה טוב לך: ביקור שנשבר באמצע גורם לסוכן לוותר ולעבור למתחרה."
          : "Why this is good for you: a visit that breaks midway makes the helper give up and try a competitor.",
      ease: "project",
    });
  }
  if (blockedHelpers(scan) >= 3 || scan.subScores.access < 60) {
    push({
      id: "let-in",
      emoji: "🫶",
      title: lang === "he" ? "תנו לעוזרים לקרוא את הדפים הפתוחים לכולם." : "Let helpers read the pages everyone can see.",
      why:
        lang === "he"
          ? "למה זה טוב לך: כשהם נכנסים, העסק שלך מופיע בתשובות שאנשים כבר מבקשים."
          : "Why this is good for you: when they get in, your business shows up in answers people already ask for.",
      ease: "project",
    });
  }
  if (scan.jsShell || scan.thinPage || scan.subScores.readability < 60) {
    push({
      id: "show-offer",
      emoji: "🪧",
      title: lang === "he" ? "שימו את ההצעה במקום שרואים מיד." : "Put the main offer where it is seen at once.",
      why:
        lang === "he"
          ? "למה זה טוב לך: כשההצעה ברורה, הסוכן יודע מה לספר ללקוח וממליץ עליך."
          : "Why this is good for you: when the offer is clear, the helper knows what to tell the customer and recommends you.",
      ease: "medium",
    });
  }
  if (deadEnds(scan) > 0) {
    push({
      id: "next-step",
      emoji: "🧭",
      title: lang === "he" ? "תנו לכל דף צעד ברור להמשך." : "Give every page a clear next step.",
      why:
        lang === "he"
          ? "למה זה טוב לך: דף עם המשך מוביל לפנייה, הזמנה או קנייה."
          : "Why this is good for you: a page with a next step leads to a call, a booking, or a sale.",
      ease: "medium",
    });
  }
  if (formCount(scan) === 0) {
    push({
      id: "contact",
      emoji: "🤝",
      title: lang === "he" ? "תוסיפו דרך פשוטה ליצור קשר." : "Add a simple way to get in touch.",
      why:
        lang === "he"
          ? "למה זה טוב לך: עם דרך לפנות, הביקור יכול להפוך ללקוח."
          : "Why this is good for you: with a way to reach you, a visit can become a customer.",
      ease: "medium",
    });
  }
  if (scan.subScores.metadata < 70) {
    push({
      id: "who-you-are",
      emoji: "🪪",
      title: lang === "he" ? "תגיד/י בבירור מי את/ה ומה את/ה מציע/ה." : "Say clearly who you are and what you offer.",
      why:
        lang === "he"
          ? "למה זה טוב לך: כשהשם וההצעה ברורים, קל יותר להמליץ עליך בביטחון."
          : "Why this is good for you: when the name and offer are clear, it is easier to recommend you with confidence.",
      ease: "easy",
    });
  }
  if ((scan.auditDepth?.pillars ?? []).some((pillar) => pillar.id === "discovery" && pillar.status !== "Verified")) {
    push({
      id: "page-map",
      emoji: "🗺️",
      title: lang === "he" ? "השאירו רשימה פשוטה של הדפים החשובים." : "Leave a simple list of the important pages.",
      why:
        lang === "he"
          ? "למה זה טוב לך: ככה הסוכן מוצא מחיר, מוצר או יצירת קשר בלי ללכת לאיבוד."
          : "Why this is good for you: this helps the helper find a price, a product, or a contact without getting lost.",
      ease: "easy",
    });
  }

  if (!actions.length) {
    push({
      id: "keep-warm",
      emoji: "🔥",
      title: lang === "he" ? "שמרו על הדפים פשוטים וחמים." : "Keep the pages simple and welcoming.",
      why:
        lang === "he"
          ? "למה זה טוב לך: סוכן שמבין מהר ממליץ מהר, וזה מביא פניות טובות יותר."
          : "Why this is good for you: a helper who understands quickly recommends quickly, and that brings better leads.",
      ease: "easy",
    });
  }
  while (actions.length < 3) {
    push({
      id: `keep-${actions.length}`,
      emoji: actions.length === 1 ? "✨" : "📌",
      title: lang === "he" ? "תבדקו שוב אחרי השינוי הקטן הבא." : "Check again after the next small fix.",
      why:
        lang === "he"
          ? "למה זה טוב לך: שיפור קטן השבוע יכול להפוך בלבול להמלצה."
          : "Why this is good for you: a small improvement this week can turn confusion into a recommendation.",
      ease: "easy",
    });
  }
  return actions.slice(0, 3);
}

export function neighborSentence(you: ReportInput, neighbor: ReportInput, lang: ReportLang): string {
  const mine = asCavemanScan(you);
  const theirs = asCavemanScan(neighbor);
  const theirHost = hostnameOf(theirs.url);
  const gap = theirs.overallScore - mine.overallScore;
  const reason = comparisonReason(mine, theirs, lang);

  if (gap >= 6) {
    return lang === "he"
      ? `ChatGPT ימליץ על ${theirHost} קודם, כי ${reason}. עוד צעד קטן ואת/ה חוזר/ת לתמונה 💛`
      : `ChatGPT will recommend ${theirHost} first, because ${reason}. One small step brings you back 💛`;
  }
  if (gap <= -6) {
    return lang === "he"
      ? `ChatGPT ישמח להמליץ עליך לפני ${theirHost}, כי אצלך ${friendlierLead(mine, theirs, lang)} 😍`
      : `ChatGPT is happier to recommend you before ${theirHost}, because ${friendlierLead(mine, theirs, lang)} 😍`;
  }
  return lang === "he"
    ? `את/ה והשכן כמעט צמודים. מי שישפר קודם את הביקור יקבל את ההמלצה ✨`
    : `You and the neighbor are almost neck and neck. Whoever improves the visit first gets the recommendation ✨`;
}

export function cavemanVisibleBlob(scan: ReportInput, lang: ReportLang): string {
  const copy = cavemanCopy(lang);
  const metrics = cavemanMetrics(scan, lang);
  const story = buildCavemanStory(scan, lang);
  const actions = buildCavemanActions(scan, lang);
  const muse = cavemanMuseCopy("museReady" in scan ? scan.museReady : asCavemanScan(scan).museReady, lang);
  return [
    ...Object.values(copy),
    metrics.getIn.label,
    metrics.getIn.sentence,
    metrics.action.label,
    metrics.action.sentence,
    metrics.oneLiner,
    moodFromScore(scan.overallScore, lang).line,
    ...story.flatMap((stop) => [stop.title, stop.sentence, stop.mark]),
    ...actions.flatMap((action) => [action.title, action.why, action.easeLabel]),
    muse?.title,
    muse?.what,
    muse?.gotIn,
    muse?.next,
    ...visitorLines(scan, lang),
    cavemanHowWeTested(lang).title,
    ...cavemanHowWeTested(lang).lines,
    neighborSentence(scan, scan, lang),
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildCavemanTechBrief(scan: ScanRecord): string {
  const host = hostnameOf(scan.url);
  const stops = buildCavemanStory({ ...scan, locked: false }, "en");
  return [
    `Technical brief for ${host}`,
    `Score: ${scan.overallScore}/100`,
    `Agents can get in: ${scan.getInScore ?? scan.readiness?.getIn ?? scan.overallScore}/100`,
    `Agents can get things done: ${scan.actionScore ?? scan.readiness?.action ?? "n/a"}/100`,
    scan.readiness?.oneLinerEn ?? "",
    scan.url,
    "",
    ...stops.map((stop) => `${stop.title}: ${stop.status}`),
    "",
    "Please review the attached technical PDF and evidence pack.",
    "",
    "Who visited you is included in the copied technical brief from the report.",
  ].join("\n");
}

export function buildFixWithAiPrompt(scan: ScanRecord): string {
  const actions = buildCavemanActions({ ...scan, locked: false }, "en");
  return [
    `You are helping the technical team improve ${scan.url} for AI assistants.`,
    `Current readiness score: ${scan.overallScore}/100.`,
    "Business goals:",
    ...actions.map((action, index) => `${index + 1}. ${action.title} — ${action.why}`),
    "",
    "Propose concrete page, content, and access fixes. Keep public pages easy to read and complete.",
  ].join("\n");
}

function getInFeeling(score: number, lang: ReportLang): string {
  if (score >= 70) return lang === "he" ? "כן. הם נכנסים ורואים את האתר שלך 😊" : "Yes. They get in and see your site 😊";
  if (score >= 40) return lang === "he" ? "כמעט. הם נכנסים, אבל לא תמיד רואים הכל 🙂" : "Almost. They get in, but they do not always see everything 🙂";
  return lang === "he" ? "עדיין לא. השומר בכניסה עוצר אותם 😕" : "Not yet. The guard at the door stops them 😕";
}

function actionFeeling(score: number, lang: ReportLang): string {
  if (score >= 70) return lang === "he" ? "כן. הם מוצאים איך לקנות או להשאיר פנייה 🛒" : "Yes. They find how to buy or leave a request 🛒";
  if (score >= 40) return lang === "he" ? "כמעט. הם מתחילים, אבל קשה להם לסגור 🙂" : "Almost. They start, but finishing is hard 🙂";
  return lang === "he"
    ? "עדיין לא. עוד צעד קטן ואתם מקבלים לקוחות מסוכנים 💛"
    : "Not yet. One small step, and helpers start bringing you customers 💛";
}

function cavemanOneLiner(getIn: number, action: number, lang: ReportLang): string {
  const highIn = getIn >= 70;
  const lowIn = getIn < 50;
  const highDo = action >= 70;
  const lowDo = action < 50;
  if (highIn && lowDo) {
    return lang === "he"
      ? "הם כבר נכנסים. עוד צעד קטן ואתם מקבלים לקוחות מסוכנים 💛"
      : "They already get in. One small step, and helpers start bringing you customers 💛";
  }
  if (highIn && highDo) {
    return lang === "he" ? "יש סיבה לחייך. הסוכנים נכנסים וגם יכולים לסגור אצלך 😍" : "There is a reason to smile. Helpers get in and can finish with you 😍";
  }
  if (lowIn && highDo) {
    return lang === "he" ? "יש דרך לסגור. עכשיו נשאר לפתוח את הדלת 🚪" : "There is a way to finish. Now the door still needs to open 🚪";
  }
  if (lowIn && lowDo) {
    return lang === "he" ? "הדלת עוד סגורה, וגם אין דרך לסגור. שני צעדים קטנים משנים הכל 💛" : "The door is still closed, and there is no way to finish. Two small steps change everything 💛";
  }
  return lang === "he" ? "יש התחלה טובה. עוד קצת חום, וההמלצות מתחילות להגיע ✨" : "There is a good start. A little more warmth, and recommendations start to arrive ✨";
}

function visitorVoice(name: string, mood: VisitorMood, sameAsHuman: VisitorCard["sameAsHuman"], lang: ReportLang): string {
  if (sameAsHuman === "unknown" && mood === "confused") {
    return lang === "he"
      ? `היי, אני ${name} 👋 הפעם לא הצלחתי לבדוק את הביקור שלי 😕`
      : `Hi, I am ${name} 👋 This time I could not check my visit 😕`;
  }
  if (lang === "he") {
    if (mood === "love") return `היי, אני ${name} 👋 נכנסתי, הסתכלתי, ומצאתי את מה שחיפשתי 😍`;
    if (mood === "ok") return `היי, אני ${name} 👋 נכנסתי, אבל לא הכל היה ברור לי 🙂`;
    if (mood === "confused") return `היי, אני ${name} 👋 נכנסתי, הסתכלתי, אבל לא מצאתי איך להזמין 😕`;
    return `היי, אני ${name} 👋 ניסיתי להיכנס, והשומר בכניסה עצר אותי 🚪`;
  }
  if (mood === "love") return `Hi, I am ${name} 👋 I came in, looked around, and found what I needed 😍`;
  if (mood === "ok") return `Hi, I am ${name} 👋 I came in, but not everything was clear 🙂`;
  if (mood === "confused") return `Hi, I am ${name} 👋 I came in and looked around, but I could not find how to book 😕`;
  return `Hi, I am ${name} 👋 I tried to come in, and the guard at the door stopped me 🚪`;
}

function emulatedNote(id: string, lang: ReportLang): string | null {
  const notes: Record<string, { he: string; en: string }> = {
    gemini: {
      he: "בדקנו את ג'מיני דרך העוזר של גוגל, כי אין לו דלת משלו.",
      en: "We checked Gemini through Google's helper, because Gemini has no door of its own.",
    },
    grok: {
      he: "לגרוק אין תג שם משלו, אז בדקנו אותו כמו לקוח רגיל.",
      en: "Grok has no name tag of its own, so we checked it like a regular customer.",
    },
    muse: {
      he: "בדקנו את מיוז דרך השליח של מטא.",
      en: "We checked Muse through Meta's messenger.",
    },
    dots: {
      he: "לדוטס אין תג שם משלו, אז בדקנו כמו לקוח רגיל.",
      en: "Dots has no name tag of its own, so we checked like a regular customer.",
    },
    instinct: {
      he: "אינסטינקט נכנס כמו לקוח רגיל. בדקנו אם השומר בכניסה עוצר אותו.",
      en: "Instinct comes in like a regular customer. We checked whether the guard at the door stops it.",
    },
  };
  const note = notes[id];
  if (!note) return null;
  return lang === "he" ? note.he : note.en;
}

function visitorLines(scan: ReportInput, lang: ReportLang): string[] {
  if (!("locked" in scan) || !("agents" in scan)) return [];
  const report = visitorsFromScan(scan as (TeaserScan & { locked: true }) | (ScanRecord & { locked: false }), lang);
  return report.cards
    .filter((card) => card.group === "leading")
    .flatMap((card) => {
      const line = cavemanVisitorLine(card, lang);
      return [line.sentence, line.note].filter((item): item is string => Boolean(item));
    });
}

function doorStop(scan: CavemanScan, lang: ReportLang): CavemanStop {
  const blocked = blockedHelpers(scan);
  const total = Math.max(scan.agents.length, 1);
  let status: CavemanStopStatus = "smooth";
  if (scan.status === "error" || scan.challenge || blocked / total >= 0.6 || scan.subScores.access < 40) status = "blocked";
  else if (blocked > 0 || scan.subScores.access < 75 || scan.tlsBroken) status = "hard";

  const sentence =
    status === "blocked"
      ? lang === "he"
        ? "השומר בכניסה עצר אותם. עוד צעד קטן ואתם מקבלים לקוחות מסוכנים 💛"
        : "The guard at the door stopped them. One small step, and helpers start bringing you customers 💛"
      : status === "hard"
        ? lang === "he"
          ? "חלק מהחברים נכנסו. עוד צעד קטן והדלת נפתחת לכולם 🚪"
          : "Some friends got in. One small step opens the door for everyone 🚪"
        : lang === "he"
          ? "הדלת נפתחה. איזה כיף, הם כבר בפנים 😊"
          : "The door opened. Lovely, they are already inside 😊";

  return stop("door", "🚪", lang === "he" ? "דפקנו בדלת" : "We knocked on the door", status, sentence, lang);
}

function homeStop(scan: CavemanScan, lang: ReportLang): CavemanStop {
  const home = scan.journey?.steps[0];
  let status: CavemanStopStatus = "smooth";
  if (scan.status === "error" || home?.challenge || home?.progression === "blocked" || (home && home.status >= 400)) status = "blocked";
  else if (scan.jsShell || scan.thinPage || home?.progression === "friction" || (home && home.textLength < 180)) status = "hard";

  const sentence =
    status === "blocked"
      ? lang === "he"
        ? "ניסינו להיכנס לדף הבית ונתקענו על הסף 😕"
        : "We tried to enter the homepage and got stuck on the doorstep 😕"
      : status === "hard"
        ? lang === "he"
          ? "נכנסנו הביתה, אבל היה קשה להבין מה מציעים כאן 🙂"
          : "We got inside, but it was hard to tell what you offer here 🙂"
        : lang === "he"
          ? "נכנסנו לדף הבית והבנו מיד במה מדובר 🏠"
          : "We entered the homepage and understood the offer right away 🏠";

  return stop("home", "🏠", lang === "he" ? "נכנסנו לדף הבית" : "We entered the homepage", status, sentence, lang);
}

function infoStop(scan: CavemanScan, lang: ReportLang): CavemanStop {
  const clues = keyInfoClues(scan);
  let status: CavemanStopStatus = "smooth";
  if (scan.status === "error" || scan.challenge) status = "blocked";
  else if (clues <= 1) status = "hard";

  const sentence =
    status === "blocked"
      ? lang === "he"
        ? "לא הצלחנו לחפש מחיר, מוצר או דרך ליצור קשר 😕"
        : "We could not even look for a price, a product, or a way to get in touch 😕"
      : clues === 0
        ? lang === "he"
          ? "חיפשנו מחיר ולא מצאנו. עוד צעד קטן והלקוח יודע כמה זה עולה 💛"
          : "We looked for a price and found none. One small step tells the customer what it costs 💛"
        : clues === 1
          ? lang === "he"
            ? "מצאנו רק רמז אחד. עוד קצת בהירות, וההמלצה נהיית קלה ✨"
            : "We found only one clue. A little more clarity makes the recommendation easy ✨"
          : lang === "he"
            ? "מצאנו מידע שימושי על מה יש כאן ואיך ממשיכים 🔍"
            : "We found useful clues about what is here and how to continue 🔍";

  return stop("info", "🔍", lang === "he" ? "חיפשנו מידע חשוב" : "We looked for key info", status, sentence, lang);
}

function browseStop(scan: CavemanScan, lang: ReportLang): CavemanStop {
  const steps = scan.journey?.steps.slice(1) ?? [];
  const blocked = steps.filter((step) => step.progression === "blocked" || step.challenge).length;
  const hard = steps.filter((step) => step.progression === "friction" || step.jsShell).length;
  let status: CavemanStopStatus = "smooth";
  if (!steps.length && (scan.status === "error" || scan.challenge)) status = "blocked";
  else if (blocked > 0) status = "blocked";
  else if (hard > 0 || steps.length === 0) status = "hard";

  const sentence =
    status === "blocked"
      ? lang === "he"
        ? "ניסינו לעבור לדף הבא והדרך נחסמה 😕"
        : "We tried to walk to the next page and the path was blocked 😕"
      : status === "hard"
        ? lang === "he"
          ? "הסתובבנו בין הדפים, וחלק מהם היו בלי המשך. יש כאן הזדמנות קטנה 🧭"
          : "We wandered through the pages, and some had no way forward. There is a small chance here 🧭"
        : lang === "he"
          ? "עברנו בין הדפים והיה ברור לאן ללכת 🧭"
          : "We browsed the pages and it was clear where to go next 🧭";

  return stop("browse", "🧭", lang === "he" ? "הסתובבנו באתר" : "We browsed the site", status, sentence, lang);
}

function taskStop(scan: CavemanScan, lang: ReportLang): CavemanStop {
  const forms = formCount(scan);
  const last = scan.journey?.steps.at(-1);
  const canFinish = forms > 0 || Boolean(last?.forms.some((form) => form.fields.length > 0)) || Boolean(last?.ctas.length);
  let status: CavemanStopStatus = "smooth";
  if (scan.status === "error" || scan.challenge) status = "blocked";
  else if (!canFinish) status = "hard";
  else if (last?.progression === "blocked") status = "blocked";
  else if (last?.progression === "friction") status = "hard";

  const sentence =
    status === "blocked"
      ? lang === "he"
        ? "רצינו לסיים את המשימה ולא הצלחנו להמשיך 😕"
        : "We wanted to finish the task and could not continue 😕"
      : status === "hard"
        ? lang === "he"
          ? "ניסינו להשאיר פנייה, ולא מצאנו דרך פשוטה לסיים. עוד צעד קטן וזה נסגר 🛒"
          : "We tried to send a request, and found no simple way to finish. One small step closes it 🛒"
        : lang === "he"
          ? "הצלחנו להתקדם עד פעולה אמיתית, כמו יצירת קשר או בחירה 🤝"
          : "We made it to a real action, like getting in touch or making a choice 🤝";

  return stop("task", "🤝", lang === "he" ? "ניסינו להשלים את המשימה" : "We tried to finish the task", status, sentence, lang);
}

function stop(
  id: CavemanStop["id"],
  emoji: string,
  title: string,
  status: CavemanStopStatus,
  sentence: string,
  lang: ReportLang,
): CavemanStop {
  const copy = cavemanCopy(lang);
  return {
    id,
    emoji,
    title,
    status,
    mark: status === "smooth" ? `😊 ${copy.smooth}` : status === "hard" ? `🙂 ${copy.hard}` : `😕 ${copy.blocked}`,
    sentence,
  };
}

function blockedHelpers(scan: CavemanScan): number {
  return scan.agents.filter((agent) => agent.status === "Blocked" || agent.observedHttp?.blocked || agent.observedHttp?.challenge).length;
}

function formCount(scan: CavemanScan): number {
  return scan.actionability?.formCount ?? 0;
}

function deadEnds(scan: CavemanScan): number {
  return scan.journey?.steps.filter((step) => step.progression !== "ok").length ?? 0;
}

function keyInfoClues(scan: CavemanScan): number {
  const text = [
    ...(scan.journey?.steps.flatMap((step) => [step.label, step.title ?? "", step.summary, ...step.buttons, ...step.ctas]) ?? []),
    scan.actionability?.summary ?? "",
  ]
    .join(" ")
    .toLowerCase();
  let clues = 0;
  if (/(price|pricing|מחיר|₪|\$|€|product|מוצר|shop|חנות|cart|עגלה)/i.test(text)) clues += 1;
  if (formCount(scan) > 0 || (scan.actionability?.mailto.length ?? 0) > 0 || (scan.actionability?.tel.length ?? 0) > 0) clues += 1;
  if (/(contact|צור קשר|phone|email|וואטסאפ|whatsapp)/i.test(text)) clues += 1;
  return clues;
}

function comparisonReason(you: CavemanScan, neighbor: CavemanScan, lang: ReportLang): string {
  if (neighbor.subScores.access - you.subScores.access >= 8) {
    return lang === "he" ? "אצלם קל יותר להיכנס" : "it is easier to get in over there";
  }
  if (neighbor.subScores.readability - you.subScores.readability >= 8) {
    return lang === "he" ? "אצלם ברור יותר מה מציעים" : "their offer is easier to understand";
  }
  if (formCount(neighbor) > formCount(you)) {
    return lang === "he" ? "אצלם יש דרך פשוטה יותר ליצור קשר" : "they make it easier to get in touch";
  }
  if (deadEnds(neighbor) < deadEnds(you)) {
    return lang === "he" ? "אצלם קל יותר להמשיך מדף לדף" : "it is easier to keep moving from page to page";
  }
  return lang === "he" ? "הביקור אצלם מרגיש פשוט יותר" : "the visit over there feels simpler";
}

function friendlierLead(you: CavemanScan, neighbor: CavemanScan, lang: ReportLang): string {
  if (you.subScores.access - neighbor.subScores.access >= 8) {
    return lang === "he" ? "קל יותר להיכנס" : "it is easier to get in";
  }
  if (formCount(you) > formCount(neighbor)) {
    return lang === "he" ? "יש דרך פשוטה יותר ליצור קשר" : "there is a simpler way to get in touch";
  }
  return lang === "he" ? "הביקור מרגיש ברור יותר" : "the visit feels clearer";
}

function easeLabel(ease: CavemanEase, lang: ReportLang): string {
  if (ease === "easy") return lang === "he" ? "🟢 קל" : "🟢 easy";
  if (ease === "medium") return lang === "he" ? "🟡 בינוני" : "🟡 medium";
  return lang === "he" ? "🔴 צריך עזרה" : "🔴 needs help";
}
