import { hostnameOf } from "@/lib/audit-report";
import { clampScore } from "@/lib/result-score";
import type { ReportLang } from "@/lib/report-mode";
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
  /\b(MCP|OpenAPI|robots(?:\.txt)?|WAF|SSL|TLS|DNS|JSON-LD|llms(?:\.txt)?|sitemap|OpenGraph|HTTP|HTML|Cloudflare|CAPTCHA|User-Agent)\b/i;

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

export type CavemanCopy = {
  dir: "rtl" | "ltr";
  agentMode: string;
  cavemanMode: string;
  storyTitle: string;
  storyLead: string;
  moodTitle: string;
  actionsTitle: string;
  neighborTitle: string;
  neighborLead: string;
  neighborPlaceholder: string;
  neighborButton: string;
  neighborPending: string;
  techTitle: string;
  techLead: string;
  downloadPdf: string;
  copyLink: string;
  copyBrief: string;
  copyPrompt: string;
  copied: string;
  unlockTitle: string;
  unlockLead: string;
  teaserNote: string;
  smooth: string;
  hard: string;
  blocked: string;
  you: string;
  neighbor: string;
};

type ReportInput = (TeaserScan & { locked: true }) | (ScanRecord & { locked: false }) | CavemanScan;

const COPY: Record<ReportLang, CavemanCopy> = {
  he: {
    dir: "rtl",
    agentMode: "מצב סוכן",
    cavemanMode: "מצב איש מערות",
    storyTitle: "הסוכן שביקר אצלך",
    storyLead: "יצאתי לסיבוב באתר, כמו לקוח שמבקש עזרה מצ'אט. זה מה שקרה בדרך.",
    moodTitle: "איך הסוכנים מרגישים אצלך",
    actionsTitle: "שלושה דברים לעשות השבוע",
    neighborTitle: "אתה מול השכן",
    neighborLead: "תכניסו אתר של מתחרה, ונראה למי הסוכן ימליץ קודם.",
    neighborPlaceholder: "האתר של השכן",
    neighborButton: "להשוות",
    neighborPending: "בודקים את השכן…",
    techTitle: "שלח לצוות הטכני",
    techLead: "כאן נמצא כל הפירוט הטכני. על המסך הזה משאירים רק את הסיפור.",
    downloadPdf: "הורדת הדוח הטכני",
    copyLink: "העתקת קישור לשיתוף",
    copyBrief: "העתקת התקציר הטכני",
    copyPrompt: "העתקת בקשה לתיקון עם AI",
    copied: "הועתק",
    unlockTitle: "המשך הסיפור נפתח אחרי כניסה",
    unlockLead: "אחרי כניסה תראו את כל התחנות, שלושת הדברים לשבוע, ההשוואה לשכן, והחבילה לצוות הטכני.",
    teaserNote: "בטעימה החינמית רואים את הפרצוף ואת שתי התחנות הראשונות.",
    smooth: "חלק",
    hard: "קשה",
    blocked: "נתקע",
    you: "אתם",
    neighbor: "השכן",
  },
  en: {
    dir: "ltr",
    agentMode: "Agent mode",
    cavemanMode: "Caveman mode",
    storyTitle: "The agent who visited you",
    storyLead: "I walked through the site like a customer asking a chat for help. Here is what happened on the way.",
    moodTitle: "How the agents feel about you",
    actionsTitle: "Three things to do this week",
    neighborTitle: "You vs the neighbor",
    neighborLead: "Enter a competitor site and we will show who an assistant would recommend first.",
    neighborPlaceholder: "Neighbor website",
    neighborButton: "Compare",
    neighborPending: "Checking the neighbor…",
    techTitle: "Send to the technical team",
    techLead: "All technical detail lives here. This screen keeps only the story.",
    downloadPdf: "Download technical PDF",
    copyLink: "Copy shareable link",
    copyBrief: "Copy tech brief",
    copyPrompt: "Copy fix-with-AI prompt",
    copied: "Copied",
    unlockTitle: "The rest of the story opens after sign-in",
    unlockLead: "After sign-in you get every stop, the three weekly actions, the neighbor comparison, and the technical pack.",
    teaserNote: "The free taste shows the face and the first two stops.",
    smooth: "Smooth",
    hard: "Hard",
    blocked: "Blocked",
    you: "You",
    neighbor: "Neighbor",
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
  };
}

export function moodFromScore(score: number, lang: ReportLang): CavemanMood {
  const value = clampScore(score);
  if (value >= 85) {
    return { id: "love", face: "😍", line: lang === "he" ? "סוכנים מתים עלייך" : "Agents are into you", score: value };
  }
  if (value >= 65) {
    return { id: "ok", face: "🙂", line: lang === "he" ? "מסתדרים" : "They can manage", score: value };
  }
  if (value >= 40) {
    return { id: "confused", face: "😬", line: lang === "he" ? "מתבלבלים" : "They get confused", score: value };
  }
  return { id: "blocked", face: "🚫", line: lang === "he" ? "לא נכנסים" : "They cannot get in", score: value };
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

  const readiness = scanInput && "readiness" in scanInput ? scanInput.readiness : null;
  const muse = scanInput && "museReady" in scanInput ? scanInput.museReady : null;
  if (muse?.challengeSeen || muse?.profileMismatch) {
    push({
      id: "signed-door",
      emoji: "🪪",
      title: lang === "he" ? "לבקש מהצוות לאשר סוכנים חתומים" : "Ask the team to allow signed helpers",
      why:
        lang === "he"
          ? "אם מסך בדיקה עוצר סוכן שנכנס כמו לקוח, הלקוח הולך למתחרה."
          : "If a check stops a helper who arrives like a customer, the customer goes to a competitor.",
      ease: "project",
    });
  }
  if (readiness && readiness.action < 50) {
    push({
      id: "finish-job",
      emoji: "🤝",
      title: lang === "he" ? "לתת לסוכן דרך לסיים פעולה" : "Give the helper a way to finish the job",
      why:
        lang === "he"
          ? "אין לסוכן דרך לקבוע נסיעת מבחן או להשאיר פנייה בלי טופס אנושי."
          : "The helper has no way to book a test drive or leave a lead without a human form.",
      ease: "medium",
    });
  }
  if (scan.status === "error" || scan.challenge) {
    push({
      id: "open-door",
      emoji: "🚪",
      title: lang === "he" ? "לפתוח את הדלת לסוכנים" : "Open the front door for helpers",
      why:
        lang === "he"
          ? "אם הם לא נכנסים, לקוחות שמבקשים המלצה פשוט לא שומעים עליכם."
          : "If helpers cannot enter, customers asking for a recommendation never hear about you.",
      ease: "project",
    });
  }
  if (scan.tlsBroken) {
    push({
      id: "safe-visit",
      emoji: "🛡️",
      title: lang === "he" ? "לדאוג שכל ביקור ירגיש בטוח" : "Make every visit feel safe",
      why:
        lang === "he"
          ? "ביקור שנשבר באמצע גורם לסוכן לוותר ולעבור למתחרה."
          : "A visit that breaks midway makes the helper give up and try a competitor.",
      ease: "project",
    });
  }
  if (blockedHelpers(scan) >= 3 || scan.subScores.access < 60) {
    push({
      id: "let-in",
      emoji: "🫶",
      title: lang === "he" ? "לתת לעוזרים לקרוא את הדפים הציבוריים" : "Let helpers read the public pages",
      why:
        lang === "he"
          ? "כשהם חסומים, העסק נעלם מהתשובות שאנשים כבר מבקשים."
          : "When they are blocked, the business disappears from answers people already ask for.",
      ease: "project",
    });
  }
  if (scan.jsShell || scan.thinPage || scan.subScores.readability < 60) {
    push({
      id: "show-offer",
      emoji: "🪧",
      title: lang === "he" ? "לשים את ההצעה במקום שרואים מיד" : "Put the main offer where it is seen at once",
      why:
        lang === "he"
          ? "אם ההצעה מוסתרת, הסוכן לא יודע מה לספר ללקוח."
          : "If the offer is hidden, the helper does not know what to tell the customer.",
      ease: "medium",
    });
  }
  if (deadEnds(scan) > 0) {
    push({
      id: "next-step",
      emoji: "🧭",
      title: lang === "he" ? "לתת לכל דף צעד ברור להמשך" : "Give every page a clear next step",
      why:
        lang === "he"
          ? "דף בלי המשך עוצר לקוח לפני פנייה, הזמנה או קנייה."
          : "A page with no way forward stops a customer before a call, booking, or sale.",
      ease: "medium",
    });
  }
  if (formCount(scan) === 0) {
    push({
      id: "contact",
      emoji: "🤝",
      title: lang === "he" ? "להוסיף דרך פשוטה ליצור קשר" : "Add a simple way to get in touch",
      why:
        lang === "he"
          ? "בלי דרך לפנות, הביקור לא הופך ללקוח."
          : "Without a way to reach you, a visit never becomes a customer.",
      ease: "medium",
    });
  }
  if (scan.subScores.metadata < 70) {
    push({
      id: "who-you-are",
      emoji: "🪪",
      title: lang === "he" ? "להגיד בבירור מי אתם" : "Say clearly who you are",
      why:
        lang === "he"
          ? "כשהשם וההצעה ברורים, קל יותר להמליץ עליכם בביטחון."
          : "When the name and offer are clear, it is easier to recommend you with confidence.",
      ease: "easy",
    });
  }
  if ((scan.auditDepth?.pillars ?? []).some((pillar) => pillar.id === "discovery" && pillar.status !== "Verified")) {
    push({
      id: "page-map",
      emoji: "🗺️",
      title: lang === "he" ? "להשאיר מפה פשוטה של הדפים החשובים" : "Leave a simple map of the important pages",
      why:
        lang === "he"
          ? "מפה ברורה עוזרת לסוכן למצוא מחיר, מוצר או יצירת קשר בלי ללכת לאיבוד."
          : "A clear map helps the helper find a price, product, or contact without getting lost.",
      ease: "easy",
    });
  }

  if (!actions.length) {
    push({
      id: "keep-warm",
      emoji: "🔥",
      title: lang === "he" ? "לשמור על הדפים פשוטים וחמים" : "Keep the pages simple and welcoming",
      why:
        lang === "he"
          ? "סוכן שמבין מהר ממליץ מהר, וזה מביא פניות טובות יותר."
          : "A helper who understands quickly recommends quickly, and that brings better leads.",
      ease: "easy",
    });
  }
  while (actions.length < 3) {
    push({
      id: `keep-${actions.length}`,
      emoji: actions.length === 1 ? "✨" : "📌",
      title: lang === "he" ? "לבדוק שוב אחרי השינוי הקטן הבא" : "Check again after the next small fix",
      why:
        lang === "he"
          ? "שיפור קטן השבוע יכול להפוך בלבול להמלצה."
          : "A small improvement this week can turn confusion into a recommendation.",
      ease: "easy",
    });
  }
  return actions.slice(0, 3);
}

export function neighborSentence(
  you: ReportInput,
  neighbor: ReportInput,
  lang: ReportLang,
): string {
  const mine = asCavemanScan(you);
  const theirs = asCavemanScan(neighbor);
  const theirHost = hostnameOf(theirs.url);
  const gap = theirs.overallScore - mine.overallScore;
  const reason = comparisonReason(mine, theirs, lang);

  if (gap >= 6) {
    return lang === "he"
      ? `ChatGPT ימליץ עליהם לפניך כי ${reason}.`
      : `ChatGPT will recommend them before you because ${reason}.`;
  }
  if (gap <= -6) {
    return lang === "he"
      ? `ChatGPT ימליץ עליכם לפני ${theirHost} כי אצלכם ${friendlierLead(mine, theirs, lang)}.`
      : `ChatGPT is more likely to recommend you before ${theirHost} because ${friendlierLead(mine, theirs, lang)}.`;
  }
  return lang === "he"
    ? `אתם כמעט צמודים. מי שיתקן קודם את ${reason} יקבל את ההמלצה.`
    : `You are almost neck and neck. Whoever first fixes ${reason} gets the recommendation.`;
}

export function cavemanVisibleBlob(scan: ReportInput, lang: ReportLang): string {
  const copy = cavemanCopy(lang);
  const mood = moodFromScore(scan.overallScore, lang);
  const story = buildCavemanStory(scan, lang);
  const actions = buildCavemanActions(scan, lang);
  return [
    copy.storyTitle,
    copy.storyLead,
    mood.line,
    ...story.flatMap((stop) => [stop.title, stop.sentence]),
    ...actions.flatMap((action) => [action.title, action.why, action.easeLabel]),
  ].join("\n");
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

function doorStop(scan: CavemanScan, lang: ReportLang): CavemanStop {
  const blocked = blockedHelpers(scan);
  const total = Math.max(scan.agents.length, 1);
  let status: CavemanStopStatus = "smooth";
  if (scan.status === "error" || scan.challenge || blocked / total >= 0.6 || scan.subScores.access < 40) status = "blocked";
  else if (blocked > 0 || scan.subScores.access < 75 || scan.tlsBroken) status = "hard";

  const sentence =
    status === "blocked"
      ? lang === "he"
        ? "דפקתי בדלת ולא נתנו לי להיכנס 😕"
        : "I knocked on the door and they did not let me in 😕"
      : status === "hard"
        ? lang === "he"
          ? "הדלת נפתחה רק לחלק מהחברים שלי, אז חיכיתי בחוץ רגע."
          : "The door opened for only some of my friends, so I waited outside a moment."
        : lang === "he"
          ? "דפקתי בדלת, חייכו, ונתנו לי להיכנס."
          : "I knocked, they smiled, and let me in.";

  return stop("door", "🚪", lang === "he" ? "דפקתי בדלת" : "Knocked on the door", status, sentence);
}

function homeStop(scan: CavemanScan, lang: ReportLang): CavemanStop {
  const home = scan.journey?.steps[0];
  let status: CavemanStopStatus = "smooth";
  if (scan.status === "error" || home?.challenge || home?.progression === "blocked" || (home && home.status >= 400)) status = "blocked";
  else if (scan.jsShell || scan.thinPage || home?.progression === "friction" || (home && home.textLength < 180)) status = "hard";

  const sentence =
    status === "blocked"
      ? lang === "he"
        ? "ניסיתי להיכנס לדף הבית ונתקעתי על הסף 😕"
        : "I tried to enter the homepage and got stuck on the doorstep 😕"
      : status === "hard"
        ? lang === "he"
          ? "נכנסתי הביתה, אבל היה קשה להבין מה מציעים כאן."
          : "I got inside, but it was hard to tell what they offer here."
        : lang === "he"
          ? "נכנסתי לדף הבית והבנתי מיד במה מדובר."
          : "I entered the homepage and understood the offer right away.";

  return stop("home", "🏠", lang === "he" ? "נכנסתי לדף הבית" : "Entered the homepage", status, sentence);
}

function infoStop(scan: CavemanScan, lang: ReportLang): CavemanStop {
  const clues = keyInfoClues(scan);
  let status: CavemanStopStatus = "smooth";
  if (scan.status === "error" || scan.challenge) status = "blocked";
  else if (clues === 0) status = "hard";
  else if (clues === 1) status = "hard";

  const sentence =
    status === "blocked"
      ? lang === "he"
        ? "לא הצלחתי לחפש מחיר, מוצר או דרך ליצור קשר."
        : "I could not even look for a price, a product, or a way to get in touch."
      : clues === 0
        ? lang === "he"
          ? "פה נתקעתי 😕 — לא מצאתי מחיר"
          : "I got stuck here 😕 — I could not find a price"
        : clues === 1
          ? lang === "he"
            ? "מצאתי רק רמז אחד. חיפשתי מחיר, מוצר או יצירת קשר ונשארתי עם סימן שאלה."
            : "I found only one clue. I looked for a price, product, or contact and still had a question mark."
          : lang === "he"
            ? "מצאתי מידע שימושי על מה יש כאן ואיך ממשיכים."
            : "I found useful clues about what is here and how to continue.";

  return stop("info", "🔍", lang === "he" ? "חיפשתי מידע חשוב" : "Looked for key info", status, sentence);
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
        ? "ניסיתי לעבור לדף הבא והדרך נחסמה 😕"
        : "I tried to walk to the next page and the path was blocked 😕"
      : status === "hard"
        ? lang === "he"
          ? "הסתובבתי בין הדפים, אבל חלק מהם היו מבוי סתום."
          : "I wandered through the pages, but some of them were a dead end."
        : lang === "he"
          ? "עברתי בין הדפים הפנימיים והיה לי ברור לאן ללכת."
          : "I browsed the inner pages and it was clear where to go next.";

  return stop("browse", "🧭", lang === "he" ? "הסתובבתי באתר" : "Browsed internal pages", status, sentence);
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
        ? "רציתי לסיים את המשימה ולא הצלחתי להמשיך."
        : "I wanted to finish the task and could not continue."
      : status === "hard"
        ? lang === "he"
          ? "ניסיתי להשאיר פנייה או לבחור משהו, ולא מצאתי דרך פשוטה לסיים."
          : "I tried to send a request or choose something, and found no simple way to finish."
        : lang === "he"
          ? "הצלחתי להתקדם עד פעולה אמיתית, כמו יצירת קשר או בחירה."
          : "I made it to a real action, like getting in touch or making a choice.";

  return stop("task", "🤝", lang === "he" ? "ניסיתי להשלים את המשימה" : "Tried to complete the task", status, sentence);
}

function stop(
  id: CavemanStop["id"],
  emoji: string,
  title: string,
  status: CavemanStopStatus,
  sentence: string,
): CavemanStop {
  return {
    id,
    emoji,
    title,
    status,
    mark: status === "smooth" ? "✅" : status === "hard" ? "⚠️" : "❌",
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
  return lang === "he" ? "🔴 פרויקט" : "🔴 project";
}
