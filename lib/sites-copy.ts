import type { ReportLang, ReportMode } from "@/lib/report-mode";
import type { AgentGroup } from "@/lib/cdn-logs/types";

export function sitesDir(lang: ReportLang): "rtl" | "ltr" {
  return lang === "he" ? "rtl" : "ltr";
}

export function groupLabel(group: AgentGroup, lang: ReportLang, mode: ReportMode): string {
  const cave = mode === "caveman";
  const he = lang === "he";
  const map: Record<AgentGroup, { he: string; en: string; caveHe: string; caveEn: string }> = {
    ai_assistant: { he: "עוזרים אישיים של חברות AI", en: "AI personal assistants", caveHe: "עוזרים שבאים כשמישהו שואל אותם", caveEn: "Helpers that come when someone asks" },
    ai_training: { he: "סורקי אימון AI", en: "AI training crawlers", caveHe: "אורחים שלומדים מהאתר", caveEn: "Guests that learn from the site" },
    ai_search: { he: "סורקי חיפוש AI", en: "AI search crawlers", caveHe: "אורחים שמחפשים תשובות", caveEn: "Guests that look for answers" },
    search_engine: { he: "מנועי חיפוש", en: "Search engines", caveHe: "מנועי חיפוש רגילים", caveEn: "Regular search engines" },
    seo_bot: { he: "בוטי SEO", en: "SEO bots", caveHe: "בודקי קישורים", caveEn: "Link checkers" },
    other_bot: { he: "בוטים אחרים", en: "Other bots", caveHe: "אורחים אוטומטיים אחרים", caveEn: "Other automatic guests" },
    spoofed_browser: { he: "דפדפנים מזויפים או ישנים", en: "Spoofed or outdated browsers", caveHe: "מתחזים לדפדפן", caveEn: "Pretend browsers" },
    normal_browser: { he: "דפדפנים רגילים", en: "Normal browsers", caveHe: "אנשים עם דפדפן רגיל", caveEn: "People with a regular browser" },
    empty: { he: "בלי שם", en: "Empty user agent", caveHe: "בלי שם בכלל", caveEn: "No name at all" },
    script: { he: "סקריפטים", en: "Scripts", caveHe: "תוכנות קטנות", caveEn: "Little programs" },
  };
  const item = map[group];
  if (cave) return he ? item.caveHe : item.caveEn;
  return he ? item.he : item.en;
}

export function sitesCopy(lang: ReportLang, mode: ReportMode) {
  const he = lang === "he";
  const cave = mode === "caveman";
  if (he && cave) {
    return {
      dashboardTitle: "האתרים שלי 🏕️",
      dashboardLead: "כאן שומרים כל אתר, כל בדיקה, ומה שקרה באמת אצל השומר של האתר.",
      empty: "עדיין אין אתרים. תסרקו אתר, תיכנסו, ואז אפשר להעלות יומן.",
      openSite: "לפתוח את האתר",
      uploadTitle: "מה באמת קרה באתר? 📜",
      uploadLead: "אפשר להעלות את רשימת האורחים מהשומר של האתר, או לחבר את השומר עצמו.",
      screeningTitle: "בדקנו שהקובץ בטוח",
      analysisTitle: "מי באמת ביקר",
      comparisonTitle: "האם הבדיקה והיומן מספרים אותו סיפור?",
      connectTitle: "לחבר את שומר האתר",
      caveman: true,
    };
  }
  if (he) {
    return {
      dashboardTitle: "האתרים שלי",
      dashboardLead: "היסטוריית סריקות וניתוחי יומני CDN לכל אתר בבעלותכם.",
      empty: "אין עדיין אתרים שמורים. הריצו סריקה, התחברו, ואז העלו יומן.",
      openSite: "פתח אתר",
      uploadTitle: "העלאת יומני CDN",
      uploadLead: "העלו ייצוא Cloudflare או חברו Analytics עם טוקן לקריאה בלבד.",
      screeningTitle: "תוצאת סינון האבטחה",
      analysisTitle: "ניתוח היומן",
      comparisonTitle: "השוואה לסריקה האחרונה",
      connectTitle: "חיבור Cloudflare",
      caveman: false,
    };
  }
  if (cave) {
    return {
      dashboardTitle: "My sites 🏕️",
      dashboardLead: "Every site, every check, and what the gatekeeper really saw.",
      empty: "No sites yet. Scan a site, sign in, then upload a log.",
      openSite: "Open this site",
      uploadTitle: "What really happened? 📜",
      uploadLead: "Upload the guest list from the site gatekeeper, or connect the gatekeeper.",
      screeningTitle: "We checked the file is safe",
      analysisTitle: "Who really visited",
      comparisonTitle: "Do the scan and the logs tell the same story?",
      connectTitle: "Connect the gatekeeper",
      caveman: true,
    };
  }
  return {
    dashboardTitle: "My sites",
    dashboardLead: "Scan history and CDN log analyses for each site you own.",
    empty: "No saved sites yet. Run a scan, sign in, then upload a log.",
    openSite: "Open site",
    uploadTitle: "Upload CDN logs",
    uploadLead: "Upload a Cloudflare export or connect Analytics with a read-only token.",
    screeningTitle: "Security screening result",
    analysisTitle: "Log analysis",
    comparisonTitle: "Comparison with the latest scan",
    connectTitle: "Connect Cloudflare",
    caveman: false,
  };
}
