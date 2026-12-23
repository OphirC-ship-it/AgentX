import {
  INSTINCT_VIEWPORT,
  JOURNEY_MAX_LINKS,
  LEAD_PATH_PATTERN,
  MOBILE_SAFARI_UA,
  MUSE_HEADLESS_VIEWPORT,
  linuxDesktopChromeUa,
} from "@/lib/browser-profile";
import {
  CHALLENGE_HTTP_STATUSES,
  CHALLENGE_PATTERNS,
  JS_SHELL_DENSITY_MAX,
  JS_SHELL_DENSITY_SCRIPT_MIN,
  JS_SHELL_ROOT_TEXT_MAX,
  JS_SHELL_SCRIPT_MIN,
  JS_SHELL_TEXT_MAX,
} from "@/lib/html";
import {
  MUSE_CHALLENGE_PENALTY,
  MUSE_PROFILE_MISMATCH_PENALTY,
  MUSE_VENDOR_FINGERPRINTS,
  MUSE_VENDOR_ORDER,
} from "@/lib/muse-ready";
import {
  PARITY_DEGRADED_BELOW,
  PARITY_IDENTICAL_MIN,
  PARITY_TEXT_RATIO_MIN,
  PARITY_TEXT_SAMPLE,
  WAF_MARKERS,
} from "@/lib/probe-diff";
import { ACTION_WEIGHTS, READINESS_BLEND, STRUCTURED_TYPES } from "@/lib/readiness";
import type { ReportLang } from "@/lib/report-mode";
import { robotsTokensEvaluated } from "@/lib/robots-tokens";
import { SCORE_WEIGHTS } from "@/lib/score-weights";
import type { ScanRecord, TeaserScan } from "@/lib/types";
import { BROWSER_ACCEPT, BROWSER_USER_AGENT, LIVE_UA_PROBES } from "@/lib/ua-identities";
import { VISITOR_PARTIAL_MIN, VISITOR_SAME_MIN } from "@/lib/visitors";

type ReportScan = TeaserScan | ScanRecord | (ScanRecord & { locked: false });

export type MethodologyItem = {
  label: string;
  value: string;
};

export type MethodologySection = {
  id: string;
  title: string;
  lines: string[];
  items: MethodologyItem[];
};

export type MethodologyPanel = {
  title: string;
  lead: string;
  sections: MethodologySection[];
};

export { robotsTokensEvaluated };

export function cavemanHowWeTested(lang: ReportLang): { title: string; lines: string[] } {
  if (lang === "he") {
    return {
      title: "איך בדקנו? 🔍",
      lines: [
        "התחפשנו לסוכנים 🕵️ ונכנסנו לאתר שלך כמו שהם נכנסים.",
        "🤖 ל-ChatGPT, לקלוד ולפרפלקסיטי דפקנו בדלת בשם הרשמי שלהם.",
        "ג'מיני ומיוז נבדקו דרך השליח הרשמי של גוגל ושל מטא, כי אין להם שם נפרד שאפשר לחתום עליו.",
        "🧑‍💻 גרוק, דוטס ואינסטינקט נכנסים כמו לקוח רגיל, אז גם אנחנו נכנסנו ככה.",
        "🚪 בדקנו אם נותנים לנו להיכנס, או שעוצרים אותנו או מקפיצים לנו 'תוכיח שאתה לא רובוט'.",
        "👀 בדקנו אם רואים את אותו אתר שלקוח אנושי רואה.",
        "🛒 בדקנו אם אפשר להבין מה אתם מוכרים, כמה זה עולה ואיך קונים או משאירים פרטים.",
        "🤝 ובסוף בדקנו אם יש דרך לסגור אצלך: לקנות, להזמין או להשאיר פרטים, או שהדרך נעצרת לפני כן.",
        "💡 חשוב לדעת: אנחנו לא באמת ChatGPT או מיוז, רק מחקים אותם הכי טוב שאפשר. לכן התוצאה היא הערכה טובה ולא חותמת רשמית.",
      ],
    };
  }
  return {
    title: "How did we check? 🔍",
    lines: [
      "We dressed up as helpers 🕵️ and came into your site the way they come in.",
      "🤖 For ChatGPT, Claude, and Perplexity, we knocked with their official name.",
      "Gemini and Muse were checked through Google's and Meta's official messenger, because they have no separate name we can sign.",
      "🧑‍💻 Grok, Dots, and Instinct come in like a regular customer, so we came in that way too.",
      "🚪 We checked whether we were let in, or stopped, or asked to prove we are not a robot.",
      "👀 We checked whether we saw the same site a human customer sees.",
      "🛒 We checked whether it is clear what you sell, what it costs, and how to buy or leave details.",
      "🤝 And at the end we checked whether there is a way to finish with you: buy, book, or leave details, or whether the path stops first.",
      "💡 Good to know: we are not really ChatGPT or Muse. We only imitate them as well as we can. So the result is a good estimate, not an official stamp.",
    ],
  };
}

function liveProbeForToken(token: string): boolean {
  return LIVE_UA_PROBES.some((probe) => probe.robotsToken === token || probe.name === token);
}

export function buildMethodology(lang: ReportLang, scan?: ReportScan | null): MethodologyPanel {
  const he = lang === "he";
  const robotsOnly = robotsTokensEvaluated().filter((token) => !liveProbeForToken(token));
  const instinctUa = scan && "locked" in scan && scan.locked ? null : scan?.instinctProbe?.userAgent ?? null;
  const vendor = scan?.museReady?.vendorName && scan.museReady.vendorName !== "Unknown" ? scan.museReady.vendorName : null;

  return {
    title: he ? "Methodology / איך בדקנו (טכני)" : "Methodology / How we tested",
    lead: he
      ? "הפאנל הזה נוצר מהגדרות המנוע של הסריקה, לא מנוסח ידני."
      : "This panel is generated from the scan engine config, not from hand-written claims.",
    sections: [
      {
        id: "identities",
        title: he ? "זהויות ו-User-Agent" : "Identities and User-Agent",
        lines: [
          he
            ? "כל probe חי שולח את מחרוזת ה-User-Agent המתועדת של אותו סוכן. הבקשה קוראת HTML בלי להריץ JavaScript."
            : "Each live probe sends that agent's documented User-Agent. The request reads HTML without running JavaScript.",
          he
            ? `בקשת הבסיס האנושית שולחת User-Agent של Chrome רגיל: ${BROWSER_USER_AGENT}`
            : `The human baseline request sends a regular Chrome User-Agent: ${BROWSER_USER_AGENT}`,
        ],
        items: [
          {
            label: "Accept",
            value: BROWSER_ACCEPT,
          },
          {
            label: "Accept-Language",
            value: "en-US,en;q=0.9",
          },
          ...LIVE_UA_PROBES.map((probe) => ({
            label: `${probe.name} · robots token ${probe.robotsToken}`,
            value: probe.userAgent,
          })),
          {
            label: he ? "Grok · פרופיל Chrome רגיל" : "Grok · regular Chrome profile",
            value: he
              ? `אין User-Agent מתועד. כרטיס המבקר משתמש בתשובת בקשת הבסיס האנושית, שנשלחה עם: ${BROWSER_USER_AGENT}`
              : `No documented User-Agent. The visitor card reuses the human baseline response, sent with: ${BROWSER_USER_AGENT}`,
          },
          {
            label: he ? "Dots · פרופיל Chrome רגיל" : "Dots · regular Chrome profile",
            value: he
              ? `אין User-Agent נפרד מתועד. כרטיס המבקר משתמש באותה בקשת בסיס: ${BROWSER_USER_AGENT}`
              : `No separate documented User-Agent. The visitor card reuses the same baseline request: ${BROWSER_USER_AGENT}`,
          },
          {
            label: he ? "Instinct · Chromium headless" : "Instinct · headless Chromium",
            value: he
              ? `חלון ${INSTINCT_VIEWPORT.width}×${INSTINCT_VIEWPORT.height}, locale en-US, User-Agent של Linux desktop Chrome לפי גרסת הדפדפן: ${linuxDesktopChromeUa("VERSION")}${instinctUa ? `. בסריקה הזו: ${instinctUa}` : ""}. פותח את דף הבית, ואם אין חסימה גם את הקישור הראשון מאותו origin. הדפדפן מריץ JavaScript.`
              : `Window ${INSTINCT_VIEWPORT.width}×${INSTINCT_VIEWPORT.height}, locale en-US, Linux desktop Chrome User-Agent from the browser version: ${linuxDesktopChromeUa("VERSION")}${instinctUa ? `. This scan: ${instinctUa}` : ""}. Opens the homepage and, if nothing blocks it, the first same-origin link. The browser runs JavaScript.`,
          },
          {
            label: he ? "פרופילי Muse" : "Muse profiles",
            value: he
              ? `Desktop Chrome: בקשת HTTP עם User-Agent הבסיס, בלי JavaScript. Mobile Safari: בקשת HTTP עם ${MOBILE_SAFARI_UA}, בלי JavaScript. Headless: דפדפן Chromium עם User-Agent ברירת המחדל של Playwright, חלון ${MUSE_HEADLESS_VIEWPORT.width}×${MUSE_HEADLESS_VIEWPORT.height}, עם JavaScript. כל פרופיל פותח את דף הבית, ואם נמצא קישור lead גם אותו. אין חתימת Web Bot Auth.`
              : `Desktop Chrome: an HTTP request with the baseline User-Agent, without JavaScript. Mobile Safari: an HTTP request with ${MOBILE_SAFARI_UA}, without JavaScript. Headless: Chromium with Playwright's default User-Agent, window ${MUSE_HEADLESS_VIEWPORT.width}×${MUSE_HEADLESS_VIEWPORT.height}, with JavaScript. Each profile opens the homepage and, when a lead link is found, that page too. No Web Bot Auth signature.`,
          },
        ],
      },
      {
        id: "robots",
        title: he ? "הערכת robots.txt" : "robots.txt evaluation",
        lines: [
          he
            ? "לכל token ברשימה המנוע מחשב Allow או Disallow לנתיב /. Google-Extended הוא robots-only: אין לו בקשת HTTP נפרדת."
            : "For each token below, the engine computes Allow or Disallow for path /. Google-Extended is robots-only: it has no separate HTTP request.",
          he
            ? `Tokens שנבדקו רק ב-robots.txt, בלי probe חי: ${robotsOnly.join(", ") || "none"}.`
            : `Tokens checked only in robots.txt, with no live probe: ${robotsOnly.join(", ") || "none"}.`,
        ],
        items: robotsTokensEvaluated().map((token) => ({
          label: token,
          value: liveProbeForToken(token)
            ? he
              ? "robots.txt וגם בקשת HTTP חיה"
              : "robots.txt and a live HTTP request"
            : he
              ? "robots.txt בלבד"
              : "robots.txt only",
        })),
      },
      {
        id: "blocks",
        title: he ? "סטטוס, challenge וזיהוי ספק" : "Status, challenge, and vendor fingerprint",
        lines: [
          he
            ? `Challenge נרשם רק כשיש סימן אמיתי לדף ביניים: הכותרת cf-mitigated: challenge, כותרת דף עם captcha / verify you are human / bot detection, או דף ביניים קצר עם דפוס מוכר. חסימת HTTP ${CHALLENGE_HTTP_STATUSES.join(", ")} בלי הסימנים האלה נרשמת כחסימה, לא כ-challenge. דף נחשב קצר כשאורכו מתחת ל-20,000 תווים, או כשהכותרת עצמה נראית כמו דף חסימה.`
            : `A challenge is recorded only with real interstitial evidence: the header cf-mitigated: challenge, a page title with captcha / verify you are human / bot detection, or a short interstitial with a known pattern. A plain HTTP ${CHALLENGE_HTTP_STATUSES.join(", ")} block without those signs is recorded as a block, not a challenge. A page counts as short when the body is under 20,000 characters, or when the title itself looks like a block page.`,
          he
            ? `דפוסי דף ביניים: ${CHALLENGE_PATTERNS.map((pattern) => pattern.source).join(" · ")}.`
            : `Interstitial patterns: ${CHALLENGE_PATTERNS.map((pattern) => pattern.source).join(" · ")}.`,
          he
            ? `סימני CAPTCHA ו-WAF בגוף התשובה או בכותרת server: ${WAF_MARKERS.map((item) => item.vendor).join(", ")}. אם מופיע סימן כזה וגוף התשובה קצר מ-20,000 תווים, התשובה נחשבת interstitial.`
            : `CAPTCHA and WAF markers in the response body or server header: ${WAF_MARKERS.map((item) => item.vendor).join(", ")}. If one of those markers appears and the body is under 20,000 characters, the response is treated as an interstitial.`,
          he
            ? `זיהוי ספק קורא headers, cookies, גוף התשובה, server, ו-CNAME. אם כמה ספקים מתאימים, הספק הראשי נבחר לפי הסדר: ${MUSE_VENDOR_ORDER.join(", ")}.`
            : `Vendor detection reads headers, cookies, the response body, server, and CNAME. If more than one vendor matches, the primary vendor is chosen in this order: ${MUSE_VENDOR_ORDER.join(", ")}.`,
          vendor
            ? he
              ? `בסריקה הזו זוהה ספק ההגנה: ${vendor}.`
              : `This scan detected the defense vendor: ${vendor}.`
            : he
              ? "אם לא נמצאה טביעת אצבע, הספק נשאר Unknown."
              : "If no fingerprint is found, the vendor stays Unknown.",
        ],
        items: Object.entries(MUSE_VENDOR_FINGERPRINTS).map(([vendorId, signals]) => ({
          label: vendorId,
          value: signals.join(" · "),
        })),
      },
      {
        id: "parity",
        title: he ? "השוואת תוכן וקריאה בלי JavaScript" : "Content parity and JS-less reading",
        lines: [
          he
            ? "בקשות ה-HTTP קוראות את ה-HTML בלי להריץ JavaScript."
            : "HTTP requests read the HTML without running JavaScript.",
          he
            ? `דף נחשב JS shell כשמתקיים אחד מאלה: פחות מ-${JS_SHELL_TEXT_MAX} תווי טקסט ולפחות ${JS_SHELL_SCRIPT_MIN} scripts; צפיפות טקסט מתחת ל-${JS_SHELL_DENSITY_MAX} ולפחות ${JS_SHELL_DENSITY_SCRIPT_MIN} scripts; או מעטפת root/app עם פחות מ-${JS_SHELL_ROOT_TEXT_MAX} תווים.`
            : `A page is a JS shell when any of these is true: fewer than ${JS_SHELL_TEXT_MAX} text characters and at least ${JS_SHELL_SCRIPT_MIN} scripts; text density below ${JS_SHELL_DENSITY_MAX} and at least ${JS_SHELL_DENSITY_SCRIPT_MIN} scripts; or a root/app shell with fewer than ${JS_SHELL_ROOT_TEXT_MAX} characters.`,
          he
            ? `מול בקשת הבסיס האנושית משווים Jaccard על ${PARITY_TEXT_SAMPLE} התווים הראשונים של הטקסט, התאמת title, חפיפת כותרות, ויחס אורך טקסט.`
            : `Against the human baseline, the engine compares Jaccard similarity on the first ${PARITY_TEXT_SAMPLE} text characters, title match, heading overlap, and text-length ratio.`,
          he
            ? `identical נרשם כשה-probe מחזיר 2xx/3xx, ה-similarity לפחות ${PARITY_IDENTICAL_MIN}%, ואין interstitial. אם ה-URL הסופי שונה וה-similarity מתחת ל-${PARITY_IDENTICAL_MIN}%, התוצאה היא degraded_partial. degraded_partial נרשם גם כשה-similarity מתחת ל-${PARITY_DEGRADED_BELOW}% או שיחס הטקסט מתחת ל-${PARITY_TEXT_RATIO_MIN}.`
            : `identical is recorded when the probe returns 2xx/3xx, similarity is at least ${PARITY_IDENTICAL_MIN}%, and the page is not an interstitial. A different final URL with similarity below ${PARITY_IDENTICAL_MIN}% is degraded_partial. degraded_partial also applies when similarity is below ${PARITY_DEGRADED_BELOW}% or the text ratio is below ${PARITY_TEXT_RATIO_MIN}.`,
          he
            ? `כרטיס המבקר מסמן אותו תוכן כמו אדם מ-${VISITOR_SAME_MIN}%, ותוכן חלקי מ-${VISITOR_PARTIAL_MIN}%.`
            : `A visitor card marks the same content as a person from ${VISITOR_SAME_MIN}%, and partial content from ${VISITOR_PARTIAL_MIN}%.`,
          he
            ? "Instinct ודפדפן ה-headless של Muse כן מריצים JavaScript, כי הם ביקור דפדפן אמיתי. פרופילי Desktop Chrome ו-Mobile Safari של Muse הם בקשות HTTP בלי JavaScript."
            : "Instinct and the Muse headless browser do run JavaScript, because they are real browser visits. The Muse Desktop Chrome and Mobile Safari profiles are HTTP requests without JavaScript.",
        ],
        items: [],
      },
      {
        id: "scores",
        title: he ? "בדיקות פעולה וחישוב הציונים" : "Action checks and score weights",
        lines: [
          he
            ? `ציון הכניסה מתחיל מציון הגישה הישן: access ${pct(SCORE_WEIGHTS.access)}, readability ${pct(SCORE_WEIGHTS.readability)}, metadata ${pct(SCORE_WEIGHTS.metadata)}, policy ${pct(SCORE_WEIGHTS.policy)}. אחר כך יורדים ${MUSE_CHALLENGE_PENALTY} נקודות אם פרופיל Muse ראה challenge או חסימה, ו-${MUSE_PROFILE_MISMATCH_PENALTY} נקודות אם פרופיל אחד נחסם ואחר עבר. Challenge או HTTP 400+ תוחמים את הציון ל-39.`
            : `Get-in starts from the earlier access blend: access ${pct(SCORE_WEIGHTS.access)}, readability ${pct(SCORE_WEIGHTS.readability)}, metadata ${pct(SCORE_WEIGHTS.metadata)}, policy ${pct(SCORE_WEIGHTS.policy)}. Then ${MUSE_CHALLENGE_PENALTY} points come off if a Muse profile saw a challenge or block, and ${MUSE_PROFILE_MISMATCH_PENALTY} points come off if one profile was blocked and another got through. A challenge or HTTP 400+ caps the score at 39.`,
          he
            ? `ציון הפעולה הוא ממוצע של ארבע בדיקות במשקל ${pct(ACTION_WEIGHTS.structured)} כל אחת. Challenge או HTTP 400+ תוחמים אותו ל-25.`
            : `Action readiness averages four checks at ${pct(ACTION_WEIGHTS.structured)} each. A challenge or HTTP 400+ caps it at 25.`,
          he
            ? `Structured data: 100 אם נמצא אחד הסוגים ${STRUCTURED_TYPES.join(", ")}; 35 אם יש JSON-LD אחר; 0 אם אין. מחיר שמופיע רק בטקסט חופשי לא נספר כ-structured data.`
            : `Structured data: 100 if one of these types is present: ${STRUCTURED_TYPES.join(", ")}; 35 if other JSON-LD is present; 0 if none. A price that appears only in loose page text does not count as structured data.`,
          he
            ? "יצירת קשר: עד 70 לטופס עם שדות ושליחה בלי challenge, 15 לקישור טלפון או אימייל, ו-15 לקישור הזמנה."
            : "Contact: up to 70 for a form with fields and submit and no challenge, 15 for a phone or email link, and 15 for a booking link.",
          he
            ? "ממשקי מכונה: קובץ פעולה, תיעוד API, רמז לפעולת דפדפן, קובץ טקסט לסוכנים עם פעולות, או גרסת Markdown."
            : "Machine interfaces: an action file, public API docs, a browser-action hint, an agent text file that describes actions, or a Markdown version.",
          he
            ? `זרימה: המנוע פותח את דף הבית ועד ${JOURNEY_MAX_LINKS} קישורים בעלי ערך, כולל קטלוג, מחיר, cart, checkout, הזמנה ויצירת קשר, ובודק אם נשאר טופס או כפתור פעולה בלי קיר login או challenge. בנוסף נבחר קישור lead ראשון שמתאים ל-${LEAD_PATH_PATTERN.source}, ופרופילי Muse פותחים אותו.`
            : `Flow: the engine opens the homepage and up to ${JOURNEY_MAX_LINKS} high-value links, including catalog, pricing, cart, checkout, booking, and contact, and checks whether a form or action button stays open without a login or challenge wall. It also picks the first lead link matching ${LEAD_PATH_PATTERN.source}, and the Muse profiles open that page.`,
          he
            ? `הציון המשולב הוא ${pct(READINESS_BLEND.getIn)} כניסה ו-${pct(READINESS_BLEND.action)} פעולה, ואז שוב תקרה של 39 אם יש challenge או HTTP 400+.`
            : `The combined score is ${pct(READINESS_BLEND.getIn)} get-in and ${pct(READINESS_BLEND.action)} action, then capped again at 39 after a challenge or HTTP 400+.`,
        ],
        items: [],
      },
      {
        id: "limits",
        title: he ? "מגבלות" : "Limits",
        lines: [
          he
            ? "אין חתימות Web Bot Auth. אי אפשר לחתום כמו Muse או כמו OpenAI, ולכן אי אפשר לאשר שהגדרת סוכנים חתומים כבר פתוחה."
            : "There are no Web Bot Auth signatures. The scan cannot sign as Muse or as OpenAI, so it cannot confirm that signed-agent access is already enabled.",
          he
            ? "כל הבדיקות יוצאות מנקודת מבט אחת ומכתובת IP אחת של שרת הסריקה."
            : "Every check leaves from one vantage point and one scan-server IP.",
          he
            ? "התוצאה היא נקודת זמן. שינוי הגנה, תוכן או robots.txt אחרי הסריקה לא מופיע עד סריקה חדשה."
            : "The result is point-in-time. A later change to defenses, content, or robots.txt does not appear until a new scan.",
        ],
        items: [],
      },
    ],
  };
}

export function methodologyText(lang: ReportLang, scan?: ReportScan | null): string {
  const panel = buildMethodology(lang, scan);
  return [
    panel.title,
    panel.lead,
    "",
    ...panel.sections.flatMap((section) => [
      section.title,
      ...section.lines,
      ...section.items.map((item) => `${item.label}: ${item.value}`),
      "",
    ]),
  ].join("\n");
}

function pct(value: number): string {
  return `${Math.round(value * 100)}%`;
}
